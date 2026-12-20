import { useState } from 'react';
import { Check, Info, RotateCcw, Save, Sliders, Sparkles } from 'lucide-react';
import {
  BUILTIN_EQ_PRESETS,
  EQ_LABELS,
  MAX_EQ_DB,
  MIN_EQ_DB,
} from '../../audio/EqualizerGraph';
import { usePlayerStore } from '../../stores/usePlayerStore';
import { useSettingsStore } from '../../stores/useSettingsStore';

export function EqualizerPanel() {
  const studioDspMode = useSettingsStore((s) => s.studioDspMode);
  const eqEnabled = useSettingsStore((s) => s.eqEnabled);
  const eqPresetId = useSettingsStore((s) => s.eqPresetId);
  const eqGains = useSettingsStore((s) => s.eqGains);
  const bassBoostDb = useSettingsStore((s) => s.bassBoostDb);
  const customEqPresets = useSettingsStore((s) => s.customEqPresets);
  const crossfadeSec = useSettingsStore((s) => s.crossfadeSec);
  const replayGainEnabled = useSettingsStore((s) => s.replayGainEnabled);
  const replayGainAlbumMode = useSettingsStore((s) => s.replayGainAlbumMode);

  const setStudioDspMode = useSettingsStore((s) => s.setStudioDspMode);
  const setEqEnabled = useSettingsStore((s) => s.setEqEnabled);
  const selectEqPreset = useSettingsStore((s) => s.selectEqPreset);
  const setEqBand = useSettingsStore((s) => s.setEqBand);
  const setBassBoostDb = useSettingsStore((s) => s.setBassBoostDb);
  const saveCustomEqPreset = useSettingsStore((s) => s.saveCustomEqPreset);
  const setCrossfadeSec = useSettingsStore((s) => s.setCrossfadeSec);
  const setReplayGainEnabled = useSettingsStore((s) => s.setReplayGainEnabled);
  const setReplayGainAlbumMode = useSettingsStore((s) => s.setReplayGainAlbumMode);

  const syncAudioSettings = usePlayerStore((s) => s.syncAudioSettings);
  const showToast = usePlayerStore((s) => s.showToast);

  const [newPresetName, setNewPresetName] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);

  const allPresets = [...BUILTIN_EQ_PRESETS, ...customEqPresets];

  const handleToggleDsp = (next: boolean) => {
    setStudioDspMode(next);
    if (next) setEqEnabled(true);
    setTimeout(() => syncAudioSettings(), 0);
    showToast(
      next
        ? 'Studio 10-Band EQ enabled (best for local & CORS streams)'
        : 'Lock-Screen Direct Mode enabled (100% iOS background reliable)'
    );
  };

  return (
    <div className="flex-1 overflow-y-auto no-scrollbar space-y-5 pb-4 text-white">
      {/* Studio DSP Mode Toggle Card */}
      <div className="rounded-[18px] bg-white/12 p-4 space-y-2.5 border border-white/12">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#fa243c] flex items-center justify-center">
              <Sliders size={18} />
            </div>
            <div>
              <p className="text-[15px] font-semibold">Studio 10-Band EQ Engine</p>
              <p className="text-[12px] text-white/70">
                {studioDspMode ? 'Web Audio DSP active' : 'Direct iOS Lock-Screen mode'}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={studioDspMode}
            onClick={() => handleToggleDsp(!studioDspMode)}
            className={`w-12 h-7 rounded-full transition-colors p-0.5 cursor-pointer ${
              studioDspMode ? 'bg-[#34c759]' : 'bg-white/25'
            }`}
          >
            <span
              className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                studioDspMode ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
        <p className="text-[11px] text-white/65 flex items-start gap-1.5 leading-relaxed">
          <Info size={13} className="shrink-0 mt-0.5" />
          Direct Mode guarantees unbroken iPhone Lock-Screen background streaming across all servers. Enable Studio EQ for 10-band shaping on local/OPFS &amp; CORS-enabled streams.
        </p>
      </div>

      {/* Presets Strip */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold uppercase tracking-wider text-white/70">
            EQ Presets
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSaveInput((v) => !v)}
              className="text-[12px] font-semibold text-white/85 flex items-center gap-1 cursor-pointer"
            >
              <Save size={13} /> Save
            </button>
            <button
              type="button"
              onClick={() => {
                selectEqPreset('flat');
                setTimeout(() => syncAudioSettings(), 0);
              }}
              className="text-[12px] font-semibold text-white/75 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={13} /> Flat
            </button>
          </div>
        </div>

        {showSaveInput && (
          <div className="flex gap-2">
            <input
              type="text"
              value={newPresetName}
              onChange={(e) => setNewPresetName(e.target.value)}
              placeholder="Preset name (e.g. AirPods Pro)"
              className="flex-1 h-9 px-3 rounded-xl bg-white/15 text-white placeholder:text-white/50 text-[13px] outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (!newPresetName.trim()) return;
                saveCustomEqPreset(newPresetName);
                setNewPresetName('');
                setShowSaveInput(false);
                showToast('Saved custom EQ preset');
              }}
              className="px-3 h-9 rounded-xl bg-[#fa243c] text-white text-[13px] font-semibold cursor-pointer"
            >
              <Check size={16} />
            </button>
          </div>
        )}

        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {allPresets.map((preset) => {
            const active = eqPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  selectEqPreset(preset.id);
                  if (!studioDspMode) setStudioDspMode(true);
                  setEqEnabled(true);
                  setTimeout(() => syncAudioSettings(), 0);
                }}
                className={`px-3.5 h-8 rounded-full text-[13px] font-semibold shrink-0 transition-colors cursor-pointer ${
                  active ? 'bg-white text-black' : 'bg-white/15 text-white/85 hover:bg-white/25'
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* 10-Band Interactive Equalizer Sliders */}
      <div className="rounded-[18px] bg-white/10 p-3.5 border border-white/10">
        <div className="grid grid-cols-10 gap-0.5 items-center text-center">
          {EQ_LABELS.map((label, idx) => {
            const val = eqGains[idx] ?? 0;
            return (
              <div key={label} className="flex flex-col items-center gap-1.5">
                <span className="text-[10px] font-semibold tabular-nums text-white/80">
                  {val > 0 ? `+${Math.round(val)}` : Math.round(val)}
                </span>
                <input
                  type="range"
                  min={MIN_EQ_DB}
                  max={MAX_EQ_DB}
                  step={0.5}
                  value={val}
                  aria-label={`${label} Hz equalizer band`}
                  aria-valuetext={`${val} decibels`}
                  onChange={(e) => {
                    setEqBand(idx, Number(e.target.value));
                    if (!studioDspMode) setStudioDspMode(true);
                    setEqEnabled(true);
                    setTimeout(() => syncAudioSettings(), 0);
                  }}
                  className="am-eq-slider"
                />
                <span className="text-[10px] font-medium text-white/65">{label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bass Boost, Crossfade & ReplayGain */}
      <div className="rounded-[18px] bg-white/10 p-4 space-y-4 border border-white/10">
        <div>
          <div className="flex justify-between text-[13px] font-medium mb-1">
            <span>Bass Boost (90 Hz Shelf)</span>
            <span className="tabular-nums text-white/80">+{bassBoostDb.toFixed(1)} dB</span>
          </div>
          <input
            type="range"
            min={0}
            max={10}
            step={0.5}
            value={bassBoostDb}
            aria-label="Bass Boost"
            style={
              {
                '--attr-min': 0,
                '--attr-max': 10,
                '--control-value': bassBoostDb,
              } as React.CSSProperties
            }
            onChange={(e) => {
              setBassBoostDb(Number(e.target.value));
              if (!studioDspMode) setStudioDspMode(true);
              setEqEnabled(true);
              setTimeout(() => syncAudioSettings(), 0);
            }}
            className="am-slider"
          />
        </div>

        <div>
          <div className="flex justify-between text-[13px] font-medium mb-1">
            <span>Crossfade (Foreground Transitions)</span>
            <span className="tabular-nums text-white/80">
              {crossfadeSec === 0 ? 'Off' : `${crossfadeSec}s`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={12}
            step={1}
            value={crossfadeSec}
            aria-label="Crossfade duration in seconds"
            style={
              {
                '--attr-min': 0,
                '--attr-max': 12,
                '--control-value': crossfadeSec,
              } as React.CSSProperties
            }
            onChange={(e) => {
              setCrossfadeSec(Number(e.target.value));
              setTimeout(() => syncAudioSettings(), 0);
            }}
            className="am-slider"
          />
        </div>

        <div className="flex items-center justify-between pt-1 border-t border-white/10">
          <div>
            <p className="text-[14px] font-semibold flex items-center gap-1.5">
              <Sparkles size={14} className="text-[#fa243c]" />
              Sound Check / ReplayGain
            </p>
            <p className="text-[12px] text-white/65">
              Normalize track loudness from embedded tags
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={replayGainEnabled}
            onClick={() => {
              setReplayGainEnabled(!replayGainEnabled);
              setTimeout(() => syncAudioSettings(), 0);
            }}
            className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
              replayGainEnabled ? 'bg-[#34c759]' : 'bg-white/25'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                replayGainEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {replayGainEnabled && (
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-white/75">Normalization Mode</span>
            <div className="flex bg-white/15 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => {
                  setReplayGainAlbumMode(false);
                  setTimeout(() => syncAudioSettings(), 0);
                }}
                className={`px-3 py-1 rounded-md font-semibold text-[12px] cursor-pointer ${
                  !replayGainAlbumMode ? 'bg-white text-black' : 'text-white/80'
                }`}
              >
                Track
              </button>
              <button
                type="button"
                onClick={() => {
                  setReplayGainAlbumMode(true);
                  setTimeout(() => syncAudioSettings(), 0);
                }}
                className={`px-3 py-1 rounded-md font-semibold text-[12px] cursor-pointer ${
                  replayGainAlbumMode ? 'bg-white text-black' : 'text-white/80'
                }`}
              >
                Album
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
