import type { AptetchkaDatabase } from '../types/models';
import { exportDatabaseJson } from '../data/localDb';
import { resolveApiUrl } from '../services/aiClient';
import { isRunningInNativeApk } from './nativeBridge';

export interface AutoBackupFileEntry {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
  path: string;
}

export interface AutoBackupStatus {
  ok: boolean;
  folderPath: string;
  latestFilePath: string;
  latestFileName: string;
  savedAt: string;
  sizeBytes: number;
  files: AutoBackupFileEntry[];
  locationKind: 'safe_server_folder' | 'android_documents' | 'local_folder';
}

interface DirectoryHandleLike {
  name: string;
  getFileHandle: (
    name: string,
    opts?: { create?: boolean },
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

let chosenLocalDirHandle: DirectoryHandleLike | null = null;

export function buildAutoBackupFileName(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `aptechka-backup-${yyyy}-${mm}-${dd}.json`;
}

export function formatBackupBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  if (bytes < 1024) return `${Math.round(bytes)} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

export function isLocalFolderPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
  );
}

export function getChosenLocalFolderName(): string | null {
  return chosenLocalDirHandle?.name || null;
}

/**
 * Lets desktop browser users optionally pick their own dedicated safe folder on disk
 * (e.g., Documents/AptechkaBackups) via the File System Access API.
 */
export async function pickCustomSafeBackupFolder(
  db: AptetchkaDatabase,
): Promise<{ ok: true; folderName: string } | { ok: false; error: string }> {
  if (!isLocalFolderPickerSupported()) {
    return { ok: false, error: 'Выбор локальной папки поддерживается в Chrome / Edge на ПК.' };
  }
  try {
    const picker = (
      window as unknown as {
        showDirectoryPicker: (opts?: { mode?: string; id?: string; startIn?: string }) => Promise<DirectoryHandleLike>;
      }
    ).showDirectoryPicker;
    const handle = await picker({
      mode: 'readwrite',
      id: 'aptechka-safe-backup',
      startIn: 'documents',
    });
    chosenLocalDirHandle = handle;
    await writeToLocalDirHandle(handle, exportDatabaseJson(db));
    return { ok: true, folderName: handle.name };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('abort')) {
      return { ok: false, error: 'Выбор папки отменён.' };
    }
    return { ok: false, error: 'Не удалось получить доступ к выбранной папке.' };
  }
}

async function writeToLocalDirHandle(handle: DirectoryHandleLike, json: string): Promise<void> {
  const fileHandle = await handle.getFileHandle('aptechka-autobackup-latest.json', { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(json);
  await writable.close();
}

/**
 * Writes an automatic backup into a dedicated safe app directory (NEVER Downloads):
 * - Android Capacitor APK: Documents/AptechkaBackups/aptechka-autobackup-latest.json
 * - Chosen local desktop folder (if selected via File System Access API)
 * - Backend safe filesystem folder (~/.aptechka-backups/)
 */
export async function performAutoBackup(
  db: AptetchkaDatabase,
  apiBaseUrl?: string,
): Promise<AutoBackupStatus | null> {
  const jsonText = exportDatabaseJson(db);

  // 1. Optional user-chosen local desktop folder
  if (chosenLocalDirHandle) {
    try {
      await writeToLocalDirHandle(chosenLocalDirHandle, jsonText);
    } catch {
      // ignore permission expiry
    }
  }

  // 2. Android Capacitor APK safe Documents/AptechkaBackups folder (never Downloads)
  if (isRunningInNativeApk() && typeof window !== 'undefined') {
    const cap = (
      window as unknown as {
        Capacitor?: {
          Plugins?: {
            Filesystem?: {
              writeFile: (opts: {
                path: string;
                data: string;
                directory: string;
                encoding?: string;
                recursive?: boolean;
              }) => Promise<{ uri: string }>;
            };
          };
        };
      }
    ).Capacitor;
    const fsPlugin = cap?.Plugins?.Filesystem;
    if (fsPlugin) {
      try {
        const res = await fsPlugin.writeFile({
          path: 'AptechkaBackups/aptechka-autobackup-latest.json',
          data: jsonText,
          directory: 'DOCUMENTS',
          encoding: 'utf8',
          recursive: true,
        });
        const nowIso = new Date().toISOString();
        const sizeBytes = new Blob([jsonText]).size;
        return {
          ok: true,
          folderPath: 'Documents/AptechkaBackups',
          latestFilePath: res.uri || 'Documents/AptechkaBackups/aptechka-autobackup-latest.json',
          latestFileName: 'aptechka-autobackup-latest.json',
          savedAt: nowIso,
          sizeBytes,
          files: [
            {
              name: 'aptechka-autobackup-latest.json',
              sizeBytes,
              modifiedAt: nowIso,
              path: res.uri || 'Documents/AptechkaBackups/aptechka-autobackup-latest.json',
            },
          ],
          locationKind: 'android_documents',
        };
      } catch {
        // fall through to backend safe folder
      }
    }
  }

  // 3. Dedicated safe folder on server/desktop filesystem (~/.aptechka-backups/)
  try {
    const res = await fetch(resolveApiUrl('/api/backup/auto', apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonText }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as AutoBackupStatus;
    return data;
  } catch {
    return null;
  }
}

export async function fetchAutoBackupStatus(apiBaseUrl?: string): Promise<AutoBackupStatus | null> {
  try {
    const res = await fetch(resolveApiUrl('/api/backup/status', apiBaseUrl));
    if (!res.ok) return null;
    return (await res.json()) as AutoBackupStatus;
  } catch {
    return null;
  }
}

export async function openAutoBackupFolder(
  apiBaseUrl?: string,
): Promise<
  | {
      ok: true;
      openedExternally: boolean;
      folderPath: string;
      files: AutoBackupFileEntry[];
    }
  | { ok: false; error: string }
> {
  try {
    const res = await fetch(resolveApiUrl('/api/backup/open-folder', apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      return { ok: false, error: 'Не удалось открыть папку бэкапов.' };
    }
    const data = (await res.json()) as {
      ok: true;
      openedExternally: boolean;
      folderPath: string;
      files: AutoBackupFileEntry[];
    };
    return data;
  } catch {
    return { ok: false, error: 'Не удалось связаться с файловой системой.' };
  }
}

export async function fetchAutoBackupFileContent(
  fileName: string,
  apiBaseUrl?: string,
): Promise<{ ok: true; jsonText: string } | { ok: false; error: string }> {
  try {
    const res = await fetch(
      resolveApiUrl(`/api/backup/file/${encodeURIComponent(fileName)}`, apiBaseUrl),
    );
    if (!res.ok) {
      return { ok: false, error: 'Файл резервной копии не найден.' };
    }
    const jsonText = await res.text();
    return { ok: true, jsonText };
  } catch {
    return { ok: false, error: 'Ошибка чтения файла резервной копии.' };
  }
}
