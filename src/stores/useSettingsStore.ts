import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { BUILTIN_EQ_PRESETS, clampEqGain } from '../audio/EqualizerGraph';
import type { EqualizerPreset } from '../types/music';

export type ThemeMode = 'system' | 'light' | 'dark';

interface SettingsState {
  themeMode: ThemeMode;
  performanceMode: boolean;
  studioDspMode: boolean;
  eqEnabled: boolean;
  eqPresetId: string;
  eqGains: number[];
  bassBoostDb: number;
  customEqPresets: EqualizerPreset[];
  crossfadeSec: number;
  replayGainEnabled: boolean;
  replayGainAlbumMode: boolean;
  showRomanizedLyrics: boolean;
  autoplayEnabled: boolean;
  userName: string;
  youtubeApiKey: string;
  keepScreenAwakeYouTube: boolean;
  navidromeUploadKey: string;

  setThemeMode: (mode: ThemeMode) => void;
  setPerformanceMode: (v: boolean) => void;
  setStudioDspMode: (v: boolean) => void;
  setEqEnabled: (v: boolean) => void;
  selectEqPreset: (presetId: string) => void;
  setEqBand: (index: number, gainDb: number) => void;
  setBassBoostDb: (db: number) => void;
  saveCustomEqPreset: (name: string) => void;
  deleteCustomEqPreset: (id: string) => void;
  setCrossfadeSec: (sec: number) => void;
  setReplayGainEnabled: (v: boolean) => void;
  setReplayGainAlbumMode: (v: boolean) => void;
  setShowRomanizedLyrics: (v: boolean) => void;
  setAutoplayEnabled: (v: boolean) => void;
  setUserName: (name: string) => void;
  setYoutubeApiKey: (key: string) => void;
  setKeepScreenAwakeYouTube: (v: boolean) => void;
  setNavidromeUploadKey: (key: string) => void;
  applyImportedSettings: (settings: Record<string, unknown>, customPresets?: EqualizerPreset[]) => void;
}

export function applyThemeToDocument(mode: ThemeMode, performanceMode: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (mode === 'system') {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = mode;
  }
  root.classList.toggle('perf-mode', performanceMode);
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      themeMode: 'system',
      performanceMode: false,
      studioDspMode: false,
      eqEnabled: false,
      eqPresetId: 'flat',
      eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      bassBoostDb: 0,
      customEqPresets: [],
      crossfadeSec: 0,
      replayGainEnabled: true,
      replayGainAlbumMode: false,
      showRomanizedLyrics: true,
      autoplayEnabled: true,
      userName: '',
      youtubeApiKey: '',
      keepScreenAwakeYouTube: true,
      navidromeUploadKey: '',

      setThemeMode: (themeMode) => {
        set({ themeMode });
        applyThemeToDocument(themeMode, get().performanceMode);
      },

      setPerformanceMode: (performanceMode) => {
        set({ performanceMode });
        applyThemeToDocument(get().themeMode, performanceMode);
      },

      setStudioDspMode: (studioDspMode) => set({ studioDspMode }),
      setEqEnabled: (eqEnabled) => set({ eqEnabled }),

      selectEqPreset: (presetId) => {
        const all = [...BUILTIN_EQ_PRESETS, ...get().customEqPresets];
        const found = all.find((p) => p.id === presetId);
        if (!found) return;
        set({
          eqPresetId: found.id,
          eqGains: [...found.gains],
          bassBoostDb: found.bassBoostDb ?? 0,
        });
      },

      setEqBand: (index, gainDb) => {
        const next = [...get().eqGains];
        next[index] = clampEqGain(gainDb);
        set({ eqGains: next, eqPresetId: 'custom' });
      },

      setBassBoostDb: (db) =>
        set({ bassBoostDb: Math.max(0, Math.min(10, Math.round(db * 2) / 2)) }),

      saveCustomEqPreset: (name) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        const preset: EqualizerPreset = {
          id: `custom-${Date.now()}`,
          name: trimmed,
          gains: [...get().eqGains],
          bassBoostDb: get().bassBoostDb,
          isCustom: true,
        };
        set((s) => ({
          customEqPresets: [...s.customEqPresets, preset],
          eqPresetId: preset.id,
        }));
      },

      deleteCustomEqPreset: (id) =>
        set((s) => ({
          customEqPresets: s.customEqPresets.filter((p) => p.id !== id),
          eqPresetId: s.eqPresetId === id ? 'flat' : s.eqPresetId,
        })),

      setCrossfadeSec: (sec) => set({ crossfadeSec: Math.max(0, Math.min(12, Math.round(sec))) }),
      setReplayGainEnabled: (replayGainEnabled) => set({ replayGainEnabled }),
      setReplayGainAlbumMode: (replayGainAlbumMode) => set({ replayGainAlbumMode }),
      setShowRomanizedLyrics: (showRomanizedLyrics) => set({ showRomanizedLyrics }),
      setAutoplayEnabled: (autoplayEnabled) => set({ autoplayEnabled }),
      setUserName: (userName) => set({ userName }),
      setYoutubeApiKey: (youtubeApiKey) => set({ youtubeApiKey: youtubeApiKey.trim() }),
      setKeepScreenAwakeYouTube: (keepScreenAwakeYouTube) => set({ keepScreenAwakeYouTube }),
      setNavidromeUploadKey: (navidromeUploadKey) => set({ navidromeUploadKey: navidromeUploadKey.trim() }),

      applyImportedSettings: (settings, customPresets) => {
        set((s) => ({
          ...s,
          themeMode:
            settings.themeMode === 'light' || settings.themeMode === 'dark' || settings.themeMode === 'system'
              ? settings.themeMode
              : s.themeMode,
          crossfadeSec: typeof settings.crossfadeSec === 'number' ? settings.crossfadeSec : s.crossfadeSec,
          replayGainEnabled:
            typeof settings.replayGainEnabled === 'boolean' ? settings.replayGainEnabled : s.replayGainEnabled,
          showRomanizedLyrics:
            typeof settings.showRomanizedLyrics === 'boolean'
              ? settings.showRomanizedLyrics
              : s.showRomanizedLyrics,
          customEqPresets: Array.isArray(customPresets) ? customPresets : s.customEqPresets,
        }));
        const st = get();
        applyThemeToDocument(st.themeMode, st.performanceMode);
      },
    }),
    {
      name: 'imusic-settings-v1',
      onRehydrateStorage: () => (state) => {
        if (state) {
          applyThemeToDocument(state.themeMode, state.performanceMode);
        }
      },
    }
  )
);
