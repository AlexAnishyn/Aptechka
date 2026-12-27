/**
 * Local IndexedDB audio cache for Gemini Natural Russian TTS.
 * Once a phrase is synthesized in a given voice & speed, it is stored locally
 * so future reminders & playbacks sound instant and work 100% offline.
 */

const TTS_IDB_NAME = 'aptetchka_tts_cache_v1';
const TTS_STORE_NAME = 'clips';
const MAX_CACHED_CLIPS = 80;

export interface CachedTtsClip {
  key: string;
  audioBase64: string;
  mimeType: string;
  createdAt: number;
  lastUsedAt: number;
}

export function buildTtsCacheKey(
  text: string,
  voicePreset: string,
  speechRate: number,
): string {
  const normalized = text.trim().replace(/\s+/g, ' ').toLowerCase();
  return `${voicePreset}|${speechRate.toFixed(2)}|${normalized}`;
}

function openTtsDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const req = window.indexedDB.open(TTS_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(TTS_STORE_NAME)) {
          db.createObjectStore(TTS_STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedTtsClip(
  text: string,
  voicePreset: string,
  speechRate: number,
): Promise<CachedTtsClip | null> {
  const idb = await openTtsDb();
  if (!idb) return null;
  const key = buildTtsCacheKey(text, voicePreset, speechRate);

  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(TTS_STORE_NAME, 'readwrite');
      const store = tx.objectStore(TTS_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const clip = req.result as CachedTtsClip | undefined;
        if (clip && clip.audioBase64) {
          // Refresh LRU timestamp
          store.put({ ...clip, lastUsedAt: Date.now() });
          resolve(clip);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveCachedTtsClip(
  text: string,
  voicePreset: string,
  speechRate: number,
  audioBase64: string,
  mimeType: string,
): Promise<void> {
  const idb = await openTtsDb();
  if (!idb || !audioBase64) return;
  const key = buildTtsCacheKey(text, voicePreset, speechRate);
  const now = Date.now();

  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(TTS_STORE_NAME, 'readwrite');
      const store = tx.objectStore(TTS_STORE_NAME);
      store.put({
        key,
        audioBase64,
        mimeType: mimeType || 'audio/wav',
        createdAt: now,
        lastUsedAt: now,
      } satisfies CachedTtsClip);

      // Trim oldest clips if exceeding limit
      const allReq = store.getAll();
      allReq.onsuccess = () => {
        const list = (allReq.result as CachedTtsClip[]) || [];
        if (list.length > MAX_CACHED_CLIPS) {
          const sorted = list.sort((a, b) => a.lastUsedAt - b.lastUsedAt);
          const toRemove = sorted.slice(0, list.length - MAX_CACHED_CLIPS);
          for (const item of toRemove) {
            store.delete(item.key);
          }
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getTtsCacheCount(): Promise<number> {
  const idb = await openTtsDb();
  if (!idb) return 0;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(TTS_STORE_NAME, 'readonly');
      const req = tx.objectStore(TTS_STORE_NAME).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
    } catch {
      resolve(0);
    }
  });
}

export async function clearTtsCache(): Promise<void> {
  const idb = await openTtsDb();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(TTS_STORE_NAME, 'readwrite');
      tx.objectStore(TTS_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
