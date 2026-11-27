import React from 'react';
import { Mic2, Moon, Sun, BarChart2, Home, LayoutDashboard } from 'lucide-react';
import { TalkTypeConfig } from '../types/speech';
import { formatTime } from '../config/talkTypes';


interface NavbarProps {
  currentScreen: 'setup' | 'record' | 'dashboard' | 'progress';
  onNavigate: (screen: 'setup' | 'record' | 'dashboard' | 'progress') => void;
  activeTalkConfig: TalkTypeConfig;
  hasAttempts: boolean;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentScreen,
  onNavigate,
  activeTalkConfig,
  hasAttempts,
  isDarkMode,
  onToggleDarkMode,
}) => {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-stone-200/80 dark:border-stone-800/80 bg-stone-50/90 dark:bg-stone-950/90 backdrop-blur-md transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        {/* Brand */}
        <div
          onClick={() => onNavigate('setup')}
          className="flex items-center gap-2.5 cursor-pointer select-none group"
        >
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
            <Mic2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-lg tracking-tight text-stone-900 dark:text-stone-50">
                SpeakSharp
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300">
                AI Coach
              </span>
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 -mt-0.5 hidden sm:block">
              Presentation rehearsal & feedback
            </p>
          </div>
        </div>

        {/* Navigation / Screen Switchers */}
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => onNavigate('setup')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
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
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  currentScreen === 'dashboard'
                    ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>Dashboard</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('progress')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  currentScreen === 'progress'
                    ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                <BarChart2 className="w-3.5 h-3.5" />
                <span>Progress</span>
              </button>
            </>
          )}

          {/* Talk Type badge */}
          <div className="hidden md:flex items-center pl-2 ml-1 border-l border-stone-200 dark:border-stone-800">
            <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
              Target: <strong className="font-semibold text-stone-800 dark:text-stone-200">{activeTalkConfig.name}</strong> ({formatTime(activeTalkConfig.targetDurationSeconds)})
            </span>
          </div>

          {/* Dark mode toggle */}
          <button
            type="button"
            onClick={onToggleDarkMode}
            title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="p-2 rounded-full text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors ml-1"
          >
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
};
