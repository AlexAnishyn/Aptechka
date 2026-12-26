import type { Course, Medication } from '../types/models';
import { bytesToBase64 } from './pdfGenerator';

interface CapacitorLocalNotificationsPlugin {
  requestPermissions: () => Promise<{ display: string }>;
  createChannel?: (channel: {
    id: string;
    name: string;
    description: string;
    importance: number;
    visibility: number;
    vibration: boolean;
  }) => Promise<void>;
  getPending: () => Promise<{ notifications: Array<{ id: number }> }>;
  cancel: (opts: { notifications: Array<{ id: number }> }) => Promise<void>;
  schedule: (opts: {
    notifications: Array<{
      id: number;
      title: string;
      body: string;
      channelId?: string;
      schedule: { on: { hour: number; minute: number }; allowWhileIdle?: boolean };
    }>;
  }) => Promise<void>;
}

interface CapacitorFilesystemPlugin {
  writeFile: (opts: {
    path: string;
    data: string;
    directory: string;
  }) => Promise<{ uri: string }>;
}

interface CapacitorSharePlugin {
  share: (opts: { title?: string; text?: string; url?: string; dialogTitle?: string }) => Promise<void>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    LocalNotifications?: CapacitorLocalNotificationsPlugin;
    Filesystem?: CapacitorFilesystemPlugin;
    Share?: CapacitorSharePlugin;
  };
}

function getCapacitor(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap || null;
}

export function isRunningInNativeApk(): boolean {
  const cap = getCapacitor();
  return Boolean(cap?.isNativePlatform?.());
}

/**
 * Synchronizes all active courses to Android native LocalNotifications with high-importance channel
 * so reminders fire reliably even when the app is closed or the screen is locked.
 */
export async function syncNativeAlarms(
  courses: Course[],
  medications: Medication[],
): Promise<{ scheduled: number; isNative: boolean }> {
  const cap = getCapacitor();
  const plugin = cap?.Plugins?.LocalNotifications;
  if (!plugin) {
    return { scheduled: 0, isNative: false };
  }

  try {
    const perm = await plugin.requestPermissions();
    if (perm.display !== 'granted') {
      return { scheduled: 0, isNative: true };
    }

    if (plugin.createChannel) {
      await plugin.createChannel({
        id: 'aptechka_alarms',
        name: 'Напоминания о приёме лекарств',
        description: 'Важные напоминания и будильники приёма препаратов',
        importance: 5, // MAX importance (heads-up + sound)
        visibility: 1, // PUBLIC on lock screen
        vibration: true,
      });
    }

    const pending = await plugin.getPending();
    if (pending.notifications.length > 0) {
      await plugin.cancel({ notifications: pending.notifications });
    }

    const medMap = new Map(medications.map((m) => [m.id, m]));
    const notifications: Array<{
      id: number;
      title: string;
      body: string;
      channelId: string;
      schedule: { on: { hour: number; minute: number }; allowWhileIdle: boolean };
    }> = [];

    let notifId = 1000;
    for (const course of courses) {
      if (!course.is_active) continue;
      const med = medMap.get(course.medication_id);
      if (!med) continue;
      for (const time of course.times) {
        const [h, m] = time.split(':').map(Number);
        if (Number.isNaN(h) || Number.isNaN(m)) continue;
        notifications.push({
          id: notifId++,
          title: `Пора принять: ${med.name} (${med.dosage})`,
          body: `${course.dose_text}. Откройте «Аптечку», чтобы отметить приём.`,
          channelId: 'aptechka_alarms',
          schedule: {
            on: { hour: h, minute: m },
            allowWhileIdle: true,
          },
        });
      }
    }

    if (notifications.length > 0) {
      await plugin.schedule({ notifications });
    }
    return { scheduled: notifications.length, isNative: true };
  } catch {
    return { scheduled: 0, isNative: true };
  }
}

/**
 * Shares or downloads a binary PDF file — uses native Capacitor Filesystem + Share inside APK,
 * and standard Blob download in desktop/mobile browsers.
 */
export async function saveOrSharePdfFile(
  pdfBytes: Uint8Array,
  filename: string,
): Promise<{ sharedNatively: boolean }> {
  const cap = getCapacitor();
  const fsPlugin = cap?.Plugins?.Filesystem;
  const sharePlugin = cap?.Plugins?.Share;

  if (isRunningInNativeApk() && fsPlugin && sharePlugin) {
    try {
      const base64 = bytesToBase64(pdfBytes);
      const written = await fsPlugin.writeFile({
        path: filename,
        data: base64,
        directory: 'CACHE',
      });
      await sharePlugin.share({
        title: 'Отчёт для врача — Аптечка',
        text: 'Медицинский отчёт о приёме препаратов и дневник показателей',
        url: written.uri,
        dialogTitle: 'Отправить PDF-отчёт врачу',
      });
      return { sharedNatively: true };
    } catch {
      // fall through to browser download
    }
  }

  const blob = new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return { sharedNatively: false };
}
