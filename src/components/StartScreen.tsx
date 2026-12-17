import React, { useRef, useState } from 'react';
import gameBanner from '../assets/images/aetheria_game_banner_1790511715234.jpg';
import pantheonEmblem from '../assets/images/god_avatar_pantheon_1790511705368.jpg';
import { ScenarioMode, ScenarioPresetId, WorldConfig } from '../types';
import { EPOCH_BOOKMARKS } from '../systems/civilizationAgeSystem.js';
import { CURATED_SCENARIOS } from '../simulation/modules/scenarios.js';

export interface SavedWorldMeta {
  exists: boolean;
  days: number;
  settlementsCount: number;
  agentsCount: number;
  scenario: ScenarioMode;
  startingEpoch?: number;
}

interface StartScreenProps {
  version: string;
  worldConfig: WorldConfig;
  onChangeWorldConfig: (next: WorldConfig) => void;
  savedMeta: SavedWorldMeta | null;
  onPlayNewGame: (scenario: ScenarioMode, worldConfig: WorldConfig) => void;
  onContinueSavedGame: () => void;
  onImportWorldFile: (file: File) => Promise<boolean> | void;
}

const RANDOM_WORDS = ['VALE', 'CROWN', 'FROST', 'EMBER', 'TIDE', 'RIDGE', 'AETHER', 'OASIS'];

export const StartScreen: React.FC<StartScreenProps> = ({
  version,
  worldConfig,
  onChangeWorldConfig,
  savedMeta,
  onPlayNewGame,
  onContinueSavedGame,
  onImportWorldFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const hasValidSave = Boolean(savedMeta && savedMeta.exists);

  const randomizeSeed = () => {
    const word = RANDOM_WORDS[Math.floor(Math.random() * RANDOM_WORDS.length)];
    const num = 1000 + Math.floor(Math.random() * 9000);
    onChangeWorldConfig({ ...worldConfig, seedInput: `${word}-${num}` });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="aetheria-start-title"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 sm:p-6 bg-[radial-gradient(circle_at_50%_35%,rgba(15,23,42,0.72)_0%,rgba(9,14,28,0.90)_100%)] backdrop-blur-sm pointer-events-auto"
    >
      <div className="w-full max-w-[1040px] max-h-[calc(100vh-32px)] sm:max-h-[calc(100vh-48px)] overflow-y-auto bg-slate-900/95 border border-slate-400/20 rounded-2xl p-5 sm:px-9 sm:py-8 shadow-[0_24px_64px_rgba(0,0,0,0.65)] text-slate-100 flex flex-col gap-6">
        {/* Main Two-Column Desktop Split (stacks cleanly on narrow screens) */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.12fr_0.96fr] gap-6 lg:gap-8 items-stretch">
          {/* Left Column: Title, Version, Brief Explanation & Primary Actions */}
          <div className="flex flex-col justify-between gap-5">
            <div>
              {/* Quiet Unboxed Metadata Header */}
              <div className="flex items-center gap-2.5 text-[13px] text-slate-400 mb-3 font-mono-tabular">
                <img
                  src={pantheonEmblem}
                  alt="Aetheria crest"
                  referrerPolicy="no-referrer"
                  className="w-[26px] h-[26px] rounded-md object-cover border border-amber-400/45 shrink-0"
                />
                <span>Version {version}</span>
                <span aria-hidden="true">·</span>
                <span>2.5D Emergent Civilization Simulator</span>
              </div>

              <h1
                id="aetheria-start-title"
                className="font-display text-[clamp(2.25rem,3.8vw,3.25rem)] font-bold leading-[1.08] tracking-tight text-slate-50 text-balance mb-3.5"
              >
                Aetheria
              </h1>

              <p className="text-[15px] leading-relaxed text-slate-300 max-w-[58ch]">
                Observe and guide autonomous civilizations across a living 2.5D isometric
                world. Watch citizens harvest growing forests and finite ore veins, build
                fortified cities, enact historical laws, weather era crises, and advance across
                all 10 human epochs from Stone Age tribes to Orbital civilizations.
              </p>
            </div>

            {/* Curated Scenario Presets */}
            <div>
              <div className="flex items-center justify-between mb-1.5 gap-2">
                <span className="text-xs font-semibold text-slate-400">
                  Curated Scenario
                </span>
              </div>
              {(() => {
                const activePresetId = (worldConfig.scenarioPreset || 'warring') as ScenarioPresetId;
                const activePreset =
                  CURATED_SCENARIOS.find((p: any) => p.id === activePresetId) || CURATED_SCENARIOS[0];
                return (
                  <div className="mb-3">
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                      {CURATED_SCENARIOS.map((preset: any) => {
                        const selected = preset.id === activePresetId;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              onChangeWorldConfig({
                                ...worldConfig,
                                scenarioPreset: preset.id as ScenarioPresetId,
                                terrainProfile: preset.worldConfig.terrainProfile as WorldConfig['terrainProfile'],
                                resourceRichness: preset.worldConfig.resourceRichness as WorldConfig['resourceRichness'],
                                startingSettlements: preset.worldConfig.startingSettlements,
                                startingEpoch: preset.worldConfig.startingEpoch,
                                disastersEnabled: preset.worldConfig.disastersEnabled,
                              })
                            }
                            title={`${preset.name} — ${preset.tagline}`}
                            className={`min-h-[38px] px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap overflow-hidden ${
                              selected
                                ? 'border-sky-400 bg-sky-500/18 text-sky-200'
                                : 'border-slate-400/15 bg-slate-800/50 text-slate-300 hover:border-slate-400/35'
                            }`}
                          >
                            <span className="shrink-0">{preset.icon}</span>
                            <span className="truncate">{preset.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    {activePreset && (
                      <div className="text-[11px] text-slate-400 mt-1 font-mono-tabular">
                        <span className="text-sky-300 font-semibold">{activePreset.name}</span>
                        {' · '}
                        <span>{activePreset.tagline}</span>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="flex items-center justify-between mb-2 gap-2">
                <span className="text-xs font-semibold text-slate-400">
                  Starting Era Bookmark · 10-Epoch History
                </span>
                <button
                  type="button"
                  onClick={() => setCustomizeOpen((prev) => !prev)}
                  className="bg-transparent border-0 text-sky-400 hover:text-sky-300 text-xs font-semibold cursor-pointer px-1 py-0.5"
                >
                  {customizeOpen ? '▾ Hide World Setup' : '▸ Customize World'}
                </button>
              </div>

              {(() => {
                const activeEpoch = worldConfig.startingEpoch ?? 1;
                const activeBookmark =
                  EPOCH_BOOKMARKS.find((b: any) => b.id === activeEpoch) || EPOCH_BOOKMARKS[0];
                return (
                  <div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                      {EPOCH_BOOKMARKS.map((bm: any) => {
                        const isSel = bm.id === activeEpoch;
                        return (
                          <button
                            key={bm.id}
                            type="button"
                            onClick={() => onChangeWorldConfig({ ...worldConfig, startingEpoch: bm.id })}
                            className={`min-h-[40px] px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap overflow-hidden ${
                              isSel
                                ? 'border-amber-400 bg-amber-500/16 text-amber-200'
                                : 'border-slate-400/15 bg-slate-800/50 text-slate-300 hover:border-slate-400/35'
                            }`}
                            title={`${bm.id}. ${bm.name} — ${bm.summary}`}
                          >
                            <span className="shrink-0">{bm.icon}</span>
                            <span className="truncate font-mono-tabular">
                              {bm.id}. {bm.shortLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {activeBookmark && (
                      <div className="text-[11.5px] text-slate-400 mt-1.5 font-mono-tabular">
                        <span className="text-amber-300 font-semibold">
                          Epoch {activeBookmark.id}: {activeBookmark.name}
                        </span>
                        {' · '}
                        <span>{activeBookmark.summary}</span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {customizeOpen && (
                <div className="mt-3 pt-3 border-t border-slate-400/15 flex flex-col gap-3 text-xs">
                  {/* World Seed Row */}
                  <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
                    <label htmlFor="world-seed-input" className="text-slate-300 font-semibold shrink-0">
                      World Seed
                    </label>
                    <div className="flex gap-2 flex-1 sm:max-w-[320px]">
                      <input
                        id="world-seed-input"
                        type="text"
                        value={worldConfig.seedInput}
                        onChange={(e) => onChangeWorldConfig({ ...worldConfig, seedInput: e.target.value })}
                        placeholder="Auto or enter custom seed..."
                        maxLength={32}
                        className="flex-1 min-h-[40px] px-3 rounded-lg bg-slate-950/75 border border-slate-400/25 text-slate-100 text-xs font-mono-tabular focus:outline-none focus:border-sky-400"
                      />
                      <button
                        type="button"
                        onClick={randomizeSeed}
                        className="min-h-[40px] px-3 rounded-lg bg-slate-800 border border-slate-400/25 text-slate-200 hover:bg-slate-700 text-xs font-semibold cursor-pointer shrink-0"
                      >
                        🎲 Randomize
                      </button>
                    </div>
                  </div>

                  {/* Map Dimensions & Terrain Profile */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <div className="text-slate-400 mb-1">Map Dimensions</div>
                      <div className="grid grid-cols-3 gap-1.5 font-mono-tabular">
                        {[
                          { label: '120×120', size: 120 },
                          { label: '160×160', size: 160 },
                          { label: '200×200', size: 200 },
                        ].map((opt) => {
                          const active = worldConfig.width === opt.size;
                          return (
                            <button
                              key={opt.size}
                              type="button"
                              onClick={() => onChangeWorldConfig({ ...worldConfig, width: opt.size, height: opt.size })}
                              className={`min-h-[40px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                active
                                  ? 'border-sky-400 bg-sky-400/15 text-sky-200'
                                  : 'border-slate-400/18 bg-slate-800/60 text-slate-300 hover:border-slate-400/35'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-slate-400 mb-1">Geography</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'continents', label: 'Continents' },
                            { id: 'archipelago', label: 'Islands' },
                            { id: 'highlands', label: 'Highlands' },
                          ] as const
                        ).map((opt) => {
                          const active = worldConfig.terrainProfile === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onChangeWorldConfig({ ...worldConfig, terrainProfile: opt.id })}
                              className={`min-h-[40px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                active
                                  ? 'border-sky-400 bg-sky-400/15 text-sky-200'
                                  : 'border-slate-400/18 bg-slate-800/60 text-slate-300 hover:border-slate-400/35'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Resource Abundance, Kingdoms & Disasters */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <div className="text-slate-400 mb-1">Resources</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'sparse', label: 'Sparse' },
                            { id: 'balanced', label: 'Balanced' },
                            { id: 'abundant', label: 'Rich' },
                          ] as const
                        ).map((opt) => {
                          const active = worldConfig.resourceRichness === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onChangeWorldConfig({ ...worldConfig, resourceRichness: opt.id })}
                              className={`min-h-[40px] px-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                active
                                  ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                                  : 'border-slate-400/18 bg-slate-800/60 text-slate-300 hover:border-slate-400/35'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-slate-400 mb-1">Kingdoms ({worldConfig.startingSettlements})</div>
                      <div className="grid grid-cols-5 gap-1 font-mono-tabular">
                        {[2, 3, 4, 5, 6].map((cnt) => {
                          const active = worldConfig.startingSettlements === cnt;
                          return (
                            <button
                              key={cnt}
                              type="button"
                              onClick={() => onChangeWorldConfig({ ...worldConfig, startingSettlements: cnt })}
                              className={`min-h-[40px] rounded-lg border text-xs font-bold cursor-pointer ${
                                active
                                  ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                                  : 'border-slate-400/18 bg-slate-800/60 text-slate-300 hover:border-slate-400/35'
                              }`}
                            >
                              {cnt}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-slate-400 mb-1">Disasters</div>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeWorldConfig({
                            ...worldConfig,
                            disastersEnabled: !worldConfig.disastersEnabled,
                          })
                        }
                        className={`w-full min-h-[40px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          worldConfig.disastersEnabled
                            ? 'border-amber-400/70 bg-amber-500/15 text-amber-200'
                            : 'border-slate-400/20 bg-slate-800/60 text-slate-400'
                        }`}
                      >
                        {worldConfig.disastersEnabled ? '🌋 Active (Seasons & Hazards)' : '🕊️ Calm (No Auto Disasters)'}
                      </button>
                    </div>
                  </div>

                  {/* World Population Cap Scale Presets */}
                  <div>
                    <div className="text-slate-400 mb-1">
                      Population Scale Cap ({(worldConfig.maxAgents ?? 500).toLocaleString()} max citizens)
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 font-mono-tabular">
                      {(
                        [
                          { cap: 500, label: '500 · Standard' },
                          { cap: 1500, label: '1,500 · Large' },
                          { cap: 4000, label: '4,000 · Colossal' },
                        ] as const
                      ).map((opt) => {
                        const active = (worldConfig.maxAgents ?? 500) === opt.cap;
                        return (
                          <button
                            key={opt.cap}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChangeWorldConfig({ ...worldConfig, maxAgents: opt.cap })}
                            className={`min-h-[40px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                              active
                                ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                                : 'border-slate-400/18 bg-slate-800/60 text-slate-300 hover:border-slate-400/35'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Primary Actions */}
            <div className="flex flex-col gap-2.5">
              <div className="flex gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => onPlayNewGame((worldConfig.scenarioPreset || 'warring') as ScenarioMode, worldConfig)}
                  className="flex-1 min-w-[200px] min-h-[44px] px-5 py-2.5 rounded-[10px] border border-rose-400/65 bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold cursor-pointer whitespace-nowrap shadow-[0_8px_20px_rgba(225,29,72,0.3)] transition-colors"
                >
                  Play New Game
                </button>

                <button
                  type="button"
                  disabled={!hasValidSave}
                  onClick={onContinueSavedGame}
                  title={
                    hasValidSave
                      ? 'Resume your most recent local save'
                      : 'Save a world in-game to enable Continue'
                  }
                  className={`flex-1 min-w-[200px] min-h-[44px] px-5 py-2.5 rounded-[10px] border text-sm font-semibold whitespace-nowrap transition-colors ${
                    hasValidSave
                      ? 'border-sky-400/50 bg-cyan-700/35 hover:bg-cyan-700/50 text-sky-100 cursor-pointer'
                      : 'border-slate-400/16 bg-slate-800/45 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  Continue Saved Game
                </button>
              </div>

              {/* Save status + JSON import */}
              <div className="flex items-center justify-between gap-3 text-xs text-slate-400 font-mono-tabular pt-0.5 flex-wrap">
                <span>
                  {hasValidSave && savedMeta ? (
                    <>
                      Saved World: Day {savedMeta.days + 1} · {savedMeta.settlementsCount}{' '}
                      societies · {savedMeta.agentsCount} citizens ·{' '}
                      {savedMeta.scenario === 'modern_nuclear'
                        ? 'Atomic Total War'
                        : (() => {
                            const epId = Math.max(1, Math.min(10, savedMeta.startingEpoch || 1));
                            const bm = EPOCH_BOOKMARKS.find((b: any) => b.id === epId);
                            return bm ? `Ep ${bm.id} · ${bm.shortLabel}` : '10-Epoch History';
                          })()}
                    </>
                  ) : (
                    'No local save found yet — start a new world or import a JSON snapshot.'
                  )}
                </span>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportWorldFile(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="bg-transparent border-0 text-sky-400 hover:text-sky-300 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 px-1.5 py-1"
                >
                  Import Save (.json)
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: World Artwork & Core Pillars */}
          <div className="flex flex-col justify-between gap-4">
            <div className="rounded-xl overflow-hidden border border-slate-400/20 bg-gradient-to-br from-slate-800 to-slate-900 aspect-video relative">
              {!bannerFailed ? (
                <img
                  src={gameBanner}
                  alt="Aetheria 2.5D isometric kingdoms, rivers, bridges, and harbors"
                  referrerPolicy="no-referrer"
                  onError={() => setBannerFailed(true)}
                  className="w-full h-full object-cover block"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400 text-[13px]">
                  2.5D Isometric World Preview
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-900/75 via-slate-900/10 to-transparent pointer-events-none" />
            </div>

            {/* 3 Concise Pillars separated by hairline dividers */}
            <div className="flex flex-col gap-3 pt-1">
              <div className="border-b border-slate-400/12 pb-2.5">
                <div className="text-[13px] font-bold text-slate-50 mb-0.5">
                  Living Ecology &amp; Multi-Tier Economy
                </div>
                <div className="text-xs text-slate-400 leading-normal">
                  Trees grow from saplings to ancient groves, ore veins exhaust permanently,
                  and hunters track roaming wildlife to supply workshops and granaries.
                </div>
              </div>

              <div className="border-b border-slate-400/12 pb-2.5">
                <div className="text-[13px] font-bold text-slate-50 mb-0.5">
                  Dynasties, Diplomacy &amp; Combined-Arms War
                </div>
                <div className="text-xs text-slate-400 leading-normal">
                  Trade and non-aggression pacts, proliferation sanctions, vassalage, siege
                  breaches, tanks, strike aircraft, and last-resort nuclear deterrence.
                </div>
              </div>

              <div>
                <div className="text-[13px] font-bold text-slate-50 mb-0.5">
                  Inspect, Follow &amp; Intervene
                </div>
                <div className="text-xs text-slate-400 leading-normal">
                  Click any citizen, mine, or city for live telemetry, follow individual
                  lives, shape the world with divine tools, or save &amp; export JSON snapshots.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Desktop Controls Footer */}
        <div className="border-t border-slate-400/12 pt-3.5 flex justify-between items-center flex-wrap gap-3 text-xs text-slate-400">
          <span>
            Desktop Controls: Drag map to pan · Mouse wheel to zoom · Keys 1–0 select tools ·
            Space pause/resume
          </span>
          <span>W Diplomacy · C Chancellery · Left-click any entity to inspect</span>
        </div>
      </div>
    </div>
  );
};
