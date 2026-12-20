import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Heart,
  ListEnd,
  ListPlus,
  Loader2,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { searchMusicBrainzRecording, type MusicBrainzMatch } from '../../services/metadataApi';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { usePlayerStore } from '../../stores/usePlayerStore';
import type { Track } from '../../types/music';
import { ArtworkImage } from './ArtworkImage';
import { ModalDialog } from './ModalDialog';

interface TrackActionMenuProps {
  track: Track | null;
  onClose: () => void;
}

export function TrackActionMenu({ track, onClose }: TrackActionMenuProps) {
  const tracks = useLibraryStore((s) => s.tracks);
  const playlists = useLibraryStore((s) => s.playlists);
  const toggleFavorite = useLibraryStore((s) => s.toggleFavorite);
  const saveTrackToLibrary = useLibraryStore((s) => s.saveTrackToLibrary);
  const cacheTrackOffline = useLibraryStore((s) => s.cacheTrackOffline);
  const removeOfflineCopy = useLibraryStore((s) => s.removeOfflineCopy);
  const deleteTrackFromLibrary = useLibraryStore((s) => s.deleteTrackFromLibrary);
  const addTrackToPlaylist = useLibraryStore((s) => s.addTrackToPlaylist);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const updateTrackMetadata = useLibraryStore((s) => s.updateTrackMetadata);

  const playNext = usePlayerStore((s) => s.playNext);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const showToast = usePlayerStore((s) => s.showToast);

  const [mode, setMode] = useState<'actions' | 'playlist' | 'edit'>('actions');
  const [downloading, setDownloading] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  // Tag editor state
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editYear, setEditYear] = useState('');
  const [mbLoading, setMbLoading] = useState(false);
  const [mbMatches, setMbMatches] = useState<MusicBrainzMatch[]>([]);

  useEffect(() => {
    if (track) {
      setMode('actions');
      setEditTitle(track.title);
      setEditArtist(track.artist);
      setEditAlbum(track.album);
      setEditGenre(track.genre || '');
      setEditYear(track.year ? String(track.year) : '');
      setMbMatches([]);
    }
  }, [track]);

  if (!track) return null;

  const stored = tracks.find((t) => t.id === track.id);
  const effective = stored ?? track;
  const isFav = Boolean(effective.isFavorite);
  const isSaved = Boolean(stored);
  const isOffline = Boolean(effective.opfsFileKey);

  const handleDownloadOffline = async () => {
    setDownloading(true);
    try {
      await cacheTrackOffline(effective);
      showToast(`Downloaded "${effective.title}" for offline playback`);
      onClose();
    } catch {
      showToast('Offline download unavailable (server blocked CORS or offline)');
    } finally {
      setDownloading(false);
    }
  };

  const handleMusicBrainzLookup = async () => {
    setMbLoading(true);
    try {
      const matches = await searchMusicBrainzRecording(
        editTitle,
        editArtist,
        editAlbum,
        effective.durationSec
      );
      setMbMatches(matches);
      if (matches.length === 0) showToast('No MusicBrainz matches found');
    } catch {
      showToast('MusicBrainz lookup failed');
    } finally {
      setMbLoading(false);
    }
  };

  const handleSaveTags = async () => {
    await saveTrackToLibrary(effective);
    await updateTrackMetadata(effective.id, {
      title: editTitle.trim() || effective.title,
      artist: editArtist.trim() || effective.artist,
      album: editAlbum.trim() || effective.album,
      genre: editGenre.trim() || undefined,
      year: editYear ? Number.parseInt(editYear, 10) || undefined : undefined,
    });
    showToast('Track metadata updated');
    onClose();
  };

  return (
    <ModalDialog
      open={Boolean(track)}
      onClose={onClose}
      title={mode === 'playlist' ? 'Add to Playlist' : mode === 'edit' ? 'Edit Metadata' : effective.title}
      subtitle={mode === 'actions' ? `${effective.artist} · ${effective.album}` : undefined}
    >
      {mode === 'actions' && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-3 pb-3 mb-2 border-b border-[var(--separator)]">
            <ArtworkImage
              artworkUrl={effective.artworkUrl}
              artworkBlobKey={effective.artworkBlobKey}
              alt={effective.title}
              isLive={effective.isLive}
              className="w-12 h-12 rounded-xl"
            />
            <div className="min-w-0 flex-1 text-[12px] text-[var(--text-secondary)]">
              <p className="font-semibold text-[var(--text-primary)] truncate">{effective.title}</p>
              <p className="truncate">{effective.artist}</p>
              <p className="text-[11px] uppercase tracking-wide mt-0.5">
                {effective.source} {effective.format?.codec ? `· ${effective.format.codec}` : ''}
              </p>
            </div>
          </div>

          <ActionButton
            icon={<Play size={18} />}
            label="Play Next"
            onClick={() => {
              playNext(effective);
              onClose();
            }}
          />
          <ActionButton
            icon={<ListEnd size={18} />}
            label="Add to Queue"
            onClick={() => {
              addToQueue(effective);
              onClose();
            }}
          />
          <ActionButton
            icon={<Heart size={18} fill={isFav ? '#fa243c' : 'none'} className={isFav ? 'text-[#fa243c]' : ''} />}
            label={isFav ? 'Remove from Favorites' : 'Favorite'}
            onClick={async () => {
              const next = await toggleFavorite(effective);
              showToast(next ? 'Added to Favorites' : 'Removed from Favorites');
              onClose();
            }}
          />
          {!isSaved && (
            <ActionButton
              icon={<Plus size={18} />}
              label="Add to Library"
              onClick={async () => {
                await saveTrackToLibrary(effective);
                showToast('Added to Library');
                onClose();
              }}
            />
          )}
          <ActionButton
            icon={<ListPlus size={18} />}
            label="Add to a Playlist…"
            onClick={() => setMode('playlist')}
          />

          {!effective.isLive && !isOffline && effective.streamUrl && (
            <ActionButton
              icon={downloading ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
              label={downloading ? 'Downloading offline…' : 'Download Offline (OPFS)'}
              onClick={() => void handleDownloadOffline()}
            />
          )}

          {isOffline && effective.source !== 'local' && (
            <ActionButton
              icon={<Trash2 size={18} />}
              label="Remove Offline Download"
              onClick={async () => {
                await removeOfflineCopy(effective.id);
                showToast('Removed offline copy');
                onClose();
              }}
            />
          )}

          <ActionButton
            icon={<Edit3 size={18} />}
            label="Edit Info & MusicBrainz Match"
            onClick={() => setMode('edit')}
          />

          {isSaved && (
            <ActionButton
              icon={<Trash2 size={18} />}
              label="Delete from Library"
              destructive
              onClick={async () => {
                await deleteTrackFromLibrary(effective.id);
                showToast('Removed from Library');
                onClose();
              }}
            />
          )}
        </div>
      )}

      {mode === 'playlist' && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="New playlist name…"
              className="flex-1 h-11 px-3.5 rounded-xl bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[14px] outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                if (!newPlaylistName.trim()) return;
                await saveTrackToLibrary(effective);
                await createPlaylist(newPlaylistName, [effective.id], { artworkUrl: effective.artworkUrl });
                setNewPlaylistName('');
                showToast('Created playlist & added song');
                onClose();
              }}
              className="px-4 h-11 rounded-xl bg-[#fa243c] text-white font-semibold text-[14px] cursor-pointer"
            >
              Create
            </button>
          </div>

          <div className="divide-y divide-[var(--separator)]">
            {playlists.length === 0 ? (
              <p className="text-[14px] text-[var(--text-secondary)] py-6 text-center">
                No playlists yet. Create one above!
              </p>
            ) : (
              playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={async () => {
                    await addTrackToPlaylist(pl.id, effective);
                    showToast(`Added to "${pl.name}"`);
                    onClose();
                  }}
                  className="w-full py-3 flex items-center justify-between text-left cursor-pointer"
                >
                  <div>
                    <p className="text-[15px] font-semibold">{pl.name}</p>
                    <p className="text-[12px] text-[var(--text-secondary)]">{pl.trackIds.length} songs</p>
                  </div>
                  {pl.trackIds.includes(effective.id) && <Check size={18} className="text-[#fa243c]" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {mode === 'edit' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => void handleMusicBrainzLookup()}
            disabled={mbLoading}
            className="w-full h-10 rounded-xl bg-[var(--am-accent-soft)] text-[#fa243c] font-semibold text-[13px] flex items-center justify-center gap-2 cursor-pointer"
          >
            {mbLoading ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
            Auto-Match with MusicBrainz
          </button>

          {mbMatches.length > 0 && (
            <div className="rounded-xl bg-[var(--bg-secondary)] p-2.5 space-y-1.5 max-h-40 overflow-y-auto">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)] px-1">
                Tap a match to fill fields
              </p>
              {mbMatches.slice(0, 4).map((m) => (
                <button
                  key={m.recordingId}
                  type="button"
                  onClick={() => {
                    setEditTitle(m.title);
                    setEditArtist(m.artist);
                    if (m.album) setEditAlbum(m.album);
                    if (m.year) setEditYear(String(m.year));
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[var(--bg-elevated)] text-[13px] cursor-pointer"
                >
                  <p className="font-semibold truncate">{m.title}</p>
                  <p className="text-[12px] text-[var(--text-secondary)] truncate">
                    {m.artist} · {m.album || 'Single'} {m.year ? `(${m.year})` : ''} · {m.score}%
                  </p>
                </button>
              ))}
            </div>
          )}

          <div className="space-y-2.5">
            <Field label="Title" value={editTitle} onChange={setEditTitle} />
            <Field label="Artist" value={editArtist} onChange={setEditArtist} />
            <Field label="Album" value={editAlbum} onChange={setEditAlbum} />
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Genre" value={editGenre} onChange={setEditGenre} />
              <Field label="Year" value={editYear} onChange={setEditYear} />
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSaveTags()}
            className="w-full h-11 rounded-xl bg-[#fa243c] text-white font-semibold text-[15px] cursor-pointer mt-1"
          >
            Save Metadata
          </button>
        </div>
      )}
    </ModalDialog>
  );
}

function ActionButton({
  icon,
  label,
  onClick,
  destructive = false,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full h-12 px-3 rounded-xl flex items-center gap-3.5 text-[15px] font-medium hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer ${
        destructive ? 'text-[#fa243c]' : 'text-[var(--text-primary)]'
      }`}
    >
      <span className={destructive ? 'text-[#fa243c]' : 'text-[var(--text-secondary)]'}>{icon}</span>
      <span>{label}</span>
    </button>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block space-y-1">
      <span className="text-[12px] font-semibold text-[var(--text-secondary)]">{label}</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-10 px-3 rounded-xl bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[14px] outline-none"
      />
    </label>
  );
}
