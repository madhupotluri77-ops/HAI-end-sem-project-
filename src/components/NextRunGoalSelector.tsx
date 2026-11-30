import React, { useState, useEffect } from 'react';
import { SpeechAttempt, NextRunGoal, GoalMetricId } from '../types/speech';
import { generateNextRunGoalOptions } from '../utils/scoreCalculator';
import { formatTime } from '../config/talkTypes';
import { Target, Check, SlidersHorizontal, PenLine, CheckCircle2 } from 'lucide-react';

interface NextRunGoalSelectorProps {
  attempt: SpeechAttempt;
  savedGoal?: NextRunGoal | null;
  onSaveGoal: (goal: NextRunGoal) => void;
}

export const NextRunGoalSelector: React.FC<NextRunGoalSelectorProps> = ({
  attempt,
  savedGoal,
  onSaveGoal,
}) => {
  const options = React.useMemo(() => generateNextRunGoalOptions(attempt), [attempt]);

  const [editingOptionId, setEditingOptionId] = useState<string | null>(null);
  const [editMinVal, setEditMinVal] = useState<string>('');
  const [editMaxVal, setEditMaxVal] = useState<string>('');

  const [customText, setCustomText] = useState<string>('');
  const [customMetric, setCustomMetric] = useState<GoalMetricId>('custom');
  const [customNumeric, setCustomNumeric] = useState<string>('');
  const [showCustomForm, setShowCustomForm] = useState<boolean>(false);

  // Sync if user already saved a custom text goal on this attempt
  useEffect(() => {
    if (savedGoal?.isCustomText) {
      setCustomText(savedGoal.label);
      setCustomMetric(savedGoal.metricId);
      if (savedGoal.targetValue !== undefined) {
        setCustomNumeric(String(savedGoal.targetValue));
      }
    } else {
      setCustomText('');
      setCustomMetric('custom');
      setCustomNumeric('');
    }
    setEditingOptionId(null);
  }, [attempt.id, savedGoal?.id]);

  const startEditingOption = (opt: NextRunGoal, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingOptionId(opt.id);
    setEditMinVal(opt.targetValue !== undefined ? String(opt.targetValue) : '');
    setEditMaxVal(opt.targetMax !== undefined ? String(opt.targetMax) : '');
  };

  const formatCustomOptionLabel = (opt: NextRunGoal, minNum: number, maxNum?: number): string => {
    switch (opt.metricId) {
      case 'fillers':
        return `Fillers under ${minNum}`;
      case 'pace':
        return maxNum !== undefined ? `Pace ${minNum}–${maxNum} WPM` : `Pace ${minNum} WPM`;
      case 'duration':
        if (opt.comparator === 'gte') return `Reach ${formatTime(minNum)} duration`;
        if (opt.comparator === 'lte') return `Finish within ${formatTime(minNum)}`;
        return maxNum !== undefined
          ? `Duration ${formatTime(minNum)}–${formatTime(maxNum)}`
          : `Reach ${formatTime(minNum)} duration`;
      case 'pauses':
        return `Longest pause under ${minNum}s`;
      case 'repetition':
        return minNum === 0 ? '0 false starts' : `False starts ≤ ${minNum}`;
      case 'vocal_variation':
        return `Vocal score ${minNum}+`;
      default:
        return opt.label;
    }
  };

  const handleSaveCustomValue = (opt: NextRunGoal) => {
    const parsedMin = Number(editMinVal);
    if (!Number.isFinite(parsedMin) || parsedMin < 0) return;

    const hasRange = opt.comparator === 'range';
    const parsedMax = hasRange ? Number(editMaxVal) : undefined;
    if (hasRange && (!Number.isFinite(parsedMax) || (parsedMax as number) < parsedMin)) return;

    const updatedGoal: NextRunGoal = {
      ...opt,
      id: `${opt.metricId}-custom-${parsedMin}${parsedMax !== undefined ? `-${parsedMax}` : ''}`,
      targetValue: parsedMin,
      targetMax: parsedMax,
      label: formatCustomOptionLabel(opt, parsedMin, parsedMax),
    };

    onSaveGoal(updatedGoal);
    setEditingOptionId(null);
  };

  const handleSaveFreeformCustomGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customText.trim();
    if (!trimmed) return;

    const parsedNumeric = customNumeric.trim() !== '' ? Number(customNumeric) : undefined;
    const validMetric =
      customMetric !== 'custom' && parsedNumeric !== undefined && Number.isFinite(parsedNumeric)
        ? customMetric
        : 'custom';

    const comparatorForMetric = (): NextRunGoal['comparator'] => {
      if (validMetric === 'fillers' || validMetric === 'pauses') return 'lt';
      if (validMetric === 'repetition') return 'lte';
      if (validMetric === 'vocal_variation' || validMetric === 'duration' || validMetric === 'pace') {
        return 'gte';
      }
      return undefined;
    };

    const goal: NextRunGoal = {
      id: `goal-custom-${Date.now()}`,
      metricId: validMetric,
      label: trimmed,
      comparator: comparatorForMetric(),
      targetValue: validMetric !== 'custom' ? parsedNumeric : undefined,
      isCustomText: true,
    };

    onSaveGoal(goal);
    setShowCustomForm(false);
  };

  return (
    <div className="ds-card p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[12px] bg-[#FFF4E0] border border-[#14141A] text-[#14141A] inline-flex items-center justify-center shrink-0">
            <Target className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-[20px] font-bold text-[#14141A]">
              Set Your Goal for Run #{attempt.attemptNumber + 1}
            </h3>
            <p className="text-[14px] text-[#4A463F]">
              Top 3 targets from your metrics furthest from ideal — select one, adjust a value, or write your own.
            </p>
          </div>
        </div>

        {savedGoal && (
          <div className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#E7F6EF] border border-[#1F9D6B] text-[14px] font-bold text-[#125E40]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Saved: {savedGoal.label}</span>
          </div>
        )}
      </div>

      {/* 3 Generated Goal Options */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {options.map((opt, idx) => {
          const isSelected =
            savedGoal &&
            !savedGoal.isCustomText &&
            (savedGoal.id === opt.id || savedGoal.metricId === opt.metricId);
          const isEditing = editingOptionId === opt.id;
          const displayLabel = isSelected && savedGoal ? savedGoal.label : opt.label;

          return (
            <div
              key={opt.id}
              onClick={() => {
                if (!isEditing) onSaveGoal(opt);
              }}
              className={`rounded-[16px] p-5 border transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
                isSelected
                  ? 'border-[#14141A] bg-[#FFD23F] text-[#14141A]'
                  : 'border-[#14141A] bg-[#FFF9EE] hover:bg-[#FFF4E0] text-[#14141A]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[#4A463F]">
                    Option #{idx + 1}
                  </span>
                  {isSelected && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#14141A] text-[#FFF4E0] text-[12px] font-bold">
                      <Check className="w-3.5 h-3.5" />
                      Selected
                    </span>
                  )}
                </div>

                <p className="font-display text-[18px] font-bold text-[#14141A]">
                  {displayLabel}
                </p>
              </div>

              {isEditing ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="pt-3 border-t border-[#14141A]/20 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step={opt.metricId === 'pauses' ? '0.1' : '1'}
                      min="0"
                      value={editMinVal}
                      onChange={(e) => setEditMinVal(e.target.value)}
                      aria-label="Custom target value"
                      className="ds-input w-full px-3 py-2 text-[14px] font-bold tabular-nums"
                    />
                    {opt.comparator === 'range' && (
                      <>
                        <span className="text-[14px] text-[#4A463F]">–</span>
                        <input
                          type="number"
                          min="0"
                          value={editMaxVal}
                          onChange={(e) => setEditMaxVal(e.target.value)}
                          aria-label="Custom max value"
                          className="ds-input w-full px-3 py-2 text-[14px] font-bold tabular-nums"
                        />
                      </>
                    )}
                    <span className="text-[12px] font-bold text-[#4A463F] shrink-0">
                      {opt.unit}
                    </span>
                  </div>
                  {opt.metricId === 'duration' && Number.isFinite(Number(editMinVal)) && (
                    <p className="text-[12px] text-[#12372A] font-bold">
                      Preview: {formatTime(Number(editMinVal))}
                      {opt.comparator === 'range' && Number.isFinite(Number(editMaxVal))
                        ? `–${formatTime(Number(editMaxVal))}`
                        : ''}
                    </p>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingOptionId(null)}
                      className="ds-btn-secondary text-[14px]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveCustomValue(opt)}
                      className="ds-btn-primary text-[14px]"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#14141A]/20">
                  <span className="text-[12px] font-bold text-[#14141A]">
                    {isSelected ? 'Goal active' : 'Click to select'}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => startEditingOption(opt, e)}
                    className="ds-btn-secondary gap-1.5 px-4 text-[12px]"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Custom value</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Custom Goal Section */}
      <div>
        {!showCustomForm ? (
          <button
            type="button"
            onClick={() => setShowCustomForm(true)}
            className="ds-btn-secondary gap-2 text-[14px]"
          >
            <PenLine className="w-4 h-4 text-[#14141A]" />
            <span>
              {savedGoal?.isCustomText
                ? `Edit custom goal ("${savedGoal.label}")`
                : 'Or write your own custom goal'}
            </span>
          </button>
        ) : (
          <form
            onSubmit={handleSaveFreeformCustomGoal}
            className="ds-subcard p-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-6">
                <label className="block text-[12px] font-bold uppercase tracking-wider text-[#4A463F] mb-2">
                  Your Custom Goal
                </label>
                <input
                  type="text"
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  placeholder='e.g. "Keep fillers under 4" or "Pause before CTA"'
                  className="ds-input w-full px-4 py-2 text-[14px] font-semibold"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[12px] font-bold uppercase tracking-wider text-[#4A463F] mb-2">
                  Track Metric (optional)
                </label>
                <select
                  value={customMetric}
                  onChange={(e) => setCustomMetric(e.target.value as GoalMetricId)}
                  className="ds-input w-full px-3 py-2 text-[14px] font-semibold cursor-pointer"
                >
                  <option value="custom" className="bg-[#FFFFFF] text-[#14141A]">
                    Self-check on next run
                  </option>
                  <option value="fillers" className="bg-[#FFFFFF] text-[#14141A]">
                    Fillers (&lt; target)
                  </option>
                  <option value="pace" className="bg-[#FFFFFF] text-[#14141A]">
                    Pace WPM (≥ target)
                  </option>
                  <option value="duration" className="bg-[#FFFFFF] text-[#14141A]">
                    Duration sec (≥ target)
                  </option>
                  <option value="pauses" className="bg-[#FFFFFF] text-[#14141A]">
                    Max pause sec (&lt; target)
                  </option>
                  <option value="repetition" className="bg-[#FFFFFF] text-[#14141A]">
                    False starts (≤ target)
                  </option>
                  <option value="vocal_variation" className="bg-[#FFFFFF] text-[#14141A]">
                    Vocal score (≥ target)
                  </option>
                </select>
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[12px] font-bold uppercase tracking-wider text-[#4A463F] mb-2">
                  Target Value
                </label>
                <input
                  type="number"
                  step={customMetric === 'pauses' ? '0.1' : '1'}
                  min="0"
                  disabled={customMetric === 'custom'}
                  value={customNumeric}
                  onChange={(e) => setCustomNumeric(e.target.value)}
                  placeholder={customMetric === 'custom' ? 'N/A' : 'e.g. 4'}
                  className="ds-input w-full px-4 py-2 text-[14px] font-semibold disabled:opacity-45 tabular-nums"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCustomForm(false)}
                className="ds-btn-secondary text-[14px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!customText.trim()}
                className="ds-btn-primary text-[14px]"
              >
                Save Custom Goal
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
