import {
  ArgumentEntry,
  CategoryScores,
  DebateDifficulty,
  DifficultyAdjustmentRecord,
} from '../types/debate';
import { formatDifficultyLabel } from '../constants/debate';

export const DIFFICULTY_ORDER: readonly DebateDifficulty[] = [
  'beginner',
  'intermediate',
  'advanced',
  'expert',
] as const;

export const ADAPTIVE_SCORE_BANDS: Array<{
  difficulty: DebateDifficulty;
  label: string;
  range: string;
}> = [
  { difficulty: 'beginner', label: 'Beginner', range: '0–39' },
  { difficulty: 'intermediate', label: 'Intermediate', range: '40–59' },
  { difficulty: 'advanced', label: 'Advanced', range: '60–79' },
  { difficulty: 'expert', label: 'Expert', range: '80–100' },
];

export function mapScoreToDifficulty(score: number): DebateDifficulty {
  const clamped = Math.max(0, Math.min(100, score));
  if (clamped < 40) return 'beginner';
  if (clamped < 60) return 'intermediate';
  if (clamped < 80) return 'advanced';
  return 'expert';
}

export function getEvaluatedUserEntries(entries: ArgumentEntry[]): ArgumentEntry[] {
  return entries.filter(
    (entry) =>
      entry.role === 'user' &&
      typeof entry.evaluation?.overallScore === 'number'
  );
}

/**
 * Pure adaptive difficulty transition using the average of the latest two
 * genuinely evaluated substantive arguments. Changes by at most one level per round.
 * Never changes difficulty when adaptive mode is disabled.
 */
export function computeNextAdaptiveDifficulty(params: {
  enabled: boolean;
  currentDifficulty: DebateDifficulty;
  entries: ArgumentEntry[];
  nextRound: number;
}): {
  nextDifficulty: DebateDifficulty;
  adjustment: DifficultyAdjustmentRecord | null;
  evaluatedCount: number;
  recentAverage: number | null;
} {
  const evaluated = getEvaluatedUserEntries(params.entries);
  if (!params.enabled) {
    return {
      nextDifficulty: params.currentDifficulty,
      adjustment: null,
      evaluatedCount: evaluated.length,
      recentAverage: null,
    };
  }

  if (evaluated.length < 2) {
    return {
      nextDifficulty: params.currentDifficulty,
      adjustment: null,
      evaluatedCount: evaluated.length,
      recentAverage: evaluated.length === 1 ? evaluated[0].evaluation!.overallScore : null,
    };
  }

  const latestTwo = evaluated.slice(-2);
  const scores = latestTwo.map((entry) => entry.evaluation!.overallScore);
  const recentAverage = Math.round((scores[0] + scores[1]) / 2);
  const targetDifficulty = mapScoreToDifficulty(recentAverage);

  const currentIndex = DIFFICULTY_ORDER.indexOf(params.currentDifficulty);
  const targetIndex = DIFFICULTY_ORDER.indexOf(targetDifficulty);

  if (currentIndex === targetIndex) {
    return {
      nextDifficulty: params.currentDifficulty,
      adjustment: null,
      evaluatedCount: evaluated.length,
      recentAverage,
    };
  }

  const step = targetIndex > currentIndex ? 1 : -1;
  const nextDifficulty = DIFFICULTY_ORDER[currentIndex + step];
  const direction = step > 0 ? 'Raised' : 'Lowered';
  const clampedNote =
    Math.abs(targetIndex - currentIndex) > 1
      ? ` (capped to 1 level per round toward ${formatDifficultyLabel(targetDifficulty)})`
      : '';

  const reason = `${direction} from ${formatDifficultyLabel(params.currentDifficulty)} to ${formatDifficultyLabel(nextDifficulty)} based on your latest 2 evaluated scores (${scores[0]} & ${scores[1]}, avg ${recentAverage}/100)${clampedNote}.`;

  return {
    nextDifficulty,
    adjustment: {
      round: params.nextRound,
      from: params.currentDifficulty,
      to: nextDifficulty,
      recentAverage,
      evaluatedScores: scores,
      reason,
      adjustedAt: new Date().toISOString(),
    },
    evaluatedCount: evaluated.length,
    recentAverage,
  };
}

export interface SkillAverageSummary {
  key: keyof CategoryScores;
  label: string;
  average: number | null;
  max: number;
  pct: number;
  count: number;
}

export interface RoundScoreSummary {
  entryId: string;
  round: number;
  stage: string;
  score: number;
}

export interface DebateFinalSummaryMetrics {
  totalUserTurns: number;
  evaluatedCount: number;
  skippedCount: number;
  errorCount: number;
  pendingCount: number;
  averageScore: number | null;
  bestRound: RoundScoreSummary | null;
  weakestRound: RoundScoreSummary | null;
  totalFallacies: number;
  totalContradictions: number;
  performanceDelta: number | null;
  recurringFallacies: Array<{ name: string; count: number }>;
  skillAverages: SkillAverageSummary[];
  strongestSkill: SkillAverageSummary | null;
  weakestSkill: SkillAverageSummary | null;
}

const SKILL_META: Array<{ key: keyof CategoryScores; label: string; max: number }> = [
  { key: 'logicalReasoning', label: 'Logical Reasoning', max: 25 },
  { key: 'evidenceSupport', label: 'Evidence & Support', max: 20 },
  { key: 'relevance', label: 'Relevance', max: 20 },
  { key: 'clarityStructure', label: 'Clarity & Structure', max: 15 },
  { key: 'rebuttalEffectiveness', label: 'Rebuttal Effectiveness', max: 20 },
];

/**
 * Computes completely deterministic, truthful debate summary statistics strictly
 * from real saved evaluations. Unavailable evaluations remain distinct from zero scores.
 */
export function computeDebateFinalSummary(entries: ArgumentEntry[]): DebateFinalSummaryMetrics {
  const userEntries = entries.filter((e) => e.role === 'user');
  const evaluated = getEvaluatedUserEntries(entries);
  const skippedCount = userEntries.filter((e) => e.evaluationStatus === 'skipped').length;
  const errorCount = userEntries.filter((e) => e.evaluationStatus === 'error').length;
  const pendingCount = userEntries.filter((e) => e.evaluationStatus === 'pending').length;

  const averageScore =
    evaluated.length > 0
      ? Math.round(
          evaluated.reduce((sum, e) => sum + e.evaluation!.overallScore, 0) / evaluated.length
        )
      : null;

  let bestRound: RoundScoreSummary | null = null;
  let weakestRound: RoundScoreSummary | null = null;

  for (const entry of evaluated) {
    const score = entry.evaluation!.overallScore;
    const candidate: RoundScoreSummary = {
      entryId: entry.id,
      round: entry.round,
      stage: entry.stage,
      score,
    };
    if (!bestRound || score > bestRound.score) {
      bestRound = candidate;
    }
    if (!weakestRound || score < weakestRound.score) {
      weakestRound = candidate;
    }
  }

  const performanceDelta =
    evaluated.length >= 2
      ? evaluated[evaluated.length - 1].evaluation!.overallScore -
        evaluated[0].evaluation!.overallScore
      : null;

  const fallacyMap = new Map<string, number>();
  let totalFallacies = 0;
  let totalContradictions = 0;

  for (const entry of evaluated) {
    const ev = entry.evaluation!;
    totalFallacies += ev.fallacies.length;
    totalContradictions += ev.contradictions.length;
    for (const f of ev.fallacies) {
      fallacyMap.set(f.name, (fallacyMap.get(f.name) ?? 0) + 1);
    }
  }

  const recurringFallacies = Array.from(fallacyMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const skillAverages: SkillAverageSummary[] = SKILL_META.map((meta) => {
    const values = evaluated
      .map((e) => e.evaluation!.categoryScores[meta.key])
      .filter((v): v is number => typeof v === 'number');
    if (values.length === 0) {
      return {
        key: meta.key,
        label: meta.label,
        average: null,
        max: meta.max,
        pct: 0,
        count: 0,
      };
    }
    const rawAvg = values.reduce((sum, v) => sum + v, 0) / values.length;
    const pct = Math.max(0, Math.min(100, Math.round((rawAvg / meta.max) * 100)));
    return {
      key: meta.key,
      label: meta.label,
      average: Math.round(rawAvg * 10) / 10,
      max: meta.max,
      pct,
      count: values.length,
    };
  });

  const scoredSkills = skillAverages.filter((s) => s.average !== null);
  let strongestSkill: SkillAverageSummary | null = null;
  let weakestSkill: SkillAverageSummary | null = null;
  if (scoredSkills.length > 0) {
    strongestSkill = scoredSkills.reduce((best, item) => (item.pct > best.pct ? item : best));
    weakestSkill = scoredSkills.reduce((worst, item) => (item.pct < worst.pct ? item : worst));
  }

  return {
    totalUserTurns: userEntries.length,
    evaluatedCount: evaluated.length,
    skippedCount,
    errorCount,
    pendingCount,
    averageScore,
    bestRound,
    weakestRound,
    totalFallacies,
    totalContradictions,
    performanceDelta,
    recurringFallacies,
    skillAverages,
    strongestSkill,
    weakestSkill,
  };
}
