export enum GamePhase {
  SETUP = 'SETUP',
  LOADING = 'LOADING',
  INTRO = 'INTRO',
  ROUND_EVIDENCE_CHOICE = 'ROUND_EVIDENCE_CHOICE',
  ROUND_ANALYSIS = 'ROUND_ANALYSIS',
  ROUND_INTERROGATION_SELECT = 'ROUND_INTERROGATION_SELECT',
  ROUND_INTERROGATION_CHAT = 'ROUND_INTERROGATION_CHAT',
  FINAL_ROUND_CHOICE = 'FINAL_ROUND_CHOICE',
  FINAL_ACCUSATION = 'FINAL_ACCUSATION',
  REVEAL = 'REVEAL',
}

export enum ClueType {
  DOCUMENT = 'DOCUMENT',
  PHYSICAL = 'PHYSICAL',
  AUDIO = 'AUDIO',
  LOCKED = 'LOCKED', // Safes, phones
  FINGERPRINT = 'FINGERPRINT',
}

export interface Clue {
  id: string;
  name: string; // The specific revealed name (e.g. "Viktor's Wallet")
  obfuscatedName: string; // The generic name seen before pickup (e.g. "Leather Wallet")
  description: string; // The atmospheric text of finding it
  content: string; // The actual info (text of letter, etc.)
  type: ClueType;
  round: number;
  isRedHerring: boolean;
  isLocked?: boolean;
  passwordHint?: string;
  password?: string; // If locked
  imageUrl?: string; // For general object image
  fingerprintId?: number; // 1-8 reference for rendering the pattern
  relatedSuspectId?: string; // Hidden link to suspect for logic (e.g. for Fingerprints)
}

export interface Suspect {
  id: string;
  name: string;
  archetype: string;
  bio: string; // Known info
  age: number;
  height: string;
  weight: string; // Added weight
  distinguishingFeatures: string;
  imageUrl?: string;
  fingerprintId?: number; // 1-8 reference
  isKiller: boolean;
  interrogatedRounds: number[]; // Rounds where they were interrogated
}

export interface CaseData {
  title: string;
  crimeDetails: string; // Initial briefing
  solution: string; // The full reveal
  suspects: Suspect[];
  clues: Clue[];
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export interface GameState {
  phase: GamePhase;
  currentRound: number; // 1 to 5
  caseData: CaseData | null;
  inventory: string[]; // Clue IDs
  unlockedClues: string[]; // Clue IDs that were locked but opened
  notebook: string;
  interrogationCount: number; // Questions asked in current session
  currentInterrogationSuspectId: string | null;
  chatHistory: Record<string, ChatMessage[]>; // SuspectID -> History
  accusationSuspectId: string | null;
  accusationMotive: string;
  timerStart?: number;
  hint: string | null;
}