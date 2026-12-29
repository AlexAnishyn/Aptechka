import type { AptetchkaDatabase } from '../types/models';
import { exportDatabaseJson } from '../data/localDb';
import { resolveApiUrl } from '../services/aiClient';
import { isRunningInNativeApk } from './nativeBridge';

/** Automatic backup interval: strictly every 10 minutes */
export const AUTO_BACKUP_INTERVAL_MS = 10 * 60 * 1000;

export interface AutoBackupFileEntry {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
  path: string;
  source?: 'local_idb' | 'server' | 'android';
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

interface StoredLocalBackup {
  name: string;
  jsonText: string;
  sizeBytes: number;
  modifiedAt: string;
}

const IDB_NAME = 'aptechka_auto_backups_db';
const IDB_STORE = 'snapshots';
const MAX_LOCAL_SNAPSHOTS = 12;

export function buildAutoBackupFileName(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `aptechka-backup-${yyyy}-${mm}-${dd}_${hh}-${min}.json`;
}

export function formatBackupBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  if (bytes < 1024) return `${Math.round(bytes)} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

function openBackupDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'name' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveLocalSnapshot(jsonText: string): Promise<StoredLocalBackup | null> {
  const idb = await openBackupDb();
  const now = new Date();
  const name = buildAutoBackupFileName(now);
  const entry: StoredLocalBackup = {
    name,
    jsonText,
    sizeBytes: new Blob([jsonText]).size,
    modifiedAt: now.toISOString(),
  };

  if (!idb) return entry;

  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(entry);
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const all = (getAllReq.result as StoredLocalBackup[]).sort((a, b) =>
          b.modifiedAt.localeCompare(a.modifiedAt),
        );
        if (all.length > MAX_LOCAL_SNAPSHOTS) {
          for (const stale of all.slice(MAX_LOCAL_SNAPSHOTS)) {
            store.delete(stale.name);
          }
        }
      };
      tx.oncomplete = () => resolve(entry);
      tx.onerror = () => resolve(entry);
    } catch {
      resolve(entry);
    }
  });
}

async function listLocalSnapshots(): Promise<StoredLocalBackup[]> {
  const idb = await openBackupDb();
  if (!idb) return [];
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredLocalBackup[] | undefined) || [];
        resolve(rows.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt)));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function getLocalSnapshotContent(fileName: string): Promise<string | null> {
  const idb = await openBackupDb();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(fileName);
      req.onsuccess = () => {
        const row = req.result as StoredLocalBackup | undefined;
        resolve(row?.jsonText || null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function mergeFileEntries(
  localSnaps: StoredLocalBackup[],
  serverFiles: AutoBackupFileEntry[],
): AutoBackupFileEntry[] {
  const map = new Map<string, AutoBackupFileEntry>();
  for (const s of serverFiles) {
    map.set(s.name, { ...s, source: 'server' });
  }
  for (const l of localSnaps) {
    map.set(l.name, {
      name: l.name,
      sizeBytes: l.sizeBytes,
      modifiedAt: l.modifiedAt,
      path: `local://${l.name}`,
      source: 'local_idb',
    });
  }
  return Array.from(map.values())
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
    .slice(0, MAX_LOCAL_SNAPSHOTS);
}

/**
 * Automatically saves a timestamped snapshot into the device's local IndexedDB backup store
 * (always reliable offline, in browser, iframe, and Android APK) AND syncs to Android Documents
 * / backend folder when reachable.
 */
export async function performAutoBackup(
  db: AptetchkaDatabase,
  apiBaseUrl?: string,
): Promise<AutoBackupStatus | null> {
  const jsonText = exportDatabaseJson(db);

  // 1. Always persist rolling snapshot in local IndexedDB (works 100% offline & in iframes)
  const localEntry = await saveLocalSnapshot(jsonText);
  const localSnaps = await listLocalSnapshots();

  // 2. Android Capacitor APK Documents/AptechkaBackups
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
        await fsPlugin.writeFile({
          path: 'AptechkaBackups/aptechka-autobackup-latest.json',
          data: jsonText,
          directory: 'DOCUMENTS',
          encoding: 'utf8',
          recursive: true,
        });
      } catch {
        // continue with local IndexedDB status
      }
    }
  }

  // 3. Best-effort sync to server backup directory when reachable
  let serverStatus: AutoBackupStatus | null = null;
  try {
    const res = await fetch(resolveApiUrl('/api/backup/auto', apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonText }),
    });
    if (res.ok) {
      serverStatus = (await res.json()) as AutoBackupStatus;
    }
  } catch {
    // offline or static build — local IndexedDB already succeeded
  }

  const mergedFiles = mergeFileEntries(localSnaps, serverStatus?.files || []);
  const latest = mergedFiles[0];
  const nowIso = localEntry?.modifiedAt || new Date().toISOString();

  return {
    ok: true,
    folderPath: serverStatus?.folderPath || 'Локальное хранилище устройства',
    latestFilePath: latest?.path || serverStatus?.latestFilePath || '',
    latestFileName: latest?.name || localEntry?.name || 'aptechka-backup.json',
    savedAt: latest?.modifiedAt || nowIso,
    sizeBytes: latest?.sizeBytes || localEntry?.sizeBytes || new Blob([jsonText]).size,
    files: mergedFiles,
    locationKind: serverStatus ? serverStatus.locationKind : 'local_folder',
  };
}

export async function fetchAutoBackupStatus(apiBaseUrl?: string): Promise<AutoBackupStatus | null> {
  const localSnaps = await listLocalSnapshots();
  let serverStatus: AutoBackupStatus | null = null;
  try {
    const res = await fetch(resolveApiUrl('/api/backup/status', apiBaseUrl));
    if (res.ok) {
      serverStatus = (await res.json()) as AutoBackupStatus;
    }
  } catch {
    // offline
  }

  const mergedFiles = mergeFileEntries(localSnaps, serverStatus?.files || []);
  if (mergedFiles.length === 0 && !serverStatus) return null;
  const latest = mergedFiles[0];

  return {
    ok: true,
    folderPath: serverStatus?.folderPath || 'Локальное хранилище устройства',
    latestFilePath: latest?.path || serverStatus?.latestFilePath || '',
    latestFileName: latest?.name || serverStatus?.latestFileName || '',
    savedAt: latest?.modifiedAt || serverStatus?.savedAt || '',
    sizeBytes: latest?.sizeBytes || serverStatus?.sizeBytes || 0,
    files: mergedFiles,
    locationKind: serverStatus ? serverStatus.locationKind : 'local_folder',
  };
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
  const localSnaps = await listLocalSnapshots();
  let serverFiles: AutoBackupFileEntry[] = [];
  let folderPath = 'Локальное хранилище устройства';
  let openedExternally = false;

  try {
    const res = await fetch(resolveApiUrl('/api/backup/open-folder', apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        ok: true;
        openedExternally: boolean;
        folderPath: string;
        files: AutoBackupFileEntry[];
      };
      serverFiles = data.files || [];
      folderPath = data.folderPath || folderPath;
      openedExternally = Boolean(data.openedExternally);
    }
  } catch {
    // fall back purely to local snapshots
  }

  const merged = mergeFileEntries(localSnaps, serverFiles);
  return {
    ok: true,
    openedExternally,
    folderPath,
    files: merged,
  };
}

export async function fetchAutoBackupFileContent(
  fileName: string,
  apiBaseUrl?: string,
): Promise<{ ok: true; jsonText: string } | { ok: false; error: string }> {
  // 1. Check local IndexedDB first (instant & guaranteed to match saved local snapshots)
  const localJson = await getLocalSnapshotContent(fileName);
  if (localJson) {
    return { ok: true, jsonText: localJson };
  }

  // 2. Fallback to backend file endpoint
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

export function downloadBackupJson(jsonText: string, fileName?: string): void {
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || buildAutoBackupFileName();
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
