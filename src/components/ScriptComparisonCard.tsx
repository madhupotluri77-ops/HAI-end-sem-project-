import React, { useMemo } from 'react';
import { compareScriptToTranscript } from '../utils/textAnalysis';
import { FileCheck2, MinusCircle, PlusCircle } from 'lucide-react';

interface ScriptComparisonCardProps {
  scriptText: string;
  transcript: string;
}

export const ScriptComparisonCard: React.FC<ScriptComparisonCardProps> = ({
  scriptText,
  transcript,
}) => {
  const comparison = useMemo(
    () => compareScriptToTranscript(scriptText, transcript),
    [scriptText, transcript]
  );

  if (comparison.totalScriptWords === 0) {
    return null;
  }

  const coverageStyle =
    comparison.coveragePercent >= 85
      ? 'text-[#125E40]'
      : comparison.coveragePercent >= 60
      ? 'text-[#7A4F00]'
      : 'text-[#9B1C20]';

  const coverageBadgeClass =
    comparison.coveragePercent >= 85
      ? 'bg-[#E7F6EF] text-[#125E40] border-[#1F9D6B]'
      : comparison.coveragePercent >= 60
      ? 'bg-[#FFF4D6] text-[#7A4F00] border-[#E8A317]'
      : 'bg-[#FDECEC] text-[#9B1C20] border-[#E5484D]';

  return (
    <div className="ds-card p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[12px] bg-[#FFF4E0] border border-[#14141A] text-[#14141A] inline-flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-[20px] font-bold text-[#14141A]">
              Script Comparison
            </h3>
            <p className="text-[14px] text-[#4A463F]">
              Word-by-word comparison between your pasted script and what you actually said
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <span className={`font-display text-[36px] font-bold leading-none tabular-nums ${coverageStyle}`}>
              {comparison.coveragePercent}%
            </span>
            <span className="block text-[12px] font-medium text-[#4A463F] mt-1">
              of script covered ({comparison.matchedCount}/{comparison.totalScriptWords})
            </span>
          </div>
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 text-[12px] font-bold px-3 py-1 rounded-full border ${coverageBadgeClass}`}
          >
            {comparison.coveragePercent >= 85 ? 'Strong match' : comparison.coveragePercent >= 60 ? 'Partial match' : 'Low match'} · {comparison.coveragePercent}%
          </span>
        </div>
      </div>

      {/* Summary Metrics + Legend */}
      <div className="ds-subcard flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-5 text-[14px]">
          <div className="inline-flex items-center gap-1.5 font-bold text-[#9B1C20]">
            <MinusCircle className="w-4 h-4 text-[#E5484D]" />
            <span>
              Skipped words: <strong className="tabular-nums">{comparison.skippedCount}</strong>
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 font-bold text-[#12372A]">
            <PlusCircle className="w-4 h-4 text-[#12372A]" />
            <span>
              Extra / improvised words: <strong className="tabular-nums">{comparison.extraCount}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[12px] font-semibold text-[#4A463F]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-[#FDECEC] border border-[#E5484D] inline-block" />
            <span>Skipped (strikethrough)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-[#FFD23F] border border-[#14141A] inline-block" />
            <span>Extra / improvised (yellow)</span>
          </span>
        </div>
      </div>

      {/* Inline Script vs Transcript Diff */}
      <div className="ds-subcard p-5 leading-[1.75] text-[16px] text-[#14141A]">
        {comparison.items.map((item, idx) => {
          const suffix = idx < comparison.items.length - 1 ? ' ' : '';

          if (item.status === 'skipped') {
            return (
              <React.Fragment key={`diff-${idx}`}>
                <span
                  title="Skipped word from script"
                  className="bg-[#FDECEC] text-[#9B1C20] border border-[#E5484D] px-1.5 py-0.5 rounded font-semibold line-through decoration-[#9B1C20]"
                >
                  {item.text}
                </span>
                {suffix}
              </React.Fragment>
            );
          }

          if (item.status === 'extra') {
            return (
              <React.Fragment key={`diff-${idx}`}>
                <span
                  title="Extra / improvised word spoken"
                  className="bg-[#FFD23F] text-[#14141A] border border-[#14141A] px-1.5 py-0.5 rounded font-semibold"
                >
                  {item.text}
                </span>
                {suffix}
              </React.Fragment>
            );
          }

          return (
            <React.Fragment key={`diff-${idx}`}>
              <span>{item.text}</span>
              {suffix}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
