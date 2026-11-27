import React from 'react';
import {
  Mic2,
  Moon,
  Sun,
  BarChart2,
  Home,
  LayoutDashboard,
  ShieldCheck,
  User,
  ArrowLeft,
  Box,
} from 'lucide-react';
import { StudyGroup, TalkTypeConfig } from '../types/speech';
import { formatTime } from '../config/talkTypes';

interface NavbarProps {
  mode: 'student' | 'creator';
  onSwitchMode: (mode: 'student' | 'creator') => void;
  currentScreen: 'setup' | 'record' | 'dashboard' | 'progress';
  onNavigate: (screen: 'setup' | 'record' | 'dashboard' | 'progress') => void;
  activeTalkConfig: TalkTypeConfig;
  hasAttempts: boolean;
  participantId: string;
  studyGroup: StudyGroup;
  isDemoActive: boolean;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  isRoomExplorer: boolean;
  onToggleRoomExplorer: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  mode,
  onSwitchMode,
  currentScreen,
  onNavigate,
  activeTalkConfig,
  hasAttempts,
  participantId,
  studyGroup,
  isDemoActive,
  isDarkMode,
  onToggleDarkMode,
  isRoomExplorer,
  onToggleRoomExplorer,
}) => {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-stone-200 dark:border-stone-800 bg-stone-50/95 dark:bg-stone-950/95 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
        {/* Brand */}
        <div
          onClick={() => {
            if (mode === 'creator') {
              onSwitchMode('student');
            }
            onNavigate('setup');
          }}
          className="flex items-center gap-2.5 cursor-pointer select-none group shrink-0"
        >
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
            <Mic2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-lg tracking-tight text-stone-900 dark:text-stone-50">
                SpeakSharp
              </span>
              {mode === 'creator' ? (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300">
                  Creator
                </span>
              ) : (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300">
                  AI Coach
                </span>
              )}
              {mode === 'student' && isDemoActive && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  Demo data
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 -mt-0.5 hidden sm:block">
              {mode === 'creator'
                ? 'Instructor & creator records console'
                : 'Presentation rehearsal & feedback'}
            </p>
          </div>
        </div>

        {/* Navigation / Screen Switchers */}
        <div className="flex items-center gap-1 sm:gap-2">
          {mode === 'student' ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('setup')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  currentScreen === 'setup'
                    ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                <Home className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Setup</span>
              </button>

              {hasAttempts && (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('dashboard')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      currentScreen === 'dashboard'
                        ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    <LayoutDashboard className="w-3.5 h-3.5" />
                    <span>{studyGroup === 'Practice alone' ? 'Status' : 'Dashboard'}</span>
                  </button>

                  {studyGroup === 'Coach' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('progress')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                        currentScreen === 'progress'
                          ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
                          : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                      }`}
                    >
                      <BarChart2 className="w-3.5 h-3.5" />
                      <span>Progress</span>
                    </button>
                  )}
                </>
              )}

              {/* Student & Target summary */}
              <div className="hidden lg:flex items-center gap-2 pl-2 ml-1 border-l border-stone-200 dark:border-stone-800">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 px-2.5 py-1 rounded-full">
                  <User className="w-3 h-3 text-indigo-500" />
                  <span>{participantId.trim() ? participantId.trim() : 'Set Student ID'}</span>
                </span>
                <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                  {activeTalkConfig.name} ({formatTime(activeTalkConfig.targetDurationSeconds)})
                </span>
              </div>

              <button
                type="button"
                onClick={() => onSwitchMode('creator')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 transition-colors cursor-pointer ml-1"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span className="hidden sm:inline">Creator View</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onSwitchMode('student')}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Student Mode</span>
            </button>
          )}

          {/* 3D Presentation Room Explorer toggle */}
          <button
            type="button"
            onClick={onToggleRoomExplorer}
            title={isRoomExplorer ? 'Return to SpeakSharp workspace' : 'Explore the 3D Presentation Room'}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ml-1 cursor-pointer ${
              isRoomExplorer
                ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{isRoomExplorer ? 'Exit 3D' : '3D Room'}</span>
          </button>

          {/* Dark mode toggle */}
          <button
            type="button"
            onClick={onToggleDarkMode}
            title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="p-2 rounded-full text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors ml-1 cursor-pointer"
          >
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
};
