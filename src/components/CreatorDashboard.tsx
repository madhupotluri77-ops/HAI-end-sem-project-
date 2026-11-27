import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { SpeechAttempt, StudentRecordGroup, StudyGroup } from '../types/speech';
import { TALK_TYPE_CONFIGS, formatTime } from '../config/talkTypes';
import { attemptToCsvRow, downloadRowsAsCsv } from '../utils/csvExport';
import { TranscriptViewer } from './TranscriptViewer';
import { TopThingsToFix } from './TopThingsToFix';
import { RepeatedWordsInspector } from './RepeatedWordsInspector';
import { ClarityPanel } from './ClarityPanel';
import {
  ShieldCheck,
  Search,
  Download,
  RefreshCw,
  Users,
  BarChart3,
  Trash2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Loader2,
  TrendingUp,
  TrendingDown,
  Activity,
  FileSpreadsheet,
  ArrowLeft,
} from 'lucide-react';

interface CreatorDashboardProps {
  onBackToStudent: () => void;
}

type CreatorChartMetric = 'overallScore' | 'pace' | 'fillersPerMinute' | 'totalLongPauses';

export const CreatorDashboard: React.FC<CreatorDashboardProps> = ({
  onBackToStudent,
}) => {
  // Records state
  const [students, setStudents] = useState<StudentRecordGroup[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [recordsError, setRecordsError] = useState<string | null>(null);

  // Filter & selection state
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'ALL' | StudyGroup>('ALL');
  const [includeDemos, setIncludeDemos] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);
  const [chartMetric, setChartMetric] = useState<CreatorChartMetric>('overallScore');

  // Inline delete confirmation state (no window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingStudent, setDeletingStudent] = useState(false);

  const fetchRecords = useCallback(async () => {
    setLoadingRecords(true);
    setRecordsError(null);
    try {
      const res = await fetch('/api/creator/records');
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Failed to fetch student records.');
      }

      const data = await res.json();
      const loadedStudents: StudentRecordGroup[] = Array.isArray(data.students)
        ? data.students
        : [];
      setStudents(loadedStudents);
    } catch (err: any) {
      setRecordsError(err?.message || 'Could not load student records.');
    } finally {
      setLoadingRecords(false);
    }
  }, []);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  // Apply demo filter & compute visible student-wise records cleanly
  const visibleStudents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return students
      .map((student) => {
        const filteredAttempts = includeDemos
          ? student.attempts
          : student.attempts.filter((a) => !a.isDemo);

        if (filteredAttempts.length === 0) return null;

        const sorted = [...filteredAttempts].sort((a, b) => a.timestamp - b.timestamp);
        const first = sorted[0];
        const latest = sorted[sorted.length - 1];
        const scores = sorted.map((a) => a.overallScore);
        const bestScore = Math.max(...scores);
        const averageScore = Math.round(
          scores.reduce((sum, s) => sum + s, 0) / scores.length
        );

        return {
          ...student,
          group: latest.group || student.group,
          attemptCount: sorted.length,
          latestScore: latest.overallScore,
          bestScore,
          averageScore,
          firstScore: first.overallScore,
          scoreDelta: latest.overallScore - first.overallScore,
          latestTimestamp: latest.timestamp,
          attempts: sorted,
        } as StudentRecordGroup;
      })
      .filter((s): s is StudentRecordGroup => s !== null)
      .filter((s) => {
        if (groupFilter !== 'ALL' && s.group !== groupFilter) return false;
        if (query && !s.participantId.toLowerCase().includes(query)) return false;
        return true;
      });
  }, [students, includeDemos, groupFilter, searchQuery]);

  // Keep selectedStudentId valid
  useEffect(() => {
    if (visibleStudents.length === 0) {
      setSelectedStudentId(null);
      setExpandedAttemptId(null);
      return;
    }
    const stillExists = visibleStudents.some((s) => s.participantId === selectedStudentId);
    if (!stillExists) {
      setSelectedStudentId(visibleStudents[0].participantId);
      setExpandedAttemptId(null);
    }
  }, [visibleStudents, selectedStudentId]);

  const selectedStudent = useMemo(
    () => visibleStudents.find((s) => s.participantId === selectedStudentId) || null,
    [visibleStudents, selectedStudentId]
  );

  // Class summary stats
  const summaryStats = useMemo(() => {
    const totalStudents = visibleStudents.length;
    const allAttempts = visibleStudents.flatMap((s) => s.attempts);
    const totalAttempts = allAttempts.length;
    const avgScore =
      totalAttempts > 0
        ? Math.round(
            allAttempts.reduce((sum, a) => sum + a.overallScore, 0) / totalAttempts
          )
        : 0;
    const coachCount = visibleStudents.filter((s) => s.group === 'Coach').length;
    const aloneCount = visibleStudents.filter((s) => s.group === 'Practice alone').length;

    return { totalStudents, totalAttempts, avgScore, coachCount, aloneCount };
  }, [visibleStudents]);

  const handleExportAllCsv = () => {
    const allRows = visibleStudents.flatMap((s) =>
      s.attempts.map((att) => attemptToCsvRow(att, s.participantId, s.group))
    );
    downloadRowsAsCsv(allRows, 'speaksharp-all-students');
  };

  const handleExportStudentCsv = (student: StudentRecordGroup) => {
    const rows = student.attempts.map((att) =>
      attemptToCsvRow(att, student.participantId, student.group)
    );
    downloadRowsAsCsv(rows, `speaksharp-${student.participantId}`);
  };

  const handleDeleteStudent = async (participantId: string) => {
    setDeletingStudent(true);
    try {
      const res = await fetch(
        `/api/creator/students/${encodeURIComponent(participantId)}`,
        {
          method: 'DELETE',
        }
      );
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Could not remove student records.');
      }
      setConfirmDeleteId(null);
      await fetchRecords();
    } catch (err: any) {
      setRecordsError(err?.message || 'Failed to delete student records.');
    } finally {
      setDeletingStudent(false);
    }
  };

  // --------------------------------------------------------------------------
  // Chart Math for Selected Student
  // --------------------------------------------------------------------------
  const chartMetricConfigs: Record<
    CreatorChartMetric,
    { label: string; color: string; getValue: (a: SpeechAttempt) => number }
  > = {
    overallScore: {
      label: 'Score',
      color: '#6366f1',
      getValue: (a) => a.overallScore,
    },
    pace: {
      label: 'WPM',
      color: '#06b6d4',
      getValue: (a) => a.metrics?.pace?.rawNumericValue ?? 0,
    },
    fillersPerMinute: {
      label: 'Fillers/min',
      color: '#f97316',
      getValue: (a) => Number((a.fillersPerMinute || 0).toFixed(1)),
    },
    totalLongPauses: {
      label: 'Long Pauses',
      color: '#ec4899',
      getValue: (a) => a.totalLongPauses ?? 0,
    },
  };

  const renderStudentChart = (student: StudentRecordGroup) => {
    const attempts = student.attempts;
    const conf = chartMetricConfigs[chartMetric];
    const values = attempts.map(conf.getValue);
    const chartWidth = 560;
    const chartHeight = 170;
    const pad = { top: 24, right: 24, bottom: 32, left: 40 };
    const innerW = chartWidth - pad.left - pad.right;
    const innerH = chartHeight - pad.top - pad.bottom;

    let minY = Math.min(...values);
    let maxY = Math.max(...values);
    if (chartMetric === 'overallScore') {
      minY = Math.min(minY, 40);
      maxY = 100;
    } else if (chartMetric === 'fillersPerMinute' || chartMetric === 'totalLongPauses') {
      minY = 0;
      maxY = Math.max(maxY + 2, 5);
    } else {
      minY = Math.max(60, minY - 15);
      maxY = maxY + 15;
    }
    const range = maxY - minY || 1;

    const pts = values.map((v, i) => {
      const x =
        attempts.length === 1
          ? pad.left + innerW / 2
          : pad.left + (i / (attempts.length - 1)) * innerW;
      const y = pad.top + innerH - ((v - minY) / range) * innerH;
      return { x, y, val: v, att: attempts[i] };
    });

    const pathD =
      pts.length > 1
        ? pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
        : '';

    return (
      <div className="bg-stone-50/70 dark:bg-stone-950/50 rounded-2xl p-4 border border-stone-200/70 dark:border-stone-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-stone-700 dark:text-stone-300">
            <Activity className="w-3.5 h-3.5 text-indigo-500" />
            <span>{student.participantId} Trajectory</span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(Object.keys(chartMetricConfigs) as CreatorChartMetric[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setChartMetric(k)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  chartMetric === k
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-400 border border-stone-200 dark:border-stone-700'
                }`}
              >
                {chartMetricConfigs[k].label}
              </button>
            ))}
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <div className="min-w-[440px]">
            <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="w-full h-auto">
              {[0, 0.5, 1].map((pct, i) => {
                const y = pad.top + innerH * (1 - pct);
                const val = Math.round(minY + range * pct);
                return (
                  <g key={i}>
                    <line
                      x1={pad.left}
                      y1={y}
                      x2={chartWidth - pad.right}
                      y2={y}
                      stroke="currentColor"
                      strokeDasharray="4 4"
                      className="text-stone-200 dark:text-stone-800"
                    />
                    <text
                      x={pad.left - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="text-[10px] fill-stone-400 font-mono"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {pathD && (
                <path
                  d={pathD}
                  fill="none"
                  stroke={conf.color}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {pts.map((p, idx) => (
                <g key={idx}>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r="5"
                    fill={conf.color}
                    className="stroke-white dark:stroke-stone-900 stroke-2"
                  />
                  <text
                    x={p.x}
                    y={p.y - 10}
                    textAnchor="middle"
                    className="text-[10px] font-bold fill-stone-700 dark:fill-stone-200"
                  >
                    {p.val}
                  </text>
                  <text
                    x={p.x}
                    y={chartHeight - 8}
                    textAnchor="middle"
                    className="text-[10px] fill-stone-500"
                  >
                    #{p.att.attemptNumber}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>
      </div>
    );
  };

  // --------------------------------------------------------------------------
  // Authenticated Master-Detail Student-Wise Dashboard
  // --------------------------------------------------------------------------
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-in fade-in duration-300">
      {/* Top Bar */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <ShieldCheck className="w-4 h-4" />
              <span>Creator Records Console</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-stone-50 tracking-tight mt-0.5">
              Student-Wise Practice Records
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-0.5">
              Select a student on the left to review their attempts, speech metrics, transcripts, and feedback ratings.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={fetchRecords}
              disabled={loadingRecords}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRecords ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={handleExportAllCsv}
              disabled={summaryStats.totalAttempts === 0}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download all data as CSV</span>
            </button>

            <button
              type="button"
              onClick={onBackToStudent}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 text-xs font-semibold transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Student Mode</span>
            </button>
          </div>
        </div>

        {/* Overview KPI Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/60 dark:border-stone-800">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
              Students Recorded
            </span>
            <p className="text-2xl font-extrabold text-stone-900 dark:text-stone-100 mt-0.5">
              {summaryStats.totalStudents}
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/60 dark:border-stone-800">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
              Total Attempts
            </span>
            <p className="text-2xl font-extrabold text-stone-900 dark:text-stone-100 mt-0.5">
              {summaryStats.totalAttempts}
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/60 dark:border-stone-800">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
              Class Avg Score
            </span>
            <p className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 mt-0.5">
              {summaryStats.totalAttempts > 0 ? `${summaryStats.avgScore} / 100` : '—'}
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/60 dark:border-stone-800">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
              Group Split
            </span>
            <p className="text-sm font-bold text-stone-900 dark:text-stone-100 mt-1.5">
              {summaryStats.coachCount} Coach • {summaryStats.aloneCount} Alone
            </p>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student by ID or name..."
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800/80 text-xs">
            {(['ALL', 'Coach', 'Practice alone'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  groupFilter === g
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900'
                }`}
              >
                {g === 'ALL' ? 'All Groups' : g}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-stone-600 dark:text-stone-300 cursor-pointer select-none px-2">
            <input
              type="checkbox"
              checked={includeDemos}
              onChange={(e) => setIncludeDemos(e.target.checked)}
              className="rounded border-stone-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Include demo runs</span>
          </label>
        </div>
      </div>

      {recordsError && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{recordsError}</span>
        </div>
      )}

      {/* Main Master-Detail Grid */}
      {loadingRecords && students.length === 0 ? (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-16 border border-stone-200 dark:border-stone-800 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
          <p className="text-sm font-semibold text-stone-600 dark:text-stone-400">
            Loading student-wise records...
          </p>
        </div>
      ) : visibleStudents.length === 0 ? (
        <div className="bg-white dark:bg-stone-900 rounded-3xl p-14 border border-stone-200 dark:border-stone-800 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-400">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
            No student records found yet
          </h3>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
            {students.length > 0
              ? 'No records match your current search/filter (or only demo sessions exist—enable "Include demo runs" above).'
              : 'When students enter their Student ID and record or upload a presentation in Student Mode, their organized metrics and questionnaire answers appear here automatically.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Student Directory */}
          <aside className="lg:col-span-4 bg-white dark:bg-stone-900 rounded-3xl p-4 border border-stone-200 dark:border-stone-800 shadow-sm space-y-2 max-h-[750px] overflow-y-auto">
            <div className="px-2 py-1 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-stone-400">
              <span>Students ({visibleStudents.length})</span>
              <span>Latest Score</span>
            </div>

            {visibleStudents.map((student) => {
              const isSelected = student.participantId === selectedStudent?.participantId;
              return (
                <button
                  key={student.participantId}
                  type="button"
                  onClick={() => {
                    setSelectedStudentId(student.participantId);
                    setExpandedAttemptId(null);
                    setConfirmDeleteId(null);
                  }}
                  className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-800 shadow-xs'
                      : 'bg-stone-50/50 dark:bg-stone-950/30 border-stone-200/70 dark:border-stone-800 hover:bg-stone-100/70 dark:hover:bg-stone-800/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-sm text-stone-900 dark:text-stone-100 truncate">
                        {student.participantId}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          student.group === 'Coach'
                            ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                      >
                        {student.group}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
                      {student.attemptCount} {student.attemptCount === 1 ? 'attempt' : 'attempts'} •{' '}
                      {new Date(student.latestTimestamp).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-lg font-extrabold text-stone-900 dark:text-stone-100">
                      {student.latestScore}
                    </span>
                    <span className="text-[10px] text-stone-400 block">
                      {student.attemptCount > 1 ? (
                        <span
                          className={`inline-flex items-center gap-0.5 font-bold ${
                            student.scoreDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {student.scoreDelta >= 0 ? (
                            <TrendingUp className="w-3 h-3" />
                          ) : (
                            <TrendingDown className="w-3 h-3" />
                          )}
                          {student.scoreDelta >= 0 ? `+${student.scoreDelta}` : student.scoreDelta}
                        </span>
                      ) : (
                        '/ 100'
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Right Column: Selected Student Detail */}
          {selectedStudent && (
            <section className="lg:col-span-8 bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-6">
              {/* Student Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-stone-100 dark:border-stone-800">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-stone-50">
                      {selectedStudent.participantId}
                    </h2>
                    <span
                      className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                        selectedStudent.group === 'Coach'
                          ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {selectedStudent.group} Group
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    {selectedStudent.attemptCount} saved{' '}
                    {selectedStudent.attemptCount === 1 ? 'attempt' : 'attempts'} • Best:{' '}
                    <strong>{selectedStudent.bestScore}/100</strong> • Avg:{' '}
                    <strong>{selectedStudent.averageScore}/100</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportStudentCsv(selectedStudent)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download CSV for {selectedStudent.participantId}</span>
                  </button>

                  {confirmDeleteId === selectedStudent.participantId ? (
                    <div className="flex items-center gap-1.5 bg-rose-50 dark:bg-rose-950/60 px-3 py-1.5 rounded-full border border-rose-200 dark:border-rose-800">
                      <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                        Remove all?
                      </span>
                      <button
                        type="button"
                        disabled={deletingStudent}
                        onClick={() => handleDeleteStudent(selectedStudent.participantId)}
                        className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {deletingStudent ? '...' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-0.5 text-[11px] font-semibold text-stone-600 dark:text-stone-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedStudent.participantId)}
                      title="Remove student records"
                      className="p-2 rounded-full text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Trajectory Chart */}
              {renderStudentChart(selectedStudent)}

              {/* Student Attempts Table */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-indigo-500" />
                    <span>Attempts &amp; Feedback Responses</span>
                  </h3>
                  <span className="text-[11px] text-stone-400">
                    Click any row to inspect transcript &amp; coaching details
                  </span>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-stone-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-stone-50 dark:bg-stone-800/70 text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800">
                        <th className="py-3 px-3">Run</th>
                        <th className="py-3 px-3">Format</th>
                        <th className="py-3 px-3">Time</th>
                        <th className="py-3 px-3">Duration</th>
                        <th className="py-3 px-3">WPM</th>
                        <th className="py-3 px-3">Fillers</th>
                        <th className="py-3 px-3">Repeats</th>
                        <th className="py-3 px-3">Long Pauses</th>
                        <th className="py-3 px-3">Vocal</th>
                        <th className="py-3 px-3">Score</th>
                        <th className="py-3 px-3">Clear / Useful / Confident</th>
                        <th className="py-3 px-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {selectedStudent.attempts.map((att) => {
                        const isExpanded = expandedAttemptId === att.id;
                        const talkCfg = TALK_TYPE_CONFIGS[att.talkTypeId];
                        const q = att.questionnaire;

                        return (
                          <React.Fragment key={att.id}>
                            <tr
                              onClick={() =>
                                setExpandedAttemptId(isExpanded ? null : att.id)
                              }
                              className={`cursor-pointer transition-colors ${
                                isExpanded
                                  ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                                  : 'hover:bg-stone-50 dark:hover:bg-stone-800/40'
                              }`}
                            >
                              <td className="py-3 px-3 font-bold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                                #{att.attemptNumber}
                                {att.isDemo && (
                                  <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                    Demo
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3 font-medium text-stone-700 dark:text-stone-300 whitespace-nowrap">
                                {talkCfg?.name || att.talkTypeId}
                              </td>
                              <td className="py-3 px-3 text-stone-500 whitespace-nowrap">
                                {new Date(att.timestamp).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </td>
                              <td className="py-3 px-3 font-mono text-stone-700 dark:text-stone-300">
                                {formatTime(att.audioDuration)}
                              </td>
                              <td className="py-3 px-3 font-mono font-semibold text-stone-800 dark:text-stone-200">
                                {att.metrics?.pace?.rawNumericValue ?? 0}
                              </td>
                              <td className="py-3 px-3 font-mono text-stone-700 dark:text-stone-300 whitespace-nowrap">
                                {att.fillersCount} ({att.fillersPerMinute}/m)
                              </td>
                              <td className="py-3 px-3 font-mono text-stone-700 dark:text-stone-300">
                                {att.repetitionsCount}
                              </td>
                              <td className="py-3 px-3 font-mono text-stone-700 dark:text-stone-300 whitespace-nowrap">
                                {att.totalLongPauses} ({att.longestPauseSeconds}s)
                              </td>
                              <td className="py-3 px-3 font-mono text-stone-700 dark:text-stone-300">
                                {att.vocalDynamicScore}
                              </td>
                              <td className="py-3 px-3 font-extrabold text-indigo-600 dark:text-indigo-400">
                                {att.overallScore}/100
                              </td>
                              <td className="py-3 px-3 font-mono whitespace-nowrap">
                                {q &&
                                (q.feedbackClear !== null ||
                                  q.feedbackUseful !== null ||
                                  q.feelMoreConfident !== null) ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold">
                                    {q.feedbackClear ?? '–'} / {q.feedbackUseful ?? '–'} /{' '}
                                    {q.feelMoreConfident ?? '–'}
                                  </span>
                                ) : (
                                  <span className="text-stone-400">—</span>
                                )}
                              </td>
                              <td className="py-3 px-2 text-stone-400">
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4" />
                                ) : (
                                  <ChevronDown className="w-4 h-4" />
                                )}
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr>
                                <td
                                  colSpan={12}
                                  className="p-4 sm:p-5 bg-stone-50/90 dark:bg-stone-950/60 border-t border-stone-200 dark:border-stone-800 space-y-5"
                                >
                                  <TranscriptViewer
                                    transcript={att.transcript}
                                    highlightSpans={att.highlightSpans || []}
                                    fillersCount={att.fillersCount}
                                    repetitionsCount={att.repetitionsCount}
                                    falseStartsCount={att.falseStartsCount}
                                    repeatedWordStats={att.repeatedWordStats || []}
                                  />

                                  {att.clarityAnalysis && (
                                    <ClarityPanel clarity={att.clarityAnalysis} />
                                  )}

                                  {att.repeatedWordStats && att.repeatedWordStats.length > 0 && (
                                    <RepeatedWordsInspector
                                      repeatedWords={att.repeatedWordStats}
                                      activeSelectedWord={null}
                                      onSelectWord={() => {}}
                                      totalWordCount={att.wordCount}
                                    />
                                  )}

                                  {att.topCoachingTips && att.topCoachingTips.length > 0 && (
                                    <TopThingsToFix tips={att.topCoachingTips} />
                                  )}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
