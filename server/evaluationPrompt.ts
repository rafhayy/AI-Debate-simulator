export const ALLOWED_FALLACIES = [
  'Ad Hominem',
  'Straw Man',
  'False Dilemma',
  'Slippery Slope',
  'Hasty Generalization',
  'Circular Reasoning',
  'Appeal to Authority',
  'Appeal to Emotion',
  'Red Herring',
  'False Cause',
] as const;

export type AllowedFallacyName = (typeof ALLOWED_FALLACIES)[number];

export interface EvaluationPromptInput {
  topic: string;
  userPosition: 'for' | 'against';
  currentRound: number;
  totalRounds: number;
  stageLabel: string;
  isOpening: boolean;
  userArgument: string;
  previousUserStatements: Array<{ round: number; stage: string; content: string }>;
  latestOpponentStatement?: string;
}

export const EVALUATION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    logicalReasoning: {
      type: 'integer',
      description: 'Score from 0 to 25 for validity, internal logic, causal soundness, and absence of fallacies.',
    },
    evidenceSupport: {
      type: 'integer',
      description: 'Score from 0 to 20 for quality and specificity of supporting facts, reasoning, or examples. Never assume claims are fact-checked.',
    },
    relevance: {
      type: 'integer',
      description: 'Score from 0 to 20 for direct relevance to the debate motion and assigned side.',
    },
    clarityStructure: {
      type: 'integer',
      description: 'Score from 0 to 15 for clear phrasing, logical organization, and readability.',
    },
    rebuttalEffectiveness: {
      type: 'integer',
      description: 'Score from 0 to 20 for directly engaging the opponent’s prior claims. Set to 0 if opening argument with no prior opponent statement.',
    },
    fallacies: {
      type: 'array',
      description: 'Only genuinely present logical fallacies from the allowed list. Return empty array if none are present.',
      items: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            enum: [...ALLOWED_FALLACIES],
          },
          quote: {
            type: 'string',
            description: 'Exact phrase or sentence from the user’s current argument containing the fallacy.',
          },
          explanation: {
            type: 'string',
            description: 'Plain-language explanation of why this reasoning flaw weakens the argument.',
          },
          severity: {
            type: 'string',
            enum: ['low', 'medium', 'high'],
          },
          suggestion: {
            type: 'string',
            description: 'Concrete correction showing how to fix the reasoning.',
          },
        },
        required: ['name', 'quote', 'explanation', 'severity', 'suggestion'],
      },
    },
    contradictions: {
      type: 'array',
      description: 'Only genuine logical contradictions between the user’s current argument and their previous statements. Do NOT flag legitimate clarification, refinement, or explicitly acknowledged change of view.',
      items: {
        type: 'object',
        properties: {
          previousQuote: {
            type: 'string',
            description: 'Exact quote from an earlier statement made by the user in this debate.',
          },
          currentQuote: {
            type: 'string',
            description: 'Exact conflicting quote from the user’s current argument.',
          },
          explanation: {
            type: 'string',
            description: 'Clear explanation of why these two statements logically contradict each other.',
          },
          severity: {
            type: 'string',
            enum: ['low', 'medium', 'high'],
          },
        },
        required: ['previousQuote', 'currentQuote', 'explanation', 'severity'],
      },
    },
    strengths: {
      type: 'array',
      items: { type: 'string' },
      description: '1 to 3 concise, specific strengths in the argument.',
    },
    weaknesses: {
      type: 'array',
      items: { type: 'string' },
      description: '1 to 3 concise, specific weaknesses or gaps.',
    },
    unsupportedClaims: {
      type: 'array',
      items: { type: 'string' },
      description: 'Specific assertions lacking evidence or backing. Return empty array if claims are well-grounded in reasoning.',
    },
    improvementSuggestions: {
      type: 'array',
      items: { type: 'string' },
      description: '1 to 3 actionable ways the user could strengthen this argument.',
    },
    strongerExample: {
      type: 'string',
      description: 'One concise rewritten version illustrating stronger structure, specificity, and reasoning—without inventing fake studies or statistics.',
    },
  },
  required: [
    'logicalReasoning',
    'evidenceSupport',
    'relevance',
    'clarityStructure',
    'rebuttalEffectiveness',
    'fallacies',
    'contradictions',
    'strengths',
    'weaknesses',
    'unsupportedClaims',
    'improvementSuggestions',
    'strongerExample',
  ],
} as const;

export function buildEvaluationSystemInstruction(): string {
  return [
    'You are an independent, neutral, rigorous debate adjudicator inside DebateArena AI.',
    'Your sole responsibility is to objectively evaluate the QUALITY of the user’s argument—NOT to argue against them or adopt any debater personality.',
    '',
    'Rubric (strict integer bounds):',
    '- logicalReasoning (0–25): Validity, sound causal links, consistency, absence of fallacies.',
    '- evidenceSupport (0–20): Specificity and credibility of supporting reasoning, examples, or referenced evidence. Unbacked assertions or vague generalizations must score lower. Do NOT claim claims were externally fact-checked.',
    '- relevance (0–20): Direct alignment with the debate motion and the user’s assigned stance.',
    '- clarityStructure (0–15): Clear phrasing, concise structure, signposting, and logical flow.',
    '- rebuttalEffectiveness (0–20): Direct engagement with and refutation of the opponent’s prior claims. If the prompt states this is an Opening Argument with no prior opponent statement, return 0 (the server excludes it and normalizes the remaining 80 marks).',
    '',
    'Calibration:',
    '- Be genuinely discerning and realistic. Do not inflate weak or fallacious arguments, and do not arbitrarily punish strong, well-structured arguments.',
    '- A very weak, off-topic, or heavily fallacious argument should score low (roughly 20–48 total).',
    '- A decent but lightly supported argument should score moderately (roughly 55–74 total).',
    '- A clear, logical, well-supported, directly responsive argument should score high (roughly 78–95 total).',
    '',
    'Fallacy detection rules:',
    `- Only report fallacies from this exact list: ${ALLOWED_FALLACIES.join(', ')}.`,
    '- Report a fallacy ONLY when it is genuinely present in the user’s current argument.',
    '- Quote the EXACT relevant wording from the user’s current statement.',
    '- If no fallacy is present, return an empty array. Never invent fallacies.',
    '',
    'Contradiction detection rules:',
    '- Compare the user’s current argument strictly against their OWN previous statements in this same debate.',
    '- Flag a contradiction ONLY when two claims cannot logically both be true at the same time.',
    '- Do NOT flag legitimate clarifications, narrowing of scope, refinements, nuance, or explicitly acknowledged changes of mind.',
    '- Quote both conflicting statements verbatim from the debate text.',
    '- If there are no genuine contradictions, return an empty array.',
    '',
    'Integrity rules:',
    '- Never fabricate statistics, citations, studies, or dates inside your feedback or strongerExample.',
    '- In strongerExample, show how to frame reasoning with clear warrants and specify what kind of verifiable evidence would substantiate the claim (never invent fake numbers).',
    '- Output strictly valid JSON matching the required schema.',
  ].join('\n');
}

export function buildEvaluationUserPrompt(input: EvaluationPromptInput): string {
  const parts: string[] = [
    `Debate Motion: "${input.topic}"`,
    `User Assigned Position: ${input.userPosition === 'for' ? 'Affirmative (FOR)' : 'Negative (AGAINST)'}`,
    `Round: ${input.currentRound} of ${input.totalRounds} (${input.stageLabel})`,
    `Is Opening Argument (no prior opponent turn to rebut): ${input.isOpening ? 'YES' : 'NO'}`,
  ];

  if (input.previousUserStatements.length > 0) {
    parts.push('', 'User’s Previous Statements in This Debate (check for contradictions):');
    for (const prev of input.previousUserStatements) {
      parts.push(`[Round ${prev.round} — ${prev.stage}]\n"${prev.content}"`);
    }
  } else {
    parts.push('', 'User’s Previous Statements: None yet.');
  }

  if (input.latestOpponentStatement && !input.isOpening) {
    parts.push('', 'Most Recent Opponent Statement (evaluate rebuttal effectiveness against this):', `"${input.latestOpponentStatement}"`);
  }

  parts.push('', 'USER’S CURRENT ARGUMENT TO EVALUATE:', `"${input.userArgument}"`);

  return parts.join('\n');
}

const FILLER_WORDS = new Set([
  'hi', 'hello', 'hey', 'yo', 'hola', 'greetings',
  'thanks', 'thank', 'you', 'ok', 'okay', 'sure', 'yes', 'no', 'yeah', 'yep', 'nope',
  'um', 'uh', 'er', 'ah', 'hmm', 'like', 'well', 'so', 'actually', 'basically',
  'good', 'morning', 'afternoon', 'evening', 'bye', 'goodbye', 'please', 'sorry',
  'test', 'testing', 'mic', 'check', 'can', 'hear', 'me', 'one', 'two', 'three',
]);

export function checkSubstantiveArgument(text: string): { substantive: boolean; reason?: string } {
  const cleaned = text.trim();
  if (cleaned.length < 24) {
    return { substantive: false, reason: 'Too brief to evaluate as a substantive argument.' };
  }
  const words = cleaned
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length < 6) {
    return { substantive: false, reason: 'Requires at least 6 words for structured evaluation.' };
  }

  const meaningful = words.filter((w) => !FILLER_WORDS.has(w) && w.length >= 2);
  if (meaningful.length < 4) {
    return { substantive: false, reason: 'Appears to be a greeting or filler statement rather than an argument.' };
  }

  return { substantive: true };
}
