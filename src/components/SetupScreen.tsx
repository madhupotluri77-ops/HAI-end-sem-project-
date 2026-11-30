import React, { useState, useEffect } from 'react';
import { TALK_TYPE_CONFIGS, TALK_TYPES_LIST, formatTime } from '../config/talkTypes';
import { TalkTypeId, StudyGroup, CoachingStyle, TargetMode, LanguageMix } from '../types/speech';
import { normalizeCustomFillerWord, LANGUAGE_MIX_OPTIONS } from '../utils/textAnalysis';
import {
  Mic,
  Upload,
  Sparkles,
  Clock,
  Gauge,
  MessageSquareX,
  PauseCircle,
  ChevronDown,
  User,
  Users,
  MessageSquareHeart,
  Plus,
  X,
  Tags,
  SlidersHorizontal,
  FileText,
  Check,
  Ban,
  Info,
  ShieldCheck,
  Trash2,
  Languages,
} from 'lucide-react';

const CAPABILITIES_SEEN_STORAGE_KEY = 'speaksharp_capabilities_seen_v1';

const COACHING_STYLE_OPTIONS: {
  id: CoachingStyle;
  label: string;
  hint: string;
}[] = [
  {
    id: 'gentle',
    label: 'Gentle',
    hint: 'Warm, reassuring encouragement',
  },
  {
    id: 'direct',
    label: 'Direct',
    hint: 'Crisp, no-fluff action points',
  },
  {
    id: 'exam_focused',
    label: 'Exam-focused',
    hint: 'Evaluator & rubric mindset',
  },
];

interface SetupScreenProps {
  participantId: string;
  onChangeParticipantId: (id: string) => void;
  group: StudyGroup;
  onChangeGroup: (group: StudyGroup) => void;
  coachingStyle: CoachingStyle;
  onChangeCoachingStyle: (style: CoachingStyle) => void;
  customFillers: string[];
  onChangeCustomFillers: (fillers: string[]) => void;
  languageMix: LanguageMix;
  onChangeLanguageMix: (mix: LanguageMix) => void;
  targetMode: TargetMode;
  onChangeTargetMode: (mode: TargetMode) => void;
  scriptText: string;
  onChangeScriptText: (text: string) => void;
  effectiveTalkConfig?: typeof TALK_TYPE_CONFIGS[TalkTypeId];
  attemptsCount?: number;
  selectedTalkType: TalkTypeId;
  onSelectTalkType: (typeId: TalkTypeId) => void;
  onStartRecording: () => void;
  onOpenUpload: () => void;
  onTryDemo: () => void;
  onDeleteAllData?: () => void;
}

export const SetupScreen: React.FC<SetupScreenProps> = ({
  participantId,
  onChangeParticipantId,
  group,
  onChangeGroup,
  coachingStyle,
  onChangeCoachingStyle,
  customFillers,
  onChangeCustomFillers,
  languageMix,
  onChangeLanguageMix,
  targetMode,
  onChangeTargetMode,
  scriptText,
  onChangeScriptText,
  effectiveTalkConfig,
  attemptsCount = 0,
  selectedTalkType,
  onSelectTalkType,
  onStartRecording,
  onOpenUpload,
  onTryDemo,
  onDeleteAllData,
}) => {
  const [fillerInput, setFillerInput] = useState('');
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [dataDeletedNotice, setDataDeletedNotice] = useState(false);
  const [isCapabilitiesOpen, setIsCapabilitiesOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CAPABILITIES_SEEN_STORAGE_KEY) !== '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CAPABILITIES_SEEN_STORAGE_KEY, '1');
    } catch {
      // ignore localStorage error
    }
  }, []);

  const currentConfig = effectiveTalkConfig || TALK_TYPE_CONFIGS[selectedTalkType];
  const scriptWordCount = (scriptText || '').trim().split(/\s+/).filter(Boolean).length;

  const handleAddCustomFillers = (rawText: string) => {
    const candidates = rawText
      .split(',')
      .map((part) => normalizeCustomFillerWord(part))
      .filter(Boolean);

    if (candidates.length === 0) return;

    const existing = new Set(customFillers.map((w) => w.toLowerCase()));
    const additions: string[] = [];
    for (const word of candidates) {
      if (!existing.has(word)) {
        existing.add(word);
        additions.push(word);
      }
    }

    if (additions.length > 0) {
      onChangeCustomFillers([...customFillers, ...additions]);
    }
    setFillerInput('');
  };

  const handleRemoveCustomFiller = (wordToRemove: string) => {
    onChangeCustomFillers(customFillers.filter((w) => w !== wordToRemove));
  };

  const handleFillerKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      handleAddCustomFillers(fillerInput);
    } else if (e.key === 'Backspace' && fillerInput === '' && customFillers.length > 0) {
      onChangeCustomFillers(customFillers.slice(0, -1));
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-8 space-y-6">
      {/* Title & One-line description */}
      <div className="text-center space-y-4 pb-2">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#15151C] border border-white/[0.08] text-[#F4F4F8] text-[14px] font-semibold">
          <Sparkles className="w-4 h-4 text-[#22D3EE]" />
          <span>Presentation Coach for Students</span>
        </div>

        <h1 className="font-display text-[44px] sm:text-[60px] font-extrabold tracking-tight leading-[1.03] text-[#F4F4F8]">
          Speak<span className="text-transparent bg-clip-text bg-gradient-to-r from-[#6366F1] to-[#A855F7]">Sharp</span>
        </h1>

        <p className="text-[16px] text-[#A1A1B5] max-w-xl mx-auto font-normal leading-relaxed">
          Practise your speech, catch filler words and awkward pauses, and get actionable coaching tips before you present.
        </p>
      </div>

      {/* Talk Type Selection & Session Info Card */}
      <div className="ds-card p-6 space-y-6">
        {/* Participant ID & Group Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label
              htmlFor="participant-id-input"
              className="flex items-center gap-2 text-[14px] font-bold text-[#F4F4F8] mb-2"
            >
              <User className="w-4 h-4 text-[#22D3EE]" />
              <span>Participant ID</span>
            </label>
            <input
              id="participant-id-input"
              type="text"
              value={participantId}
              onChange={(e) => onChangeParticipantId(e.target.value)}
              placeholder="e.g. P01"
              className="ds-input w-full px-4 py-3 text-[16px] font-semibold"
            />
          </div>

          <div>
            <label
              htmlFor="study-group-select"
              className="flex items-center gap-2 text-[14px] font-bold text-[#F4F4F8] mb-2"
            >
              <Users className="w-4 h-4 text-[#22D3EE]" />
              <span>Group</span>
            </label>
            <div className="relative">
              <select
                id="study-group-select"
                value={group}
                onChange={(e) => onChangeGroup(e.target.value as StudyGroup)}
                className="ds-input w-full appearance-none px-4 py-3 text-[16px] font-semibold pr-10 cursor-pointer"
              >
                <option value="A" className="bg-[#15151C] text-[#F4F4F8]">
                  A — SpeakSharp
                </option>
                <option value="B" className="bg-[#15151C] text-[#F4F4F8]">
                  B — Baseline
                </option>
              </select>
              <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#A1A1B5] pointer-events-none" />
            </div>
          </div>
        </div>

        <div>
          <label
            htmlFor="talk-type-select"
            className="block text-[14px] font-bold text-[#F4F4F8] mb-2"
          >
            Select Talk Format
          </label>

          <div className="relative">
            <select
              id="talk-type-select"
              value={selectedTalkType}
              onChange={(e) => onSelectTalkType(e.target.value as TalkTypeId)}
              className="ds-input w-full appearance-none px-4 py-3 text-[16px] font-bold pr-10 cursor-pointer"
            >
              {TALK_TYPES_LIST.map((talk) => (
                <option key={talk.id} value={talk.id} className="bg-[#15151C] text-[#F4F4F8]">
                  {talk.name} — {talk.tagline} ({formatTime(talk.targetDurationSeconds)})
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#A1A1B5] pointer-events-none" />
          </div>

          <p className="text-[14px] text-[#A1A1B5] mt-2">
            {currentConfig.description}
          </p>
        </div>

        {/* Coaching Style Selector */}
        <div>
          <label className="flex items-center gap-2 text-[14px] font-bold text-[#F4F4F8] mb-2">
            <MessageSquareHeart className="w-4 h-4 text-[#A855F7]" />
            <span>Coaching style</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4" role="group" aria-label="Coaching style">
            {COACHING_STYLE_OPTIONS.map((option) => {
              const isSelected = coachingStyle === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onChangeCoachingStyle(option.id)}
                  className={`min-h-[48px] text-left px-4 py-3 rounded-[16px] border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-2 border-[#6366F1] bg-[#6366F1]/15 text-[#F4F4F8]'
                      : 'bg-[#1E1E28] border-white/[0.08] text-[#F4F4F8] hover:bg-[#282836]'
                  }`}
                >
                  <div className="font-display text-[16px] font-bold text-[#F4F4F8] flex items-center justify-between gap-2">
                    <span>{option.label}</span>
                    {isSelected && <Check className="w-4 h-4 shrink-0 text-[#22D3EE]" />}
                  </div>
                  <div className="text-[14px] text-[#A1A1B5] mt-1">
                    {option.hint}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[14px] text-[#A1A1B5] mt-2">
            Adjusts the tone of your coaching tips only—your metrics and scores stay identical.
          </p>
        </div>

        {/* My Language Mix & Accent Info */}
        <div className="space-y-4">
          <label className="flex items-center gap-2 text-[14px] font-bold text-[#F4F4F8]">
            <Languages className="w-4 h-4 text-[#22D3EE]" />
            <span>My language mix</span>
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4" role="group" aria-label="My language mix">
            {LANGUAGE_MIX_OPTIONS.map((option) => {
              const isSelected = languageMix === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onChangeLanguageMix(option.id)}
                  className={`min-h-[48px] text-left px-4 py-3 rounded-[16px] border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-2 border-[#6366F1] bg-[#6366F1]/15 text-[#F4F4F8]'
                      : 'bg-[#1E1E28] border-white/[0.08] text-[#F4F4F8] hover:bg-[#282836]'
                  }`}
                >
                  <div className="font-display text-[16px] font-bold text-[#F4F4F8]">
                    {option.label}
                  </div>
                  <div
                    className={`text-[14px] mt-1 line-clamp-1 ${
                      isSelected ? 'text-[#22D3EE]' : 'text-[#A1A1B5]'
                    }`}
                  >
                    {option.hint}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[14px] text-[#A1A1B5]">
            Selecting a language mix adds its common filler words to &ldquo;My filler words&rdquo; below.
          </p>

          {/* Informational Accent Note */}
          <div className="ds-subcard p-4 flex items-start gap-3">
            <Info className="w-4 h-4 text-[#12372A] shrink-0 mt-0.5" />
            <div className="text-[14px] text-[#14141A] leading-relaxed">
              <span className="font-bold text-[#F4F4F8]">
                My accent: don&apos;t penalize pronunciation
              </span>
              <span className="ml-2 inline-block px-2.5 py-0.5 rounded-full bg-[#1E1E28] border border-white/[0.08] text-[12px] font-bold uppercase tracking-wider text-[#22D3EE]">
                Informational
              </span>
              <p className="text-[14px] text-[#A1A1B5] mt-1">
                SpeakSharp never scores or penalizes accent or pronunciation—only pace, fillers, pauses, repetition, duration, and pitch variation.
              </p>
            </div>
          </div>
        </div>

        {/* My Filler Words Chip Input */}
        <div>
          <label
            htmlFor="custom-fillers-input"
            className="flex items-center gap-2 text-[14px] font-bold text-[#F4F4F8] mb-2"
          >
            <Tags className="w-4 h-4 text-[#22D3EE]" />
            <span>My filler words</span>
          </label>

          <div className="ds-input flex flex-wrap items-center gap-2 p-2">
            {customFillers.map((word) => (
              <span
                key={word}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1E1E28] text-[#F4F4F8] border border-white/[0.08] text-[14px] font-semibold"
              >
                <span>{word}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveCustomFiller(word)}
                  aria-label={`Remove ${word}`}
                  className="p-1 rounded-full hover:bg-white/10 text-[#A1A1B5] hover:text-[#F4F4F8] cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}

            <input
              id="custom-fillers-input"
              type="text"
              value={fillerInput}
              onChange={(e) => setFillerInput(e.target.value)}
              onKeyDown={handleFillerKeyDown}
              placeholder={
                customFillers.length === 0
                  ? 'Add words like "basically", "matlab", "actually"...'
                  : 'Add another filler word...'
              }
              className="flex-1 min-w-[180px] bg-transparent px-2 py-2 text-[16px] font-medium text-[#F4F4F8] placeholder:text-[#64748B] focus:outline-hidden"
            />

            <button
              type="button"
              onClick={() => handleAddCustomFillers(fillerInput)}
              disabled={!normalizeCustomFillerWord(fillerInput)}
              className="ds-btn-primary gap-1.5 px-5 text-[14px]"
            >
              <Plus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>

          <p className="text-[14px] text-[#A1A1B5] mt-2">
            Press Enter or comma to add custom filler words or phrases. Saved automatically and flagged in filler detection.
          </p>
        </div>

        {/* Targets: Standard / Adaptive Toggle & Benchmarks */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h4 className="font-display text-[16px] font-bold text-[#F4F4F8]">
              Target Benchmarks for {currentConfig.name}
            </h4>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#A1A1B5]">
                <SlidersHorizontal className="w-4 h-4 text-[#22D3EE]" />
                <span>Targets:</span>
              </span>
              <div
                className="inline-flex items-center p-1 rounded-full bg-[#1E1E28] border border-white/[0.08] gap-1"
                role="group"
                aria-label="Targets mode"
              >
                <button
                  type="button"
                  aria-pressed={targetMode === 'standard'}
                  onClick={() => onChangeTargetMode('standard')}
                  className={`min-h-[48px] px-4 rounded-full text-[14px] font-bold transition-colors cursor-pointer ${
                    targetMode === 'standard'
                      ? 'bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white shadow-sm'
                      : 'text-[#A1A1B5] hover:text-[#F4F4F8]'
                  }`}
                >
                  Standard
                </button>
                <button
                  type="button"
                  aria-pressed={targetMode === 'adaptive'}
                  onClick={() => onChangeTargetMode('adaptive')}
                  className={`min-h-[48px] px-4 rounded-full text-[14px] font-bold transition-colors cursor-pointer ${
                    targetMode === 'adaptive'
                      ? 'bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white shadow-sm'
                      : 'text-[#A1A1B5] hover:text-[#F4F4F8]'
                  }`}
                >
                  Adaptive
                </button>
              </div>
            </div>
          </div>

          {targetMode === 'adaptive' && (
            <div className="p-4 rounded-[16px] bg-[#34D399]/10 border border-[#34D399]/30 text-[14px] text-[#34D399] font-medium flex items-start gap-2">
              <Check className="w-4 h-4 shrink-0 mt-0.5 text-[#34D399]" />
              <p>
                {attemptsCount > 0
                  ? 'Adaptive targets active: Max Fillers and Max Pause are 80% of your best from the last 3 runs (never looser than standard).'
                  : 'Adaptive mode selected: Max Fillers and Max Pause will automatically tighten to 80% of your best from the last 3 runs once you complete a run.'}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {/* Target Duration */}
            <div className="ds-subcard p-4">
              <div className="flex items-center gap-1.5 text-[#22D3EE] text-[14px] font-bold mb-2">
                <Clock className="w-4 h-4 text-[#22D3EE]" />
                <span>Target Time</span>
              </div>
              <p className="font-display text-[20px] font-bold text-[#F4F4F8] tabular-nums">
                {formatTime(currentConfig.targetDurationSeconds)}
              </p>
              <p className="text-[14px] text-[#A1A1B5] mt-1">
                Range: {formatTime(currentConfig.durationRange[0])}–{formatTime(currentConfig.durationRange[1])}
              </p>
            </div>

            {/* Target Pace */}
            <div className="ds-subcard p-4">
              <div className="flex items-center gap-1.5 text-[#22D3EE] text-[14px] font-bold mb-2">
                <Gauge className="w-4 h-4 text-[#22D3EE]" />
                <span>Ideal Pace</span>
              </div>
              <p className="font-display text-[20px] font-bold text-[#F4F4F8] tabular-nums">
                {currentConfig.idealPaceRange[0]}–{currentConfig.idealPaceRange[1]}
              </p>
              <p className="text-[14px] text-[#A1A1B5] mt-1">Words per minute</p>
            </div>

            {/* Fillers Limit */}
            <div className="ds-subcard p-4">
              <div className="flex items-center gap-1.5 text-[#22D3EE] text-[14px] font-bold mb-2">
                <MessageSquareX className="w-4 h-4 text-[#22D3EE]" />
                <span>Max Fillers</span>
              </div>
              <p className="font-display text-[20px] font-bold text-[#F4F4F8] tabular-nums">
                &lt; {currentConfig.targetFillersPerMin}/min
              </p>
              <p className="text-[14px] text-[#A1A1B5] mt-1">
                {targetMode === 'adaptive' && attemptsCount > 0 ? 'Adaptive target' : '"um", "like", "basically"'}
              </p>
            </div>

            {/* Pauses Limit */}
            <div className="ds-subcard p-4">
              <div className="flex items-center gap-1.5 text-[#22D3EE] text-[14px] font-bold mb-2">
                <PauseCircle className="w-4 h-4 text-[#22D3EE]" />
                <span>Max Pause</span>
              </div>
              <p className="font-display text-[20px] font-bold text-[#F4F4F8] tabular-nums">
                &lt; {currentConfig.targetMaxPauseSeconds}s
              </p>
              <p className="text-[14px] text-[#A1A1B5] mt-1">
                {targetMode === 'adaptive' && attemptsCount > 0 ? 'Adaptive target' : 'Continuous silence'}
              </p>
            </div>
          </div>
        </div>

        {/* Optional Paste Your Script Text Box */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="paste-script-textarea"
              className="flex items-center gap-2 text-[14px] font-bold text-[#F4F4F8]"
            >
              <FileText className="w-4 h-4 text-[#22D3EE]" />
              <span>Paste your script (optional)</span>
            </label>

            <div className="flex items-center gap-4 text-[14px] text-[#A1A1B5]">
              {scriptWordCount > 0 && (
                <span className="tabular-nums font-medium">
                  {scriptWordCount} {scriptWordCount === 1 ? 'word' : 'words'}
                </span>
              )}
              {scriptText.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeScriptText('')}
                  className="text-[#FB7185] font-bold hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <textarea
            id="paste-script-textarea"
            rows={4}
            value={scriptText}
            onChange={(e) => onChangeScriptText(e.target.value)}
            placeholder="Paste your prepared speech or outline here to see skipped words, improvised words, and % coverage after your run..."
            className="ds-input w-full px-4 py-3 text-[16px] resize-y"
          />
        </div>
      </div>

      {/* Primary Action Buttons */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Start Recording Button */}
          <button
            type="button"
            onClick={onStartRecording}
            className="ds-btn-primary gap-3 px-6 py-3 text-[16px]"
          >
            <Mic className="w-5 h-5 text-white" />
            <span>Start Recording</span>
          </button>

          {/* Upload Audio File Button */}
          <button
            type="button"
            onClick={onOpenUpload}
            className="ds-btn-secondary gap-3 px-6 py-3 text-[16px]"
          >
            <Upload className="w-5 h-5 text-[#F4F4F8]" />
            <span>Upload an audio file</span>
          </button>
        </div>

        {/* Try a Demo Session Button */}
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={onTryDemo}
            className="ds-btn-secondary gap-2 px-6 text-[14px]"
          >
            <Sparkles className="w-4 h-4 text-[#22D3EE]" />
            <span>
              No mic right now? <strong>Try a demo session</strong> with sample audio &amp; insights
            </span>
          </button>
        </div>
      </div>

      {/* Compact Capabilities Panel */}
      <div className="ds-card overflow-hidden">
        <button
          type="button"
          onClick={() => setIsCapabilitiesOpen((prev) => !prev)}
          aria-expanded={isCapabilitiesOpen}
          className="w-full min-h-[48px] flex items-center justify-between gap-4 px-6 py-4 text-left hover:bg-[#1E1E28] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-[#22D3EE] shrink-0" />
            <span className="font-display text-[16px] font-bold text-[#F4F4F8]">
              What SpeakSharp can and can&apos;t do
            </span>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-[#A1A1B5] shrink-0 transition-transform duration-200 ${
              isCapabilitiesOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isCapabilitiesOpen && (
          <div className="px-6 pb-6 pt-2 border-t border-white/[0.08] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-[16px] bg-[#34D399]/10 border border-[#34D399]/30 space-y-2">
                <div className="flex items-center gap-2 text-[14px] font-bold uppercase tracking-wider text-[#34D399]">
                  <Check className="w-4 h-4" />
                  <span>Can</span>
                </div>
                <ul className="space-y-2 text-[14px] text-[#F4F4F8] leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#34D399] shrink-0" />
                    <span>Count fillers and repeated words</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#34D399] shrink-0" />
                    <span>Measure pace and pauses over 1 second</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#34D399] shrink-0" />
                    <span>Measure pitch variation from the audio</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#34D399] shrink-0" />
                    <span>Show where each happens</span>
                  </li>
                </ul>
              </div>

              <div className="p-4 rounded-[16px] bg-[#FB7185]/10 border border-[#FB7185]/30 space-y-2">
                <div className="flex items-center gap-2 text-[14px] font-bold uppercase tracking-wider text-[#FB7185]">
                  <Ban className="w-4 h-4" />
                  <span>Can&apos;t</span>
                </div>
                <ul className="space-y-2 text-[14px] text-[#F4F4F8] leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#FB7185] shrink-0" />
                    <span>Judge content quality or emotion</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#FB7185] shrink-0" />
                    <span>Guarantee accuracy with heavy accents or background noise</span>
                  </li>
                </ul>
              </div>
            </div>

            <p className="text-[14px] text-[#A1A1B5]">
              Timestamps are approximate.
            </p>
          </div>
        )}
      </div>

      {/* Privacy Panel */}
      <div className="ds-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#34D399] shrink-0" />
            <h3 className="font-display text-[16px] font-bold text-[#F4F4F8]">
              Privacy
            </h3>
          </div>

          {onDeleteAllData && !isConfirmingDelete && (
            <button
              type="button"
              onClick={() => {
                setDataDeletedNotice(false);
                setIsConfirmingDelete(true);
              }}
              className="min-h-[48px] inline-flex items-center gap-2 px-4 rounded-full text-[14px] font-bold border border-[#FB7185]/30 bg-[#FB7185]/10 text-[#FB7185] hover:bg-[#FB7185]/20 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete all my data</span>
            </button>
          )}
        </div>

        <ul className="space-y-2 text-[14px] text-[#A1A1B5] leading-relaxed">
          <li className="flex items-start gap-2">
            <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#22D3EE] shrink-0" />
            <span>Audio is processed by Gemini to create a transcript.</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#22D3EE] shrink-0" />
            <span>Recordings and results are stored only in this browser.</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#22D3EE] shrink-0" />
            <span>Nothing is shared otherwise.</span>
          </li>
        </ul>

        {isConfirmingDelete && onDeleteAllData && (
          <div
            role="alertdialog"
            aria-label="Confirm delete all local data"
            className="p-4 rounded-[16px] bg-[#FB7185]/10 border border-[#FB7185]/30 space-y-4"
          >
            <p className="text-[14px] font-semibold text-[#FB7185] leading-relaxed">
              Delete all saved runs, recordings, scripts, custom fillers, and preferences from this browser? This cannot be undone.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsConfirmingDelete(false)}
                className="ds-btn-secondary px-4 text-[14px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteAllData();
                  setIsConfirmingDelete(false);
                  setDataDeletedNotice(true);
                }}
                className="min-h-[48px] inline-flex items-center gap-2 px-5 rounded-full text-[14px] font-bold bg-[#FB7185] text-[#0A0A0F] hover:brightness-95 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Confirm delete</span>
              </button>
            </div>
          </div>
        )}

        {dataDeletedNotice && (
          <div
            role="status"
            className="p-4 rounded-[16px] bg-[#34D399]/10 border border-[#34D399]/30 text-[14px] font-semibold text-[#34D399] flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>All saved runs, recordings, and settings in this browser have been deleted.</span>
          </div>
        )}
      </div>

      {/* Helpful student tips footer note */}
      <div className="ds-subcard p-4 text-[14px] text-[#A1A1B5] text-center leading-relaxed">
        <strong className="text-[#F4F4F8]">How it works:</strong> SpeakSharp records your rehearsal, runs a verbatim transcription with Gemini to catch all hesitation words and repeated phrases, and generates repeatable audio rhythm metrics in code.
      </div>
    </div>
  );
};
