# 🌍 Aetheria — 2.5D Emergent Civilization & History Simulator

[![Build & Tests](https://img.shields.io/badge/tests-42%2F42%20passing-brightgreen)](#-automated-test-suites)
[![React 19](https://img.shields.io/badge/React-19.3-blue)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.x-blue)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8.x-purple)](https://vitejs.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> *"Aetheria is not about controlling the world. It is about watching the world become a story."*  
> The core loop: **WATCH → NOTICE → INSPECT → UNDERSTAND → INTERVENE → WAIT → DISCOVER**.

**Aetheria** is an open-source, browser-based emergent civilization and history simulation game built with **React 19, TypeScript, Tailwind CSS, and HTML5 Canvas**. Watch autonomous citizens gather resources, establish craft workshops, forge dynastic houses, negotiate royal marriages, fight wars with military formations, and conquer enemy holdings—all rendered in an interactive 2.5D isometric world with procedural 3D elevation relief.

---

## ✨ Key Features

### 📐 2.5D Isometric Engine & Dynamic Atmosphere
- **Dual Viewport Perspectives**: Seamlessly toggle between **2.5D Isometric View** (with depth sorting and terrain height projection) and **2D Top-Down View**.
- **Adjustable Terrain Relief**: Cycle elevation heights from gentle rolling hills to dramatic alpine peaks.
- **Cinematic Day/Night Cycle**: Smooth sinusoidal ambient lighting and smoothstep sky color gradients transitioning across dawn, noon, golden sunset, and starry midnight.
- **Dynamic Resource Lifecycle & Living Ecology**: Trees grow naturally (`sapling → young → mature → ancient`), finite mineral veins exhaust permanently after depletion, wild herds roam the landscape, and settlement **Hunters** actively track prey and haul meat back to town stockpiles.

### 👤 Autonomous Citizens & Social Dynamics
- **Needs & Psychology Hierarchy**: Food, Water, Rest, and Social fulfillment driving real-time agent decisions.
- **Directional Locomotion**: Velocity-aware glide interpolation with animated footstep bobbing, limping wounded gaits, and directional sprite facing.
- **Gossip & Reputations**: Citizens converse at hearths and market squares, propagating gossip and rivalries across communities.
- **Full Historical Lives, Houses & Heirlooms**: Every citizen carries a deterministic family surname across generations, records Era-stamped life milestones (births, marriages, civic constructions, royal treaties, era transitions, heirloom inheritances, and deaths), receives builder attribution on landmarks, and displays a synthesized biography/epitaph inside the Inspector and the **People & Legends** browser.
- **Heroic Titles & Slayers**: Combatants earn cultural epithets (*"the Blooded"*, *"the Slayer"*, *"the Fierce"*, *"the Undefeated"*) upon triumphing in lethal combat.

### 🔨 Multi-Tier Economy & Supply Chains
- **Crafting Workshops**: Woodcutters and miners deliver raw timber and iron ore to workshops; dedicated craftsmen forge planks, flour, bread, tools, weapons, and shields.
- **Communal Granaries & Stockpiles**: Settlement-wide resource management with automated emergency rations to protect hungry citizens.
- **Trade Routes & Caravans**: Automated pairing between surplus and deficit settlements; merchant caravans navigate roads to exchange commodities.

### 👑 Dynasties, Succession Crises & Grand Strategy
- **Noble Houses & Lineages**: Hereditary monarchies with custom royal houses, mottos, coats of arms, and genealogical succession trees.
- **Succession Crises & Civil Wars**: Disputed royal claims, weak legitimacy, and sudden monarch deaths escalate tension into civil wars with loyalist and rebel warbands vying to defend or usurp the throne.
- **Hall of Heroes & Legendary Relics**: Veteran champions forge named relic weapons and are memorialized in the Hall of Heroes upon falling in battle.
- **Royal Marriages & Casus Belli**: Dynastic weddings forge treaties while territorial friction and grudges ignite justified wars.
- **Combined-Arms Warfare, Nuclear Infrastructure & Last-Resort Escalation (Epochs 1–10)**: Armies advance across all 10 epochs from slings, spears & shields to medieval knights, trebuchets, muskets, cannons, rifles, **Battle Tanks**, **Strike Aircraft** with air overflight, **Autonomous Drones**, **Exo-Troopers**, and **Orbital Strikers**—while Epoch 8 warhead enrichment requires operational **Factory + Nuclear Plant + Uranium/Ore** (boosted by **Research Labs** & **Missile Silos**), and autonomous nuclear strikes fire only as an extreme last resort after conventional war and diplomatic ultimatums fail. The **Title & Start Screen** lets you launch from any **Epoch 1–10 Historical Bookmark** (`Stone` → `Space`), dive straight into **Atomic Total War** (Epoch 8 sandbox), continue local saves, or import JSON snapshots.
- **Deep Diplomacy & Grand Strategy**: Bilateral Relation Scores, Casus Belli grievances, Resource Trade & Non-Aggression Pacts, nuclear proliferation sanctions, coerced ultimatums, Tributary Vassalage (15% seasonal tribute), Defensive Alliances, and neutral third-party Peace Mediation.
- **Lethal Sieges, City Mergers & Union Civil Wars**: Clashes and storming assaults generate real mortal casualties and named historic battles; close large peaceful cities can unite into a **Metropolis** (`🌆`) and keep expanding outward across larger urban footprints (`Grand Metropolis`), occasionally sparking dynastic union power struggles and civil wars.
- **Epoch 1–10 Upgradable Civic Buildings & Heritage Landmarks**: Upgrade Farms, Windmills, Granaries, Inns, Libraries, Apothecaries, Castles, Banks, Academies, Factories, Rail Depots, Research Labs, Air Defense Radars, Nuclear Plants, Missile Silos, Data Hubs & Solar Grids, and Fusion & Orbital Launchpads through **Lv 1–3**, alongside 10 distinct **Grand Monuments** (`Stonehenge Hearth Circle` through `Orbital Ring & Starport`) built to endure wars, fires, and outer nuclear shockwaves across epochs.
- **Cultural Wonders, Espionage Guilds & Epoch Archives**: Multi-stage Wonders, Merchant/Masons/Shadow guilds, covert sabotage (`granary`, `bridge`, `warhead`, `revolt`), Epoch 1–10 chronicle filtering, and downloadable JSON World & Chronicle export/import.
- **City Walls, Active Watchtowers & Physical Siege Breaches**: Towns fortify with 4-connected octagonal walls (`Timber Palisade` → `Stone Curtain Wall` → `Reinforced Bastion Wall`), friendly/hostile gatehouses, arrow/musket/tracer-firing corner watchtowers, physical wall breaching, and automatic peacetime salvage of obsolete inner walls and cratered roads.
- **Procedural Faiths, Cemeteries & Conjured Spirits**: Deterministic procedural creeds with doctrinal tenets (`compat` driving diplomacy & Holy Wars), **Shrines**, **Churches**, and **Cemeteries** interring fallen citizens with inspectable Memorials, plus Priest rituals that conjure glowing **Spectral Ancestor Spirits**.
- **Paved Stone Roads, Elder/Disgruntled Splinters & World Statistics**: Heavy-traffic Era 2+ avenues upgrade into `1.85x` speed stone roads, citizens visit peaceful neighboring towns, Elder pioneers or disgruntled citizens split off into new colonies, deaths span seasonal disease, accidents, and rare procedural misadventures, and the **World Statistics** dashboard plots interactive SVG pie charts & fallen realm histories alongside inline renaming.
- **Living Seasons, Custom Worlds, Refugees & Coalitions (Phase 15 · v1.16.0)**: Dynamic seasons (`Spring`, `Summer`, `Autumn`, `Winter`) with snowfall/blizzards, winter hearth firewood upkeep, walkable frozen river ice crossings, Flood/Earthquake/Blizzard cataclysms with divine tools, custom World Builder drawer (custom seeds, map dimensions `120×120` to `200×200`, `Continents`/`Islands`/`Highlands`, resources, 2–6 kingdoms, disasters toggle), low-population refugee resettlement, and small-town mutual defense coalitions against common enemies.
- **Seasonal Festivals, Coalition Relief & Harvest Cycles (Phase 16 · v1.17.0)**: Provisioned towns host *Spring Blossom*, *Autumn Harvest*, and *Midwinter Hearth* festivals raising Cultural Renown & citizen morale, Mutual Defense Coalition allies dispatch military relief warbands when partners are attacked, Autumn boosts wheat yields while heated Winter hearths accelerate indoor workshop crafting, and Settlement Inspector surfaces festivals, refugees, and winter heating telemetry.
- **Cultural Golden Ages, Festival Trade Fairs & Refugee Integration (Phase 17 · v1.18.0)**: High-renown towns unlock Cultural Prestige Tiers (*Nascent* → *Legendary*) and 240-tick **Golden Ages** (`+15%` workshop speed, `✨` gold town plaques, citizen milestones), festivals host reciprocal surplus **Trade Fairs** with peaceful neighbors, refugees prioritize Golden Age towns into shortage-aware jobs with donor `refugeesSent` tracking, and Diplomacy displays shared coalition enemy badges.
- **Coalition Resolution, Timber Aid & Resettlement Supply Packs (Phase 18 · v1.19.0)**: Mutual Defense Coalitions transition cleanly into enduring alliances when shared threats fall or peace holds, allies ship emergency winter timber alongside food relief, allied refugee donors send starter `+3 food / +2 wood` resettlement packs with immediate shelter claims, and Settlement Inspector surfaces active alliance & coalition partners.
- **World Statistics Cultural Ledger & Wartime Sanctuary (Phase 19 · v1.20.0)**: World Statistics tracks cultural renown tiers, active Golden Ages, hosted festivals, and realm-by-realm refugee inflow/outflow (`+in / -out`), while new alliances and peace treaties clear refugee cooldowns on devastated realms and peaceful third parties extend wartime sanctuary settlement.
- **Disaster Relief Convoys & War Room Frontline Jump (Phase 20 · v1.21.0)**: Floods, earthquakes, and blizzards trigger humanitarian food/wood relief convoys and recovery settlers from friendly neighbors, Settlement Inspector shows active disaster-recovery status, and War Room adds direct frontline camera navigation.
- **10-Epoch Human History, Governance Laws & Era Crises (Phase 21 · v1.22.0)**: Full 10-epoch progression (`Stone Age` → `Orbital & Space Age`) driven by Civic Growth + **Scholar Knowledge Points** with a toggleable `Scholar Focus` policy, 10 historical **Governments & 3-Slot Social Laws**, world-shaping **Era Crises** (`Great Plague`, `Famine`, `Succession Crisis`, `Blackout`, `Solar Flare`, etc.) with interactive countermeasures and TopBar alerts, Start Screen **Epoch 1–10 Bookmarks**, Chancellery **Epochs & Knowledge** and **State & Crises** tabs, Epoch 1–10 crafting chains (`clay_pottery` → `forge_fusion_core`), and automatic schema v1 → v2 legacy save migration.
- **Frozen Lakes, Great-Structure Sabotage & City Chronicles (Phase 22 · v1.23.0)**: Inland **lakes freeze** in Winter/Blizzard into walkable ice while **rivers flow liquid** year-round; espionage operations can sabotage **Nuclear Silos, Deterrence Networks, Nuclear Plants, Wonders & Grand Monuments**; organic **City Growth** and 14 deterministic **Urban Events** drive rich town evolution; and every living or fallen town records an inspectable **Per-City History** showcased in the Chancellery **City Chronicles** ledger and Settlement Inspector.
- **Weapon Classes, Formidable Armies, Lopsided Peace & Full-Engine Performance Sweep (Phase 23 · v1.24.0)**: Expanded tactical weaponry across **Bowmen/Archers, Pikemen, Cavalry/Knights, Shield Warriors, and Vanguard Warriors** with distinct damage, range, defense, speed, and counter multipliers; ensured kingdoms muster formidable attack warbands and garrison defenders while severely outmatched losers pursue honorable peace treaties; targeted **Nuclear Warheads** at clustered enemy housing districts and invading warbands to drive wartime escalation; and executed two deep full-engine performance sweeps across O(B) building/wonder/diplomacy/religion caches, Canvas 2D zoomed-out LOD & batched markers, and HUD snapshots while preserving 100% bit-exact determinism.
- **Living World History, Named Wars, Multi-Gen Lineages, Great Figures & Game-Feel Polish (Phase 24 · v1.25.0)**: Added deterministic **Named Wars Archive** (`250` concluded wars with historical titles, years, nuclear tallies, and battle summaries), persistent `600`-entry **World Timeline Milestones**, dynamic **Multi-Generation Dynasty Pedigree Trees** (SVG lineage with zoom, consorts, usurpers, and Noble Dossier inspect), zero-RNG **Great Historical Figures** across 5 disciplines (*Monarch*, *General*, *Architect*, *Scholar*, *Prophet*), and an all-time **World Records** showcase inside Chancellery (`C`)—paired with cooldown-gated WebAudio event SFX, trauma camera shake, spatial-grid hover preview tooltips, and direct `Pause / 0.5x / 1x / 2x / 4x / 8x` speed controls.
- **Naval Fleet Warfare, Era Warships & Interactive Map Lenses (Phase 25 · v1.26.0)**: Coastal and lakeside Docks commission **5 Era-scaled Warship Classes** (*War Longship*, *Armored Galley*, *Broadside Frigate*, *Steam Ironclad*, *Missile Destroyer*) that patrol waters, fight fleet battles with broadside SFX and Chronicle logs, intercept amphibious raid longboats, plunder hostile trade barges, and support land armies with coastal bombardment—paired with the **Map Lens Bar (`M`)**, MiniMap fleet blips, and vessel hover tooltips.
- **Live Map Heatmaps, Kingdom Action Badges & Engine Performance Pass (Phase 26 · v1.27.0)**: Expanded the `M`-hotkey **Map Lens Bar** to **7 live lenses** (`Standard`, `Diplomacy`, `Epochs`, `Trade & Sea`, **`Density`**, **`Prosperity`**, **`Creed`**) backed by a tick-cached, zero-RNG heatmap engine across both 2.5D isometric and 2D top-down views alongside a compact **Corner Lens Legend** with paired color/text swatches and live world telemetry; added automatic **Kingdom Action Badges** (*Under Siege*, *Famine*, *Crisis*, *Marching to War*, *Unrest*, *Golden Age*, *Wonder %*, *Epoch Ready*, *Trade Boom*) appearing over settlements at mid/far zoom or when paused with enriched hover previews; and delivered mip-cached terrain chunks, zoom-adaptive LOD, batched canvas rendering, scalar threat caching, and a raised `420` late-game population carrying capacity.
- **Epoch 1–10 Dwell Pacing, Strategic Infrastructure, MAD Balance & World Summary (Phase 27 · v1.27.0)**: Enforced minimum `EPOCH_MIN_DWELL_TICKS` consolidation windows and 35% knowledge carryover caps so civilizations step cleanly through every Epoch without cascading jumps, prioritized Epoch 7–10 strategic infrastructure (`factory`, `research_lab`, `rail_depot`, `nuclear_plant`, `radar_station`, `missile_silo`, `data_hub`, `fusion_lab`) ahead of duplicate housing, rotated spy sabotage targets (`_pickSabotageOp`) alongside `nuclear_stand_down` ultimatums for tense MAD deterrence, added queued non-blocking **Epoch & Wonder Celebration Banners**, the **`🌌 Summary` World Summary Modal** (with live epoch milestones, Wonders, Hall of Legends, and Epoch 10 auto-showcase), inspector **MAD Deterrence** & **Epochs →** controls, and collision-culled zoomed-out settlement plaques and action badges.
- **Smooth Keyboard Camera Navigation & Inspectable/Followable Fleets, Warbands & Wildlife (Phase 28 · v1.27.0)**: Added smooth frame-time-scaled screen-space `Arrow Keys` camera panning (+ `Shift` 2× sprint boost) in both 2.5D Isometric and 2D Top-Down views with automatic modal gating, separated `+ / -` keyboard zoom from `[ / ]` simulation speed controls, expanded live click-to-inspect, hover tooltips, and **Follow Camera** tracking to **Naval Vessels** (warships, trade barges, fishing boats, amphibious raid boats), **Army Warbands** (with morale, plunder cargo, and clickable squad rosters), and **Wildlife** (deer, boars, wolves) backed by 60fps themed selection reticles.
- **Tactical Rail Convoys, SAM Radar Shield, Night Cityscapes, Ambient Soundscapes & Curated Scenarios (Phase 29 · v1.28.0)**: Added live Epoch 7–10 **Rail Convoys** (*Steam Freight* → *Electric Maglev*) with wartime raiding and clickable **Follow Camera** Train Inspectors, active **Radar Station** SAM air-defense interception against aircraft/drones and incoming nuclear warheads (bypassed only by divine strikes), orbital laser & SAM intercept visual telemetry, warm era-evolving **Night City Lights**, toggleable procedural **Ambient Soundscapes** (`🎧 Ambient`), **🏔️ Raise / 🕳️ Lower Terrain** sculpting & **🏛️ Inspire Wonder** divine powers, and **5 Curated Start Screen Scenarios** (`Warring Kingdoms`, `Island Armada`, `Atomic Cold War`, `Golden Renaissance`, `Shattered Tribes`).
- **Kings, Court Lords, Vassals, Ruling Councils & Dynamic Regimes (Phase 30 · v1.29.0 · `politicsSystem.js`)**: Every realm appoints a Sovereign, 2–4 titled **Court Lords** (*Lord Marshal*, *Grand Chancellor*, *High Steward*, *Margrave*) seated on regime-themed **Ruling Councils** (*Royal Privy Council*, *Grand Senate*, *People's Assembly*, *Military Junta*, *Clan Elders*) with **Policy-Linked Ministerial Offices** across Economic, Military, Civic, Religious, and Expansion laws plus live **Roll-Call Council Decrees** (`⚖️ Convene Council Session`), alongside **Vassal Dukes** in captured/tributary towns—each driven by deterministic **Personal Ambitions** (*Usurp the Crown*, *Seize Dictatorial Rule*, *Found a Republic*, *Win Democratic Suffrage*, *Restore the Monarchy*, *Win Sovereignty*, *Build Immortal Wonders*, *Steward Prosperity*, *Expand the Borders*, *Loyalist Shield*). Overlords automatically defend attacked vassals while loyal vassals honor war levies (and disloyal ones defy summons and wage *Wars of Independence*), realms shift dynamically between **Monarchies**, **Republics**, **Democracies** (scheduled & snap elections), and **Dictatorships** (wartime coups & civic revolutions), and political drama surfaces across the Chronicle, Diplomacy Map Lens, City Chronicles, Government & Council chamber, and Inspector panels—backed by a v1.29.0 engine & canvas performance sweep.
- **Web Worker Simulation, Crowd Batching & Colossal 4,000-Agent Scale (Phase 31 · v1.30.0 · `src/worker/`)**: Offloads `Simulation.tick()` to a dedicated Web Worker transferring compact zero-copy SoA binary `ArrayBuffer` frames (`Transferable` + frame backpressure & sparse terrain diffs), pairs with adaptive Canvas crowd batching (~14 color-bucketed fill passes when zoomed out or `> 350` visible while keeping monarchs, soldiers, vehicles, and selected entities detailed), introduces **Population Scale Presets** in Customize World (`500 · Standard`, `1,500 · Large`, `4,000 · Colossal`), and adds **`Max` (`16x`)** speed mode to push maximum tick throughput while keeping main-thread rendering pinned smoothly at 60 FPS.

### ⚓ Coastal, River & Bridge Engineering
- **Great Lakes & Connected River Watersheds**: Procedural worlds carve expansive organic lakes (up to 28 tiles across) linked naturally high-to-low by meandering 2–4 tile wide rivers, flared lake inlets/outlets, highland feeder tributaries, and gentle riparian valley banks.
- **Timber Bridges**: Towns autonomously construct multi-tile timber bridges with road approaches across narrow rivers (`1–7` tiles) when establishing trade routes—or you can span any narrow crossing directly via the **`🌉 Bridge`** tool. Wide lakes (`>10` tiles) require boats!
- **Harbor Docks**: Riverside and coastal settlements build timber docks (or receive them directly via the `⚓ Dock` divine tool with automatic shoreline snapping).
- **Fishing Boats**: Docks launch fishing boats that harvest nearby waters and land fresh catches directly into settlement food stockpiles.
- **River Barges**: Unbridged water-connected trade routes dispatch cargo barges across rivers and lakes alongside overland caravans.
- **Era Warships & Naval Fleets**: Harbor docks commission Era-appropriate warships during wars (and Epoch 6+ peacetime patrols) to duel rival fleets, raid enemy barges, intercept landing longboats, and deliver shore bombardment.

### ⚡ Web Worker Runtime, Crowd Batching & 4,000-Agent Performance
- **Population Scale Presets**: Choose `500 · Standard`, `1,500 · Large`, or `4,000 · Colossal` in **Customize World** alongside logistic reproduction cooldowns and elder turnover (`58–82` yrs).
- **Dedicated Web Worker & Zero-Copy Binary Sync**: Simulation ticks run off the main UI thread inside `simulationWorker.ts`, streaming compact SoA `ArrayBuffer` frames (`Transferable`) with backpressure and sparse terrain overlay deltas so rendering never stalls during `Max` (`16x`) speed bursts.
- **Adaptive LOD & Crowd Batching**: Zoomed-out (`zoom < 8.0`) or dense (`> 350` visible) citizen crowds consolidate into color-bucketed Canvas `rect + fill` batches while preserving detailed rendering for monarchs, combatants, vehicles, and inspected entities.
- **High-Performance Multi-Tier Simulation**:
  - **Tier 0 (Focus)**: Full 60Hz cognitive steering and micro-movement for viewport-visible citizens.
  - **Tier 1 (Periphery)**: Sub-sampled updates every 3 ticks for nearby off-screen agents.
  - **Tier 2 (Macro)**: Lightweight demographic simulation every 12 ticks for distant wilderness wanderers.
- **O(1) Spatial Partitioning & Cached Subsystems**: Cell-based spatial hashing, per-tick building/wonder/military/faith lookup caches, mip-cached terrain chunks, and periodic ruined-building and depleted-resource pruning keep tick times fast and frame pacing smooth up to 4,000 living agents.

---

## 🕹️ Controls & Hotkeys

| Action | Control / Hotkey | Description |
| :--- | :--- | :--- |
| **Pan Camera** | `Drag` or `Arrow Keys` (+ `Shift` sprint) | Smoothly move the camera across the world map |
| **Zoom View** | `Mouse Wheel` or `+` / `-` | Zoom in and out smoothly |
| **Inspect & Follow** | `Left-Click` on citizen, train, ship, warband, beast, building, or town | Opens live telemetry & Follow Camera in the Inspector Panel |
| **Jump to Front Line** | Click on `⚔️ Battle Banner` in HUD | Centers camera directly on active battlefield |
| **Toggle Wars Panel** | `W` or click **Wars** in TopBar | View active wars, casualties, casus belli, and treaties |
| **Toggle Chancellery** | `C` or click **Chancellery** in TopBar | Browse Dynasties, Diplomacy, **People & Legends**, Houses, Heirlooms, and Archives |
| **Toggle Societies Panel** | Click **Societies** in TopBar | Inspect kingdoms, populations, leaders, and stockpile reserves |
| **World Summary** | Click **🌌 Summary** in Controls | Review Epoch milestones, Great Wonders, Sovereign Realms, and Hall of Legends |
| **Toggle Chronicle** | Click **Chronicle** in TopBar | Browse world history, declarations, and great deeds |
| **Toggle Ambient Audio** | Click **🎧 Ambient** in Controls | Enable or mute subtle era-reactive wind & harmonic soundscapes |
| **Close Modal / Overlay** | `Escape` | Close open World Summary, Chancellery, or Guide modals |
| **Pause / Resume** | `Spacebar` | Toggle simulation time pause |
| **Speed Controls** | `⏸`, `0.5x`–`8x`, `Max` (`16x`) or `[` / `]` | Direct simulation clock pacing from Pause up to Worker-sliced Max speed |
| **Toggle 2.5D Mode** | Click `📐 2.5D View` button | Toggle between 2.5D Isometric and 2D Top-Down rendering |
| **Cycle 3D Relief** | Click `⛰️ Relief` button | Cycle vertical elevation accentuation |
| **Cycle Map Lenses** | `M` or click Map Lens Bar | Switch between `Standard`, `Diplomacy`, `Epochs`, `Trade & Sea`, `Density`, `Prosperity`, and `Creed` map overlays |

### ⚡ Divine Powers Dock (Hotkeys `1`–`0`)
- **`1` Inspect**: Inspect any citizen, train, ship, warband, beast, building, resource node, or territory.
- **`2` Citizen**: Spawn a new autonomous citizen with randomized traits.
- **`3` Food / `4` Water**: Create fertile berry bushes or freshwater springs.
- **`5` Wood / `6` Ore**: Plant ancient groves or seed rich iron veins.
- **`7` House / `8` Workshop / `9` Farm / `⚓` Dock / `🌉` Bridge / `🧱` Wall / `🗼` Tower**: Place building foundations (`⚓ Dock` snaps to shorelines; `🌉 Bridge` spans 1–10 tile rivers; `🧱 Wall` builds/toggles gates or repairs breaches; `🗼 Tower` erects active defensive watchtowers).
- **`🏔️` Raise / `🕳️` Lower / `🏛️` Inspire Wonder**: Sculpt coastlines/hills (protecting town cores) or accelerate Great Wonders & scholarly breakthroughs.
- **`0` Bless / Smite**: Bestow divine abundance or cast lightning down upon heretics.
- **`Remove` Tool**: Cleanly erase structures, resource nodes, fortification wall/gate segments, or bridges.
- **Provoke War / Enforce Peace**: Instigate casus belli or compel belligerents to sign a peace concordat.

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (version 20 or higher recommended)
- `npm` (bundled with Node.js)

### Installation
```bash
# Clone the repository
git clone https://github.com/<your-username>/aetheria.git

# Enter project directory
cd aetheria

# Install dependencies
npm install

# Start the local development server (runs on port 3000)
npm run dev
```
Open your browser and navigate to `http://localhost:3000`.

---

## 🧪 Automated Test Suites

Aetheria maintains 42 comprehensive automated test suites enforcing 100% save/load determinism, the full 10-Epoch Human History progression, Scholar Knowledge, Governments & Laws, Politics/Lords/Vassals/Dynamic Regimes, Era Crises, rail logistics, radar SAM deterrence, terrain sculpting, curated scenarios, economic loops, living ecology, deeper structures, Lv 1–3 upgradable buildings, enduring heritage landmarks, continuous city expansion, historical agent lives, heirlooms, Named Wars, Milestone Timelines, Multi-Generation Lineages, Great Historical Figures, World Records, Naval Fleet Warfare, inspectable/followable entities, tactical weapon classes, formidable military mustering, lopsided peace treaties, Atomic Deterrence, fortifications, maritime logistics, bridge engineering, espionage/wonders, procedural creeds, cemeteries & conjured spirits, paved roads, splinter settlements, dynamic seasons, festivals, Golden Ages, trade fairs, coalitions, refugee relief, disaster aid, cultural telemetry, and Web Worker / 4,000-agent colossal scale performance:

```bash
# Run all 42 automated test suites (CI parity)
npm test

# Run fast verification & determinism tier (30 rapid suites)
npm run test:fast

# Run deep multi-thousand-tick endurance tier (12 suites)
npm run test:deep

# Run code style and lint check
npm run lint

# Run TypeScript typecheck
npm run typecheck

# Build production bundle
npm run build
```

| Test Suite | File | Focus |
| :--- | :--- | :--- |
| **Determinism** | `tests/determinism.mjs` | Bit-exact RNG reproducibility across identical seeds and save/load resume |
| **Gossip & Memory** | `tests/gossip.mjs` | Gossip exchange network and emotional memory persistence |
| **Supply Chain** | `tests/supplychain.mjs` | 9-phase economic loop: harvest, workshops, finished goods, trade routes, caravans |
| **War Visibility** | `tests/warvisible.mjs` | Grievance accumulation, Casus Belli triggers, and warband formation |
| **Warring Kingdoms** | `tests/scenario_warring.mjs` | Default Warring Kingdoms seed and continuous border clashes |
| **Longevity Soak** | `tests/soak.mjs` | 1,000+ tick stability benchmark ensuring zero crashes and demographic health |
| **Population Stress** | `tests/stress_population.mjs` | 1,500+ agent benchmark validating <25ms/tick with Spatial LOD |
| **Conquest & Sieges** | `tests/war_phase3b.mjs` | Equipment crafting, plunder wagons, annexation, and seasonal tribute |
| **Dynasties & Peace** | `tests/dynasty_warfare.mjs` | Dynastic lineages, royal marriages, battering rams, and peace conferences |
| **Combat Lethality & Lore** | `tests/combat_lethality_lore.mjs` | Mortal combat deaths, slayer titles, named battles, and lore serialization |
| **Succession Crises & Heroes** | `tests/phase6_succession_heroes.mjs` | Succession laws, pretenders, civil war warbands, usurpation, relics, and Hall of Heroes |
| **Coastal & River Gameplay** | `tests/phase6_coastal_river.mjs` | Shoreline docks, fishing boats, river barges, amphibious raids, and mid-voyage determinism |
| **Lakes, Rivers & Bridges** | `tests/phase7_lakes_bridges.mjs` | Major inland lakes, wide rivers, autonomous/divine bridge spanning, and boat-vs-bridge routing |
| **Carrying Capacity, Tactical Warfare & Mergers** | `tests/phase8_tactical_mergers.mjs` | `maxAgents` cap, exact birth/death metrics, lethal clashes, Industrial/Atomic muskets, rifles & artillery, and Metropolis mergers/civil wars |
| **Chaos Warfare, Diplomacy, Nukes & Dossiers** | `tests/chaos_diplomacy_nukes_history.mjs` | Multi-front wars, catapults, urban rebellions, total collapse, causal diplomacy, nuclear strikes/fallout, and Fallen Memorials |
| **Wonders, Espionage & Era Archives** | `tests/wonders_espionage_archive.mjs` | 3-stage Cultural Wonders, guild buffs, bridge/granary/warhead sabotage, Epoch chronicle filters, and save/load parity |
| **Walls, Watchtowers & Siege Breaches** | `tests/fortifications_siege_breach.mjs` | 4-connected walls, era wall tiers & Citadel stacking, gate funneling, active watchtower fire, physical siege breaches, and save/load parity |
| **Modern & Nuclear Age Total Wars** | `tests/modern_nuclear_total_war.mjs` | `modern_nuclear` preset, Epoch 8 progression, dual rocket artillery, devastating Total Wars, MAD counter-strikes, and save/load parity |
| **Citizen Spawning & Active Diplomacy** | `tests/spawning_and_diplomacy.mjs` | Wall-safe citizen spawning, pioneer colonization, cap expansion, alliance intervention, and causal diplomatic logging |
| **Deep Structures, Ecology & Diplomacy** | `tests/deep_structures_ecology_diplomacy.mjs` | Tanks/aircraft air overflight, nuclear Factory+Plant+Silo gate, growing trees, finite mines, hunters, resource pacts, proliferation sanctions, mediation & vassalage |
| **Era 1–6 Buildings & Upgradable Tiers** | `tests/era_buildings_upgrades.mjs` | Windmill, Inn, Library, Apothecary, Castle, Bank, Factory, Research Lab, Radar Station, Nuclear Plant, Lv 1–3 scaling, civic buffs, and save/load parity |
| **Epoch 1–10 Landmarks & City Expansion** | `tests/city_expansion_era_landmarks.mjs` | Distinct Epoch monuments, cross-era/disaster heritage survival, Modern/Atomic ancient heritage seeding, outward urban sprawl, and determinism |
| **Historical Lives & People Browser** | `tests/historical_lives_and_people.mjs` | Deterministic surnames, multi-generation inheritance, Era-stamped `lifeHistory`, builder/upgrade attribution, heirlooms, biographies, people roster, and save/load determinism |
| **Combat Depth & Wounds** | `tests/combatdepth.mjs` | Wound/injury states, deterministic combat resolution, and save/load parity |
| **Soldier Roles & Formations** | `tests/soldiers.mjs` | Dedicated soldier recruitment, unit roles, morale, and tactical engagement |
| **Statistics, Era Mines, Raids & Autonomy** | `tests/phase13_features.mjs` | World Statistics SVG snapshots, Epoch 2/8 mountain deposits, external border raids, ruin clearing, and stalemate peace |
| **Procedural Faiths, Cemeteries, Paved Roads & Mortality** | `tests/phase14_features.mjs` | Obsolete wall/road salvage, fallen settlements, inline renaming, disease/accident/misadventure deaths, procedural creeds, cemetery burials & conjured spirits, paved stone roads, inter-town visits, and splinter colonies |
| **Seasons, Disasters, Custom Worlds & Coalitions** | `tests/phase15_features.mjs` | Dynamic seasons & winter firewood, frozen river ice crossings, Flood/Earthquake/Blizzard disasters, Custom World Builder, refugee resettlement, and small-town coalitions |
| **Festivals, Coalition Relief & Seasonal Ecology** | `tests/phase16_features.mjs` | Seasonal festivals & cultural renown, coalition military relief warbands, autumn harvest bonus, winter frost delay, and heated hearth workshop bonuses |
| **Golden Ages, Trade Fairs & Refugee Integration** | `tests/phase17_features.mjs` | Cultural Prestige Tiers, 240-tick Golden Ages (+15% craft speed), reciprocal Festival Trade Fairs, Golden Age refugee priority, shortage-aware jobs, and coalition enemy tags |
| **Coalition Resolution & Resettlement Supply Packs** | `tests/phase18_features.mjs` | Coalition threat resolution into Enduring Alliances, emergency winter timber aid, cold-crisis refugee eligibility, and allied resettlement supply packs |
| **Cultural Ledger & Wartime Refugee Sanctuary** | `tests/phase19_features.mjs` | Wartime third-party sanctuary resettlement, alliance/peace cooldown reset, and World Statistics cultural prestige & refugee flow telemetry |
| **Disaster Relief Convoys & Recovery** | `tests/phase20_features.mjs` | Cataclysm impact tracking, allied food/wood disaster relief convoys, recovery settlers, inspector banners, and frontline HUD camera jump |
| **10-Epoch History, Governance & Crises** | `tests/ten_epochs_history.mjs` | All 10 Epochs (Stone → Space), Scholar Knowledge dual-track progression, Governments & Social Laws, Era Crises & countermeasures, Epoch bookmarks, Epoch 9–10 units/buildings/recipes, and schema v1 → v2 save migration |
| **Formidable Armies & Viability** | `tests/army_muster_viability.mjs` | Offensive/defensive force thresholds, balanced garrison mustering, and prevention of hopeless micro-skirmishes |
| **Lopsided Peace, Nuclear Targeting & Weapons** | `tests/peace_nukes_weapons.mjs` | Lopsided war surrender/peace negotiation, nuclear targeting of enemy housing & attacking warbands, and tactical weapon class stats/counters |
| **World History, Lineages & Great Figures** | `tests/phase24_history_and_feel.mjs` | Named Wars archive (>20 retained), persistent Milestones timeline & backfill, multi-gen lineage metadata, deterministic Great Figures & World Records, and determinism |
| **Naval Warfare & Map Overlays** | `tests/phase25_naval_overlays.mjs` | Era 1–10 warship blueprints, naval fleet combat, barge & raid interception, shore bombardment, Chronicle entries, and mid-battle save/load determinism |
| **Camera Navigation & Inspectables** | `tests/phase28_camera_and_inspectables.mjs` | Inspect payloads, live refresh/death/sink/disband cleanup, and click hit-testing across naval vessels, warbands, and wildlife |
| **Tactical Logistics, Radar, Sculpting & v1.28** | `tests/phase29_tactical_world_v128.mjs` | Rail convoys & wartime raiding, Radar SAM warhead interception & save/load parity, Terrain sculpting & Wonder boost, and all 5 Curated Scenarios |
| **Kings, Court Lords, Councils & Regimes** | `tests/politics_lords_vassals_regimes.mjs` | Sovereign/court lord/vassal offices & ambitions, ruling councils & policy-linked ministerial seats, roll-call decrees, overlord defense & vassal war levies/rebellions, Republic/Democracy elections, military coups, civic revolutions, Chronicle logs & save/load determinism |
| **Web Worker & 4,000-Agent Colossal Scale** | `tests/worker_colossal_4000.mjs` | Zero-copy binary SoA `frameBuffer` pack/unpack parity, Worker proxy teardown safety, `4,000`-agent Colossal scale at `Max` (`16x`) speed, crowd-batched 60 FPS Canvas sweeps, divine/council RPCs & save/load round-trip |

---

## 🌐 Deploying to GitHub & GitHub Pages

This repository includes pre-configured GitHub Actions workflows for automated continuous integration and zero-config deployment to GitHub Pages.

### 1. Push to your GitHub Repository
```bash
# Initialize git if starting fresh
git init
git add .
git commit -m "feat: initial commit of Aetheria simulation"

# Set main branch and remote
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo-name>.git

# Push to GitHub
git push -u origin main
```

### 2. Enable GitHub Pages
1. Go to your repository on GitHub.
2. Navigate to **Settings** → **Pages**.
3. Under **Build and deployment** > **Source**, select **GitHub Actions**.
4. The workflow in `.github/workflows/deploy.yml` will automatically build and publish your game to:  
   `https://<your-username>.github.io/<your-repo-name>/`

---

## 🏗️ Project Architecture

```
├── .github/workflows/     # Automated CI and GitHub Pages deployment workflows
├── docs/                  # Architectural guidelines and game design constitution
├── src/
│   ├── components/        # Tailwind React UI panels, inspector/*, and lazy civilization/* tabs
│   ├── core/              # Constants, biomes, and game configurations
│   ├── presentation/      # 2.5D Isometric Canvas Renderer & modular passes (passes/*)
│   ├── simulation/        # Core orchestrator (modules/*), agent AI (agentModules/*), & worldSnapshot.ts
│   ├── state/             # Typed useSyncExternalStore worldUiStore & event channels
│   ├── systems/           # Modular simulation systems:
│   │   ├── combatSystem.js     # Health, melee damage, and lethal blow resolution
│   │   ├── warfareSystem.js    # Warbands, tactics, sieges, and plunder
│   │   ├── diplomacySystem.js  # Casus Belli, alliances, and peace conferences
│   │   ├── dynastySystem.js    # Royal lineages, monarchs, succession crises & civil wars
│   │   ├── navalSystem.js      # Docks, fishing boats, river barges & amphibious raids
│   │   ├── infrastructureSystem.js # Roads, irrigation canals & multi-tile river bridges
│   │   ├── craftingSystem.js   # Multi-tier recipes, workshops, and craftsmen
│   │   ├── settlementSystem.js # Communal stockpiles, territories, and housing
│   │   ├── tradeSystem.js      # Commercial trade routes and caravan logistics
│   │   ├── civilizationAgeSystem.js # 10 Epochs, Scholar Knowledge, Wonders & Atomic deterrence
│   │   ├── governanceSystem.js # Historical governments, 3-slot social laws & stability
│   │   ├── politicsSystem.js   # Kings, court lords, councils, policy seats, vassals, elections, coups & revolutions
│   │   ├── crisisSystem.js     # World-shaping Era Crises & interactive countermeasures
│   │   ├── chronicleSystem.js  # Living historical chronicle and event logger
│   │   └── religionSystem.js   # Beliefs, temples, missionaries, and inquisitions
│   ├── utils/             # Deterministic PRNG, math, spatial hashing & gzipped IndexedDB saveStorage.ts
│   └── worker/            # Dedicated Web Worker simulation runtime, binary SoA frameBuffer & proxy
├── tests/                 # 42 automated regression, Worker scale & determinism test suites
├── index.html             # HTML5 entry point
├── package.json           # Scripts and dependencies
└── vite.config.ts         # Vite bundler configuration (relative base for Pages)
```

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
