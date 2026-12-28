import type { AlarmScreenTheme, AlarmSoundId, Course, Medication, ScheduledDoseItem } from '../types/models';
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
    sound?: string;
  }) => Promise<void>;
  getPending: () => Promise<{ notifications: Array<{ id: number }> }>;
  cancel: (opts: { notifications: Array<{ id: number }> }) => Promise<void>;
  schedule: (opts: {
    notifications: Array<{
      id: number;
      title: string;
      body: string;
      channelId?: string;
      extra?: Record<string, string>;
      schedule: { on: { hour: number; minute: number }; allowWhileIdle?: boolean };
    }>;
  }) => Promise<void>;
  addListener?: (
    eventName: 'localNotificationActionPerformed' | 'localNotificationReceived',
    listenerFunc: (event: { notification?: { extra?: Record<string, string> }; extra?: Record<string, string> }) => void,
  ) => Promise<{ remove: () => void }>;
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

export function getWebNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestWebNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Fires an immediate system/browser popup notification (via Service Worker when registered so clicking it
 * focuses or cold-launches Aptechka straight into the configured full-screen AlarmOverlay).
 */
export async function showWebAlarmNotification(dose: ScheduledDoseItem): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const title = `Aptechka · Пора принять ${dose.medication.name}`;
  const body = `${dose.time} — ${dose.course.dose_text}. Нажмите, чтобы открыть экран будильника.`;
  const data = {
    courseId: dose.course.id,
    time: dose.time,
    doseKey: dose.key,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          tag: `aptechka-alarm-${dose.key}`,
          requireInteraction: true,
          data,
        });
        return true;
      }
    }
  } catch {
    // fall through to window Notification
  }

  try {
    const n = new Notification(title, {
      body,
      tag: `aptechka-alarm-${dose.key}`,
      requireInteraction: true,
      data,
    });
    n.onclick = () => {
      window.focus();
      window.dispatchEvent(
        new CustomEvent('aptechka:open-alarm', {
          detail: { courseId: dose.course.id, time: dose.time },
        }),
      );
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

/**
 * Synchronizes all active courses to Android native LocalNotifications with high-importance channel
 * and full-screen alarm payload so reminders fire reliably even when the app is completely closed.
 */
export async function syncNativeAlarms(
  courses: Course[],
  medications: Medication[],
  options?: { alarmTheme?: AlarmScreenTheme; alarmSound?: AlarmSoundId; fullscreenOverride?: boolean },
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
        name: 'Будильник приёма лекарств',
        description: 'Полноэкранные напоминания и звуковой будильник Aptechka',
        importance: 5, // MAX importance (heads-up + full-screen intent on lock screen)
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
      extra: Record<string, string>;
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
          body: `${course.dose_text}. Нажмите, чтобы открыть будильник Aptechka.`,
          channelId: 'aptechka_alarms',
          extra: {
            courseId: course.id,
            time,
            alarmTheme: options?.alarmTheme || 'calm',
            alarmSound: options?.alarmSound || 'gentle_bell',
            fullscreenOverride: options?.fullscreenOverride === false ? '0' : '1',
          },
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
 * Listens for native Android notification taps or foreground arrivals to immediately open the full-screen AlarmOverlay.
 */
export function registerNativeAlarmListener(
  onTrigger: (payload: { courseId: string; time: string }) => void,
): () => void {
  const cap = getCapacitor();
  const plugin = cap?.Plugins?.LocalNotifications;
  if (!plugin?.addListener) return () => {};

  const handles: Array<{ remove: () => void }> = [];
  const handleEvent = (ev: {
    notification?: { extra?: Record<string, string> };
    extra?: Record<string, string>;
  }) => {
    const extra = ev.notification?.extra || ev.extra;
    if (extra?.courseId) {
      onTrigger({ courseId: extra.courseId, time: extra.time || '' });
    }
  };

  plugin.addListener('localNotificationActionPerformed', handleEvent).then((h) => handles.push(h)).catch(() => {});
  plugin.addListener('localNotificationReceived', handleEvent).then((h) => handles.push(h)).catch(() => {});

  return () => {
    handles.forEach((h) => {
      try {
        h.remove();
      } catch {
        // ignore
      }
    });
  };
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
        title: 'Моя сводка — Aptechka',
        text: 'Сводка приёма средств и дневника самочувствия',
        url: written.uri,
        dialogTitle: 'Поделиться сводкой (PDF)',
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
