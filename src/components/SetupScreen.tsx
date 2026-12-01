import React, { useState, useRef } from 'react';
import { TALK_TYPES_LIST, buildEffectiveTalkConfig, formatTime } from '../config/talkTypes';
import {
  StudyGroup,
  TalkTypeId,
  SetupOptions,
  CoachingLevel,
  CoachingStyle,
  LanguageMix,
} from '../types/speech';
import { LANGUAGE_FILLER_PACKS } from '../utils/textAnalysis';
import {
  Mic,
  Upload,
  Sparkles,
  Clock,
  Gauge,
  MessageSquareX,
  PauseCircle,
  ChevronDown,
  SlidersHorizontal,
  UserCheck,
  Lock,
  AlertCircle,
  Trash2,
  Plus,
  X,
} from 'lucide-react';

interface SetupScreenProps {
  participantId: string;
  onChangeParticipantId: (id: string) => void;
  studyGroup: StudyGroup;
  onChangeStudyGroup: (group: StudyGroup) => void;
  selectedTalkType: TalkTypeId;
  onSelectTalkType: (typeId: TalkTypeId) => void;
  targetDurationSeconds: number;
  onChangeTargetDuration: (seconds: number) => void;
  onStartRecording: () => void;
  onOpenUpload: () => void;
  onTryDemo: () => void;
  onOpenCapabilities?: () => void;
  setupOptions?: SetupOptions;
  onChangeSetupOptions?: (next: SetupOptions) => void;
  onDeleteAllData?: () => void;
  hasAttempts?: boolean;
  realAttemptsCount?: number;
  urlLocked?: boolean;
  researcherMode?: boolean;
  onToggleResearcherMode?: () => void;
}

const DEFAULT_SETUP_OPTIONS: SetupOptions = {
  customFillers: [],
  languageMix: 'en',
  coachingStyle: 'encouraging',
  coachingLevel: 'coach_me',
  targetMode: 'standard',
  accentNoPenalty: true,
};

const COACHING_LEVEL_LABELS: { id: CoachingLevel; label: string; hint: string }[] = [
  { id: 'just_data', label: 'Just show data', hint: 'Metrics, charts & transcript only (no tips)' },
  { id: 'suggest', label: 'Suggest', hint: 'Metrics + actionable coaching tips only' },
  { id: 'coach_me', label: 'Coach me', hint: 'Full coaching: tips, goals & coach questions' },
];

const COACHING_STYLE_LABELS: { id: CoachingStyle; label: string }[] = [
  { id: 'encouraging', label: 'Encouraging' },
  { id: 'direct', label: 'Direct' },
  { id: 'analytical', label: 'Analytical' },
];

const LANGUAGE_MIX_LABELS: { id: LanguageMix; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'en_hi', label: 'English + Hindi' },
  { id: 'en_ta', label: 'English + Tamil' },
  { id: 'other', label: 'Other / Multilingual' },
];

const DURATION_PRESETS = [
  { label: '1 min', seconds: 60 },
  { label: '2 min', seconds: 120 },
  { label: '3 min', seconds: 180 },
  { label: '5 min', seconds: 300 },
  { label: '7 min', seconds: 420 },
  { label: '10 min', seconds: 600 },
];

export const SetupScreen: React.FC<SetupScreenProps> = ({
  participantId,
  onChangeParticipantId,
  studyGroup,
  onChangeStudyGroup,
  selectedTalkType,
  onSelectTalkType,
  targetDurationSeconds,
  onChangeTargetDuration,
  onStartRecording,
  onOpenUpload,
  onTryDemo,
  onOpenCapabilities,
  setupOptions = DEFAULT_SETUP_OPTIONS,
  onChangeSetupOptions,
  onDeleteAllData,
  hasAttempts = false,
  realAttemptsCount = 0,
  urlLocked = false,
  researcherMode = false,
  onToggleResearcherMode,
}) => {
  const [idValidationError, setIdValidationError] = useState<string | null>(null);
  const [newFillerInput, setNewFillerInput] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletedNotice, setDeletedNotice] = useState(false);
  const idInputRef = useRef<HTMLInputElement | null>(null);

  const currentConfig = buildEffectiveTalkConfig(selectedTalkType, targetDurationSeconds);
  const languageFillers = LANGUAGE_FILLER_PACKS[setupOptions.languageMix] || [];

  const updateOptions = (patch: Partial<SetupOptions>) => {
    if (!onChangeSetupOptions) return;
    onChangeSetupOptions({
      ...setupOptions,
      ...patch,
    });
  };

  const handleAddCustomFiller = () => {
    const cleaned = newFillerInput.trim().toLowerCase();
    if (!cleaned) return;
    if (!setupOptions.customFillers.includes(cleaned)) {
      updateOptions({
        customFillers: [...setupOptions.customFillers, cleaned],
      });
    }
    setNewFillerInput('');
  };

  const handleRemoveCustomFiller = (word: string) => {
    updateOptions({
      customFillers: setupOptions.customFillers.filter((w) => w !== word),
    });
  };

  const mins = Math.floor(targetDurationSeconds / 60);
  const secs = targetDurationSeconds % 60;

  const updateMinsSecs = (newMins: number, newSecs: number) => {
    const clampedMins = Math.max(0, Math.min(30, newMins));
    const clampedSecs = Math.max(0, Math.min(59, newSecs));
    const total = Math.max(15, clampedMins * 60 + clampedSecs);
    onChangeTargetDuration(total);
  };

  const requireParticipantId = (action: () => void) => {
    if (!participantId.trim()) {
      if (!urlLocked && !researcherMode && onToggleResearcherMode) {
        onToggleResearcherMode();
      }
      setIdValidationError('Please enter your Student ID or Name first so your session stays private and organized.');
      setTimeout(() => idInputRef.current?.focus(), 0);
      return;
    }
    setIdValidationError(null);
    action();
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 sm:py-12 space-y-7 animate-in fade-in duration-300">
      {/* Title & One-line description */}
      <div className="text-center space-y-3 bg-white/92 dark:bg-stone-900/90 rounded-3xl px-6 py-7 border border-stone-200 dark:border-stone-800 shadow-sm">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-900 text-indigo-700 dark:text-indigo-300 text-xs font-semibold">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Presentation Coach for Students</span>
        </div>

        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-stone-900 dark:text-stone-50">
          SpeakSharp
        </h1>

        <p className="text-base sm:text-lg text-stone-600 dark:text-stone-300 max-w-xl mx-auto font-normal">
          Practise your speech, catch filler words and awkward pauses, and get actionable coaching tips before you present.
        </p>
      </div>

      {/* Student / Participant Panel */}
      <div className="bg-white/90 dark:bg-stone-900/88 rounded-3xl p-6 sm:p-7 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-stone-900 dark:text-stone-100">
                Student Session Details
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Saved for your whole session so only your own practice data is shown to you.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!urlLocked && onToggleResearcherMode && (
              <button
                type="button"
                onClick={onToggleResearcherMode}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                  researcherMode
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-indigo-300'
                }`}
              >
                Researcher mode {researcherMode ? 'On' : 'Off'}
              </button>
            )}
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 rounded-full border border-emerald-200/70 dark:border-emerald-900">
              <Lock className="w-3 h-3" />
              <span>{urlLocked ? 'Study link (read-only)' : 'Private to you'}</span>
            </span>
          </div>
        </div>

        {(urlLocked || researcherMode) ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="participant-id-input"
                className="block text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-1.5"
              >
                Participant / Student ID
              </label>
              <input
                ref={idInputRef}
                id="participant-id-input"
                type="text"
                value={participantId}
                readOnly={urlLocked}
                disabled={urlLocked}
                onChange={(e) => {
                  if (urlLocked) return;
                  onChangeParticipantId(e.target.value);
                  if (e.target.value.trim()) {
                    setIdValidationError(null);
                  }
                }}
                placeholder="e.g. STU-104 or Priya S."
                className={`w-full bg-stone-50 dark:bg-stone-800/80 border rounded-2xl px-4 py-3 text-sm font-bold text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 transition-all ${
                  urlLocked ? 'opacity-80 cursor-not-allowed' : ''
                } ${
                  idValidationError
                    ? 'border-rose-400 dark:border-rose-700'
                    : 'border-stone-200 dark:border-stone-700'
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="study-group-select"
                className="block text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-1.5"
              >
                Group
              </label>
              <div className="relative">
                <select
                  id="study-group-select"
                  value={studyGroup}
                  disabled={urlLocked}
                  onChange={(e) => {
                    if (urlLocked) return;
                    onChangeStudyGroup(e.target.value as StudyGroup);
                  }}
                  className={`w-full appearance-none bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 rounded-2xl px-4 py-3 text-sm font-bold text-stone-900 dark:text-stone-100 pr-10 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 transition-all ${
                    urlLocked ? 'opacity-80 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <option value="Coach">Group A — Coach (Full dashboard &amp; tips)</option>
                  <option value="Practice alone">Group B — Practice alone (No feedback)</option>
                </select>
                <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 pointer-events-none" />
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/70 dark:border-stone-700/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-stone-700 dark:text-stone-200 font-semibold">
              Participant: <strong className="font-bold">{participantId.trim() || 'Not set yet'}</strong>
              <span className="mx-2 text-stone-300 dark:text-stone-600">•</span>
              Group: <strong className="font-bold">{studyGroup === 'Coach' ? 'Group A (Coach)' : 'Group B (Practice alone)'}</strong>
            </span>
            <span className="text-[11px] text-stone-500 dark:text-stone-400">
              Toggle Researcher mode above to set or change ID and group.
            </span>
          </div>
        )}

        {idValidationError && (
          <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{idValidationError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Your recordings and feedback stay private to you. Only your instructor&apos;s Creator Dashboard can view class-wide records.
          </p>

          {onDeleteAllData && (
            <div className="flex items-center gap-2">
              {!confirmDeleteOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteOpen(true);
                    setDeletedNotice(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 hover:bg-rose-100 dark:hover:bg-rose-950/70 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete all my data</span>
                </button>
              ) : (
                <div className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900">
                  <span className="text-[11px] font-semibold text-rose-800 dark:text-rose-200 px-1.5">
                    {hasAttempts ? 'Delete all runs?' : 'Clear session data?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteAllData();
                      setConfirmDeleteOpen(false);
                      setDeletedNotice(true);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    Yes, delete all
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(false)}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 text-[11px] font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {deletedNotice && (
          <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            All saved practice runs for this session have been deleted.
          </p>
        )}
      </div>

      {/* Talk Type Selection & Configurable Target Duration */}
      <div className="bg-white/90 dark:bg-stone-900/88 rounded-3xl p-6 sm:p-7 border border-stone-200 dark:border-stone-800 shadow-sm space-y-6">
        <div>
          <label
            htmlFor="talk-type-select"
            className="block text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-2"
          >
            Select Talk Format
          </label>

          <div className="relative">
            <select
              id="talk-type-select"
              value={selectedTalkType}
              onChange={(e) => onSelectTalkType(e.target.value as TalkTypeId)}
              className="w-full appearance-none bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 rounded-2xl px-4 py-3.5 text-base font-bold text-stone-900 dark:text-stone-100 pr-10 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 cursor-pointer transition-all"
            >
              {TALK_TYPES_LIST.map((talk) => (
                <option key={talk.id} value={talk.id}>
                  {talk.name} — {talk.tagline} (Default: {formatTime(talk.targetDurationSeconds)})
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-stone-400 pointer-events-none" />
          </div>

          <p className="text-xs text-stone-500 dark:text-stone-400 mt-2">
            {currentConfig.description}
          </p>
        </div>

        {/* Configurable Target Duration */}
        <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/70 dark:border-stone-700/70 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
              <span>Configure Target Duration</span>
            </div>
            <span className="text-xs font-extrabold font-mono text-indigo-600 dark:text-indigo-400">
              {formatTime(currentConfig.targetDurationSeconds)} (Ideal ±5%: {formatTime(currentConfig.durationRange[0])}–{formatTime(currentConfig.durationRange[1])})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {DURATION_PRESETS.map((preset) => {
                const isActive = targetDurationSeconds === preset.seconds;
                return (
                  <button
                    key={preset.seconds}
                    type="button"
                    onClick={() => onChangeTargetDuration(preset.seconds)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-indigo-300'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Custom Minutes & Seconds */}
            <div className="flex items-center gap-2 ml-auto">
              <label className="flex items-center gap-1 text-xs text-stone-600 dark:text-stone-300">
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={mins}
                  onChange={(e) => updateMinsSecs(Number(e.target.value) || 0, secs)}
                  aria-label="Target duration minutes"
                  className="w-14 px-2 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-center font-mono font-bold text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                />
                <span>m</span>
              </label>
              <label className="flex items-center gap-1 text-xs text-stone-600 dark:text-stone-300">
                <input
                  type="number"
                  min={0}
                  max={59}
                  step={5}
                  value={secs}
                  onChange={(e) => updateMinsSecs(mins, Number(e.target.value) || 0)}
                  aria-label="Target duration seconds"
                  className="w-14 px-2 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-center font-mono font-bold text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                />
                <span>s</span>
              </label>
            </div>
          </div>
        </div>

        {/* Coaching & Language Preferences (inside existing card) */}
        {onChangeSetupOptions && (
          <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/70 dark:border-stone-700/70 space-y-4">
            {/* Coaching Level */}
            {studyGroup === 'Coach' && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                    Coaching Level
                  </span>
                  <span className="text-[11px] text-stone-500 dark:text-stone-400">
                    {COACHING_LEVEL_LABELS.find((l) => l.id === setupOptions.coachingLevel)?.hint}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {COACHING_LEVEL_LABELS.map((lvl) => {
                    const active = setupOptions.coachingLevel === lvl.id;
                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => updateOptions({ coachingLevel: lvl.id })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-indigo-300'
                        }`}
                      >
                        {lvl.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Coaching Style & Language Mix */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                    Coaching Style
                  </span>
                  <span className="text-[11px] text-stone-500 dark:text-stone-400">
                    Tip wording only
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {COACHING_STYLE_LABELS.map((st) => {
                    const active = setupOptions.coachingStyle === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => updateOptions({ coachingStyle: st.id })}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-indigo-300'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="language-mix-select"
                  className="block text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300"
                >
                  Language Mix
                </label>
                <div className="relative">
                  <select
                    id="language-mix-select"
                    value={setupOptions.languageMix}
                    onChange={(e) =>
                      updateOptions({ languageMix: e.target.value as LanguageMix })
                    }
                    className="w-full appearance-none bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-1.5 text-xs font-bold text-stone-900 dark:text-stone-100 pr-8 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    {LANGUAGE_MIX_LABELS.map((lang) => (
                      <option key={lang.id} value={lang.id}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-400 pointer-events-none" />
                </div>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Adds common fillers: {languageFillers.map((w) => `"${w}"`).join(', ')}
                </p>
              </div>
            </div>

            {/* Custom Filler Words */}
            <div className="space-y-1.5">
              <label
                htmlFor="custom-filler-input"
                className="block text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300"
              >
                Custom Filler Words
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="custom-filler-input"
                  type="text"
                  value={newFillerInput}
                  onChange={(e) => setNewFillerInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomFiller();
                    }
                  }}
                  placeholder='Add a word or phrase you overuse (e.g. "literally", "okay")'
                  className="flex-1 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-1.5 text-xs text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={handleAddCustomFiller}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 hover:border-indigo-300 text-xs font-bold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
              {setupOptions.customFillers.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {setupOptions.customFillers.map((word) => (
                    <span
                      key={word}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-[11px] font-semibold text-stone-700 dark:text-stone-200"
                    >
                      <span>&quot;{word}&quot;</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomFiller(word)}
                        aria-label={`Remove ${word}`}
                        className="text-stone-400 hover:text-rose-500 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Target Ranges Grid from Config + Standard/Adaptive Toggle */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">
              Target Benchmarks for {currentConfig.name}
            </h4>

            {onChangeSetupOptions && (
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                <button
                  type="button"
                  onClick={() => updateOptions({ targetMode: 'standard' })}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                    setupOptions.targetMode === 'standard'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-900'
                  }`}
                >
                  Standard targets
                </button>
                <button
                  type="button"
                  onClick={() => updateOptions({ targetMode: 'adaptive' })}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                    setupOptions.targetMode === 'adaptive'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-900'
                  }`}
                >
                  Adaptive targets
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 text-xs font-semibold mb-1">
                <Clock className="w-3.5 h-3.5" />
                <span>Target Time</span>
              </div>
              <p className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                {formatTime(currentConfig.targetDurationSeconds)}
              </p>
              <p className="text-[11px] text-stone-500">
                Ideal: {formatTime(currentConfig.durationRange[0])}–{formatTime(currentConfig.durationRange[1])}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 text-xs font-semibold mb-1">
                <Gauge className="w-3.5 h-3.5" />
                <span>Ideal Pace</span>
              </div>
              <p className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                {currentConfig.idealPaceRange[0]}–{currentConfig.idealPaceRange[1]}
              </p>
              <p className="text-[11px] text-stone-500">Words per minute</p>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 text-xs font-semibold mb-1">
                <MessageSquareX className="w-3.5 h-3.5" />
                <span>Ideal Fillers</span>
              </div>
              <p className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                0–{currentConfig.targetFillersPerMin} / min
              </p>
              <p className="text-[11px] text-stone-500">&quot;um&quot;, &quot;uh&quot;, &quot;like&quot;</p>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 text-xs font-semibold mb-1">
                <PauseCircle className="w-3.5 h-3.5" />
                <span>Natural Pauses</span>
              </div>
              <p className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                0.5–{currentConfig.targetMaxPauseSeconds.toFixed(1)}s
              </p>
              <p className="text-[11px] text-stone-500">Not penalized</p>
            </div>
          </div>

          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-2.5">
            {setupOptions.targetMode === 'adaptive'
              ? realAttemptsCount >= 2
                ? 'Adaptive targets are active and set achievable intermediate steps from your previous runs. '
                : `Adaptive targets activate after 2 or more runs (${realAttemptsCount}/2 completed so far). `
              : ''}
            Note: Accent and pronunciation are never scored.
          </p>
        </div>
      </div>

      {/* Primary Action Buttons */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => requireParticipantId(onStartRecording)}
            className="flex items-center justify-center gap-3 px-6 py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-base shadow-md hover:shadow-lg transition-all duration-150 active:scale-98 cursor-pointer group"
          >
            <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Mic className="w-4 h-4" />
            </div>
            <span>Start Recording</span>
          </button>

          <button
            type="button"
            onClick={() => requireParticipantId(onOpenUpload)}
            className="flex items-center justify-center gap-2.5 px-6 py-4 rounded-2xl bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-200 border border-stone-200 dark:border-stone-700 font-bold text-base shadow-xs hover:shadow-sm transition-all duration-150 active:scale-98 cursor-pointer"
          >
            <Upload className="w-5 h-5 text-stone-500" />
            <span>Upload an audio file</span>
          </button>
        </div>

        <div className="text-center pt-2">
          <button
            type="button"
            onClick={onTryDemo}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40 border border-stone-200/80 dark:border-stone-800 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>No mic right now? <strong>Try a demo session</strong> with sample audio &amp; insights</span>
          </button>
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-stone-100/70 dark:bg-stone-900/40 border border-stone-200/60 dark:border-stone-800/60 text-xs text-stone-500 dark:text-stone-400 text-center leading-relaxed space-y-2">
        <p>
          <strong>How it works:</strong> SpeakSharp records your rehearsal, runs a verbatim transcription and clarity check with Gemini, and computes repeatable audio, pace, pause, and repetition metrics in code.
        </p>
        {onOpenCapabilities && (
          <button
            type="button"
            onClick={onOpenCapabilities}
            className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
          >
            <span>What SpeakSharp can and can&apos;t do &amp; privacy</span>
          </button>
        )}
      </div>
    </div>
  );
};
