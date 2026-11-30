import { SpeechAttempt } from '../types/speech';
import { isFillerWord } from './textAnalysis';
import { evaluateGoalAgainstAttempt } from './scoreCalculator';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatGroupLabel(group?: string): string {
  if (group === 'A') return 'A (SpeakSharp)';
  if (group === 'B') return 'B (baseline)';
  return '';
}

export function buildAttemptsCsv(attempts: SpeechAttempt[]): string {
  const headers = [
    'attempt_number',
    'timestamp_iso',
    'participant_id',
    'group',
    'group_label',
    'talk_type',
    'overall_score',
    'original_overall_score',
    'corrections_count',
    'duration_seconds',
    'word_count',
    'words_per_minute',
    'fillers_count',
    'fillers_per_minute',
    'false_starts_count',
    'repeated_words_count',
    'pauses_over_1s_count',
    'longest_pause_seconds',
    'vocal_dynamic_score',
    'pitch_semitone_spread',
    'pitch_variation_hz',
    'weakest_metric_1',
    'weakest_metric_2',
    'cue_1_type',
    'cue_1_response',
    'cue_1_reason',
    'cue_2_type',
    'cue_2_response',
    'cue_2_reason',
    'cue_feedback_summary',
    'target_goal',
    'goal_met',
    'is_demo',
    'original_transcript',
    'corrected_transcript',
    'comment_threads_summary',
    'comment_threads_resolutions_count',
    'comment_threads_disagreements_intentional_count',
    'comment_threads_replies_summary',
  ];

  const rows = attempts.map((attempt) => {
    const nonFillerRepeatedCount =
      attempt.metrics?.repetition?.rawNumericValue ??
      (attempt.repeatedWordStats || []).filter((w) => !isFillerWord(w.word)).length;
    const durationSeconds =
      attempt.metrics?.duration?.rawNumericValue ?? attempt.audioDuration;
    const goalEval = attempt.targetGoalForThisRun
      ? evaluateGoalAgainstAttempt(attempt.targetGoalForThisRun, attempt)
      : null;
    const originalTranscript = attempt.originalTranscript ?? attempt.transcript ?? '';
    const correctedTranscript = attempt.transcript ?? '';
    const originalScore = attempt.originalOverallScore ?? attempt.overallScore;

    const getCueExport = (idx: number) => {
      const tip = attempt.topCoachingTips?.[idx];
      const typeId = tip?.metricId || attempt.weakestMetricIds?.[idx] || '';
      const fb = (attempt.cueFeedback || []).find((entry) =>
        typeId ? entry.metricId === typeId : entry.cueIndex === idx
      );
      const response = fb
        ? fb.rating === 'up'
          ? 'thumbs_up'
          : 'thumbs_down'
        : '';
      const reason = fb?.rating === 'down' ? fb.reason || '' : '';
      return { typeId: fb?.metricId || typeId, response, reason };
    };

    const cue1 = getCueExport(0);
    const cue2 = getCueExport(1);

    const cueFeedbackSummary = (attempt.cueFeedback || [])
      .map((entry) => {
        const mark = entry.rating === 'up' ? '👍' : '👎';
        return entry.rating === 'down' && entry.reason
          ? `${entry.metricId}: ${mark} (${entry.reason})`
          : `${entry.metricId}: ${mark}`;
      })
      .join('; ');

    const threads = attempt.commentThreads || [];
    const resolvedCount = threads.filter((t) => t.status === 'resolved').length;
    const intentionalOrDisagreeCount = threads.filter(
      (t) => t.action === 'intentional' || t.action === 'disagree'
    ).length;
    const commentSummary = threads
      .map((t) => `[${t.observation}] status:${t.status} action:${t.action}${t.reason ? `(${t.reason})` : ''}`)
      .join('; ');
    const commentReplies = threads
      .flatMap((t) => t.replies.map((r) => `${r.role === 'user' ? 'User' : 'Coach'}: ${r.content}`))
      .join(' | ');

    return [
      attempt.attemptNumber,
      new Date(attempt.timestamp).toISOString(),
      attempt.participantId || '',
      attempt.group || '',
      formatGroupLabel(attempt.group),
      attempt.talkTypeId,
      attempt.overallScore,
      originalScore,
      attempt.correctionCount ?? 0,
      durationSeconds,
      attempt.wordCount,
      attempt.metrics?.pace?.rawNumericValue ?? '',
      attempt.fillersCount,
      attempt.fillersPerMinute,
      attempt.repetitionsCount,
      nonFillerRepeatedCount,
      attempt.totalLongPauses,
      attempt.longestPauseSeconds,
      attempt.vocalDynamicScore,
      attempt.hasEnoughVoicedAudio === false
        ? 'Not enough voiced audio'
        : attempt.pitchSemitoneStdDev ?? '',
      attempt.pitchVariationHz,
      attempt.weakestMetricIds?.[0] || '',
      attempt.weakestMetricIds?.[1] || '',
      cue1.typeId,
      cue1.response,
      cue1.reason,
      cue2.typeId,
      cue2.response,
      cue2.reason,
      cueFeedbackSummary,
      goalEval ? goalEval.goal.label : '',
      goalEval ? (goalEval.met === true ? 'met' : goalEval.met === false ? 'not_met' : 'pending') : '',
      attempt.isDemo ? 'true' : 'false',
      originalTranscript,
      correctedTranscript,
      commentSummary,
      resolvedCount,
      intentionalOrDisagreeCount,
      commentReplies,
    ].map(escapeCsvCell).join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

export function downloadAttemptsCsv(
  attempts: SpeechAttempt[],
  filename = `speaksharp-runs-${new Date().toISOString().slice(0, 10)}.csv`
): void {
  if (!attempts || attempts.length === 0) return;

  const csvContent = buildAttemptsCsv(attempts);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
