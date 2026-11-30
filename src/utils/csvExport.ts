import { AttemptCsvRow, SpeechAttempt, StudyGroup } from '../types/speech';
import { TALK_TYPE_CONFIGS } from '../config/talkTypes';

export const CSV_HEADERS = [
  'participant ID',
  'group',
  'attempt number',
  'talk type',
  'timestamp',
  'duration',
  'words per minute',
  'filler count',
  'filler per minute',
  'repeated words',
  'long pause count',
  'longest pause',
  'vocal variation',
  'overall score',
  'The feedback was clear',
  'The feedback was useful',
  'I feel more confident now',
  'predicted fillers',
  'negotiated goal',
  'goal met',
  'intentional issues count',
  'edited words count',
] as const;

export function attemptToCsvRow(
  attempt: SpeechAttempt,
  fallbackParticipantId = '',
  fallbackGroup: StudyGroup = 'Coach'
): AttemptCsvRow {
  const talkConfig = TALK_TYPE_CONFIGS[attempt.talkTypeId];
  return {
    participantId: attempt.participantId || fallbackParticipantId || 'Unassigned',
    group: attempt.group || fallbackGroup,
    attemptNumber: attempt.attemptNumber,
    talkType: talkConfig ? talkConfig.name : attempt.talkTypeId,
    timestamp: new Date(attempt.timestamp).toISOString(),
    duration: attempt.audioDuration,
    wordsPerMinute: attempt.metrics.pace.rawNumericValue,
    fillerCount: attempt.fillersCount,
    fillerPerMinute: attempt.fillersPerMinute,
    repeatedWords: attempt.repetitionsCount,
    longPauseCount: attempt.totalLongPauses,
    longestPause: attempt.longestPauseSeconds,
    vocalVariation: attempt.vocalDynamicScore,
    overallScore: attempt.overallScore,
    feedbackClear: attempt.questionnaire?.feedbackClear ?? '',
    feedbackUseful: attempt.questionnaire?.feedbackUseful ?? '',
    feelMoreConfident: attempt.questionnaire?.feelMoreConfident ?? '',
    predictedFillers: typeof attempt.predictedFillers === 'number' ? attempt.predictedFillers : '',
    negotiatedGoal: attempt.negotiatedGoal ? `${attempt.negotiatedGoal.metricId}: ${attempt.negotiatedGoal.targetValue}` : '',
    goalMet: attempt.goalMet !== undefined ? (attempt.goalMet ? 'Yes' : 'No') : '',
    intentionalIssuesCount: attempt.intentionalIssues?.length || 0,
    editedWordsCount: attempt.isEdited ? 1 : 0,
  };
}

function escapeCsvField(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvString(rows: AttemptCsvRow[]): string {
  const headerLine = CSV_HEADERS.map(escapeCsvField).join(',');
  const dataLines = rows.map((row) =>
    [
      row.participantId,
      row.group,
      row.attemptNumber,
      row.talkType,
      row.timestamp,
      row.duration,
      row.wordsPerMinute,
      row.fillerCount,
      row.fillerPerMinute,
      row.repeatedWords,
      row.longPauseCount,
      row.longestPause,
      row.vocalVariation,
      row.overallScore,
      row.feedbackClear ?? '',
      row.feedbackUseful ?? '',
      row.feelMoreConfident ?? '',
      row.predictedFillers ?? '',
      row.negotiatedGoal ?? '',
      row.goalMet ?? '',
      row.intentionalIssuesCount ?? 0,
      row.editedWordsCount ?? 0,
    ]
      .map(escapeCsvField)
      .join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

export function downloadRowsAsCsv(rows: AttemptCsvRow[], customFilename?: string): void {
  if (!rows || rows.length === 0) return;

  const csvContent = buildCsvString(rows);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeName = customFilename
    ? `${customFilename.replace(/[^a-zA-Z0-9_-]+/g, '_')}-${dateStamp}.csv`
    : `speaksharp-data-${dateStamp}.csv`;

  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', safeName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
