# Aetheria — Development Roadmap & Project Status
## Gamebreaking issues
- [x] **there ver error bug chek our code and fix all issues

## ✅ Phase 29 — Tactical Rail Convoys, SAM Radar Shield, Night Cityscapes, Ambient Audio & Curated Scenarios (COMPLETE · v1.28.0)
- [x] **Rail Logistics & SAM Radar Defense (`infrastructureSystem.js`, `fortificationSystem.js`, `nuclearAndEvents.js`, `building.js`)**: Added Epoch 7–10 `railConvoys` dispatch, cargo delivery, and wartime convoy raiding (`RAIL_CONVOY_RAIDED`), paired with active `radar_station` SAM air/drone and deterministic nuclear warhead interception (`tryInterceptNuclearStrike`, `RADAR_INTERCEPT`, `radarIntercepts` counter).
- [x] **Night City Lights, Air/Orbital Visuals & Unit Inspectors (`entitiesPass.js`, `overlaysPass.js`, `topDownPass.js`, `InspectorTrainView.tsx`, `InspectorAgentView.tsx`, `InspectorBuildingView.tsx`, `hudPass.js`, `worldSnapshot.ts`)**: Added `render25DTrain`, `renderNightCityLights`, `sam_intercept` / `orbital_beam` combat FX, clickable/followable Trains (`train`), wider air-unit selection (`drone`, `orbital_striker`), SAM counter badges, and live 60fps train selection reticles.
- [x] **Toggleable Ambient Soundscapes (`audio.ts`, `ControlsHeader.tsx`, `App.tsx`)**: Added gesture-gated filtered horizon wind + era/war/zoom-modulated harmonic drone toggled cleanly via `🎧 Ambient` / `🔇 Ambient` (`localStorage` persisted, silenced on Title Screen).
- [x] **Terrain Sculpting, Inspire Wonder & 5 Curated Scenarios (`worldState.js`, `simulation.js`, `godPowers.js`, `Dock.tsx`, `scenarios.js`, `StartScreen.tsx`)**: Added `🏔️ Raise` / `🕳️ Lower` terrain sculpting with protected settlement cores and `invalidateTerrainAt`, `🏛️ Inspire Wonder` divine tool, 5 Curated Start Screen Scenarios (`warring`, `island_armada`, `atomic_cold_war`, `golden_builders`, `shattered_tribes`), `tests/phase29_tactical_world_v128.mjs` (`40/40`), and `v1.28.0` release prep.

## ✅ Phase 28 — Smooth Keyboard Camera Navigation & Inspectable/Followable Fleets, Warbands & Wildlife (COMPLETE)
- [x] **Smooth Keyboard Panning & Dedicated Zoom Hotkeys (`renderer.js`, `App.tsx`, `GuideModal.tsx`)**: Added dt-scaled screen-space `ArrowUp/Down/Left/Right` (+ `Shift` 2× sprint) panning across both 2.5D Isometric and 2D Top-Down camera modes with automatic modal gating, moved `+ / =` and `- / _` to smooth camera zoom (`zoomBy`) while keeping `[ / ]` for simulation speed and `W` for Diplomacy.
- [x] **Inspectable & Followable Fleets, Warbands & Wildlife (`godPowers.js`, `worldSnapshot.ts`, `hudPass.js`, `InspectorPanel.tsx`, `InspectorVesselView.tsx`, `InspectorWarbandView.tsx`, `InspectorAnimalView.tsx`, `tests/phase28_camera_and_inspectables.mjs`)**: Added click hit-testing, hover previews for wild animals, dedicated inspector panels (including clickable warband squad rosters and home/target settlement links), themed 60fps selection reticles, live **Follow Camera** tracking for vessels, warbands, and wildlife, and verified via automated Phase 28 suite.

## ✅ Phase 27 — Epoch 1–10 Pacing, Strategic Infrastructure, MAD Deterrence & World Summary (COMPLETE)
- [x] **Moderate Epoch 1–10 Dwell Pacing & Reliable Wonders (`civilizationAgeSystem.js`, `tests/ten_epochs_history.mjs`)**: Added `EPOCH_MIN_DWELL_TICKS` per-epoch pacing and 35% knowledge carryover cap to eliminate cascading multi-epoch jumps, balanced Epoch 3–10 thresholds and scholar building rates, and protected Stage 2+ Great Wonders against premature stalls.
- [x] **Epoch 7–10 Strategic Infrastructure Priority (`settlementEconomy.js`)**: Reined in duplicate housing sprawl and prioritized first-of-type late-era buildings (`factory`, `research_lab`, `rail_depot`, `nuclear_plant`, `radar_station`, `missile_silo`, `data_hub`, `fusion_lab`) ahead of secondary housing.
- [x] **MAD Nuclear Deterrence & Espionage Balance (`diplomacySystem.js`, `espionageSystem.js`, `tests/modern_nuclear_total_war.mjs`)**: Fixed modulo sabotage rotation so AI spies don't lock every Epoch 8+ power out of MAD indefinitely, added `nuclear_stand_down` ultimatum handling, and balanced atomic escalation cooldowns and retaliation checks.
- [x] **Epoch Celebration Banner, World Summary & Map Clarity (`EpochCelebrationBanner.tsx`, `WorldSummaryModal.tsx`, `ControlsHeader.tsx`, `InspectorSettlementView.tsx`, `overlaysPass.js`)**: Added queued non-blocking milestone banners for world-first epochs and completed Wonders, full `WorldSummaryModal` (`🌌 Summary` + Epoch 10 auto-open), explicit `MAD Deterrence:` & `Epochs →` inspector controls, and screen-space collision culling across zoomed-out settlement plaques and action badges.

## ✅ Phase 26 — Live Map Heatmaps, Kingdom Action Badges & Performance Pass (COMPLETE · v1.27.0)
- [x] **7-Mode Live Map Heatmaps & Cached Lens Engine (`mapLensEngine.js`, `overlaysPass.js`, `topDownPass.js`, `MapLensBar.tsx`, `types.ts`)**: Expanded `MapOverlayMode` with **Density** (citizen hubs, road traffic corridors, warbands), **Prosperity** (per-capita granary health, trade wealth, Golden Ages, crises & famine alerts), and **Creed** (dominant faith spheres, temple halos, and doctrinal Schism/Concord chords) rendered via batched quantized grids in both 2.5D isometric and 2D top-down views with zero RNG usage and tick-level caching.
- [x] **Kingdom Action Badges, Corner Legend & Rich Hover Tooltips (`overlaysPass.js`, `MapLensLegend.tsx`, `worldUiStore.ts`, `renderer.js`, `App.tsx`)**: Added priority-sorted **Kingdom Action Badges** (*Under Siege*, *Wall Breached*, *Famine*, *Crisis*, *Marching to War*, *Unrest %*, *Golden Age*, *Wonder %*, *Epoch Ready*, *Trade Boom*, *Growing*) with screen-space overlap avoidance auto-displayed at mid/far zoom (`< 8.5`) or when paused, a compact **Corner Lens Legend** pairing color swatches with explicit labels and tabular world totals, and enriched settlement hover previews.
- [x] **Rendering & Simulation Performance Pass + 420 Pop Cap (`terrainPass.js`, `entitiesPass.js`, `structuresPass.js`, `agentDecision.js`, `agent.js`, `simulation.js`)**: Added offscreen mip-cached terrain chunks, zoom-adaptive LOD preserving close-up fidelity, zero-allocation batched drawing, scalar threat caching with full save/load determinism, throttled HUD snapshots for smooth `4x`/`8x` playback, and raised default late-game `maxAgents` capacity to `420`.

## ✅ Phase 25 — Naval Fleet Warfare, Era Warships & Interactive Map Lenses (COMPLETE · v1.26.0)
- [x] **Era-Scaled Warship Fleets & Naval Combat (`navalSystem.js`, `chronicleSystem.js`)**: Added zero-RNG `getWarshipBlueprint(eraId)` spanning 5 tiers (`War Longship`, `Armored Galley`, `Broadside Frigate`, `Steam Ironclad`, `Missile Destroyer`), dock warship commissioning during wartime & Epoch 6+ peacetime patrols, fleet-vs-fleet combat with naval projectiles & explosions, amphibious raid boat interception (safe survivor washing ashore), hostile trade barge commerce raiding (50% cargo plunder), Era 3+ coastal shore bombardment, home dock repair, and `WARSHIP_COMMISSIONED` / `NAVAL_BATTLE` / `VESSEL_SUNK` Chronicle entries.
- [x] **Interactive 4-Mode Map Lens Bar (`MapLensBar.tsx`, `overlaysPass.js`, `topDownPass.js`, `renderer.js`, `App.tsx`)**: Added read-only Canvas overlays across 2.5D and 2D views for **Standard**, **Diplomacy** (realm influence rings & labeled war/alliance/tension chords), **Epochs** (Era-colored badges & rings), and **Trade & Sea** (land caravan routes, cyan barge routes, dock halos, cargo badges & warship patrol/target vectors) with `M` hotkey cycling.
- [x] **Vessel Visuals, Broadside Audio & Polish (`entitiesPass.js`, `audio.ts`, `MiniMapRadar.tsx`, `renderer.js`, `GuideModal.tsx`, `phase25_naval_overlays.mjs`)**: Added bespoke 2.5D hull/sail/smokestack silhouettes for all 5 warship tiers with HP bars, cooldown-gated procedural broadside cannon & sea-spray SFX + camera shake on ship sinkings, vessel hover preview tooltips, MiniMap fleet/raid dots, Next Battle camera support for naval clashes, and deterministic `tests/phase25_naval_overlays.mjs` (`38/38` suites).

## ✅ Phase 24 — Living World History, Named Wars, Multi-Gen Dynasty Trees, Great Figures & Game-Feel Polish (COMPLETE · v1.25.0)
- [x] **Named Wars Archive & Persistent World Timeline (`diplomacySystem.js`, `nuclearAndEvents.js`, `chronicleSystem.js`)**: Enriched war records with deterministic historical titles (`title`, `startYear`, `endYear`, `eraName`, `nuclearStrikesCount`, `peakWarScore`, `battlesSummary`) and expanded `warHistory` capacity to `250`, paired with a persistent `600`-entry `milestones` archive wired to wars, eras, wonders, nuclear strikes, dynasties, coronations, and Great Figures (with legacy save backfill).
- [x] **Multi-Generation Lineages, Great Historical Figures & World Records (`dynastySystem.js`, `agent.js`, `historicalBiography.js`, `simulation.js`)**: Stamped full monarch death ticks, causes, usurper markers, consort links, and multi-generation ancestry across dynasties; added deterministic zero-RNG `evaluateGreatFigures` across 5 disciplines (`Monarch`, `General`, `Architect`, `Scholar`, `Prophet`) and read-only `getWorldHistoryAndRecords` World Records showcase.
- [x] **Chancellery Timeline, Pedigree SVG Tree & Game-Feel Polish (`TimelineAndRecordsTab.tsx`, `DynastiesTab.tsx`, `WarRoomTab.tsx`, `HeroesAndArchivesTab.tsx`, `audio.ts`, `renderer.js`, `MapHoverTooltip.tsx`, `ControlsHeader.tsx`, `App.tsx`)**: Added filterable **Timeline & Records** Chancellery tab, dynamic multi-generation SVG Pedigree Tree with zoom & clickable Noble Dossier inspector, cooldown-gated WebAudio cues, trauma-based camera shake (with toggle & `prefers-reduced-motion` support), spatial hover preview tooltips, direct segmented speed bar (`⏸`, `0.5x`–`8x`) with `[`/`]` hotkeys, and `tests/phase24_history_and_feel.mjs` (`37/37` suites).

## ✅ Phase 23 — Tactical Weapons, Formidable Armies, Lopsided Peace, Nuclear Targeting & Full-Engine Performance Sweep (COMPLETE · v1.24.0)
- [x] **Distinct Tactical Weapon Classes & Counters (`warfareSystem.js`, `combatSystem.js`, `tests/peace_nukes_weapons.mjs`)**: Added distinct combat archetypes for **Bowmen/Archers, Pikemen, Cavalry/Knights, Shield Warriors, and Basic/Vanguard Warriors** with specialized weapon damage, range, armor/defense, mobility, and tactical rock-paper-scissors counters.
- [x] **Formidable Army Mustering & Lopsided War Peace Treaties (`warfareSystem.js`, `diplomacySystem.js`, `tests/army_muster_viability.mjs`, `tests/peace_nukes_weapons.mjs`)**: Enforced meaningful offensive warband & home-defense mustering thresholds to eliminate hopeless micro-skirmishes, and enabled severely outmatched losers in one-sided wars to pursue timely peace treaties instead of endless attrition.
- [x] **Nuclear Strike Targeting & War Escalation (`civilizationAgeSystem.js`, `nuclearAndEvents.js`, `tests/peace_nukes_weapons.mjs`)**: Focused autonomous nuclear strikes on clustered houses near enemy settlements and approaching attacking warbands to raise wartime escalation stakes cleanly.
- [x] **Deep Dual-Round Performance Sweep (`worldState.js`, `weatherSystem.js`, `animalSystem.js`, `simulation.js`, `settlementEconomy.js`, `civilizationAgeSystem.js`, `governanceSystem.js`, `warfareSystem.js`, `diplomacySystem.js`, `craftingSystem.js`, `navalSystem.js`, `infrastructureSystem.js`, `agentDecision.js`, `agentExecution.js`, `renderer.js`, `passes/*`, `MiniMapRadar.tsx`, `worldSnapshot.ts`)**: Added per-tick O(B) building/wonder/diplomacy/religion/military caches, O(1) action dominance tracking, bounded active-tile radiation/scorch/fire scans, spatial-crossing animal pruning, Canvas 2D zoomed-out architectural & resource LOD, batched warband pips, and zero per-frame radial gradients while keeping 100% bit-exact determinism (`36/36` suites passing).

## ✅ Phase 22 — Frozen Lakes, Strategic Sabotage, City Growth & City Chronicles (COMPLETE · v1.23.0)
- [x] **Lakes Freeze / Flowing Rivers Stay Liquid (`worldState.js`, `simulationSerialization.js`, `weatherSystem.js`, `tests/phase15_features.mjs`)**: Added explicit `lakeTiles` terrain tracking so inland lakes freeze walkable during Winter/Blizzard and thaw in Spring/Clear while rivers stay flowing and impassable without bridges.
- [x] **Sabotage Nuclear Silos, Deterrence & Great Wonders (`building.js`, `civilizationAgeSystem.js`, `espionageSystem.js`, `diplomacySystem.js`, `nuclearAndEvents.js`, `WondersTab.tsx`, `DiplomacyPanel.tsx`)**: Added `sabotage_silo` and `sabotage_wonder` espionage operations plus strategic sabotage targeting missile silos, nuclear plants, radar stations, fusion/data hubs, castles, and heritage monuments — stripping Wonder buffs and knocking MAD counter-strikes & nuclear launch/enrichment offline.
- [x] **Organic City Growth, Interesting City Events & Imperial Chancellery City Chronicles (`cityEvents.js`, `settlementSystem.js`, `chronicleSystem.js`, `CitiesHistoryTab.tsx`, `InspectorSettlementView.tsx`, `tests/ten_epochs_history.mjs`)**: Boosted housing-backed urban growth strictly inside `maxAgents`, added 14 deterministic urban events (artisan booms, trade fairs, scholar treatises, baby booms, renaissances, harbor regattas, tax protests, expos), tracked persistent per-city history across living & fallen/merged realms, and added the Chancellery **City Chronicles** view + Inspector town log feed.

## ✅ Phase 21 — 10-Epoch Human History Expansion (COMPLETE · v1.22.0)
- [x] **10-Epoch Timeline & Dual-Track Scholar Knowledge (`civilizationAgeSystem.js`, `EpochsAndKnowledgeTab.tsx`)**: Expanded human history across all 10 Epochs (`Stone Age`, `Neolithic Dawn`, `Bronze Age`, `Classical Antiquity`, `Medieval & Feudal Age`, `Renaissance & Age of Sail`, `Industrial Revolution`, `Modern & Atomic Age`, `Information & Digital Age`, `Orbital & Space Age`), pairing Civic Growth prerequisites with Scholar Knowledge Points, toggleable `Scholar Focus` (`+35%`), 10 distinct Wonders/Monuments, Epoch 1–10 structures (`Academy & Printing Press`, `Steam Rail Depot`, `Data Hub & Solar Grid`, `Fusion & Orbital Launchpad`), and Epoch 1–10 crafting chains (`clay_pottery` → `forge_fusion_core`).
- [x] **Historical Governments, Social Laws & Era Crises (`governanceSystem.js`, `crisisSystem.js`, `GovernmentAndLawsTab.tsx`, `TopBar.tsx`)**: Implemented 10 era-unlocked government charters, 3-slot Social Law policies shaping tax, welfare, trade, research, and military mobilization, and deterministic Era Crises (`Great Plague`, `Blight & Famine`, `Succession Turmoil`, `Grid Blackout`, `Solar Superstorm`, etc.) with interactive countermeasures and live TopBar crisis alerts.
- [x] **Era-Gated Armies, Epoch Bookmarks & Legacy Migration (`warfareSystem.js`, `StartScreen.tsx`, `scenarios.js`, `tests/ten_epochs_history.mjs`)**: Added era-gated unit evolution (`sling`, `knight`, `trebuchet`, `musket`, `cannon`, `rifle`, `artillery`, `tank`, `plane`, `drone`, `exo_trooper`, `orbital_striker`), Start Screen Epoch 1–10 bookmarks, Epoch 1–10 chronicle & archive filters, schema v1 → v2 legacy migration, version bump to `1.22.0`, and full verification across all 34 automated test suites (`34/34`), strict TypeScript, ESLint, and Vite production build.

## ✅ Phase 20 — Disaster Relief Convoys, Post-Disaster Recovery & Frontline Jump (COMPLETE · v1.21.0)
- [x] **Disaster Impact Tracking & Humanitarian Relief Convoys (`weatherSystem.js`, `diplomacySystem.js`)**: Cataclysms record struck realms (`lastDisasterStruckTick`, `lastDisasterKind`) and clear recovery cooldowns, while peaceful/allied neighbors automatically dispatch emergency `+4 food / +4 wood` relief convoys (`DISASTER_RELIEF`) that strengthen bilateral relations.
- [x] **Post-Disaster Recovery Settlers & UI Telemetry (`settlementEconomy.js`, `worldSnapshot.ts`, `InspectorSettlementView.tsx`, `WarRoomTab.tsx`, `App.tsx`)**: Recovering realms attract tagged `disaster_relief` settlers, Settlement Inspector surfaces recent disaster recovery banners, War Room adds direct `🎯 Pan to Front` navigation on active wars, and live notifications track relief deliveries.
- [x] **Phase 20 Verification (`tests/phase20_features.mjs`)**: Added deterministic tests for disaster tracking, relief convoys, enemy blocking, recovery resettlement, inspector/HUD payloads, and save/load parity (33/33 tests).

## ✅ Phase 19 — World Statistics Cultural Ledger & Wartime Refugee Sanctuary (COMPLETE · v1.20.0)
- [x] **Wartime Refugee Sanctuary & Recovery Cooldown Reset (`diplomacySystem.js`, `settlementEconomy.js`)**: `formAlliance` with large partners and post-war `signPeace` clear `refugeeCooldownUntil` for devastated small settlements (`pop <= 5`), while peaceful third-party neighbors deliver marked wartime `sanctuary` settlers without bypassing enemy blockades.
- [x] **Cultural Prestige & Refugee Flow Statistics Ledger (`simulation.js`, `StatisticsTab.tsx`)**: Expose realm `renown`, `prestigeTier`, `goldenAgeActive`, `festivalsHeld`, `refugeesReceived`, `refugeesSent`, and world aggregates (`totalRefugeesMigrated`, `totalFestivalsHeld`, `activeGoldenAges`) inside World Statistics KPIs and Realm Ledger Comparison.
- [x] **Phase 19 Verification (`tests/phase19_features.mjs`)**: Added deterministic tests for recovery cooldown resets, wartime third-party sanctuary migration, statistics snapshot parity, and save/load state preservation (32/32 tests).

## ✅ Phase 18 — Coalition Resolution, Emergency Timber Aid & Resettlement Supply Packs (COMPLETE · v1.19.0)
- [x] **Coalition Threat Resolution (`diplomacySystem.js`)**: Automatically resolve Mutual Defense Coalitions into enduring alliances (`Coalition Victors Pact` / `Enduring Alliance Pact`) when the common enemy collapses or mutual peace is restored, clearing stale enemy tags and logging `COALITION_RESOLVED`.
- [x] **Emergency Coalition Timber Aid (`diplomacySystem.js`)**: Embattled or winter-beset coalition allies facing timber shortages receive deterministic emergency wood shipments alongside food aid.
- [x] **Allied Refugee Resettlement Packs & Inspector Coalition View (`settlementEconomy.js`, `worldSnapshot.ts`, `InspectorSettlementView.tsx`, `DiplomacyTab.tsx`)**: Cold-stressed small towns qualify for refugee recovery, allied donors attach starter `+3 food / +2 wood` resettlement packs, migrants immediately claim spare homes, Settlement Inspector & Diplomacy surface active coalitions/Golden Ages, and `tests/phase18_features.mjs` validates all flows (31/31 tests).

## ✅ Phase 17 — Cultural Golden Ages, Festival Trade Fairs & Refugee Civic Integration (COMPLETE · v1.18.0)
- [x] **Cultural Golden Ages & Prestige Tiers (`cultureSystem.js`, `craftingSystem.js`, `overlaysPass.js`)**: Export `getCulturalPrestigeTier` (`Nascent` / `Flourishing` / `Illustrious` / `Legendary`), trigger 240-tick Golden Ages (`goldenAgeUntil`) at high renown/festivals boosting citizen morale, logging `GOLDEN_AGE` milestones, accelerating workshop crafting by `+15%`, and highlighting active town plaques with gold borders & `✨`.
- [x] **Festival Trade Fairs (`tradeSystem.js`)**: Peaceful/allied neighboring settlements within 95 tiles host reciprocal festival surplus exchanges (`food`, `wood`, `ore`, `bread`, `plank`) while excluding warring rivals, incrementing `stats.tradeFairsHosted` and warming diplomacy.
- [x] **Refugee Civic Integration & Diplomacy Clarity (`settlementEconomy.js`, `worldSnapshot.ts`, `InspectorSettlementView.tsx`, `DiplomacyTab.tsx`)**: Prioritize Golden Age and high-renown towns for refugee resettlement, assign shortage-aware jobs (`lumberjack` on wood shortage / `farmer` on food shortage) with `+12` arrival morale, track `refugeesSent` alongside `refugeesReceived`, surface `commonEnemyName` coalition badges in Diplomacy, and add `tests/phase17_features.mjs`.

## ✅ Phase 16 — Seasonal Festivals, Coalition Relief Armies & Seasonal Ecology (COMPLETE · v1.17.0)
- [x] **Seasonal Festivals & Cultural Renown (`cultureSystem.js`)**: Peaceful provisioned towns host *Spring Blossom Festivals*, *Autumn Harvest Feasts*, and *Midwinter Hearth Solstices*, spending surplus rations to raise `culturalRenown` & `festivalsHeld`, restore citizen morale & social bonds, log `FESTIVAL` milestones, warm neighbor relations, and display celebration FX.
- [x] **Coalition Military Relief (`diplomacySystem.js`)**: Mutual defense coalition partners actively rally and declare relief wars or dispatch expeditionary assault warbands when a coalition ally is attacked or besieged by a common enemy.
- [x] **Seasonal Harvest & Heated Winter Workshop Modifiers (`agentExecution.js`, `craftingSystem.js`)**: Autumn grants bountiful double-wheat harvests to fill granaries, Winter frost slows outdoor foraging by an extra tick, and heated winter hearths (`winterHeatedUntil`) plus `Craft Guilds` accelerate indoor workshop production.
- [x] **Settlement Seasonal & Cultural Telemetry (`InspectorSettlementView.tsx`, `App.tsx`)**: Surface Festivals Held, Cultural Renown, Refugee counts, and Winter Hearth warmth badges in Settlement Inspector, fix refugee town-name logging, bump version to `1.17.0`, and add `tests/phase16_features.mjs`.

## 📋 Phase 15 — Living Seasons, Custom World Builder, Refugee Resettlement & Defensive Coalitions (COMPLETE · v1.16.0)
- [x] **Dynamic Seasons, Winter Survival & Disasters**: Couple `WeatherSystem` to `SimulationClock` seasons (`Spring`, `Summer`, `Autumn`, `Winter`) with `Snowfall` / `Blizzard` weather, winter firewood upkeep from town stockpiles, walkable frozen lakes during winter & blizzards (while rivers remain unfrozen), seasonal biome/frost canvas rendering & snow particles, `Season · Year` in TopBar, and deterministic **Flood** / **Earthquake** disasters plus divine triggers.
- [x] **Custom World Builder & Shareable Seeds**: Expand `StartScreen.tsx` with a `Customize World` panel (custom text/numeric world seed + randomize button, map dimensions `120×120` / `160×160` / `200×200`, terrain/water profile `Continents` / `Archipelago` / `Highlands`, resource abundance, starting kingdom count `2–6`, and disaster toggle) wired cleanly into `WorldState` and `Simulation` with full serialization support.
- [x] **Low-Population Refugee Recruitment & Resettlement**: Enable endangered small towns (`1–5` citizens or steep post-war/winter decline) to attract willing migrants, war-displaced families, and surplus youths from stable friendly neighbors via deterministic migration (`MIGRATION` life milestones & Chronicle logs) without violating `maxAgents`.
- [x] **Small-Town Defensive Coalitions & Common Enemies**: Detect aggressive/large common threats in `diplomacySystem.js`, grant threatened smaller settlements shared-enemy solidarity, unlock **Mutual Defense Coalitions** at lower standing (`>= 52`), coordinate relief warbands & emergency food sharing, and display coalition drivers in Diplomacy & Chancellery.
- [x] **Phase 15 Automated Tests, Version Bump (`1.16.0`) & Verification**: Add dedicated deterministic test suites for Phase 15 systems, ramp `package.json` version to `1.16.0` (reflected on `StartScreen`), and pass all tests, typecheck, lint, and Vite production build.

## ✅ Phase 12 — Core Stability, Bug Fixes & Pathfinding Overhaul (COMPLETE)
- [x] **Upgraded Local A* Pathfinding & Anti-Oscillation**: Bounded deterministic A* pathfinding around rivers/walls/mountains with road preference (`isRoad`), straight-line LOS fast path, oscillation detection, and temporary unreachable-target cooldowns.
- [x] **Settlement Population in Any View**: Display settlement banners & live `Pop` counts across both 2.5D Isometric and 2D Top-Down views (`overlaysPass.js`, `topDownPass.js`).
- [x] **Abandoned Settlements Peace Cleanup**: Automatically close active wars, reset hostile diplomatic statuses, and recall marching warbands as soon as a settlement becomes abandoned/ruined.
- [x] **Visible War Loot & Spoils**: Record siege & battlefield plunder in `war.plundered` / `warband.plunderCargo`, spawn visible spoils piles (`GroundItem`), render warband cargo badges (`💰`), and show floating loot popups.
- [x] **Visible Resource Gathering & Balanced Wood Supply**: Multi-tick chop/mine/harvest animations with floating yield indicators (`+🪵`, `+⛏️`, `+🌾`), carried cargo visuals on agents, fair harvest depletion ratios (`1.5:1`), and non-wasteful construction timber consumption.
- [x] **Dynamic Job Switching (No Stuck Builders / Unemployed)**: Per-settlement pending construction checks, automatic idle-builder pivoting to resource/food jobs, and removal of permanent unemployment lockouts.
- [x] ** make agents to deconstruct walls and gates or roads too(only if they are owning it only citizens of cettlements)

## 📋 Phase 13 — Statistics Analytics, Era Mountain Mines, Map-Edge Raids & Civic Autonomy
- [x] **World Statistics Dashboard with SVG Pie Charts**: Dedicated Statistics tab in Civilization modal with interactive SVG donut/pie charts for Causes of Death, Average Lifespan/Age, Religions, and Professions/Demographics plus historical trend curves and realm ledger comparison.
- [x] **Era-Locked Mountain Resource Deposits & God Spawn Tool**: Huge limited Iron Mountain & Nuclear/Uranium Mountain deposits unlocked by settlement era, plus God Dock spawn tool.
- [x] **Periodic Map-Edge External Raids**: Raiding bands emerging from map borders to test frontier defenses, plunder wealth, and drop spoils.
- [x] **Autonomous Demolition, Stronger Need-Seeking & Plausible Peace**: Autonomous clearing of ruined/blocking buildings/roads/walls, stronger hunger/thirst resource seeking, and realistic war-weariness peace treaties.
- [x] **History of fallen cetlements(wars, born, dead, all other that cetlements hade)
- [x] **Make it abel to god(player) rename cetlements or agents make it easy in Chancellary

## ✅ Phase 14 — Deep Procedural Religions, Fallen Conjuring & Elder Splintering (COMPLETE)
- [x] **Procedural Religions, History, Compatibility & Churches**: Procedurally generated faiths with doctrinal tenets, shared-tenet harmony vs hostility, multi-faith coexistence, prophets/religious leaders, and founding churches/temples/shrines.
- [x] **Conjuring Fallen Citizens**: Ancestral/priest rituals honoring and conjuring spirits of fallen citizens with spectral visual FX.
- [x] **Rebellious / Elder Splinter Settlements, Paved Roads/Floors & Wandering**: Disgruntled citizens rebelling or led by Elders to found splinter settlements, settlement road/floor networks boosting prosperity, and adventurous citizens visiting distant towns.
- [x] **Cemeteries and buildings for religional purposes(clicking cemetry shows all the wallen and there we can chek history of fallen legends)

## ✅ Phase 1 — Deep Economy & Supply Chains (COMPLETE)
- [x] **Ground items / loot drops**: Dead agents & animals drop scavengable loot piles; survivors forage and scavenge equipment.
- [x] **Crafting recipes & workshops**: Multi-tier recipes (wheat→flour→bread, log→plank, ore→tools/weapons/shields); dedicated workshop buildings with task queues.
- [x] **Craftsman profession**: Dedicated craftsmen craft finished goods and haul them to communal stockpiles.
- [x] **Communal stockpiles & granaries**: Track per-commodity lines (food, wood, ore, stone, weapons, armor); emergency distribution when citizens face hunger.
- [x] **Trade routes & caravans**: Automated surplus/deficit bilateral trade routes; caravans navigate between towns exchanging commodities.
- [x] **Dynamic resource depletion & regeneration**: Harvested trees leave stumps, exhausted veins leave spent seams, and depleted grain leaves fallow patches that naturally regrow over seasonal cycles.

## ✅ Phase 2 — Agent Psychology, Lineage & Social Systems (COMPLETE)
- [x] **Spatial memory**: Autonomous agents recall rich groves, mines, and settlement centers across a bounded memory ring.
- [x] **Skill progression & specializations**: Dynamic skill XP accumulation (farming, woodcutting, mining, building, combat) with diminishing returns and masteries.
- [x] **Life stages & demographics**: Children (learning, playing), Adults (labor, family, warfare), Elders (wisdom, slower travel).
- [x] **Gossip & interpersonal relations**: Memory-grounded gossip network spreading reputations and feuds across settlement hearths.
- [x] **Heroic epithets & slayer lore**: Warriors earn legendary cultural titles ("the Blooded", "the Slayer", "the Fierce", "the Undefeated") based on combat triumphs.
- [x] **Make deths occure sometimes from(diseases, accidents, (other like realy small change to die funny way these funny ways are procedulary generated and rare occurances))

## ✅ Phase 3 — Dynasties, Warfare & Grand Strategy (COMPLETE)
- [x] **Noble houses & dynastic lineages**: Royal dynasties with hereditary succession, monarch crowns, royal mottos, and lineage graphs.
- [x] **Royal marriages & treaties**: Cross-dynastic unions forging non-aggression pacts and inter-kingdom alliances.
- [x] **Casus Belli engine**: Resource scarcity, religious heresy, territory disputes, and long-standing grudges trigger justified wars.
- [x] **Military equipment & tactical roles**: Swords, spears, bows, and shields craftable at armories; distinct tactical formations (commanders, archers, shieldbearers, vanguards).
- [x] **Multi-stage siege warfare**: Encirclement, battering ram breach, and fortress assault mechanics.
- [x] **Conquest & vassalage**: Conquered realms appoint governors or pay seasonal tributary tithes.
- [x] **Peace conferences**: Automated peace summits resolving wars with formal treaties, demilitarization, and prisoner exchanges.
- [x] **Lethal combat & casualties**: Health drops to zero result in genuine mortal casualties, war casualty tracking, and loot drops.
- [x] **Named historic battles**: Clashes generate storied battle names ("Battle of Oakhaven Ridge", "The Slaughter at Highpass Ford") preserved in war archives.
- [x] ** make it so that naturally burned crass and others regain their naturall greenish look make too that old ruins look old ruins when inspecting they player should see the age of the ruin

## ✅ Phase 4 — Visual Polish, Smooth Locomotion & High-Agent LOD Performance (COMPLETE)
- [x] **Smooth continuous locomotion**: Adaptive velocity-aware glide interpolation eliminating tick stutter and rubber-banding.
- [x] **Directional sprite facing**: Humanoid sprites intelligently flip horizontally to face their movement and combat targets.
- [x] **Animated combat FX & feedback**: Metallic shield blocks, hit-sparks, arrow streaks, and rising casualty markers.
- [x] **Smooth Day/Night transitions**: Continuous sinusoidal ambient lighting and smoothstep sky color blending across 24-hour cycles.
- [x] **Wounded locomotion & status indicators**: Staggering limps with arm bandages for wounded soldiers; real-time overhead mini health bars.
- [x] **Spatial LOD Architecture (1,500–2,500 Agents)**:
  - *Tier 0 (Focus)*: Full 60Hz micro-steering and full visual rendering.
  - *Tier 1 (Periphery)*: Sub-sampled simulation every 3 ticks.
  - *Tier 2 (Macro)*: Lightweight off-screen demographic simulation every 12 ticks.
  - $O(1)$ spatial grid clustering keeping tick durations under 25ms at 1,800+ agents.
- [x] **Zero memory leak footprint**: In-place render coordinates, scalar water projection, and pooled entity buffers.

## ✅ Phase 5 — Testing & Open Source Readiness (COMPLETE)
- [x] **14 Comprehensive Automated Test Suites** (`npm test`):
  1. `tests/determinism.mjs`: Byte-identical RNG reproducibility and save/load state parity.
  2. `tests/gossip.mjs`: Gossip network and emotional memory persistence.
  3. `tests/supplychain.mjs`: Multi-tier commodity crafting and caravan trade routes.
  4. `tests/warvisible.mjs`: Grievance accumulation and autonomous war declarations.
  5. `tests/scenario_warring.mjs`: Default Warring Kingdoms seed and feud resolution.
  6. `tests/soak.mjs`: 1,000+ tick stability and demographic balance.
  7. `tests/stress_population.mjs`: 1,500+ agent stress test achieving <25ms/tick.
  8. `tests/war_phase3b.mjs`: Equipment crafting, tactical roles, plundering, and conquest.
  9. `tests/dynasty_warfare.mjs`: Dynastic lineages, royal marriages, sieges, and peace conferences.
  10. `tests/combat_lethality_lore.mjs`: Mortal combat lethality, slayer titles, named battles, and lore serialization.
  11. `tests/phase6_succession_heroes.mjs`: Succession laws, pretender detection, civil war warbands, usurpation, legendary relics, and Hall of Heroes persistence.
  12. `tests/phase6_coastal_river.mjs`: Shoreline Dock snapping, fishing boats, river barges, amphibious raid embarkation/disembarkation, and mid-voyage save/load determinism.
  13. `tests/phase7_lakes_bridges.mjs`: Major inland lakes, multi-tile wide navigable rivers, autonomous/divine bridge spanning, and boat-vs-bridge crossing logic.
  14. `tests/phase8_tactical_mergers.mjs`: Carrying-capacity `maxAgents` cap, zero double-counting, lethal warfare, Era 5–6 modern tactical combat, and Metropolis city mergers/civil wars.
- [x] **GitHub Actions CI & GitHub Pages Deployment**: Fully automated build, test, and zero-config deployment workflows.

## ✅ Phase 6 — Succession Crises, Civil Wars & Maritime Expansion (COMPLETE)
- [x] **Succession Crises & Civil Wars**: Realm succession laws (primogeniture/elective), rival pretender tracking, tension escalation on weak legitimacy or disputed monarch deaths, loyalist vs. rebel warband mobilization, and usurpation/loyalist resolution.
- [x] **Hall of Heroes & Legendary Relics**: Combat champions forging named relic weapons at 3+ kills and permanent Hall of Heroes memorial archival upon death.
- [x] **Coastal & River Gameplay (`navalSystem.js`)**:
  - **Harbor Docks**: Autonomous coastal/river dock planning plus `⚓ Dock` divine placement tool with shoreline snapping.
  - **Fishing Boats**: Docks launch fishing vessels that harvest coastal waters and land catches directly into settlement food stockpiles.
  - **River Barges**: Water-connected trade routes classify as `barge` transport and dispatch cargo barges across rivers and channels.
  - **Amphibious Raids**: Warbands confronting unbridged water embark onto dragon-prowed raid longboats, cross water deterministically, and disembark onto enemy shores.

## ✅ Phase 7 — Great Lakes, Wide Rivers & Bridge Engineering (COMPLETE)
- [x] **Major Inland Lakes & Connected Watershed Rivers (`worldState.js`)**: Procedural 16–28 tile wide organic inland lakes sorted high-to-low, winding connecting rivers linking lakes naturally with flared inlets/outlets and gently sloped riparian banks, highland feeder tributaries, and sea outflows.
- [x] **Bridge Construction & Crossings (`infrastructureSystem.js`)**: Autonomous river bridging for trade routes & neighboring towns (1–7 tiles wide), full `world.setBridge` + shoreline road approaches, `🌉 Bridge` divine placement tool (up to 10 tiles), and boat fallback across wide lakes (>10 tiles).

## ✅ Phase 8 — Carrying Capacity, Modernized Tactical Warfare & City Mergers (COMPLETE)
- [x] **Demographic Balance, Agent Cap & Late-Age Speed**: Logistic reproduction gating, `58–82` elder longevity balance, `maxAgents` carrying capacity (`360` default), exact birth/death metric tracking without double-counting, throttled relationship decay, zero RNG spam in `ageSystem.js`, and periodic pruning of ancient ruins & destroyed resources.
- [x] **Lethal Wars & Era 5–6 Tactical Combat**: Combat regen suppression (`_lastCombatTick`), slower wounded retreats, critical/execute strikes, commander rally auras, siege storming fatalities, **Industrial & Gunpowder Era** (`musket`, `cannon` AOE), **Modern Tactical Era** (`rifle`, heavy `artillery` AOE), tactical ranged standoff/kiting, shieldbearer screening, and 2.5D weapon/explosion rendering.
- [x] **Metropolis Tier & City Mergers**: Neighboring large peaceful towns unite into a `Metropolis` (`🌆`, `pop >= 40`), consolidating citizens, stockpiles, buildings, and territories while escalating union dynasty tension into occasional succession civil wars.

## ✅ Phase 9 — Cultural Wonders, Espionage Guilds & Era Archives (COMPLETE)
- [x] **Cultural Wonders & Great Monuments**: 3-stage civilization mega-projects (`Ancestral Cairn`, `Great Maritime Lighthouse`, `Colosseum of Champions`, `Grand Imperial Citadel`, `Grand Iron Foundry Bastion`, `Atomic Reactor Complex`) yielding real gameplay buffs across trade, morale, siege defense, armory output, and nuclear enrichment.
- [x] **Espionage, Sabotage & Guild Factions**: Autonomous and player-directed covert operations (`sabotage_granary`, `sabotage_bridge`, `sabotage_warhead`, `steal_blueprints`, `incite_revolt`, `counter_espionage`) plus Merchant Guild, Masons & Engineers Guild, and Shadow Syndicate charters.
- [x] **Save Slot Export / Import & Era-by-Era Replay Highlights**: Downloadable JSON world snapshots and chronicle archives, save file import, and Era 1–6 timeline filters in both World Chronicle and Chancellery Archives.
- [x] **16 Automated Test Suites** (`tests/chaos_diplomacy_nukes_history.mjs`, `tests/wonders_espionage_archive.mjs`).

## ✅ Phase 10 — City Walls, Watchtowers & Physical Siege Breaches (COMPLETE)
- [x] **Perimeter City Walls & Gatehouses (`fortificationSystem.js`)**: 4-connected octagonal defense rings with Era-scaled tiers (`Timber Palisade`, `Stone Curtain Wall`, `Reinforced Bastion Wall`) stacked with the `Grand Imperial Citadel` Wonder (`1.35x` HP).
- [x] **Physical Blocking & Gate Funneling**: Solid walls block traversal for all agents while gatehouses open for friendly citizens/caravans and slam shut against hostile warbands.
- [x] **Active Defensive Watchtowers**: Corner bastions and castles actively fire era-scaled arrows, muskets, and tracers at approaching invaders with full combat FX and kill attribution.
- [x] **Physical Siege Breaches**: Besieging warbands enter `"breaching"` state against intact perimeters, pound walls with catapults/artillery/rams until `hp === 0`, carve open scorched `"breach"` rubble gaps (`WALL_BREACHED`), and storm into the city center.
- [x] **Divine Fortification Tools & UI**: `🧱 Wall` & `🗼 Tower` dock powers plus Settlement Fortifications inspector telemetry and `"Fortify Perimeter"` / `"Repair Breaches"` actions.
- [x] **17 Automated Test Suites** (`tests/fortifications_siege_breach.mjs`).

## ✅ Phase 11 — Modern & Nuclear Age Total Wars (COMPLETE)
- [x] **Modern & Nuclear Dev Starter Scenario (`modern_nuclear`)**: Live app boots into fortified Era 6–7 powers with workshops, farms, granaries, barracks, bastion walls, armed nuclear warheads, and an active devastating Total War (with a header selector to switch between `☢️ Modern & Nuclear` and `⚔️ Tribal Kingdoms`).
- [x] **Era 7 `Nuclear Age` (`☢️`)**: Automatic progression from Modern Era via resources/Atomic Reactor/warheads, expanding warhead capacity to 5, boosting enrichment, mobilizing up to 12-troop squads with dual heavy rocket artillery (`dmg 72+`, `splash 3.8`) and upgraded rifles (`dmg 52+`).
- [x] **Devastating Total Wars & MAD Retaliation**: `totalWar` flag propagation on high-stakes & Nuclear Age wars with higher casualty tolerance (`78%` pop / `125` weariness), brutal siege bombardment/urban destruction, autonomous nuclear escalation, atomic casualty tracking in war ledgers, and automatic Mutual Assured Destruction (MAD) nuclear counter-strikes.
- [x] **18 Automated Test Suites** (`tests/modern_nuclear_total_war.mjs`).

## ✅ Phase 12 — Era 1–7 Heritage Landmarks, City Expansion & Historical Agent Lives (COMPLETE)
- [x] **Era 1–6 Upgradable Civic Buildings & Era 1–7 Heritage Landmarks**: Lv 1–3 civic structure scaling (Windmill, Inn, Library, Apothecary, Castle, Bank, Factory, Research Lab, Radar Station, Nuclear Plant) plus distinct resilient Era 1–7 Grand Landmarks surviving cross-era conflicts and fires into the Modern Era.
- [x] **Outward Urban Sprawl**: Continuously growing settlements expand outward into surrounding districts and Grand Metropolises.
- [x] **Full Historical Lives, Houses & People Browser**: Deterministic multi-generation family surnames, Era-stamped `lifeHistory` timelines, landmark builder/upgrade attributions, heirloom weapon/artifact inheritance, synthesized biographies/epitaphs, and the searchable **People & Legends** roster inside Chancellery (`C`).
- [x] **25 Automated Test Suites** (`tests/era_buildings_upgrades.mjs`, `tests/city_expansion_era_landmarks.mjs`, `tests/historical_lives_and_people.mjs`, `tests/combatdepth.mjs`, `tests/soldiers.mjs`).

## ✅ Phase 13 — Bug Audit, Fixes & GitHub Release Hardening (COMPLETE)
- [x] **Diplomatic Feed Chronological Fix (`App.tsx`, `CivilizationModal.tsx`)**: Removed erroneous `.reverse()` on `diplomacySystem.diplomaticHistory` (already `unshift()`-ordered newest-first) so latest treaties, ultimatums, and wars appear at the top.
- [x] **Modal Hotkey Gating & Duplicate Listener Removal (`App.tsx`, `godPowers.js`)**: Removed the duplicate `'1'..'0'` `keydown` listener in `godPowers.js` and gated `App.tsx` world shortcuts (`1..0`, `Space`, `W`) behind `civilizationOpenRef` / `helpOpenRef` while keeping `Escape` and `C` active.
- [x] **Clean `Remove` Tool & Registry Cleanup (`godPowers.js`, `simulation.js`)**: Fixed `case "remove"` to clean `ownerSettlement.buildings`, `world.entityRegistry`, `craftingSystem.workshops`, and inspector selections; added wall/gate and bridge erasure plus empty-tile feedback; updated `removeResource()` to delete stale `entityRegistry` entries.
- [x] **Ruined Building Inspection & Dead Agent Selection (`App.tsx`, `renderer.js`)**: Preserved live inspection of ruined structures (`health <= 0` / `RUINED` badge) and suppressed canvas selection halos for deceased agents inspected via Memorial Dossiers.
- [x] **Lifecycle Reset, Safe LocalStorage Save & Fallen Hero Export (`App.tsx`, `CivilizationModal.tsx`)**: Reset tool/selection/chronicle/diplomacy UI state on new world init and save load, cleared `CivilizationModal` selections/filters across simulation swaps, wrapped `localStorage.setItem` in `try/catch` quota handling, and fixed `handleExportChronicle()` to export `sim.fallenHeroes`.
- [x] **Strict TS & CI Alignment (`CivilizationModal.tsx`, `package.json`, `.gitignore`, `README.md`, `docs/ROADMAP.md`)**: Removed unused `useMemo`/`Simulation` imports so `tsc --noEmit --noUnusedLocals --noUnusedParameters` passes cleanly, wired `combatdepth.mjs` & `soldiers.mjs` into `npm test` (25/25 suites), ignored Playwright artifacts, and reconciled repo documentation.

## ✅ Technical Debt & Refactoring Backlog (COMPLETE)
- [x] **Split Renderer Monolith (`src/presentation/renderer.js` -> `passes/*`)**: Extracted 2.5D rendering into 6 focused pass modules (`terrainPass.js`, `structuresPass.js`, `entitiesPass.js`, `overlaysPass.js`, `topDownPass.js`, `hudPass.js`), trimming `renderer.js` from 4,657 lines to a 958-line orchestrator with full backward-compatible API.
- [x] **Split Remaining Monolithic Engine & UI Files**:
  - [x] **Split Simulation Orchestrator (`src/simulation/simulation.js` -> `modules/*`)**: Extracted world seeding/resources, diplomacy/nuclear strikes, warfare/espionage, demographics/buildings, and serialization into focused modules (4,209 -> 1,549 lines).
  - [x] **Split Agent AI & Execution (`src/simulation/agent.js` -> `agentModules/*`)**: Extracted perception/memory/gossip, goal/action selection, and execution/navigation into focused modules (3,646 -> 898 lines) with byte-identical RNG determinism.
  - [x] **Split Inspector Panel & World Snapshot Builders (`InspectorPanel.tsx` -> `inspector/*`, `App.tsx` -> `worldSnapshot.ts`)**: Decomposed agent/settlement/building/resource inspector views and centralized HUD/inspection payload assembly.
  - [x] **Split Chancellery & War Room Modal (`src/components/CivilizationModal.tsx` -> `civilization/*`)**: Decomposed 2,472-line modal into 5 focused tab modules (`DynastiesTab.tsx`, `DiplomacyTab.tsx`, `WarRoomTab.tsx`, `WondersTab.tsx`, `HeroesAndArchivesTab.tsx`) plus a 258-line shell with `WeakMap` simulation instance keying.
- [x] **Strict TypeScript & Full-Codebase ESLint**: Enabled `"strict": true`, `"noUnusedLocals": true`, `"noUnusedParameters": true`, and `"noFallthroughCasesInSwitch": true` in `tsconfig.json`, and extended `eslint.config.js` with `typescript-eslint` + `eslint-plugin-react-hooks` rules across `.ts`/`.tsx` alongside `.js`/`.mjs`.
- [x] **Bundle Code-Splitting & Asset Optimization**: Lazy-loaded `CivilizationModal` and `GuideModal` (`React.lazy`), added Vite `manualChunks` (`vendor-react`, `engine-sim`, `engine-render`), shrinking `dist/assets/index-*.js` from ~1.9 MB to ~190 KB, and optimized banner/emblem JPEGs from ~2.1 MB total down to ~245 KB.
- [x] **Typed State Subscriptions Over Event Bus / Scattered Polling**: Introduced `src/state/worldUiStore.ts` (`useSyncExternalStore` selectors + typed pub/sub event channels), replacing `window.dispatchEvent(CustomEvent)` channels and scattered HUD `useState` hooks across `App.tsx`, `renderer.js`, and `godPowers.js`.
- [x] **Tailwind Consolidation & Narrow-Viewport HUD**: Migrated React UI components and panels from large inline `React.CSSProperties` objects to Tailwind CSS utility classes, wrapped base resets cleanly in `@layer base`, added `< 960px` responsive StartScreen/HUD drawers, and added `hudPass.js` narrow-viewport war-banner clamping and offset support.
- [x] **IndexedDB / Compressed Save Storage (`src/utils/saveStorage.ts`)**: Added gzip-compressed (`CompressionStream` / `DecompressionStream`) IndexedDB save storage (`aetheria_db`) with automatic `localStorage` fallback and legacy save migration.
- [x] **Fast vs. Deep Test Tiers (`package.json`)**: Separated quick verification/determinism suites (`npm run test:fast`) from multi-thousand-tick endurance suites (`npm run test:deep`) while keeping `npm test` / `npm run test:full` at full CI parity.
