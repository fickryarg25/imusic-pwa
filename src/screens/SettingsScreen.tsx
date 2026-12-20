import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  HardDrive,
  Moon,
  Smartphone,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { db, getStorageUsageSummary } from '../db/database';
import { clearAllOfflineBlobs } from '../db/opfsStorage';
import {
  exportIMusicBackup,
  importIMusicBackup,
  triggerJsonDownload,
  validateBackupPayload,
} from '../services/backupService';
import { useLibraryStore } from '../stores/useLibraryStore';
import { usePlayerStore } from '../stores/usePlayerStore';
import { useSettingsStore, type ThemeMode } from '../stores/useSettingsStore';
import { formatBytes } from '../utils/format';
import { ModalDialog } from '../components/common/ModalDialog';

interface SettingsScreenProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsScreen({ open, onClose }: SettingsScreenProps) {
  const themeMode = useSettingsStore((s) => s.themeMode);
  const performanceMode = useSettingsStore((s) => s.performanceMode);
  const studioDspMode = useSettingsStore((s) => s.studioDspMode);
  const autoplayEnabled = useSettingsStore((s) => s.autoplayEnabled);
  const userName = useSettingsStore((s) => s.userName);
  const youtubeApiKey = useSettingsStore((s) => s.youtubeApiKey);
  const keepScreenAwakeYouTube = useSettingsStore((s) => s.keepScreenAwakeYouTube);
  const customEqPresets = useSettingsStore((s) => s.customEqPresets);
  const crossfadeSec = useSettingsStore((s) => s.crossfadeSec);
  const replayGainEnabled = useSettingsStore((s) => s.replayGainEnabled);
  const showRomanizedLyrics = useSettingsStore((s) => s.showRomanizedLyrics);

  const setThemeMode = useSettingsStore((s) => s.setThemeMode);
  const setPerformanceMode = useSettingsStore((s) => s.setPerformanceMode);
  const setStudioDspMode = useSettingsStore((s) => s.setStudioDspMode);
  const setAutoplayEnabled = useSettingsStore((s) => s.setAutoplayEnabled);
  const setUserName = useSettingsStore((s) => s.setUserName);
  const setYoutubeApiKey = useSettingsStore((s) => s.setYoutubeApiKey);
  const setKeepScreenAwakeYouTube = useSettingsStore((s) => s.setKeepScreenAwakeYouTube);
  const applyImportedSettings = useSettingsStore((s) => s.applyImportedSettings);

  const refreshFromDb = useLibraryStore((s) => s.refreshFromDb);
  const syncAudioSettings = usePlayerStore((s) => s.syncAudioSettings);
  const showToast = usePlayerStore((s) => s.showToast);

  const backupInputRef = useRef<HTMLInputElement>(null);
  const [storageInfo, setStorageInfo] = useState({ usedBytes: 0, quotaBytes: 0, persisted: false });

  const isStandalonePwa =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true);

  useEffect(() => {
    if (open) {
      void getStorageUsageSummary().then(setStorageInfo);
    }
  }, [open]);

  const handleExportBackup = async () => {
    const payload = await exportIMusicBackup(customEqPresets, {
      themeMode,
      crossfadeSec,
      replayGainEnabled,
      showRomanizedLyrics,
    });
    triggerJsonDownload(payload);
    showToast('Exported iMusic JSON backup');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateBackupPayload(JSON.parse(text));
      const res = await importIMusicBackup(parsed);
      applyImportedSettings(parsed.settings, parsed.customEqPresets);
      await refreshFromDb();
      showToast(`Restored ${res.tracksRestored} tracks & ${res.playlistsRestored} playlists`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Backup restore failed');
    } finally {
      e.target.value = '';
    }
  };

  const handleClearCaches = async () => {
    await db.lyrics.clear();
    await db.artistArt.clear();
    await clearAllOfflineBlobs();
    await refreshFromDb();
    const updated = await getStorageUsageSummary();
    setStorageInfo(updated);
    showToast('Cleared cached lyrics, artwork & offline audio blobs');
  };

  return (
    <ModalDialog open={open} onClose={onClose} title="Settings" subtitle="iMusic PWA · Zero-Fee iPhone Edition">
      <div className="space-y-5">
        {/* iPhone PWA Install Status */}
        <section className="rounded-2xl bg-[var(--bg-secondary)] p-4 space-y-2">
          <div className="flex items-center gap-2.5">
            {isStandalonePwa ? (
              <CheckCircle2 size={20} className="text-[#34c759] shrink-0" />
            ) : (
              <Smartphone size={20} className="text-[#fa243c] shrink-0" />
            )}
            <div>
              <p className="text-[15px] font-bold">
                {isStandalonePwa ? 'Installed on Home Screen' : 'Install iMusic on iPhone'}
              </p>
              <p className="text-[12px] text-[var(--text-secondary)]">
                {isStandalonePwa
                  ? 'Running in standalone full-screen mode — never expires.'
                  : 'Open this HTTPS link in Safari → tap Share → "Add to Home Screen".'}
              </p>
            </div>
          </div>
        </section>

        {/* Appearance */}
        <section className="space-y-2.5">
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Appearance
          </h2>
          <div className="rounded-2xl bg-[var(--bg-secondary)] p-3.5 space-y-3.5">
            <div className="grid grid-cols-3 gap-1.5 bg-[var(--bg-primary)] p-1 rounded-xl text-[13px] font-semibold">
              {(
                [
                  { id: 'system', label: 'System', icon: Smartphone },
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'OLED Dark', icon: Moon },
                ] as Array<{ id: ThemeMode; label: string; icon: typeof Sun }>
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setThemeMode(id)}
                  className={`h-8 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer ${
                    themeMode === id ? 'bg-[#fa243c] text-white' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon size={14} />
                  {label}
                </button>
              ))}
            </div>

            <label className="block space-y-1">
              <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                Greeting Name (Home Screen)
              </span>
              <input
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="e.g. Fickry"
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
              />
            </label>

            <ToggleRow
              label="Performance Mode"
              description="Static Liquid Mesh background to save battery on older iPhones"
              checked={performanceMode}
              onChange={setPerformanceMode}
            />
          </div>
        </section>

        {/* Audio & Playback */}
        <section className="space-y-2.5">
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Audio &amp; Lock-Screen Playback
          </h2>
          <div className="rounded-2xl bg-[var(--bg-secondary)] p-3.5 space-y-3.5">
            <ToggleRow
              label="Studio 10-Band EQ Engine"
              description="Off = Direct iOS Lock-Screen mode (recommended for streams). On = Web Audio 10-band EQ."
              checked={studioDspMode}
              onChange={(v) => {
                setStudioDspMode(v);
                setTimeout(() => syncAudioSettings(), 0);
              }}
            />
            <ToggleRow
              label="Smart Autoplay"
              description="Keep music playing automatically when your queue finishes"
              checked={autoplayEnabled}
              onChange={setAutoplayEnabled}
            />
          </div>
        </section>

        {/* YouTube Official (Screen-On Mode) */}
        <section className="space-y-2.5">
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            YouTube Official (Screen-On Mode)
          </h2>
          <div className="rounded-2xl bg-[var(--bg-secondary)] p-3.5 space-y-3.5">
            <label className="block space-y-1">
              <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                YouTube Data API v3 Key (Free · Stored Locally)
              </span>
              <input
                type="password"
                value={youtubeApiKey}
                onChange={(e) => setYoutubeApiKey(e.target.value)}
                placeholder="AIzaSy… (optional; needed for Search & Charts)"
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
              />
            </label>
            <ToggleRow
              label="Keep Screen Awake in YouTube Mode"
              description="Uses iOS Safari Wake Lock so playback & karaoke lyrics continue uninterrupted"
              checked={keepScreenAwakeYouTube}
              onChange={(v) => {
                setKeepScreenAwakeYouTube(v);
                setTimeout(() => syncAudioSettings(), 0);
              }}
            />
          </div>
        </section>

        {/* Storage & Backup */}
        <section className="space-y-2.5">
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Storage &amp; Backup
          </h2>
          <div className="rounded-2xl bg-[var(--bg-secondary)] p-4 space-y-3">
            <div className="flex items-center justify-between text-[13px]">
              <span className="flex items-center gap-2 font-semibold">
                <HardDrive size={16} className="text-[#fa243c]" />
                On-Device Cache &amp; OPFS
              </span>
              <span className="tabular-nums text-[var(--text-secondary)]">
                {formatBytes(storageInfo.usedBytes)}
                {storageInfo.persisted ? ' · Persistent' : ''}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleExportBackup()}
                className="h-10 rounded-xl bg-[var(--bg-elevated)] font-semibold text-[13px] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download size={14} /> Export JSON
              </button>
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="h-10 rounded-xl bg-[var(--bg-elevated)] font-semibold text-[13px] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload size={14} /> Restore JSON
              </button>
              <input
                ref={backupInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportBackup(e)}
                className="hidden"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleClearCaches()}
              className="w-full h-10 rounded-xl bg-[var(--bg-primary)] text-[#fa243c] font-semibold text-[13px] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 size={14} /> Clear Offline Audio &amp; Lyrics Cache
            </button>
          </div>
        </section>
      </div>
    </ModalDialog>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-[14px] font-semibold">{label}</p>
        <p className="text-[12px] text-[var(--text-secondary)] leading-snug mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
          checked ? 'bg-[#34c759]' : 'bg-[var(--text-tertiary)]/40'
        }`}
      >
        <span
          className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
