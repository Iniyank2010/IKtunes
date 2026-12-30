import React, { useEffect, useState } from 'react';
import { Check, ListMusic, Plus, X } from 'lucide-react';
import { PLAYLIST_ACCENTS } from '../data/catalog';
import type { Playlist, Track } from '../types/music';

interface PlaylistEditorModalProps {
  open: boolean;
  initialPlaylist?: Playlist | null;
  onClose: () => void;
  onSave: (data: { name: string; description: string; accentHex: string }) => void;
}

export const PlaylistEditorModal: React.FC<PlaylistEditorModalProps> = ({
  open,
  initialPlaylist,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [accentHex, setAccentHex] = useState(PLAYLIST_ACCENTS[0]);

  useEffect(() => {
    if (open) {
      setName(initialPlaylist?.name ?? '');
      setDescription(initialPlaylist?.description ?? '');
      setAccentHex(initialPlaylist?.accentHex ?? PLAYLIST_ACCENTS[0]);
    }
  }, [open, initialPlaylist]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({ name: name.trim(), description: description.trim(), accentHex });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={initialPlaylist ? 'Edit playlist' : 'Create playlist'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#120c20] p-6 shadow-2xl ik-animate-in"
      >
        <div className="flex items-center justify-between pb-4 border-b border-white/[0.06]">
          <h2 className="font-display text-lg font-semibold text-white">
            {initialPlaylist ? 'Edit Playlist' : 'Create Playlist'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/55 hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="playlist-name"
              className="block text-xs font-medium text-white/65 mb-1.5"
            >
              Playlist name
            </label>
            <input
              id="playlist-name"
              type="text"
              autoFocus
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Midnight Drive"
              className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-violet-400/70 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="playlist-desc"
              className="block text-xs font-medium text-white/65 mb-1.5"
            >
              Description (optional)
            </label>
            <textarea
              id="playlist-desc"
              rows={2}
              maxLength={180}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the mood of this playlist..."
              className="w-full resize-none rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-violet-400/70 focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-white/65 mb-2">
              Theme tint
            </span>
            <div className="flex items-center gap-2.5">
              {PLAYLIST_ACCENTS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setAccentHex(hex)}
                  aria-label={`Select color ${hex}`}
                  className={`h-8 w-8 rounded-full transition-transform ${
                    accentHex === hex
                      ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#120c20]'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2.5 text-sm font-medium text-white/65 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {initialPlaylist ? 'Save Changes' : 'Create'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface AddToPlaylistModalProps {
  track: Track | null;
  playlists: Playlist[];
  onClose: () => void;
  onAdd: (playlistId: string, trackId: string) => void;
  onCreateNew: () => void;
}

export const AddToPlaylistModal: React.FC<AddToPlaylistModalProps> = ({
  track,
  playlists,
  onClose,
  onAdd,
  onCreateNew,
}) => {
  if (!track) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add to playlist"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-white/[0.1] bg-[#120c20] p-5 shadow-2xl ik-animate-in"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.06]">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-white">
              Add to Playlist
            </h2>
            <p className="truncate text-xs text-white/50">{track.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/55 hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="ik-scroll mt-3 max-h-64 overflow-y-auto space-y-1">
          {playlists.length === 0 ? (
            <p className="py-6 text-center text-sm text-white/45">
              No playlists yet. Create your first one below.
            </p>
          ) : (
            playlists.map((pl) => {
              const included = pl.trackIds.includes(track.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  disabled={included}
                  onClick={() => {
                    onAdd(pl.id, track.id);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                    included
                      ? 'bg-violet-500/12 text-violet-200 cursor-default'
                      : 'text-white/85 hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <ListMusic
                      className="h-4 w-4 shrink-0"
                      style={{ color: pl.accentHex }}
                    />
                    <span className="truncate text-sm font-medium">{pl.name}</span>
                  </span>
                  {included ? (
                    <span className="inline-flex items-center gap-1 text-xs text-violet-300 shrink-0">
                      <Check className="h-3.5 w-3.5" />
                      Added
                    </span>
                  ) : (
                    <span className="tabular-nums text-xs text-white/38 shrink-0">
                      {pl.trackIds.length}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onCreateNew();
          }}
          className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.14] py-2.5 text-sm font-medium text-violet-200 transition-colors hover:border-violet-400/50 hover:bg-violet-500/10"
        >
          <Plus className="h-4 w-4" />
          New Playlist
        </button>
      </div>
    </div>
  );
};
