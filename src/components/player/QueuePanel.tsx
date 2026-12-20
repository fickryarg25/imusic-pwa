import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Infinity as InfinityIcon,
  Repeat,
  Repeat1,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { usePlayerStore } from '../../stores/usePlayerStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { formatDuration } from '../../utils/format';
import { ArtworkImage } from '../common/ArtworkImage';

export function QueuePanel() {
  const queue = usePlayerStore((s) => s.queue);
  const queueIndex = usePlayerStore((s) => s.queueIndex);
  const history = usePlayerStore((s) => s.history);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const sleepTimerEndsAt = usePlayerStore((s) => s.sleepTimerEndsAt);

  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);
  const jumpToQueueIndex = usePlayerStore((s) => s.jumpToQueueIndex);
  const moveQueueItem = usePlayerStore((s) => s.moveQueueItem);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const setSleepTimerMinutes = usePlayerStore((s) => s.setSleepTimerMinutes);

  const autoplayEnabled = useSettingsStore((s) => s.autoplayEnabled);
  const setAutoplayEnabled = useSettingsStore((s) => s.setAutoplayEnabled);

  const [view, setView] = useState<'upnext' | 'history'>('upnext');

  const sleepRemainingMin = sleepTimerEndsAt
    ? Math.max(1, Math.ceil((sleepTimerEndsAt - Date.now()) / 60_000))
    : null;

  return (
    <div className="flex flex-col flex-1 min-h-0 text-white">
      {/* Apple Music Shuffle / Repeat / Autoplay Pills */}
      <div className="grid grid-cols-3 gap-2 pb-3">
        <button
          type="button"
          onClick={toggleShuffle}
          className={`h-10 rounded-xl flex items-center justify-center gap-1.5 text-[13px] font-semibold transition-colors cursor-pointer ${
            shuffle ? 'bg-white text-black' : 'bg-white/15 text-white'
          }`}
        >
          <Shuffle size={15} />
          Shuffle
        </button>
        <button
          type="button"
          onClick={cycleRepeat}
          className={`h-10 rounded-xl flex items-center justify-center gap-1.5 text-[13px] font-semibold transition-colors cursor-pointer ${
            repeatMode !== 'off' ? 'bg-white text-black' : 'bg-white/15 text-white'
          }`}
        >
          {repeatMode === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
          {repeatMode === 'off' ? 'Repeat' : repeatMode === 'all' ? 'All' : 'One'}
        </button>
        <button
          type="button"
          onClick={() => setAutoplayEnabled(!autoplayEnabled)}
          className={`h-10 rounded-xl flex items-center justify-center gap-1.5 text-[13px] font-semibold transition-colors cursor-pointer ${
            autoplayEnabled ? 'bg-white text-black' : 'bg-white/15 text-white'
          }`}
        >
          <InfinityIcon size={16} />
          Autoplay
        </button>
      </div>

      {/* Sleep Timer Quick Bar */}
      <div className="flex items-center justify-between gap-2 rounded-xl bg-white/10 px-3 py-2 mb-3 text-[12px]">
        <span className="flex items-center gap-1.5 text-white/80 font-medium">
          <Clock size={14} />
          {sleepRemainingMin ? `Sleep in ${sleepRemainingMin}m` : 'Sleep Timer'}
        </span>
        <div className="flex items-center gap-1">
          {[15, 30, 60].map((min) => (
            <button
              key={min}
              type="button"
              onClick={() => setSleepTimerMinutes(min)}
              className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 font-semibold cursor-pointer"
            >
              {min}m
            </button>
          ))}
          {sleepRemainingMin && (
            <button
              type="button"
              onClick={() => setSleepTimerMinutes(null)}
              className="px-2 py-1 rounded-lg bg-[#fa243c] text-white font-semibold cursor-pointer"
            >
              Off
            </button>
          )}
        </div>
      </div>

      {/* Up Next / History Segmented Toggle */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex bg-white/12 rounded-lg p-0.5 text-[12px] font-semibold">
          <button
            type="button"
            onClick={() => setView('upnext')}
            className={`px-3 py-1 rounded-md cursor-pointer ${
              view === 'upnext' ? 'bg-white text-black' : 'text-white/80'
            }`}
          >
            Playing Next ({queue.length})
          </button>
          <button
            type="button"
            onClick={() => setView('history')}
            className={`px-3 py-1 rounded-md cursor-pointer ${
              view === 'history' ? 'bg-white text-black' : 'text-white/80'
            }`}
          >
            History ({history.length})
          </button>
        </div>
      </div>

      {/* Track List */}
      <div className="flex-1 overflow-y-auto no-scrollbar space-y-1 pb-4">
        {view === 'upnext' ? (
          queue.map((track, idx) => {
            const isCurrent = idx === queueIndex;
            return (
              <div
                key={`${track.id}-${idx}`}
                className={`flex items-center gap-2.5 px-2 py-2 rounded-xl transition-colors ${
                  isCurrent ? 'bg-white/18' : 'hover:bg-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void jumpToQueueIndex(idx)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <ArtworkImage
                    artworkUrl={track.artworkUrl}
                    artworkBlobKey={track.artworkBlobKey}
                    alt={track.title}
                    isLive={track.isLive}
                    className="w-10 h-10 rounded-lg"
                    iconSize={16}
                  />
                  <div className="min-w-0 flex-1">
                    <p className={`text-[14px] font-semibold truncate ${isCurrent ? 'text-[#ff6b7d]' : 'text-white'}`}>
                      {track.title}
                    </p>
                    <p className="text-[12px] text-white/65 truncate">
                      {track.artist} · {track.isLive ? 'LIVE' : formatDuration(track.durationSec)}
                    </p>
                  </div>
                </button>

                {!isCurrent && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveQueueItem(idx, idx - 1)}
                      disabled={idx === 0}
                      aria-label="Move up"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-white/65 hover:text-white disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveQueueItem(idx, idx + 1)}
                      disabled={idx === queue.length - 1}
                      aria-label="Move down"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-white/65 hover:text-white disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromQueue(idx)}
                      aria-label="Remove from queue"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-white/65 hover:text-[#ff6b7d] cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        ) : history.length === 0 ? (
          <p className="text-center text-[14px] text-white/65 py-10">No recently played tracks in this session yet.</p>
        ) : (
          history.map((track, idx) => (
            <button
              key={`hist-${track.id}-${idx}`}
              type="button"
              onClick={() => void playTrack(track, queue)}
              className="w-full flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
            >
              <ArtworkImage
                artworkUrl={track.artworkUrl}
                artworkBlobKey={track.artworkBlobKey}
                alt={track.title}
                isLive={track.isLive}
                className="w-10 h-10 rounded-lg"
                iconSize={16}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold truncate text-white">{track.title}</p>
                <p className="text-[12px] text-white/65 truncate">{track.artist}</p>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
