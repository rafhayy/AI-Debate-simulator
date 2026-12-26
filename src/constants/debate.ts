import {
  AppSettings,
  DebateConfig,
  DebateDifficulty,
  DebatePersonality,
  DebatePosition,
  ResolvedPosition,
  TurnTimerSeconds,
} from '../types/debate';

export const STORAGE_KEYS = {
  settings: 'debatearena_settings_v1',
  draftConfig: 'debatearena_draft_config_v1',
  sessions: 'debatearena_sessions_v1',
  activeSessionId: 'debatearena_active_session_id_v1',
} as const;

export const HERO_ARENA_IMAGE = '/src/assets/images/hero_debate_arena_1798267328819.jpg';
export const MODE_ACOUSTIC_IMAGE = '/src/assets/images/mode_studio_acoustic_1798267326632.jpg';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  reducedMotion: false,
  sidebarDefaultCollapsed: false,
  defaultDifficulty: 'intermediate',
  defaultAdaptiveDifficulty: false,
  defaultPersonality: 'professor',
  defaultRounds: 3,
  defaultMode: 'text',
  defaultTurnTimerSeconds: 90,
  micReactivityEnabled: true,
  preferredMicDeviceId: '',
};

export const DEFAULT_DEBATE_CONFIG: DebateConfig = {
  topic: '',
  position: 'for',
  difficulty: 'intermediate',
  adaptiveDifficulty: false,
  personality: 'professor',
  rounds: 3,
  mode: 'text',
  turnTimerSeconds: 90,
  contextNotes: '',
};

export const POSITION_OPTIONS: {
  value: DebatePosition;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    value: 'for',
    label: 'Affirmative (For)',
    shortLabel: 'For',
    description: 'Defend the motion. The AI will argue Against.',
  },
  {
    value: 'against',
    label: 'Negative (Against)',
    shortLabel: 'Against',
    description: 'Oppose the motion. The AI will argue For.',
  },
  {
    value: 'unassigned',
    label: 'Auto-Assign Position',
    shortLabel: 'Auto',
    description: 'Automatically assign opposing sides when the debate begins.',
  },
];

export const DIFFICULTY_OPTIONS: {
  value: DebateDifficulty;
  label: string;
  description: string;
}[] = [
  {
    value: 'beginner',
    label: 'Beginner',
    description: 'Accessible language, clear core counterpoints, and gentle reasoning prompts.',
  },
  {
    value: 'intermediate',
    label: 'Intermediate',
    description: 'Structured clash with trade-offs, claim-warrant logic, and evidence requests.',
  },
  {
    value: 'advanced',
    label: 'Advanced',
    description: 'Sharp scrutiny of framing, hidden assumptions, and second-order effects.',
  },
  {
    value: 'expert',
    label: 'Expert',
    description: 'Championship parliamentary rigor, impact weighing, and airtight rebuttals.',
  },
];

export const PERSONALITY_OPTIONS: {
  value: DebatePersonality;
  label: string;
  tagline: string;
  description: string;
}[] = [
  {
    value: 'professor',
    label: 'Professor',
    tagline: 'Analytical & structured',
    description: 'Frames clashes through principles, definitions, and methodological rigor.',
  },
  {
    value: 'lawyer',
    label: 'Lawyer',
    tagline: 'Cross-examination focus',
    description: 'Tests burden of proof, exact wording, exceptions, and evidentiary backing.',
  },
  {
    value: 'philosopher',
    label: 'Philosopher',
    tagline: 'First-principles probing',
    description: 'Challenges hidden assumptions with ethics, logic, and Socratic questions.',
  },
  {
    value: 'challenger',
    label: 'Challenger',
    tagline: 'Direct & assertive',
    description: 'Immediately pressures weak claims and demands concrete justification.',
  },
  {
    value: 'friendly_coach',
    label: 'Friendly Coach',
    tagline: 'Constructive opposition',
    description: 'Counters genuinely while highlighting strengths and offering one sharpening tip.',
  },
  {
    value: 'expert_debater',
    label: 'Expert Debater',
    tagline: 'Strategic impact clash',
    description: 'Signposts contentions, weighs impacts comparatively, and preempts rebuttals.',
  },
];

export const ROUND_OPTIONS = [1, 2, 3, 4, 5] as const;

export const TIMER_OPTIONS: { value: TurnTimerSeconds; label: string }[] = [
  { value: 0, label: 'Untimed' },
  { value: 60, label: '60 seconds' },
  { value: 90, label: '90 seconds' },
  { value: 120, label: '2 minutes' },
  { value: 180, label: '3 minutes' },
];

export const SUGGESTED_MOTIONS: { category: string; motion: string }[] = [
  {
    category: 'Technology',
    motion: 'Open-source AI models pose more long-term benefit than risk to global security.',
  },
  {
    category: 'Education',
    motion: 'Universities should replace timed closed-book exams with oral defense assessments.',
  },
  {
    category: 'Policy',
    motion: 'Major metropolitan areas should ban private passenger vehicles from central districts.',
  },
  {
    category: 'Economics',
    motion: 'A four-day workweek should become the statutory standard for knowledge industries.',
  },
  {
    category: 'Ethics',
    motion: 'Social media platforms should be legally liable for algorithmic amplification of harm.',
  },
  {
    category: 'Environment',
    motion: 'Nuclear energy expansion is essential to achieve net-zero power grids by 2050.',
  },
];

export function getRoundStageLabel(round: number, totalRounds: number): string {
  if (totalRounds === 1) return 'Single Statement';
  if (round === 1) return 'Opening Case';
  if (round === totalRounds) return 'Closing Summary';
  if (totalRounds === 3 && round === 2) return 'Rebuttal & Clash';
  if (totalRounds === 4 && round === 2) return 'First Rebuttal';
  if (totalRounds === 4 && round === 3) return 'Cross-Examination';
  if (totalRounds === 5 && round === 2) return 'Constructive Extension';
  if (totalRounds === 5 && round === 3) return 'Direct Clash';
  if (totalRounds === 5 && round === 4) return 'Final Rebuttal';
  return `Round ${round} Rebuttal`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatPositionLabel(position: DebatePosition): string {
  const found = POSITION_OPTIONS.find((item) => item.value === position);
  return found ? found.shortLabel : position;
}

export function normalizeDifficulty(value: string | undefined): DebateDifficulty {
  if (value === 'beginner' || value === 'intermediate' || value === 'advanced' || value === 'expert') {
    return value;
  }
  if (value === 'foundational') return 'beginner';
  if (value === 'championship') return 'expert';
  return 'intermediate';
}

export function normalizePersonality(value: string | undefined): DebatePersonality {
  if (PERSONALITY_OPTIONS.some((item) => item.value === value)) {
    return value as DebatePersonality;
  }
  return 'professor';
}

export function formatDifficultyLabel(difficulty: string): string {
  const normalized = normalizeDifficulty(difficulty);
  const found = DIFFICULTY_OPTIONS.find((item) => item.value === normalized);
  return found ? found.label : normalized;
}

export function formatPersonalityLabel(personality: string | undefined): string {
  const normalized = normalizePersonality(personality);
  const found = PERSONALITY_OPTIONS.find((item) => item.value === normalized);
  return found ? found.label : 'Professor';
}

export function getOppositePosition(position: ResolvedPosition): ResolvedPosition {
  return position === 'for' ? 'against' : 'for';
}

export function resolveDebateSides(position: DebatePosition): {
  userPosition: ResolvedPosition;
  aiPosition: ResolvedPosition;
} {
  if (position === 'for') {
    return { userPosition: 'for', aiPosition: 'against' };
  }
  if (position === 'against') {
    return { userPosition: 'against', aiPosition: 'for' };
  }
  const userPosition: ResolvedPosition = Math.random() < 0.5 ? 'for' : 'against';
  return { userPosition, aiPosition: getOppositePosition(userPosition) };
}
