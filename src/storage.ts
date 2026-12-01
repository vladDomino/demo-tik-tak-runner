import type { Outfit } from './art/character';

/*
 * Локальное хранилище демо:
 *  - рейтинг топ-100 — IndexedDB (запасной вариант — localStorage);
 *  - настройки, герой, попытки — localStorage.
 * В продакшене рейтинг переедет на сервер, интерфейс модуля останется тем же.
 *
 * В рейтинге у игрока одна строка — его лучшая попытка.
 */

export interface ScoreEntry {
  /** Ключ строки — ник в нижнем регистре. */
  key: string;
  name: string;
  score: number;
  byFlavor: number[];
  date: number;
  outfit: Outfit;
}

export const TOP_LIMIT = 100;
const DB_NAME = 'dragee-runner';
const STORE = 'best';
const LS_SCORES = 'board';

export const prefs = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem('dr.' + key);
      return raw == null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown): void {
    try {
      localStorage.setItem('dr.' + key, JSON.stringify(value));
    } catch {
      /* приватный режим / переполнение — игра работает и без этого */
    }
  },
};

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  dbPromise ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const byScore = (a: ScoreEntry, b: ScoreEntry) => b.score - a.score || a.date - b.date;

function lsRead(): ScoreEntry[] {
  const v = prefs.get<unknown>(LS_SCORES, []);
  return Array.isArray(v) ? (v as ScoreEntry[]) : [];
}

async function readAll(): Promise<ScoreEntry[]> {
  const db = await openDb();
  if (!db) return lsRead();
  return wrap(db.transaction(STORE, 'readonly').objectStore(STORE).getAll() as IDBRequest<ScoreEntry[]>);
}

export async function getTop(): Promise<ScoreEntry[]> {
  try {
    return (await readAll()).sort(byScore).slice(0, TOP_LIMIT);
  } catch {
    return [];
  }
}

export const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * Записывает попытку, если она лучше прошлой у этого игрока.
 * Возвращает место в топ-100 (или null, если не попал) и было ли улучшение.
 */
export async function submitScore(
  entry: Omit<ScoreEntry, 'key'>,
): Promise<{ rank: number | null; improved: boolean }> {
  const key = nameKey(entry.name);
  try {
    const all = await readAll();
    const prev = all.find((e) => e.key === key);
    const improved = !prev || entry.score > prev.score;
    if (improved && entry.score > 0) {
      const row: ScoreEntry = { ...entry, key };
      const db = await openDb();
      if (db) {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(row);
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } else {
        prefs.set(LS_SCORES, [...all.filter((e) => e.key !== key), row].sort(byScore).slice(0, TOP_LIMIT));
      }
    }
    const top = await getTop();
    const i = top.findIndex((e) => e.key === key);
    return { rank: i < 0 ? null : i + 1, improved };
  } catch {
    return { rank: null, improved: false };
  }
}
