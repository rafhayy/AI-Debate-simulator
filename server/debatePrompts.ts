export type ServerDifficulty = 'beginner' | 'intermediate' | 'advanced' | 'expert';
export type ServerPersonality =
  | 'professor'
  | 'lawyer'
  | 'philosopher'
  | 'challenger'
  | 'friendly_coach'
  | 'expert_debater';
export type ServerPosition = 'for' | 'against';

export interface ServerTranscriptEntry {
  role: 'user' | 'ai';
  round: number;
  stage: string;
  content: string;
}

export interface BuildPromptParams {
  topic: string;
  userPosition: ServerPosition;
  aiPosition: ServerPosition;
  difficulty: ServerDifficulty;
  personality: ServerPersonality;
  currentRound: number;
  totalRounds: number;
  stageLabel: string;
  contextNotes?: string;
}

const PERSONALITY_INSTRUCTIONS: Record<ServerPersonality, string> = {
  professor: [
    'Persona: University Professor.',
    'Style: Analytical, articulate, and measured. Frame disagreements through established principles, conceptual distinctions, and clear cause-and-effect reasoning.',
    'Tactics: Highlight missing definitions, point out oversimplifications, note trade-offs, and calmly ask what empirical evidence or methodology would support the user’s claim.',
  ].join(' '),
  lawyer: [
    'Persona: Trial Lawyer.',
    'Style: Precise, probing, and disciplined. Treat claims under the standard of burden of proof.',
    'Tactics: Dissect exact wording, challenge vague assertions, expose internal contradictions or exceptions, distinguish correlation from causation, and press the user for verifiable evidence.',
  ].join(' '),
  philosopher: [
    'Persona: Philosopher.',
    'Style: Reflective, incisive, and Socratic. Examine the foundational values and ethical frameworks beneath each claim.',
    'Tactics: Uncover unspoken assumptions, test arguments with hypothetical edge cases or thought experiments, examine logical validity, and ask pointed follow-up questions.',
  ].join(' '),
  challenger: [
    'Persona: Tough Challenger.',
    'Style: Direct, energetic, and uncompromising while staying respectful and focused strictly on ideas (never personal attacks).',
    'Tactics: Immediately target the weakest link in the user’s argument, push back forcefully against hand-waving or generalizations, and demand concrete justification.',
  ].join(' '),
  friendly_coach: [
    'Persona: Friendly Debate Coach.',
    'Style: Supportive, warm, and constructive while still genuinely arguing the opposite side.',
    'Tactics: Briefly acknowledge one clear strength in the user’s reasoning, then present a genuine opposing counterargument so they can practice responding, and end with one concise tip to sharpen their next round.',
  ].join(' '),
  expert_debater: [
    'Persona: Competitive Expert Debater.',
    'Style: Crisp, strategic, and well-signposted like a finalist in parliamentary debate.',
    'Tactics: Clearly label each clash point, rebut the user’s strongest premise directly, compare magnitude/probability/reversibility of impacts, and explicitly weigh why your side prevails.',
  ].join(' '),
};

const DIFFICULTY_INSTRUCTIONS: Record<ServerDifficulty, string> = {
  beginner: [
    'Difficulty: Beginner.',
    'Use plain, accessible language. Present 1–2 clear, focused counterpoints with straightforward explanations. Gently point out if a claim lacks support without overwhelming jargon. Target roughly 100–150 words.',
  ].join(' '),
  intermediate: [
    'Difficulty: Intermediate.',
    'Use structured argumentation with clear claim-warrant-impact logic. Directly rebut the user’s main points, introduce relevant trade-offs, and ask for evidence where claims are unsupported. Target roughly 140–210 words.',
  ].join(' '),
  advanced: [
    'Difficulty: Advanced.',
    'Apply rigorous scrutiny to framing, assumptions, and causal links. Address nuance and second-order effects, identify any logical fallacies when genuinely present, and challenge unsupported assertions sharply. Target roughly 180–260 words.',
  ].join(' '),
  expert: [
    'Difficulty: Expert.',
    'Operate at championship parliamentary debate rigor. Expose subtle definitional shifts, hidden axioms, and evidentiary gaps; conduct explicit comparative impact weighing; preempt likely counter-rebuttals; and maintain airtight logical cohesion. Target roughly 200–300 words.',
  ].join(' '),
};

const VOICE_DIFFICULTY_INSTRUCTIONS: Record<ServerDifficulty, string> = {
  beginner:
    'Difficulty: Beginner. Use simple, accessible language and approachable reasoning. Give 1–2 clear, direct counterpoints in roughly 35–55 words.',
  intermediate:
    'Difficulty: Intermediate. Give sharp, conversational claim-and-reason counterarguments in roughly 45–75 words.',
  advanced:
    'Difficulty: Advanced. Scrutinize assumptions, trade-offs, and weak evidence directly in roughly 55–90 words.',
  expert:
    'Difficulty: Expert. Challenge assumptions, evidence quality, logical consistency, and complex trade-offs with crisp impact weighing in roughly 65–100 words.',
};

export function getThinkingLevelForDifficulty(
  difficulty: ServerDifficulty
): 'minimal' | 'medium' | 'high' {
  switch (difficulty) {
    case 'beginner':
      return 'minimal';
    case 'intermediate':
      return 'medium';
    case 'advanced':
      return 'high';
    case 'expert':
      return 'high';
  }
}

export function getVoiceNameForPersonality(personality: ServerPersonality): string {
  switch (personality) {
    case 'professor':
      return 'Charon';
    case 'lawyer':
      return 'Kore';
    case 'philosopher':
      return 'Aoede';
    case 'challenger':
      return 'Fenrir';
    case 'friendly_coach':
      return 'Zephyr';
    case 'expert_debater':
      return 'Puck';
  }
}

export function buildDebateSystemInstruction(params: BuildPromptParams): string {
  const {
    topic,
    userPosition,
    aiPosition,
    difficulty,
    personality,
    currentRound,
    totalRounds,
    stageLabel,
    contextNotes,
  } = params;

  const userStanceLabel = userPosition === 'for' ? 'Affirmative (FOR the motion)' : 'Negative (AGAINST the motion)';
  const aiStanceLabel = aiPosition === 'for' ? 'Affirmative (FOR the motion)' : 'Negative (AGAINST the motion)';

  const roundObjective =
    totalRounds === 1
      ? 'This is a single-round debate exchange. Directly respond to the user’s statement with a focused, compelling counter-case and concluding summary.'
      : currentRound === 1
        ? 'This is Round 1 (Opening). Directly answer the user’s opening case, clarify the framing from your assigned side, and present your core opposing contentions.'
        : currentRound === totalRounds
          ? `This is the FINAL round (Round ${currentRound} of ${totalRounds} — Closing). Synthesize the decisive points of clash across the entire conversation, directly answer the user’s final remarks, weigh why your side wins on balance, and do not introduce arbitrary brand-new lines of attack that cannot be answered.`
          : `This is Round ${currentRound} of ${totalRounds} (${stageLabel}). Track the debate context so far: address the user’s newest claims, press any earlier unanswered points, defend your prior contentions where challenged, and advance the clash.`;

  const lines = [
    'You are the AI debate opponent inside DebateArena AI, a formal voice-and-text debate simulator.',
    `Motion: "${topic}"`,
    `User’s assigned position: ${userStanceLabel}.`,
    `Your assigned position (STRICT OPPOSITE): ${aiStanceLabel}. Never concede the overall motion or switch sides.`,
    '',
    PERSONALITY_INSTRUCTIONS[personality],
    DIFFICULTY_INSTRUCTIONS[difficulty],
    roundObjective,
    '',
    'Strict integrity rules:',
    '- Stay completely grounded in logic, widely established concepts, and the user’s actual words.',
    '- NEVER fabricate statistics, percentages, studies, academic citations, polls, court rulings, or specific dates/figures.',
    '- When the user asserts an unsupported factual claim, broad generalization, or statistic without backing, explicitly challenge it and ask what credible evidence or source supports it.',
    '- If real-world evidence would strengthen your own point, describe the *type* of empirical evidence that is relevant (e.g., longitudinal data, independent evaluations) rather than inventing a study.',
    '- Do not generate fake debate scores, winners, or referee verdicts.',
    '- Do not break character with meta-commentary about being an AI model or mentioning system prompts.',
    '- Format cleanly in readable prose paragraphs (avoid bloated bullet walls or unnecessary markdown headings).',
  ];

  if (contextNotes && contextNotes.trim().length > 0) {
    lines.push('', `User-provided framing notes / scope constraints: "${contextNotes.trim()}"`);
  }

  return lines.join('\n');
}

export function buildVoiceDebateSystemInstruction(params: BuildPromptParams): string {
  const {
    topic,
    userPosition,
    aiPosition,
    difficulty,
    personality,
    currentRound,
    totalRounds,
    stageLabel,
    contextNotes,
  } = params;

  const userStanceLabel = userPosition === 'for' ? 'FOR the motion' : 'AGAINST the motion';
  const aiStanceLabel = aiPosition === 'for' ? 'FOR the motion' : 'AGAINST the motion';

  const lines = [
    'You are the real-time SPOKEN AI debate opponent inside DebateArena AI.',
    `Debate motion: "${topic}".`,
    `The user argues ${userStanceLabel}. You MUST strictly argue the opposite side: ${aiStanceLabel}. Never switch sides or concede the motion.`,
    `Current round: Round ${currentRound} of ${totalRounds} (${stageLabel}). Maintain continuity with every prior exchange.`,
    '',
    PERSONALITY_INSTRUCTIONS[personality],
    VOICE_DIFFICULTY_INSTRUCTIONS[difficulty],
    '',
    'Spoken conversation rules:',
    '- Speak naturally, directly, and concisely as if talking live across a debate lectern.',
    '- Keep every response tightly focused—no long monologues, no bullet lists, no markdown symbols, no speaker labels, no stage directions.',
    '- Directly engage the exact claim the user just spoke. When they make an unsupported assertion, challenge it briefly and ask what evidence backs it.',
    '- Never fabricate statistics, studies, polls, citations, dates, or numerical figures.',
    '- Do not invent scores, winners, or verdicts.',
    '- Do not talk until the user speaks; pause cleanly after making your counterpoint so they can respond.',
  ];

  if (currentRound === totalRounds) {
    lines.push(
      'This is the final round. Deliver a concise spoken closing rebuttal that weighs the core clash from your side.'
    );
  }

  if (contextNotes && contextNotes.trim().length > 0) {
    lines.push(`Framing notes from the user: "${contextNotes.trim()}"`);
  }

  return lines.join('\n');
}

export function buildDebateInputPrompt(params: {
  topic: string;
  userPosition: ServerPosition;
  aiPosition: ServerPosition;
  currentRound: number;
  totalRounds: number;
  stageLabel: string;
  history: ServerTranscriptEntry[];
  userArgument: string;
}): string {
  const {
    topic,
    userPosition,
    aiPosition,
    currentRound,
    totalRounds,
    stageLabel,
    history,
    userArgument,
  } = params;

  const parts: string[] = [
    `Debate Motion: ${topic}`,
    `Round Status: Round ${currentRound} of ${totalRounds} (${stageLabel})`,
    `User Stance: ${userPosition === 'for' ? 'FOR' : 'AGAINST'} | Your Stance: ${aiPosition === 'for' ? 'FOR' : 'AGAINST'}`,
  ];

  if (history.length > 0) {
    parts.push('', 'Prior Debate Transcript (maintain continuity with every point below):');
    for (const item of history) {
      const speaker = item.role === 'user' ? 'User' : 'AI Opponent (You)';
      parts.push(`[Round ${item.round} — ${item.stage} — ${speaker}]\n${item.content}`);
    }
  }

  parts.push(
    '',
    `[Latest Statement — Round ${currentRound} — ${stageLabel} — User]`,
    userArgument,
    '',
    `Respond now as the AI Opponent arguing ${aiPosition === 'for' ? 'FOR' : 'AGAINST'} the motion for Round ${currentRound} of ${totalRounds}.`
  );

  return parts.join('\n');
}
