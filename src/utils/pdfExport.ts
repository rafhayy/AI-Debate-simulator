import {
  formatDifficultyLabel,
  formatDuration,
  formatPersonalityLabel,
  formatPositionLabel,
} from '../constants/debate';
import {
  DebateDifficulty,
  DebatePersonality,
  SavedDebateSession,
} from '../types/debate';
import { computeDebateFinalSummary } from './adaptiveDifficulty';

function cleanPdfText(input: string | undefined | null): string {
  if (!input) return '';
  return String(input)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, '|')
    .replace(/\u2192/g, '->')
    .replace(/\u00D7/g, 'x')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u00FF]/g, '');
}

function safeFileSlug(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'debate';
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

type PdfDoc = InstanceType<typeof import('jspdf').jsPDF>;

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 16;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_Y = PAGE_H - 10;

function addHeaderBanner(doc: PdfDoc, title: string, subtitle: string): number {
  doc.setFillColor(18, 18, 34); // Deep obsidian indigo
  doc.rect(0, 0, PAGE_W, 30, 'F');

  doc.setFillColor(79, 70, 229); // Indigo accent strip
  doc.rect(0, 30, PAGE_W, 1.4, 'F');

  doc.setTextColor(199, 210, 254);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('DEBATEARENA AI', MARGIN, 10);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(cleanPdfText(title), MARGIN, 19);

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(cleanPdfText(subtitle), MARGIN, 25.5);

  return 39;
}

function addFooters(doc: PdfDoc, note: string) {
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, PAGE_H - 15, PAGE_W - MARGIN, PAGE_H - 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(cleanPdfText(note), MARGIN, FOOTER_Y);
    doc.text(`Page ${i} of ${pageCount}`, PAGE_W - MARGIN, FOOTER_Y, { align: 'right' });
  }
}

function ensureSpace(doc: PdfDoc, y: number, needed: number): number {
  if (y + needed > PAGE_H - 22) {
    doc.addPage();
    return MARGIN + 4;
  }
  return y;
}

function addSectionHeading(doc: PdfDoc, y: number, label: string): number {
  y = ensureSpace(doc, y, 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(49, 46, 129);
  doc.text(cleanPdfText(label), MARGIN, y);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(MARGIN, y + 2.2, PAGE_W - MARGIN, y + 2.2);
  return y + 7.5;
}

function addWrappedText(
  doc: PdfDoc,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  lineHeight: number,
  color: [number, number, number] = [51, 65, 85],
  style: 'normal' | 'bold' | 'italic' = 'normal'
): number {
  doc.setFont('helvetica', style);
  doc.setFontSize(fontSize);
  doc.setTextColor(color[0], color[1], color[2]);
  const lines = doc.splitTextToSize(cleanPdfText(text), maxWidth) as string[];
  for (const line of lines) {
    y = ensureSpace(doc, y, lineHeight + 2);
    doc.text(line, x, y);
    y += lineHeight;
  }
  return y;
}

function addKpiRow(
  doc: PdfDoc,
  y: number,
  items: Array<{ label: string; value: string; hint?: string }>
): number {
  const count = items.length;
  const gap = 3;
  const cardW = (CONTENT_W - gap * (count - 1)) / count;
  const cardH = 19;
  y = ensureSpace(doc, y, cardH + 4);

  items.forEach((item, idx) => {
    const x = MARGIN + idx * (cardW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, cardW, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(cleanPdfText(item.label.toUpperCase()), x + 3, y + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(cleanPdfText(item.value), x + 3, y + 12.2);

    if (item.hint) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(100, 116, 139);
      doc.text(cleanPdfText(item.hint), x + 3, y + 16.4);
    }
  });

  return y + cardH + 7;
}

function drawBarRow(
  doc: PdfDoc,
  y: number,
  label: string,
  valueLabel: string,
  pct: number | null
): number {
  y = ensureSpace(doc, y, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(cleanPdfText(label), MARGIN, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text(cleanPdfText(valueLabel), PAGE_W - MARGIN, y, { align: 'right' });

  const barY = y + 2;
  doc.setFillColor(226, 232, 240);
  doc.roundedRect(MARGIN, barY, CONTENT_W, 2.8, 1.2, 1.2, 'F');
  if (pct !== null && pct > 0) {
    const clamped = Math.max(2, Math.min(100, pct));
    if (clamped >= 80) doc.setFillColor(16, 185, 129);
    else if (clamped >= 60) doc.setFillColor(79, 70, 229);
    else if (clamped >= 40) doc.setFillColor(245, 158, 11);
    else doc.setFillColor(225, 29, 72);
    doc.roundedRect(MARGIN, barY, (CONTENT_W * clamped) / 100, 2.8, 1.2, 1.2, 'F');
  }
  return y + 8.5;
}

export async function exportDebateReportPdf(session: SavedDebateSession): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const summary = computeDebateFinalSummary(session.entries);
  const generatedLabel = new Date().toLocaleString();
  const userPos = session.resolvedUserPosition ?? session.config.position;
  const aiPos = session.resolvedAiPosition;
  const activeDiff = session.currentDifficulty ?? session.config.difficulty;

  let y = addHeaderBanner(
    doc,
    'Debate Performance Report',
    `Generated ${generatedLabel} | ${session.config.mode.toUpperCase()} Mode | ${session.status === 'completed' ? 'Completed' : 'In Progress'}`
  );

  // Motion & metadata block
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  const motionLines = doc.splitTextToSize(
    cleanPdfText(session.config.topic || 'Untitled Debate Motion'),
    CONTENT_W - 8
  ) as string[];
  const boxH = 14 + motionLines.length * 5.2 + (session.perspectiveComparisonNote ? 8 : 0);
  doc.roundedRect(MARGIN, y, CONTENT_W, boxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(79, 70, 229);
  doc.text('DEBATE MOTION', MARGIN + 4, y + 5.5);

  let innerY = y + 11;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  for (const line of motionLines) {
    doc.text(line, MARGIN + 4, innerY);
    innerY += 5.2;
  }

  const metaParts = [
    `You: ${formatPositionLabel(userPos)}`,
    aiPos ? `AI (${formatPersonalityLabel(session.config.personality)}): ${formatPositionLabel(aiPos)}` : `Opponent: ${formatPersonalityLabel(session.config.personality)}`,
    `Difficulty: ${formatDifficultyLabel(activeDiff)}${session.adaptiveDifficulty || session.config.adaptiveDifficulty ? ' (Adaptive)' : ''}`,
    `Rounds: ${session.roundsReached}/${session.config.rounds}`,
    `Duration: ${formatDuration(session.durationSeconds)}`,
  ];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(cleanPdfText(metaParts.join('  |  ')), MARGIN + 4, innerY + 1);
  innerY += 5.5;

  if (session.perspectiveComparisonNote) {
    doc.setTextColor(67, 56, 202);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.6);
    doc.text(cleanPdfText(session.perspectiveComparisonNote), MARGIN + 4, innerY + 1);
  }
  y += boxH + 7;

  // Executive KPIs
  const unavailableCount = summary.skippedCount + summary.errorCount;
  y = addKpiRow(doc, y, [
    {
      label: 'Avg Score',
      value: summary.averageScore !== null ? `${summary.averageScore}/100` : 'N/A',
      hint: `${summary.evaluatedCount} evaluated`,
    },
    {
      label: 'Best Round',
      value: summary.bestRound ? `${summary.bestRound.score}/100` : 'N/A',
      hint: summary.bestRound ? `Round ${summary.bestRound.round}` : 'No scores yet',
    },
    {
      label: 'Weakest Round',
      value: summary.weakestRound ? `${summary.weakestRound.score}/100` : 'N/A',
      hint: summary.weakestRound ? `Round ${summary.weakestRound.round}` : 'No scores yet',
    },
    {
      label: 'Fallacies / Contr.',
      value: `${summary.totalFallacies} / ${summary.totalContradictions}`,
      hint: unavailableCount > 0 ? `${unavailableCount} unavailable` : 'All tracked',
    },
  ]);

  if (summary.performanceDelta !== null) {
    const sign = summary.performanceDelta > 0 ? '+' : '';
    y = addWrappedText(
      doc,
      `Round-over-round progression (first vs latest evaluated argument): ${sign}${summary.performanceDelta} points.`,
      MARGIN,
      y,
      CONTENT_W,
      8.5,
      4.5,
      [51, 65, 85],
      'italic'
    );
    y += 3;
  }

  // Skill Breakdown
  y = addSectionHeading(doc, y, 'Evaluation Rubric Breakdown');
  for (const skill of summary.skillAverages) {
    y = drawBarRow(
      doc,
      y,
      skill.label,
      skill.average !== null ? `${skill.average} / ${skill.max} (${skill.pct}%)` : 'Unavailable',
      skill.average !== null ? skill.pct : null
    );
  }
  y += 2;

  // Adaptive Difficulty History
  if (session.difficultyHistory && session.difficultyHistory.length > 0) {
    y = addSectionHeading(doc, y, 'Adaptive Difficulty Adjustments');
    for (const adj of session.difficultyHistory) {
      y = addWrappedText(
        doc,
        `Round ${adj.round}: ${formatDifficultyLabel(adj.from)} -> ${formatDifficultyLabel(adj.to)} (avg ${adj.recentAverage}/100) - ${adj.reason}`,
        MARGIN,
        y,
        CONTENT_W,
        8.2,
        4.3,
        [51, 65, 85]
      );
      y += 1.5;
    }
    y += 3;
  }

  // Personalized Coaching Report
  if (session.coachingReport) {
    const coach = session.coachingReport;
    y = addSectionHeading(doc, y, 'Personalized AI Debate Coach');
    y = addWrappedText(doc, coach.summary, MARGIN, y, CONTENT_W, 8.6, 4.5, [30, 41, 59]);
    y += 2;

    y = addWrappedText(
      doc,
      `Strongest Skill: ${coach.strongestSkill}  |  Weakest Skill: ${coach.weakestSkill}  |  Defended Stance: ${formatPositionLabel(coach.userPosition)}`,
      MARGIN,
      y,
      CONTENT_W,
      8,
      4.2,
      [67, 56, 202],
      'bold'
    );
    y += 2;

    if (coach.recommendations.length > 0) {
      y = addWrappedText(doc, 'Recommendations:', MARGIN, y, CONTENT_W, 8.5, 4.4, [15, 23, 42], 'bold');
      for (const rec of coach.recommendations) {
        y = addWrappedText(doc, `- ${rec}`, MARGIN + 3, y, CONTENT_W - 3, 8.2, 4.2);
      }
      y += 2;
    }

    if (coach.recurringFallacies.length > 0) {
      y = addWrappedText(doc, 'Recurring Logical Fallacies:', MARGIN, y, CONTENT_W, 8.5, 4.4, [15, 23, 42], 'bold');
      for (const item of coach.recurringFallacies) {
        y = addWrappedText(
          doc,
          `- ${item.name} (${item.count}x): ${item.advice}`,
          MARGIN + 3,
          y,
          CONTENT_W - 3,
          8.2,
          4.2,
          [146, 64, 14]
        );
      }
      y += 2;
    }

    if (coach.rebuttalAdvice.length > 0) {
      y = addWrappedText(doc, 'Rebuttal Advice:', MARGIN, y, CONTENT_W, 8.5, 4.4, [15, 23, 42], 'bold');
      for (const tip of coach.rebuttalAdvice) {
        y = addWrappedText(doc, `- ${tip}`, MARGIN + 3, y, CONTENT_W - 3, 8.2, 4.2);
      }
      y += 2;
    }

    if (coach.strongerArgumentExamples.length > 0) {
      y = addWrappedText(
        doc,
        `Stronger Argument Examples (Defending ${formatPositionLabel(coach.userPosition)}):`,
        MARGIN,
        y,
        CONTENT_W,
        8.5,
        4.4,
        [15, 23, 42],
        'bold'
      );
      for (const ex of coach.strongerArgumentExamples) {
        y = addWrappedText(doc, ex.context, MARGIN + 3, y, CONTENT_W - 3, 7.9, 4.0, [79, 70, 229], 'bold');
        y = addWrappedText(doc, `"${ex.example}"`, MARGIN + 3, y, CONTENT_W - 3, 8.1, 4.2, [51, 65, 85], 'italic');
        y += 1.5;
      }
      y += 1;
    }

    if (coach.practiceExercises.length > 0) {
      y = addWrappedText(doc, 'Practice Exercises:', MARGIN, y, CONTENT_W, 8.5, 4.4, [15, 23, 42], 'bold');
      for (const ex of coach.practiceExercises) {
        y = addWrappedText(
          doc,
          `- ${ex.title} (${ex.focus}): ${ex.drill}`,
          MARGIN + 3,
          y,
          CONTENT_W - 3,
          8.1,
          4.2
        );
      }
      y += 2;
    }

    if (coach.improvementPlan.length > 0) {
      y = addWrappedText(doc, 'Next Debate Improvement Plan:', MARGIN, y, CONTENT_W, 8.5, 4.4, [15, 23, 42], 'bold');
      coach.improvementPlan.forEach((step, idx) => {
        y = addWrappedText(doc, `${idx + 1}. ${step}`, MARGIN + 3, y, CONTENT_W - 3, 8.1, 4.2);
      });
      y += 3;
    }
  }

  // Full Transcript & Evaluation Details
  y = addSectionHeading(doc, y, 'Debate Transcript & Argument Evaluations');
  if (session.entries.length === 0) {
    y = addWrappedText(doc, 'No transcript entries were saved for this session.', MARGIN, y, CONTENT_W, 8.5, 4.4, [100, 116, 139], 'italic');
  } else {
    for (const entry of session.entries) {
      y = ensureSpace(doc, y, 18);
      const isAi = entry.role === 'ai';
      const speakerLabel = isAi
        ? `${formatPersonalityLabel(session.config.personality)} (AI)`
        : 'You';
      doc.setFillColor(isAi ? 238 : 248, isAi ? 242 : 250, isAi ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(MARGIN, y, CONTENT_W, 6.2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(isAi ? 55 : 15, isAi ? 48 : 23, isAi ? 163 : 42);
      doc.text(
        cleanPdfText(`${speakerLabel}  |  Round ${entry.round}  |  ${entry.stage}  |  ${entry.wordCount} words`),
        MARGIN + 2.5,
        y + 4.3
      );

      if (!isAi && entry.evaluation) {
        doc.setTextColor(79, 70, 229);
        doc.text(
          `Score: ${entry.evaluation.overallScore}/100`,
          PAGE_W - MARGIN - 2.5,
          y + 4.3,
          { align: 'right' }
        );
      } else if (!isAi && (entry.evaluationStatus === 'skipped' || entry.evaluationStatus === 'error')) {
        doc.setTextColor(100, 116, 139);
        doc.text(
          entry.evaluationStatus === 'skipped' ? 'Not evaluated' : 'Eval unavailable',
          PAGE_W - MARGIN - 2.5,
          y + 4.3,
          { align: 'right' }
        );
      }

      y += 9;
      y = addWrappedText(doc, entry.content, MARGIN + 2, y, CONTENT_W - 4, 8.3, 4.3, [30, 41, 59]);

      if (!isAi && entry.evaluation) {
        const ev = entry.evaluation;
        if (ev.fallacies.length > 0) {
          y += 0.8;
          for (const f of ev.fallacies) {
            y = addWrappedText(
              doc,
              `Fallacy [${f.name}, ${f.severity}]: "${f.quote}" - ${f.suggestion}`,
              MARGIN + 4,
              y,
              CONTENT_W - 6,
              7.6,
              3.8,
              [146, 64, 14]
            );
          }
        }
        if (ev.contradictions.length > 0) {
          y += 0.8;
          for (const c of ev.contradictions) {
            y = addWrappedText(
              doc,
              `Contradiction [${c.severity}]: ${c.explanation}`,
              MARGIN + 4,
              y,
              CONTENT_W - 6,
              7.6,
              3.8,
              [159, 18, 57]
            );
          }
        }
      }
      y += 4;
    }
  }

  addFooters(
    doc,
    `DebateArena AI Report | Local browser data only | ${new Date(session.updatedAt ?? session.savedAt).toLocaleDateString()}`
  );

  const fileName = `debatearena-${safeFileSlug(session.config.topic)}-${todayStamp()}.pdf`;
  doc.save(fileName);
  return fileName;
}

export interface OverallAnalyticsPdfParams {
  sessions: SavedDebateSession[];
  timeframeLabel: string;
  modeFilterLabel: string;
  difficultyFilterLabel: string;
}

export async function exportOverallAnalyticsPdf({
  sessions,
  timeframeLabel,
  modeFilterLabel,
  difficultyFilterLabel,
}: OverallAnalyticsPdfParams): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const generatedLabel = new Date().toLocaleString();

  let y = addHeaderBanner(
    doc,
    'Overall Debate Analytics Report',
    `Generated ${generatedLabel} | Window: ${timeframeLabel} | Mode: ${modeFilterLabel} | Difficulty: ${difficultyFilterLabel}`
  );

  const totalSessions = sessions.length;
  const completedCount = sessions.filter((s) => s.status === 'completed').length;
  const perspectiveCount = sessions.filter((s) => s.isPerspectivePractice).length;
  const totalDuration = sessions.reduce((acc, s) => acc + s.durationSeconds, 0);
  const allEvalEntries = sessions
    .flatMap((s) =>
      s.entries
        .filter((e) => e.role === 'user' && e.evaluation)
        .map((e) => ({ evaluation: e.evaluation!, mode: s.config.mode }))
    )
    .sort(
      (a, b) =>
        new Date(a.evaluation.evaluatedAt).getTime() - new Date(b.evaluation.evaluatedAt).getTime()
    );

  const avgScore =
    allEvalEntries.length > 0
      ? Math.round(
          allEvalEntries.reduce((acc, item) => acc + item.evaluation.overallScore, 0) /
            allEvalEntries.length
        )
      : null;
  const totalFallacies = allEvalEntries.reduce((acc, item) => acc + item.evaluation.fallacies.length, 0);
  const totalContradictions = allEvalEntries.reduce(
    (acc, item) => acc + item.evaluation.contradictions.length,
    0
  );

  y = addKpiRow(doc, y, [
    {
      label: 'Sessions',
      value: `${totalSessions}`,
      hint: `${completedCount} completed | ${perspectiveCount} switched`,
    },
    {
      label: 'Evaluated Args',
      value: `${allEvalEntries.length}`,
      hint: avgScore !== null ? `Avg ${avgScore}/100` : 'No scores yet',
    },
    {
      label: 'Practice Time',
      value: totalDuration === 0 ? '00:00' : formatDuration(totalDuration),
      hint: 'Timed turns',
    },
    {
      label: 'Fallacies / Contr.',
      value: `${totalFallacies} / ${totalContradictions}`,
      hint: 'Detected across window',
    },
  ]);

  // Rubric Averages
  y = addSectionHeading(doc, y, 'Average Rubric Dimensions');
  const dims = [
    { key: 'logicalReasoning' as const, label: 'Logical Reasoning', max: 25 },
    { key: 'evidenceSupport' as const, label: 'Evidence & Supporting Facts', max: 20 },
    { key: 'relevance' as const, label: 'Relevance to Topic', max: 20 },
    { key: 'clarityStructure' as const, label: 'Clarity & Structure', max: 15 },
    { key: 'rebuttalEffectiveness' as const, label: 'Rebuttal Effectiveness', max: 20 },
  ];
  for (const dim of dims) {
    const vals = allEvalEntries
      .map((item) => item.evaluation.categoryScores[dim.key])
      .filter((v): v is number => typeof v === 'number');
    if (vals.length === 0) {
      y = drawBarRow(doc, y, dim.label, 'Unavailable', null);
    } else {
      const avg = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
      const pct = Math.max(0, Math.min(100, Math.round((avg / dim.max) * 100)));
      y = drawBarRow(doc, y, dim.label, `${avg} / ${dim.max} (${pct}%)`, pct);
    }
  }
  y += 2;

  // Breakdown by Difficulty & Personality
  y = addSectionHeading(doc, y, 'Performance by Difficulty');
  const difficulties: DebateDifficulty[] = ['beginner', 'intermediate', 'advanced', 'expert'];
  for (const diff of difficulties) {
    const list = sessions.filter((s) => (s.currentDifficulty ?? s.config.difficulty) === diff);
    const scored = list.map((s) => s.score).filter((v): v is number => typeof v === 'number');
    const avg = scored.length > 0 ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;
    y = addWrappedText(
      doc,
      `${formatDifficultyLabel(diff)}: ${list.length} ${list.length === 1 ? 'session' : 'sessions'} | Avg score: ${avg !== null ? `${avg}/100` : 'Unavailable'}`,
      MARGIN,
      y,
      CONTENT_W,
      8.3,
      4.5
    );
  }
  y += 3;

  y = addSectionHeading(doc, y, 'Performance by AI Opponent');
  const personalities: DebatePersonality[] = [
    'professor',
    'lawyer',
    'philosopher',
    'challenger',
    'friendly_coach',
    'expert_debater',
  ];
  for (const p of personalities) {
    const list = sessions.filter((s) => s.config.personality === p);
    if (list.length === 0) continue;
    const scored = list.map((s) => s.score).filter((v): v is number => typeof v === 'number');
    const avg = scored.length > 0 ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;
    y = addWrappedText(
      doc,
      `${formatPersonalityLabel(p)}: ${list.length} ${list.length === 1 ? 'session' : 'sessions'} | Avg score: ${avg !== null ? `${avg}/100` : 'Unavailable'}`,
      MARGIN,
      y,
      CONTENT_W,
      8.3,
      4.5
    );
  }
  if (totalSessions === 0) {
    y = addWrappedText(doc, 'No debate sessions recorded in the selected filter window.', MARGIN, y, CONTENT_W, 8.2, 4.3, [100, 116, 139], 'italic');
  }
  y += 3;

  // Recurring Logical Fallacies
  const fallacyMap = new Map<string, number>();
  for (const item of allEvalEntries) {
    for (const f of item.evaluation.fallacies) {
      fallacyMap.set(f.name, (fallacyMap.get(f.name) ?? 0) + 1);
    }
  }
  const topFallacies = Array.from(fallacyMap.entries()).sort((a, b) => b[1] - a[1]);
  y = addSectionHeading(doc, y, 'Recurring Logical Fallacies');
  if (topFallacies.length === 0) {
    y = addWrappedText(
      doc,
      'No logical fallacies detected in the selected window.',
      MARGIN,
      y,
      CONTENT_W,
      8.2,
      4.4,
      [100, 116, 139],
      'italic'
    );
  } else {
    for (const [name, count] of topFallacies) {
      y = addWrappedText(doc, `- ${name}: ${count}x`, MARGIN + 2, y, CONTENT_W - 2, 8.3, 4.3, [146, 64, 14]);
    }
  }
  y += 3;

  // Session Log Summary
  y = addSectionHeading(doc, y, 'Included Debate Sessions');
  if (sessions.length === 0) {
    y = addWrappedText(doc, 'No sessions to list.', MARGIN, y, CONTENT_W, 8.2, 4.3, [100, 116, 139], 'italic');
  } else {
    const sorted = sessions
      .slice()
      .sort(
        (a, b) =>
          new Date(b.updatedAt ?? b.savedAt).getTime() -
          new Date(a.updatedAt ?? a.savedAt).getTime()
      )
      .slice(0, 30);

    for (const s of sorted) {
      y = ensureSpace(doc, y, 10);
      const scoreText = typeof s.score === 'number' ? `${s.score}/100` : 'N/A';
      const line = `[${new Date(s.updatedAt ?? s.savedAt).toLocaleDateString()}] ${s.config.topic} (${s.config.mode}, ${formatDifficultyLabel(s.currentDifficulty ?? s.config.difficulty)}, ${s.status}) - Score: ${scoreText}`;
      y = addWrappedText(doc, line, MARGIN, y, CONTENT_W, 7.9, 4.1, [51, 65, 85]);
      y += 0.8;
    }
    if (sessions.length > 30) {
      y = addWrappedText(
        doc,
        `Showing latest 30 of ${sessions.length} sessions.`,
        MARGIN,
        y,
        CONTENT_W,
        7.6,
        4,
        [100, 116, 139],
        'italic'
      );
    }
  }

  addFooters(doc, 'DebateArena AI Overall Analytics | Built strictly from genuine local evaluations');

  const fileName = `debatearena-analytics-${todayStamp()}.pdf`;
  doc.save(fileName);
  return fileName;
}
