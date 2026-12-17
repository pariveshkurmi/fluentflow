import {
  AppSettings,
  FearLadderItem,
  FearedWord,
  PracticeSession,
  RealWorldCheckIn,
} from '../types/fluentflow';

const STORAGE_KEYS = {
  WORDS: 'fluentflow_words_v1',
  SESSIONS: 'fluentflow_sessions_v1',
  CHECKINS: 'fluentflow_checkins_v1',
  LADDER: 'fluentflow_ladder_v1',
  SETTINGS: 'fluentflow_settings_v1',
};

const DB_NAME = 'fluentflow_audio_db';
const DB_VERSION = 1;
const AUDIO_STORE = 'recordings';

export const DEFAULT_WORDS: FearedWord[] = [
  {
    id: 'w-1',
    word: 'Presentation',
    language: 'en',
    phonemeCategory: 'cluster',
    commonBlockType: 'silent_block',
    typicalTensionZone: 'lips_tongue',
    difficultyRating: 4,
    contexts: ['meetings'],
    createdAt: Date.now() - 86400000 * 3,
  },
  {
    id: 'w-2',
    word: 'Coffee',
    language: 'en',
    phonemeCategory: 'plosive',
    commonBlockType: 'repetition',
    typicalTensionZone: 'throat',
    difficultyRating: 3,
    contexts: ['ordering_food'],
    createdAt: Date.now() - 86400000 * 2,
  },
  {
    id: 'w-3',
    word: 'Account',
    language: 'en',
    phonemeCategory: 'vowel',
    commonBlockType: 'silent_block',
    typicalTensionZone: 'throat',
    difficultyRating: 4,
    contexts: ['phone_calls'],
    createdAt: Date.now() - 86400000,
  },
  {
    id: 'w-4',
    word: 'Namaste',
    language: 'hi',
    phonemeCategory: 'nasal_liquid',
    commonBlockType: 'prolongation',
    typicalTensionZone: 'jaw',
    difficultyRating: 2,
    contexts: ['introductions'],
    createdAt: Date.now() - 43200000,
  },
];

export const DEFAULT_LADDER: FearLadderItem[] = [
  {
    id: 'l-1',
    title: 'Say my hard words out loud alone in a quiet room',
    context: 'general',
    sudsScore: 15,
    completedCount: 0,
  },
  {
    id: 'l-2',
    title: 'Order food or coffee with background room noise on',
    context: 'ordering_food',
    sudsScore: 40,
    completedCount: 0,
  },
  {
    id: 'l-3',
    title: 'Give a 1-minute work update with a ticking timer',
    context: 'meetings',
    sudsScore: 65,
    completedCount: 0,
  },
  {
    id: 'l-4',
    title: 'Pick up a phone call & repeat my name when asked',
    context: 'phone_calls',
    sudsScore: 85,
    completedCount: 0,
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  dailyGoalMinutes: 10,
  theme: 'dark',
  personaTone: 'grounded_humor',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error('Failed to persist FluentFlow data locally:', err);
  }
}

export function loadWords(): FearedWord[] {
  return safeRead<FearedWord[]>(STORAGE_KEYS.WORDS, DEFAULT_WORDS);
}
export function saveWords(words: FearedWord[]): void {
  safeWrite(STORAGE_KEYS.WORDS, words);
}

export function loadSessions(): PracticeSession[] {
  return safeRead<PracticeSession[]>(STORAGE_KEYS.SESSIONS, []);
}
export function saveSessions(sessions: PracticeSession[]): void {
  safeWrite(STORAGE_KEYS.SESSIONS, sessions);
}

export function loadCheckIns(): RealWorldCheckIn[] {
  return safeRead<RealWorldCheckIn[]>(STORAGE_KEYS.CHECKINS, []);
}
export function saveCheckIns(checkIns: RealWorldCheckIn[]): void {
  safeWrite(STORAGE_KEYS.CHECKINS, checkIns);
}

export function loadLadder(): FearLadderItem[] {
  return safeRead<FearLadderItem[]>(STORAGE_KEYS.LADDER, DEFAULT_LADDER);
}
export function saveLadder(ladder: FearLadderItem[]): void {
  safeWrite(STORAGE_KEYS.LADDER, ladder);
}

export function loadSettings(): AppSettings {
  return safeRead<AppSettings>(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
}
export function saveSettings(settings: AppSettings): void {
  safeWrite(STORAGE_KEYS.SETTINGS, settings);
}

// IndexedDB for local audio recordings (100% private, offline-first)
function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAudioRecording(id: string, blob: Blob): Promise<void> {
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readwrite');
    tx.objectStore(AUDIO_STORE).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAudioRecording(id: string): Promise<Blob | null> {
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readonly');
    const req = tx.objectStore(AUDIO_STORE).get(id);
    req.onsuccess = () => resolve((req.result as Blob) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteAudioRecording(id: string): Promise<void> {
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readwrite');
    tx.objectStore(AUDIO_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Calculates a Bravery Score (0-100) from word attempts & pull-out recoveries.
 * Facing feared words without swapping and releasing tension mid-block are rewarded.
 */
export function calculateBraveryScore(session: Omit<PracticeSession, 'braveryScore'>): number {
  if (session.wordAttempts.length === 0) {
    return Math.min(100, 40 + Math.round(session.durationSeconds / 5));
  }
  const total = session.wordAttempts.length;
  const facedCount = session.wordAttempts.filter((a) => a.facedWithoutSubstitution).length;
  const pullOutCount = session.wordAttempts.filter((a) => a.blockOccurred && a.usedPullOutRelease).length;
  const blockCount = session.wordAttempts.filter((a) => a.blockOccurred).length;

  const confrontationRatio = facedCount / total;
  const recoveryRatio = blockCount > 0 ? pullOutCount / blockCount : 1;

  const score = Math.round(confrontationRatio * 70 + recoveryRatio * 20 + 10);
  return Math.max(10, Math.min(100, score));
}
