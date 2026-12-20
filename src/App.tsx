import { useEffect, useState } from 'react';
import { MiniPlayer } from './components/layout/MiniPlayer';
import { TabBar } from './components/layout/TabBar';
import { TrackActionMenu } from './components/common/TrackActionMenu';
import { SmartPlaylistModal } from './components/library/SmartPlaylistModal';
import { NowPlayingSheet } from './components/player/NowPlayingSheet';
import { YouTubePlayerHost } from './components/player/YouTubePlayerHost';
import { HomeScreen } from './screens/HomeScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { SearchScreen } from './screens/SearchScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StatsReplayScreen } from './screens/StatsReplayScreen';
import { StreamScreen } from './screens/StreamScreen';
import { useLibraryStore } from './stores/useLibraryStore';
import { usePlayerStore } from './stores/usePlayerStore';
import { applyThemeToDocument, useSettingsStore } from './stores/useSettingsStore';
import type { TabId, Track } from './types/music';

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [smartMixOpen, setSmartMixOpen] = useState(false);
  const [menuTrack, setMenuTrack] = useState<Track | null>(null);

  const hydrate = useLibraryStore((s) => s.hydrate);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const toastMessage = usePlayerStore((s) => s.toastMessage);
  const themeMode = useSettingsStore((s) => s.themeMode);
  const performanceMode = useSettingsStore((s) => s.performanceMode);

  useEffect(() => {
    applyThemeToDocument(themeMode, performanceMode);
    void hydrate();
  }, [hydrate, themeMode, performanceMode]);

  const bottomPadding = currentTrack
    ? 'calc(var(--tab-bar-height) + var(--mini-player-height) + var(--safe-bottom) + 28px)'
    : 'calc(var(--tab-bar-height) + var(--safe-bottom) + 20px)';

  return (
    <div className="min-h-dvh bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <main
        className="max-w-lg mx-auto px-4"
        style={{
          paddingTop: 'calc(var(--safe-top) + 6px)',
          paddingBottom: bottomPadding,
        }}
      >
        {activeTab === 'home' && (
          <HomeScreen
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenStats={() => setStatsOpen(true)}
            onOpenSmartPlaylist={() => setSmartMixOpen(true)}
            onOpenTrackMenu={setMenuTrack}
            onGoToStream={() => setActiveTab('stream')}
          />
        )}

        {activeTab === 'stream' && <StreamScreen onOpenTrackMenu={setMenuTrack} />}

        {activeTab === 'library' && (
          <LibraryScreen
            onOpenTrackMenu={setMenuTrack}
            onOpenSmartPlaylist={() => setSmartMixOpen(true)}
            onGoToStreamSources={() => setActiveTab('stream')}
          />
        )}

        {activeTab === 'search' && <SearchScreen onOpenTrackMenu={setMenuTrack} />}
      </main>

      {/* Persistent Glass Mini Player & Apple Music Bottom Tab Bar */}
      <MiniPlayer />
      <TabBar activeTab={activeTab} onSelect={setActiveTab} />

      {/* Fullscreen Liquid Mesh Now Playing Sheet & Persistent Official YouTube Player */}
      <NowPlayingSheet onOpenTrackMenu={() => currentTrack && setMenuTrack(currentTrack)} />
      <YouTubePlayerHost />

      {/* Native <dialog> Modals */}
      <TrackActionMenu track={menuTrack} onClose={() => setMenuTrack(null)} />
      <SmartPlaylistModal open={smartMixOpen} onClose={() => setSmartMixOpen(false)} />
      <StatsReplayScreen open={statsOpen} onClose={() => setStatsOpen(false)} />
      <SettingsScreen open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      {/* Floating iOS Status Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 inset-x-4 z-50 flex justify-center pointer-events-none"
          style={{ paddingTop: 'var(--safe-top)' }}
        >
          <div className="am-glass px-4 py-2.5 rounded-full shadow-xl text-[13px] font-semibold text-[var(--text-primary)] max-w-sm text-center">
            {toastMessage}
          </div>
        </div>
      )}
    </div>
  );
}
