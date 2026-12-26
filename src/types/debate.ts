export enum AppRoute {
  Landing = 'landing',
  Dashboard = 'dashboard',
  Configure = 'configure',
  TextArena = 'text-arena',
  VoiceArena = 'voice-arena',
  Analytics = 'analytics',
  History = 'history',
  Settings = 'settings',
}

export type ThemeMode = 'dark' | 'light' | 'system';

export type DebatePosition = 'for' | 'against' | 'unassigned';

export type ResolvedPosition = 'for' | 'against';

export type DebateDifficulty =
  | 'beginner'
  | 'intermediate'
  | 'advanced'
  | 'expert';

export type DebatePersonality =
  | 'professor'
  | 'lawyer'
  | 'philosopher'
  | 'challenger'
  | 'friendly_coach'
  | 'expert_debater';

export type DebateMode = 'text' | 'voice';

export type TurnTimerSeconds = 0 | 60 | 90 | 120 | 180;

export interface DebateConfig {
  topic: string;
  position: DebatePosition;
  difficulty: DebateDifficulty;
  adaptiveDifficulty?: boolean;
  personality: DebatePersonality;
  rounds: number;
  mode: DebateMode;
  turnTimerSeconds: TurnTimerSeconds;
  contextNotes: string;
}

export interface DifficultyAdjustmentRecord {
  round: number;
  from: DebateDifficulty;
  to: DebateDifficulty;
  recentAverage: number;
  evaluatedScores: number[];
  reason: string;
  adjustedAt: string;
}

export interface CoachingReport {
  summary: string;
  recommendations: string[];
  recurringFallacies: Array<{ name: string; count: number; advice: string }>;
  strongestSkill: string;
  weakestSkill: string;
  rebuttalAdvice: string[];
  practiceExercises: Array<{ title: string; focus: string; drill: string }>;
  strongerArgumentExamples: Array<{ context: string; example: string }>;
  improvementPlan: string[];
  userPosition: ResolvedPosition;
  sourceEvaluationCount: number;
  generatedAt: string;
  model: string;
}

export type DebateSpeaker = 'user' | 'ai';

export type FallacySeverity = 'low' | 'medium' | 'high';

export interface DetectedFallacy {
  name: string;
  quote: string;
  explanation: string;
  severity: FallacySeverity;
  suggestion: string;
}

export interface DetectedContradiction {
  previousQuote: string;
  currentQuote: string;
  explanation: string;
  severity: FallacySeverity;
}

export interface CategoryScores {
  /** Out of 25 */
  logicalReasoning: number;
  /** Out of 20 */
  evidenceSupport: number;
  /** Out of 20 */
  relevance: number;
  /** Out of 15 */
  clarityStructure: number;
  /** Out of 20, or null when not applicable on opening statement */
  rebuttalEffectiveness: number | null;
}

export interface ArgumentEvaluation {
  entryId: string;
  round: number;
  stage: string;
  isOpening: boolean;
  /** Programmatically calculated total out of 100 */
  overallScore: number;
  categoryScores: CategoryScores;
  fallacies: DetectedFallacy[];
  contradictions: DetectedContradiction[];
  strengths: string[];
  weaknesses: string[];
  unsupportedClaims: string[];
  improvementSuggestions: string[];
  strongerExample: string;
  factCheckNote: string;
  evaluatedAt: string;
  model: string;
}

export type EvaluationStatus = 'pending' | 'completed' | 'skipped' | 'error';

export interface ArgumentEntry {
  id: string;
  role: DebateSpeaker;
  round: number;
  stage: string;
  content: string;
  wordCount: number;
  createdAt: string;
  model?: string;
  evaluation?: ArgumentEvaluation;
  evaluationStatus?: EvaluationStatus;
  evaluationError?: string;
}

export type SessionStatus = 'draft' | 'in_progress' | 'completed';

export interface SavedDebateSession {
  id: string;
  config: DebateConfig;
  resolvedUserPosition?: ResolvedPosition;
  resolvedAiPosition?: ResolvedPosition;
  entries: ArgumentEntry[];
  voiceNotes: string;
  roundsReached: number;
  durationSeconds: number;
  status: SessionStatus;
  savedAt: string;
  updatedAt?: string;
  completedAt?: string;
  /** Average overall score across genuinely evaluated user arguments, or null if none */
  score: number | null;
  adaptiveDifficulty?: boolean;
  currentDifficulty?: DebateDifficulty;
  difficultyHistory?: DifficultyAdjustmentRecord[];
  coachingReport?: CoachingReport;
  isPerspectivePractice?: boolean;
  perspectiveSourceSessionId?: string;
  perspectiveSourcePosition?: ResolvedPosition;
  perspectiveComparisonNote?: string;
}

export interface AppSettings {
  theme: ThemeMode;
  reducedMotion: boolean;
  sidebarDefaultCollapsed: boolean;
  defaultDifficulty: DebateDifficulty;
  defaultAdaptiveDifficulty?: boolean;
  defaultPersonality: DebatePersonality;
  defaultRounds: number;
  defaultMode: DebateMode;
  defaultTurnTimerSeconds: TurnTimerSeconds;
  micReactivityEnabled: boolean;
  preferredMicDeviceId: string;
}

export type AnalyticsTimeframe = '7d' | '30d' | 'all';
