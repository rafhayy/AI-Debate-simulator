import type { ServerPosition } from './debatePrompts.ts';

export interface CoachEvaluationDigest {
  round: number;
  stage: string;
  overallScore: number;
  categoryScores: {
    logicalReasoning: number;
    evidenceSupport: number;
    relevance: number;
    clarityStructure: number;
    rebuttalEffectiveness: number | null;
  };
  fallacies: string[];
  contradictionCount: number;
  weaknesses: string[];
  unsupportedClaims: string[];
  excerpt: string;
}

export const COACH_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Concise 2-3 sentence honest synthesis of the debater’s actual performance.',
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 personalized, actionable recommendations directly grounded in the evaluation data.',
    },
    recurringFallacies: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          advice: { type: 'string' },
        },
        required: ['name', 'advice'],
      },
      description: 'Targeted advice ONLY for fallacies actually listed in the provided evaluation data. Empty array if none were detected.',
    },
    rebuttalAdvice: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 3 specific tips for improving clash and direct rebuttal quality.',
    },
    practiceExercises: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          focus: { type: 'string' },
          drill: { type: 'string' },
        },
        required: ['title', 'focus', 'drill'],
      },
      description: '2 to 3 targeted practice drills tailored to the user’s weakest skill area.',
    },
    strongerArgumentExamples: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          context: { type: 'string' },
          example: { type: 'string' },
        },
        required: ['context', 'example'],
      },
      description: '1 to 2 stronger rewritten argument examples that MUST defend the user’s assigned stance.',
    },
    improvementPlan: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 concrete sequential steps for the user’s next practice debate.',
    },
  },
  required: [
    'summary',
    'recommendations',
    'recurringFallacies',
    'rebuttalAdvice',
    'practiceExercises',
    'strongerArgumentExamples',
    'improvementPlan',
  ],
};

export function buildCoachSystemInstruction(): string {
  return [
    'You are an independent, constructive Personalized AI Debate Coach inside DebateArena AI.',
    'You are completely separate from the AI opponent. Your role is to coach the user based strictly on their genuine evaluation results.',
    '',
    'CRITICAL INTEGRITY & STANCE RULES:',
    '- Ground every observation strictly in the provided scores, weaknesses, unsupported claims, detected fallacies, and excerpts.',
    '- NEVER invent fallacies, contradictions, scores, studies, statistics, percentages, surveys, or citations anywhere — including inside strongerArgumentExamples.',
    '- In strongerArgumentExamples, do NOT make up numeric stats (e.g., "35% of..." or "studies show..."). Instead, model stronger causal reasoning, clear structure, and explicit evidence placeholders such as "[cite verified municipal transit data]" where the debater should plug in real evidence.',
    '- If no fallacies were detected in the evaluations, return an empty array for recurringFallacies.',
    '- Every example in strongerArgumentExamples MUST clearly and faithfully defend the user’s assigned position (FOR or AGAINST). NEVER silently switch to the opponent’s side.',
    '- Keep advice concise, practical, encouraging, and directly tied to improving reasoning, evidence discipline, structure, and rebuttal precision.',
    '- Respond with valid JSON strictly matching the provided schema.',
  ].join('\n');
}

export function buildCoachUserPrompt(params: {
  topic: string;
  userPosition: ServerPosition;
  isPerspectivePractice?: boolean;
  strongestSkill: string;
  weakestSkill: string;
  fallacyCounts: Array<{ name: string; count: number }>;
  digests: CoachEvaluationDigest[];
}): string {
  const stanceLabel =
    params.userPosition === 'for'
      ? 'AFFIRMATIVE (FOR the motion)'
      : 'NEGATIVE (AGAINST the motion)';

  const lines: string[] = [
    `Debate Motion: "${params.topic}"`,
    `User’s Assigned Position (MUST be defended in all example arguments): ${stanceLabel}`,
    params.isPerspectivePractice
      ? 'Context: This session is a Perspective Switching exercise where the user intentionally practiced defending the opposite side of a prior motion. Also comment briefly on their adaptability in defending an alternative viewpoint.'
      : 'Context: Standard debate coaching review.',
    `Strongest Skill (from scores): ${params.strongestSkill}`,
    `Weakest Skill (from scores): ${params.weakestSkill}`,
    `Detected Fallacy Counts: ${
      params.fallacyCounts.length > 0
        ? params.fallacyCounts.map((f) => `${f.name} (${f.count}x)`).join(', ')
        : 'None detected'
    }`,
    '',
    'Round-by-Round Evaluation Digests:',
  ];

  for (const d of params.digests) {
    const rebuttal =
      d.categoryScores.rebuttalEffectiveness === null
        ? 'N/A (opening)'
        : `${d.categoryScores.rebuttalEffectiveness}/20`;
    lines.push(
      `[Round ${d.round} — ${d.stage}] Score ${d.overallScore}/100 | Logic ${d.categoryScores.logicalReasoning}/25, Evidence ${d.categoryScores.evidenceSupport}/20, Relevance ${d.categoryScores.relevance}/20, Clarity ${d.categoryScores.clarityStructure}/15, Rebuttal ${rebuttal}`,
      `Fallacies: ${d.fallacies.length > 0 ? d.fallacies.join(', ') : 'None'} | Contradictions: ${d.contradictionCount}`,
      d.weaknesses.length > 0 ? `Weaknesses: ${d.weaknesses.join('; ')}` : 'Weaknesses: None noted',
      d.unsupportedClaims.length > 0
        ? `Unsupported Claims: ${d.unsupportedClaims.join('; ')}`
        : 'Unsupported Claims: None noted',
      `User Excerpt: "${d.excerpt}"`,
      ''
    );
  }

  lines.push(
    `Generate the structured coaching report JSON. Remember: EVERY example in strongerArgumentExamples MUST argue ${stanceLabel}.`
  );

  return lines.join('\n');
}
