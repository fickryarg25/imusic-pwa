import { useMemo, useState } from 'react';
import { Play, Save, Sparkles } from 'lucide-react';
import { generateSmartPlaylist } from '../../nlp/playlistIntentEngine';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { usePlayerStore } from '../../stores/usePlayerStore';
import { ArtworkImage } from '../common/ArtworkImage';
import { ModalDialog } from '../common/ModalDialog';

interface SmartPlaylistModalProps {
  open: boolean;
  onClose: () => void;
}

const PROMPT_IDEAS = [
  'Chill late night lo-fi',
  'Energetic workout electronic',
  'Sad acoustic songs',
  'Deep focus study jazz',
  'Upbeat party pop',
  'Favorite road trip mix',
];

export function SmartPlaylistModal({ open, onClose }: SmartPlaylistModalProps) {
  const libraryTracks = useLibraryStore((s) => s.tracks);
  const audiusTrending = useLibraryStore((s) => s.audiusTrending);
  const audiusUnderground = useLibraryStore((s) => s.audiusUnderground);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const saveTrackToLibrary = useLibraryStore((s) => s.saveTrackToLibrary);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const showToast = usePlayerStore((s) => s.showToast);

  const [prompt, setPrompt] = useState('');

  // Combine Library + Live Streaming pools so Smart Playlists work immediately even on Day 1!
  const candidatePool = useMemo(() => {
    const seen = new Set<string>();
    const combined = [...libraryTracks, ...audiusTrending, ...audiusUnderground];
    return combined.filter((t) => {
      if (t.isLive || seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  }, [libraryTracks, audiusTrending, audiusUnderground]);

  const result = useMemo(() => {
    if (!prompt.trim()) return null;
    return generateSmartPlaylist(prompt, candidatePool, 20);
  }, [prompt, candidatePool]);

  const handlePlay = () => {
    if (!result || result.tracks.length === 0) return;
    void playTrack(result.tracks[0], result.tracks);
    showToast(`Playing "${result.suggestedTitle}" (${result.tracks.length} songs)`);
    onClose();
  };

  const handleSave = async () => {
    if (!result || result.tracks.length === 0) return;
    for (const t of result.tracks) {
      await saveTrackToLibrary(t);
    }
    await createPlaylist(
      result.suggestedTitle,
      result.tracks.map((t) => t.id),
      {
        description: `Smart Mix: "${prompt.trim()}"`,
        isSmart: true,
        smartPrompt: prompt.trim(),
        artworkUrl: result.tracks[0]?.artworkUrl,
      }
    );
    showToast(`Saved Smart Playlist "${result.suggestedTitle}"`);
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Smart Mix Curator"
      subtitle="100% Offline NLP engine — no API key needed"
    >
      <div className="space-y-4">
        <div className="relative">
          <Sparkles size={16} className="absolute left-3.5 top-3.5 text-[#fa243c]" />
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder='Try "late night chill jazz" or "90s workout @130bpm"'
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[14px] outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PROMPT_IDEAS.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => setPrompt(idea)}
              className="px-3 py-1.5 rounded-full bg-[var(--bg-secondary)] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {idea}
            </button>
          ))}
        </div>

        {result && (
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[16px] font-bold">{result.suggestedTitle}</p>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  Matched {result.tracks.length} songs from {candidatePool.length} available tracks
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePlay}
                  disabled={result.tracks.length === 0}
                  className="px-3.5 h-9 rounded-full bg-[#fa243c] text-white text-[13px] font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <Play size={14} fill="currentColor" /> Play
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={result.tracks.length === 0}
                  className="px-3 h-9 rounded-full bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[13px] font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <Save size={14} /> Save
                </button>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-[var(--separator)] rounded-xl bg-[var(--bg-secondary)]/60 px-3">
              {result.tracks.slice(0, 8).map((t) => (
                <div key={t.id} className="flex items-center gap-2.5 py-2">
                  <ArtworkImage
                    artworkUrl={t.artworkUrl}
                    artworkBlobKey={t.artworkBlobKey}
                    alt={t.title}
                    className="w-9 h-9 rounded-md"
                    iconSize={14}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold truncate">{t.title}</p>
                    <p className="text-[11px] text-[var(--text-secondary)] truncate">
                      {t.artist} {t.genre ? `· ${t.genre}` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
