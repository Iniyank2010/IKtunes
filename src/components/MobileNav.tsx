import React from 'react';
import { Disc3, Home, Library, Music2, Search } from 'lucide-react';
import type { AppView } from '../types/music';

interface MobileNavProps {
  view: AppView;
  onNavigate: (next: AppView) => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({ view, onNavigate }) => {
  const tabs: {
    id: string;
    label: string;
    icon: React.FC<{ className?: string }>;
    target: AppView;
    isActive: boolean;
  }[] = [
    {
      id: 'home',
      label: 'Home',
      icon: Home,
      target: { kind: 'home' },
      isActive: view.kind === 'home',
    },
    {
      id: 'tamil',
      label: 'Tamil',
      icon: Music2,
      target: { kind: 'tamil' },
      isActive: view.kind === 'tamil',
    },
    {
      id: 'albums',
      label: 'Albums',
      icon: Disc3,
      target: { kind: 'albums' },
      isActive:
        view.kind === 'albums' ||
        view.kind === 'album' ||
        view.kind === 'movie' ||
        view.kind === 'artists' ||
        view.kind === 'artist',
    },
    {
      id: 'search',
      label: 'Search',
      icon: Search,
      target: { kind: 'search' },
      isActive: view.kind === 'search',
    },
    {
      id: 'library',
      label: 'Library',
      icon: Library,
      target: { kind: 'library' },
      isActive:
        view.kind === 'library' ||
        view.kind === 'playlist' ||
        view.kind === 'favourites' ||
        view.kind === 'recent',
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden shrink-0 border-t border-white/[0.08] ik-glass-strong pb-safe"
    >
      <div className="grid grid-cols-5 items-center h-[58px]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.target)}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-all active:scale-95 ${
                tab.isActive
                  ? 'text-sky-300'
                  : 'text-white/48 active:text-white/85'
              }`}
            >
              <Icon className="h-[20px] w-[20px]" />
              <span className="text-[10px] font-medium tracking-tight leading-none">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
