import React from 'react';
import { ScenarioMode } from '../types';

interface ControlsHeaderProps {
  is25D: boolean;
  heightScaleLabel: string;
  isPaused: boolean;
  speed: number;
  onToggleView: () => void;
  onCycleHeight: () => void;
  onTogglePause: () => void;
  onCycleSpeed: () => void;
  onSetSpeed?: (speed: number) => void;
  onCenterCamera: () => void;
  onNextBattle?: () => void;
  activeClashCount?: number;
  onSpawnResources: () => void;
  onToggleSocieties: () => void;
  onToggleDiplomacy: () => void;
  onSave: () => void;
  onLoad: () => void;
  onExportWorld?: () => void;
  onImportWorld?: (file: File) => void;
  onToggleHelp: () => void;
  societiesOpen: boolean;
  diplomacyOpen: boolean;
  civilizationOpen?: boolean;
  onToggleCivilization?: () => void;
  summaryOpen?: boolean;
  onOpenSummary?: () => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
  ambientEnabled?: boolean;
  onToggleAmbient?: () => void;
  shakeEnabled?: boolean;
  onToggleShake?: () => void;
  warsCount?: number;
  treatiesCount?: number;
  scenario?: ScenarioMode;
  onChangeScenario?: (next: ScenarioMode) => void;
  onReturnToMenu?: () => void;
}

const baseBtn =
  'px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-md text-slate-200 cursor-pointer text-[11.5px] font-medium min-h-[30px] transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 hover:bg-slate-700';

const SPEED_OPTIONS: Array<{ label: string; value: number; title: string }> = [
  { label: '⏸', value: 0, title: 'Pause simulation (Space)' },
  { label: '0.5x', value: 0.5, title: 'Half speed (0.5x)' },
  { label: '1x', value: 1, title: 'Normal speed (1x)' },
  { label: '2x', value: 2, title: 'Fast forward (2x)' },
  { label: '4x', value: 4, title: 'Rapid history (4x)' },
  { label: '8x', value: 8, title: 'Epoch blitz (8x)' },
  { label: 'Max', value: 16, title: 'Maximum simulation speed at 60 FPS render' },
];

export const ControlsHeader: React.FC<ControlsHeaderProps> = ({
  is25D,
  heightScaleLabel,
  isPaused,
  speed,
  onToggleView,
  onCycleHeight,
  onTogglePause,
  onCycleSpeed,
  onSetSpeed,
  onCenterCamera,
  onNextBattle,
  activeClashCount = 0,
  onSpawnResources,
  onToggleSocieties,
  onToggleDiplomacy,
  onSave,
  onLoad,
  onExportWorld,
  onImportWorld,
  onToggleHelp,
  societiesOpen,
  diplomacyOpen,
  civilizationOpen = false,
  onToggleCivilization,
  summaryOpen = false,
  onOpenSummary,
  isMuted = false,
  onToggleMute,
  ambientEnabled = true,
  onToggleAmbient,
  shakeEnabled = true,
  onToggleShake,
  warsCount = 0,
  treatiesCount = 0,
  scenario = 'warring',
  onChangeScenario,
  onReturnToMenu,
}) => {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const effectiveSpeed = isPaused ? 0 : speed;

  return (
    <div className="bg-slate-900/88 backdrop-blur-md border border-white/12 px-2.5 py-1.5 rounded-xl flex items-center justify-start md:justify-end gap-1.5 pointer-events-auto shadow-xl flex-wrap max-w-full">
      <button
        className={`${baseBtn} ${
          is25D
            ? 'bg-sky-400/20 border-sky-400/50 text-sky-400 hover:bg-sky-400/30'
            : 'text-slate-400'
        }`}
        onClick={onToggleView}
        title="Switch between 2.5D Isometric and 2D Top-Down"
      >
        {is25D ? '📐 2.5D View' : '🗺️ 2D View'}
      </button>

      <button className={baseBtn} onClick={onCycleHeight} title="Cycle terrain 3D heights">
        ⛰️ {heightScaleLabel}
      </button>

      {onSetSpeed ? (
        <div
          className="inline-flex items-center rounded-md border border-slate-700 bg-slate-800/95 p-0.5 gap-0.5 shrink-0"
          role="group"
          aria-label="Simulation speed"
          title="Simulation Speed ([ / ] hotkeys, Space to Pause)"
        >
          {SPEED_OPTIONS.map((opt) => {
            const active =
              opt.value === 0 ? effectiveSpeed === 0 : Math.abs(effectiveSpeed - opt.value) < 0.01;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onSetSpeed(opt.value)}
                title={opt.title}
                className={`px-1.5 py-0.5 rounded text-[11px] font-semibold font-mono-tabular cursor-pointer transition-colors whitespace-nowrap shrink-0 min-h-[24px] ${
                  active
                    ? opt.value === 0
                      ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50'
                      : 'bg-sky-500/28 text-sky-300 border border-sky-400/55'
                    : 'text-slate-300 hover:bg-slate-700/80 border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <button className={baseBtn} onClick={onTogglePause}>
            {isPaused ? '▶️ Play' : '⏸️ Pause'}
          </button>

          <button className={baseBtn} onClick={onCycleSpeed}>
            ⚡ Speed ({speed}x)
          </button>
        </>
      )}

      <button className={baseBtn} onClick={onCenterCamera} title="Center on civilization">
        🎯 Center
      </button>

      {onNextBattle && (
        <button
          className={`${baseBtn} font-mono-tabular ${
            activeClashCount > 0
              ? 'bg-red-500/24 border-red-400/60 text-red-100 hover:bg-red-500/35'
              : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
          }`}
          onClick={onNextBattle}
          title="Jump camera to the fiercest active battle, siege, or clash (B)"
        >
          {activeClashCount > 0 ? `⚔️ Watch Action · ${activeClashCount}` : '⚔️ Watch Action'}
        </button>
      )}

      <button
        className={`${baseBtn} bg-green-500/25 border-green-500/50 text-green-300 hover:bg-green-500/35`}
        onClick={onSpawnResources}
        title="Spawn Wood, Water & Ore across the map"
      >
        🌱 Spawn Resources
      </button>

      <button
        className={`${baseBtn} ${societiesOpen ? 'bg-slate-700 border-sky-400' : ''}`}
        onClick={onToggleSocieties}
        title="Toggle Societies List"
      >
        🏛️ Societies
      </button>

      <button
        className={`${baseBtn} font-mono-tabular ${
          diplomacyOpen
            ? 'bg-slate-700 border-red-500'
            : warsCount > 0
              ? 'bg-red-500/16 border-red-500/50'
              : ''
        }`}
        onClick={onToggleDiplomacy}
        title="Toggle Diplomacy, Wars, Alliances & Treaties (W)"
      >
        ⚔️ Diplomacy
        {(warsCount > 0 || treatiesCount > 0) && (
          <span className={`text-[10px] font-bold ${warsCount > 0 ? 'text-red-300' : 'text-green-300'}`}>
            ({warsCount > 0 ? `${warsCount}⚔️` : ''}
            {warsCount > 0 && treatiesCount > 0 ? ' ' : ''}
            {treatiesCount > 0 ? `${treatiesCount}🤝` : ''})
          </span>
        )}
      </button>

      {onToggleCivilization && (
        <button
          className={`${baseBtn} text-amber-400 ${
            civilizationOpen ? 'bg-amber-500/25 border-amber-500' : 'border-amber-500/40'
          }`}
          onClick={onToggleCivilization}
          title="Open Full-Screen Civilization, Dynasties, Wonders & War Room (C)"
        >
          👑 Chancellery
        </button>
      )}

      {onOpenSummary && (
        <button
          className={`${baseBtn} text-sky-300 ${
            summaryOpen ? 'bg-sky-500/25 border-sky-400' : 'border-sky-400/35'
          }`}
          onClick={onOpenSummary}
          title="Open World Summary & Milestones"
        >
          🌌 Summary
        </button>
      )}

      <button className={baseBtn} onClick={onSave} title="Save world state to storage">
        💾 Save
      </button>

      <button className={baseBtn} onClick={onLoad} title="Load world state from storage">
        📂 Load
      </button>

      {onExportWorld && (
        <button className={baseBtn} onClick={onExportWorld} title="Export full world snapshot as JSON">
          Export JSON
        </button>
      )}

      {onImportWorld && (
        <>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportWorld(file);
              e.target.value = '';
            }}
          />
          <button
            className={baseBtn}
            onClick={() => fileInputRef.current?.click()}
            title="Import exported world JSON snapshot"
          >
            Import JSON
          </button>
        </>
      )}

      {onToggleMute && (
        <button
          className={`${baseBtn} ${
            isMuted ? 'text-slate-400 border-slate-700' : 'text-sky-400 border-sky-400/40'
          }`}
          onClick={onToggleMute}
          title={isMuted ? 'Sound Muted. Click to enable WebAudio SFX' : 'Sound Enabled. Click to mute'}
        >
          {isMuted ? '🔇 Muted' : '🔊 Sound'}
        </button>
      )}

      {onToggleAmbient && (
        <button
          type="button"
          aria-pressed={ambientEnabled && !isMuted}
          className={`${baseBtn} ${
            ambientEnabled && !isMuted
              ? 'text-emerald-300 border-emerald-400/40'
              : 'text-slate-400 border-slate-700'
          }`}
          onClick={onToggleAmbient}
          title={ambientEnabled ? 'Ambient World Soundscape On. Click to mute ambient' : 'Ambient World Soundscape Off'}
        >
          {ambientEnabled && !isMuted ? '🎧 Ambient' : '🔇 Ambient'}
        </button>
      )}

      {onToggleShake && (
        <button
          className={`${baseBtn} ${
            shakeEnabled ? 'text-amber-300 border-amber-400/40' : 'text-slate-400 border-slate-700'
          }`}
          onClick={onToggleShake}
          title={shakeEnabled ? 'Camera Impact Shake On. Click to disable' : 'Camera Impact Shake Off'}
        >
          {shakeEnabled ? '📳 Shake' : '📴 No Shake'}
        </button>
      )}

      {onChangeScenario && (
        <select
          value={scenario}
          onChange={(e) => onChangeScenario(e.target.value as ScenarioMode)}
          title="Start a fresh world in a Curated Scenario or Epoch 8 Atomic Total War"
          className={`${baseBtn} ${
            scenario === 'modern_nuclear' || scenario === 'atomic_cold_war'
              ? 'bg-lime-500/16 border-lime-500/50 text-lime-300'
              : 'bg-slate-800 border-slate-700 text-slate-200'
          }`}
        >
          <option value="warring" className="bg-slate-900 text-slate-50">
            ⚔️ Warring Kingdoms
          </option>
          <option value="island_armada" className="bg-slate-900 text-slate-50">
            ⛵ Island Armada
          </option>
          <option value="atomic_cold_war" className="bg-slate-900 text-slate-50">
            ☢️ Atomic Cold War
          </option>
          <option value="golden_builders" className="bg-slate-900 text-slate-50">
            🏛️ Golden Renaissance
          </option>
          <option value="shattered_tribes" className="bg-slate-900 text-slate-50">
            🔥 Shattered Tribes
          </option>
          <option value="modern_nuclear" className="bg-slate-900 text-slate-50">
            💥 Atomic Total War
          </option>
        </select>
      )}

      <button className={baseBtn} onClick={onToggleHelp} title="Divine Instructions Guide">
        ❓ Guide
      </button>

      {onReturnToMenu && (
        <button
          className={`${baseBtn} border-slate-400/35 text-slate-300`}
          onClick={onReturnToMenu}
          title="Return to Title Screen (New Game / Continue)"
        >
          🏠 Menu
        </button>
      )}
    </div>
  );
};
