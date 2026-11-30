import React from 'react';
import { Mic2, BarChart2, Home, LayoutDashboard } from 'lucide-react';
import { TalkTypeConfig } from '../types/speech';

interface NavbarProps {
  currentScreen: 'setup' | 'record' | 'dashboard' | 'progress';
  onNavigate: (screen: 'setup' | 'record' | 'dashboard' | 'progress') => void;
  activeTalkConfig: TalkTypeConfig;
  hasAttempts?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentScreen,
  onNavigate,
  activeTalkConfig,
}) => {
  const navItems: {
    id: 'setup' | 'dashboard' | 'progress';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'setup', label: 'Setup', icon: Home },
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'progress', label: 'Progress', icon: BarChart2 },
  ];

  return (
    <header className="sticky top-0 z-50 w-full border-b border-white/[0.08] bg-[#0A0A0F]/90 backdrop-blur-md text-[#F4F4F8]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Zone 1: Logo */}
        <button
          type="button"
          onClick={() => onNavigate('setup')}
          className="inline-flex items-center gap-2.5 min-h-[48px] px-2 rounded-full cursor-pointer select-none whitespace-nowrap shrink-0"
        >
          <span className="w-8 h-8 rounded-full bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white flex items-center justify-center shrink-0 shadow-sm shadow-indigo-500/20">
            <Mic2 className="w-4 h-4" />
          </span>
          <span className="font-display font-bold text-[20px] tracking-tight text-[#F4F4F8]">
            SpeakSharp
          </span>
        </button>

        {/* Zone 2: Primary Navigation (Setup, Dashboard, Progress) */}
        <nav className="flex items-center gap-2" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex items-center gap-2 min-h-[48px] px-4 rounded-full text-[14px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isActive
                    ? 'border-2 border-[#6366F1] bg-[#6366F1]/15 text-[#F4F4F8]'
                    : 'bg-[#15151C] text-[#A1A1B5] border-white/[0.08] hover:text-[#F4F4F8] hover:bg-[#1E1E28]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Current Target */}
        <div className="hidden md:flex items-center shrink-0 whitespace-nowrap px-4 min-h-[48px] rounded-full bg-[#15151C] border border-white/[0.08] text-[14px] text-[#A1A1B5]">
          <span className="text-[#A1A1B5] font-medium">Target:</span>
          <strong className="ml-1.5 font-display font-bold text-[#F4F4F8]">
            {activeTalkConfig.name}
          </strong>
        </div>
      </div>
    </header>
  );
};
