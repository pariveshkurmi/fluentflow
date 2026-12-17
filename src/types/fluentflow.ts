export type PhonemeCategory =
  | 'plosive'
  | 'vowel'
  | 'sibilant'
  | 'nasal_liquid'
  | 'affricate'
  | 'cluster'
  | 'other';

export type BlockType = 'silent_block' | 'repetition' | 'prolongation';

export type TensionZone = 'lips_tongue' | 'jaw' | 'throat' | 'chest';

export type WordLanguage = 'en' | 'hi' | 'mixed';

export type DrillType =
  | 'easy_onset_visualizer'
  | 'continuation_flow'
  | 'free_speak_detect'
  | 'light_contact'
  | 'pull_out'
  | 'voluntary_stutter'
  | 'pre_call_rescue'
  | 'pacing'
  | 'free_read'
  | 'pressure_sim';

export interface TimelineEvent {
  id: string;
  type: 'freeze' | 'hard_push' | 'pull_out';
  offsetMs: number;
  durationMs?: number;
  associatedWord?: string;
}

export interface FearedWord {
  id: string;
  word: string;
  language: WordLanguage;
  phonemeCategory: PhonemeCategory;
  commonBlockType?: BlockType;
  typicalTensionZone?: TensionZone;
  difficultyRating: 1 | 2 | 3 | 4 | 5;
  contexts: string[];
  createdAt: number;
}

export interface WordAttempt {
  wordId: string;
  wordText: string;
  facedWithoutSubstitution: boolean;
  blockOccurred: boolean;
  blockType?: BlockType;
  usedPullOutRelease: boolean;
  tensionRating: 1 | 2 | 3 | 4 | 5;
  audioOffsetMs?: number;
}

export interface PracticeSession {
  id: string;
  timestamp: number;
  durationSeconds: number;
  drillType: DrillType;
  tensionZoneTargeted?: TensionZone;
  wordAttempts: WordAttempt[];
  audioRecordId?: string;
  selfAssessedEase: 1 | 2 | 3 | 4 | 5;
  braveryScore: number;
  notes: string;
}

export interface RealWorldCheckIn {
  id: string;
  timestamp: number;
  context: string;
  spokeDesiredMessage: boolean;
  substitutedWords: boolean;
  physicalTension: 1 | 2 | 3 | 4 | 5;
  tensionZone?: TensionZone;
  quickNote?: string;
}

export interface FearLadderItem {
  id: string;
  title: string;
  context: string;
  sudsScore: number; // 0-100 Subjective Units of Distress
  completedCount: number;
}

export interface AppSettings {
  dailyGoalMinutes: 5 | 10 | 20;
  theme: 'dark' | 'light';
  personaTone: 'grounded_humor' | 'calm_direct';
}
