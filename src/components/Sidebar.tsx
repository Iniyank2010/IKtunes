import React from 'react';
import {
  Clock,
  CloudUpload,
  Disc3,
  Heart,
  History,
  Home,
  Library,
  ListMusic,
  LogIn,
  LogOut,
  Music2,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppView, Playlist } from '../types/music';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  view: AppView;
  playlists: Playlist[];
  favouriteCount: number;
  user: User | null;
  isAdmin?: boolean;
  emailVerified?: boolean;
  authBusy: boolean;
  hasLocalToImport: boolean;
  onNavigate: (next: AppView) => void;
  onCreatePlaylist: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onImportLocal: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  view,
  playlists,
  favouriteCount,
  user,
  isAdmin = false,
  emailVerified = false,
  authBusy,
  hasLocalToImport,
  onNavigate,
  onCreatePlaylist,
  onSignIn,
  onSignOut,
  onImportLocal,
}) => {
  const navItems: {
    id: AppView['kind'];
    label: string;
    icon: React.FC<{ className?: string }>;
    target: AppView;
    activeMatch?: AppView['kind'][];
  }[] = [
    { id: 'home', label: 'Home', icon: Home, target: { kind: 'home' } },
    { id: 'tamil', label: 'Tamil', icon: Music2, target: { kind: 'tamil' } },
    { id: 'old-tamil', label: 'Old Tamil', icon: History, target: { kind: 'old-tamil' } },
    { id: 'radio', label: 'Tamil FM', icon: Radio, target: { kind: 'radio' } },
    {
      id: 'albums',
      label: 'Albums',
      icon: Disc3,
      target: { kind: 'albums' },
      activeMatch: ['albums', 'album', 'movie'],
    },
    {
      id: 'artists',
      label: 'Artists',
      icon: Users,
      target: { kind: 'artists' },
      activeMatch: ['artists', 'artist'],
    },
    { id: 'search', label: 'Search', icon: Search, target: { kind: 'search' } },
    { id: 'library', label: 'Library', icon: Library, target: { kind: 'library' } },
  ];

  const personalItems: {
    id: AppView['kind'];
    label: string;
    icon: React.FC<{ className?: string }>;
    target: AppView;
    count?: number;
  }[] = [
    {
      id: 'favourites',
      label: 'Favourite Songs',
      icon: Heart,
      target: { kind: 'favourites' },
      count: favouriteCount,
    },
    {
      id: 'recent',
      label: 'Recently Played',
      icon: Clock,
      target: { kind: 'recent' },
    },
  ];

  return (
    <aside className="hidden md:flex w-[228px] lg:w-[252px] shrink-0 flex-col border-r border-white/[0.06] bg-[#050a16]/90">
      <div className="px-5 pt-6 pb-5">
        <button
          type="button"
          onClick={() => onNavigate({ kind: 'home' })}
          className="flex items-center focus-visible:outline-2 rounded-lg"
          aria-label="Go to IKtunes Home"
        >
          <BrandLogo />
        </button>
      </div>

      <nav className="px-3 space-y-1" aria-label="Primary navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.activeMatch
            ? item.activeMatch.includes(view.kind)
            : view.kind === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.target)}
              className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-violet-500/18 text-white'
                  : 'text-white/60 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <Icon
                className={`h-[18px] w-[18px] shrink-0 ${
                  active ? 'text-violet-300' : 'text-white/50'
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="mx-5 my-4 h-px bg-white/[0.06]" />

      <div className="px-3 space-y-1">
        <p className="px-3.5 pb-1 text-xs font-medium text-white/38">
          Your Collection
        </p>
        {personalItems.map((item) => {
          const Icon = item.icon;
          const active = view.kind === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.target)}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-violet-500/18 text-white'
                  : 'text-white/60 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    active ? 'text-violet-300' : 'text-white/50'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span className="tabular-nums text-xs text-white/38">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}

        {isAdmin && (
          <button
            type="button"
            onClick={() => onNavigate({ kind: 'admin' })}
            className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
              view.kind === 'admin'
                ? 'bg-sky-500/20 text-sky-100 border border-sky-400/25'
                : 'text-sky-200/75 hover:bg-sky-500/12 hover:text-sky-100'
            }`}
          >
            <ShieldCheck className="h-[18px] w-[18px] shrink-0 text-sky-300" />
            <span>API Usage</span>
          </button>
        )}
      </div>

      <div className="mt-5 flex items-center justify-between px-6 pb-2">
        <span className="text-xs font-medium text-white/38">Playlists</span>
        <button
          type="button"
          onClick={onCreatePlaylist}
          aria-label="Create playlist"
          title="Create playlist"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-white/55 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      <div className="ik-scroll flex-1 overflow-y-auto px-3 pb-4 space-y-0.5">
        {playlists.map((pl) => {
          const active = view.kind === 'playlist' && view.playlistId === pl.id;
          return (
            <button
              key={pl.id}
              type="button"
              onClick={() => onNavigate({ kind: 'playlist', playlistId: pl.id })}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-left text-sm transition-colors ${
                active
                  ? 'bg-white/[0.09] text-white'
                  : 'text-white/55 hover:bg-white/[0.04] hover:text-white/90'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <ListMusic
                  className="h-4 w-4 shrink-0"
                  style={{ color: active ? '#c4b5fd' : pl.accentHex }}
                />
                <span className="truncate">{pl.name}</span>
              </span>
              <span className="tabular-nums shrink-0 text-[11px] text-white/32">
                {pl.trackIds.length}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onCreatePlaylist}
          className="mt-2 w-full flex items-center gap-2.5 rounded-xl border border-dashed border-white/[0.1] px-3.5 py-2.5 text-sm font-medium text-white/55 transition-colors hover:border-violet-400/40 hover:bg-violet-500/10 hover:text-violet-200 whitespace-nowrap"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span>New Playlist</span>
        </button>
      </div>

      {/* Account, Install & Cloud Sync Footer */}
      <div className="shrink-0 border-t border-white/[0.06] p-3 space-y-2">
        <PWAInstallButton variant="full" />
        {user ? (
          <>
            {hasLocalToImport && (
              <button
                type="button"
                onClick={onImportLocal}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-violet-400/30 bg-violet-500/12 px-3 py-2 text-xs font-medium text-violet-200 transition-colors hover:bg-violet-500/20 whitespace-nowrap"
              >
                <CloudUpload className="h-3.5 w-3.5 shrink-0" />
                <span>Sync device library</span>
              </button>
            )}
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] px-2.5 py-2 hover:bg-white/[0.07] transition-colors">
              <button
                type="button"
                onClick={onSignIn}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                title="Open account settings"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-600/80 text-xs font-semibold text-white">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-white">
                    {user.displayName || 'Listener'}
                  </p>
                  <p className="truncate text-[10px] text-violet-300/80">
                    {isAdmin
                      ? 'Admin · API Access'
                      : emailVerified
                        ? 'Cloud synced'
                        : 'Verify email'}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                disabled={authBusy}
                aria-label="Sign out"
                title="Sign out"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/50 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={authBusy}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600/90 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shadow-[0_6px_20px_rgba(37,99,235,0.3)]"
          >
            <LogIn className="h-4 w-4 shrink-0" />
            <span>{authBusy ? 'Signing in...' : 'Sign in / Sign up'}</span>
          </button>
        )}
      </div>
    </aside>
  );
};
