# Aetheria - Roadmap & Architectural Evolution

## 🎮 Project Overview
Aetheria is an emergent 2.5D isometric civilization and history simulation game built with React 19, TypeScript, and HTML5 Canvas. The simulation models autonomous agents with psychological drives, dynastic lineages, multi-tier economies, organized warfare, and living historical chronicles.

---

## 🏛️ Implemented Feature Architecture

### 1. World & Environmental Simulation
- **2.5D Isometric & 2D Top-Down Viewports**: Seamless switching with dynamic 3D elevation relief scaling.
- **Dynamic Resource Depletion & Ecology**: Harvested timber leaves cut stumps, mined veins leave spent seams, and harvested fields leave fallow patches that regrow over seasonal cycles.
- **Continuous Day/Night Transitions**: Sinusoidal ambient lighting with smoothstep sky gradients across dawn, noon, dusk, and midnight.
- **Biomes & Elevation**: Coastal sands, lush grasslands, dense forests, alpine rock, and snow-capped peaks.

### 2. Autonomous Citizens & Social Dynamics
- **Needs & Psychological Hierarchy**: Food, Water, Rest, and Social fulfillment driving real-time agent decisions.
- **Spatial Memory**: Bounded memory ring tracking productive resource groves, quarries, and town centers.
- **Skill Progression**: Experience accumulation across gathering, farming, mining, crafting, and warfare.
- **Gossip & Reputations**: Interpersonal conversation spreading social sentiment and faction opinions.
- **Slayer Titles & Lore**: Warriors earn cultural epithets (*"the Blooded"*, *"the Slayer"*, *"the Fierce"*, *"the Undefeated"*) upon winning lethal duels.

### 3. Economy, Crafting & Trade
- **Multi-Tier Supply Chains**: Raw materials (wheat, logs, iron ore) hauled to workshops and forged into flour, planks, weapons, armor, and tools.
- **Communal Stockpiles**: Settlement granaries and warehouses with automated emergency rationing.
- **Bilateral Trade Routes & Caravans**: Automated pairing of surplus and deficit settlements; merchant caravans traversing roads.

### 4. Dynasties, Warfare & Grand Strategy
- **Noble Houses & Royal Successions**: Royal crowns, coats of arms, hereditary succession, and lineage tracking.
- **Royal Marriages**: Dynastic unions cementing non-aggression treaties and military pacts.
- **Casus Belli Engine**: Scarcity, religious differences, and historical grievances triggering justified wars.
- **Military Equipment & Tactical Roles**: Swords, spears, bows, and shields with distinct unit roles (commanders, archers, shieldbearers, vanguards).
- **Multi-Stage Sieges**: Encirclement, battering ram breach, and fortress assault.
- **Lethal Combat & Casualties**: Health drops to zero cause permanent death, battle gear drops, and named battles (*"Battle of Oakhaven Ridge"*).
- **Peace Conferences**: Treaties with vassalage, tribute, demilitarization, and prisoner ransoming.

### 5. Coastal, Naval, Fortifications & 10-Epoch Human History
- **Great Lakes, Harbors & Bridges (`navalSystem.js`, `infrastructureSystem.js`)**: Organic watersheds, shoreline docks, fishing boats, river cargo barges, amphibious raid longboats, and multi-tile timber bridges.
- **City Walls, Watchtowers & Siege Breaches (`fortificationSystem.js`)**: Era-scaled 4-connected walls, friendly/hostile gates, active watchtowers, and physical siege breaches into rubble gaps.
- **Epoch 1–10 Structures, Wonders & Espionage**: Lv 1–3 civic upgrades, enduring Epoch 1–10 heritage landmarks, outward urban expansion & Metropolis mergers, 3-stage Cultural Wonders, guild espionage, and Epoch 8+ Atomic Total War deterrence.
- **Historical Lives, Religion & Analytics**: Deterministic multi-generation surnames, Era-stamped `lifeHistory`, heirloom inheritance, procedural faiths with doctrinal diplomacy, cemeteries with conjured ancestor spirits, paved Era 2+ avenues, fallen realm histories, inline renaming, and interactive World Statistics SVG charts inside Chancellery (`C`).
- **Living Seasons, Custom Worlds, Refugees & Coalitions (Phase 15 · v1.16.0)**: Dynamic seasons (`Spring`, `Summer`, `Autumn`, `Winter`) with snowfall/blizzards, winter hearth firewood upkeep, walkable frozen river ice crossings, Flood/Earthquake/Blizzard cataclysms with divine tools, custom World Builder drawer (custom seeds, map dimensions `120×120` to `200×200`, `Continents`/`Islands`/`Highlands`, resources, 2–6 kingdoms, disasters toggle), low-population refugee resettlement, and small-town mutual defense coalitions against common enemies.
- **Seasonal Festivals, Coalition Relief & Harvest Cycles (Phase 16 · v1.17.0)**: Provisioned towns celebrate *Spring Blossom*, *Autumn Harvest*, and *Midwinter Hearth* festivals, Coalition allies mobilize relief warbands when partners are attacked, Autumn boosts wheat harvests while heated Winter hearths speed indoor crafting, and Settlement Inspector highlights festivals, refugees, and winter heating status.
- **Cultural Golden Ages, Festival Trade Fairs & Refugee Integration (Phase 17 · v1.18.0)**: High-renown realms enter 240-tick Cultural Golden Ages (`+15%` crafting speed, `✨` gold settlement plaques, prestige tiers *Nascent* → *Legendary*), seasonal festivals trigger peaceful surplus Trade Fairs, refugees settle into shortage-aware jobs prioritizing Golden Age cities, and Diplomacy surfaces shared coalition enemy tags.
- **Coalition Resolution, Timber Aid & Resettlement Supply Packs (Phase 18 · v1.19.0)**: Mutual Defense Coalitions resolve into enduring alliances when common enemies fall or peace returns, allies send emergency winter timber alongside food aid, allied refugee donors supply starter food/wood packs with immediate shelter claims, and Settlement Inspector lists active coalitions.
- **World Statistics Cultural Ledger & Wartime Sanctuary (Phase 19 · v1.20.0)**: World Statistics exposes realm prestige tiers, Golden Ages, festivals, and refugee flows (`+in / -out`), while alliances and peace treaties clear refugee cooldowns on devastated realms and peaceful neighbors send wartime sanctuary settlers.
- **Disaster Relief Convoys & Frontline Navigation (Phase 20 · v1.21.0)**: Floods, earthquakes, and blizzards open refugee recovery windows and trigger friendly humanitarian food/wood convoys, Settlement Inspector surfaces disaster recovery timers, and War Room adds direct `Pan to Front` camera jumping.
- **10-Epoch Human History, Governance Laws & Era Crises (Phase 21 · v1.22.0)**: Full 10-epoch progression (`Stone Age` → `Orbital & Space Age`) with dual-track Civic Growth + Scholar Knowledge Points, `Scholar Focus` policy, 10 historical Governments & 3-slot Social Laws (`governanceSystem.js`), world-shaping Era Crises & countermeasures (`crisisSystem.js`), Epoch 1–10 Start Screen bookmarks, Epoch 1–10 archive filters, and schema v1 → v2 legacy migration.
- **Frozen Lakes, Great-Structure Sabotage & City Chronicles (Phase 22 · v1.23.0)**: Inland lake winter freezing (`rivers stay liquid`), covert sabotage of nuclear silos, deterrence arrays, strategic complexes & Cultural Wonders, organic multi-tier City Growth + deterministic `cityEvents.js` urban events, and persistent per-city history surfaced in Chancellery `CitiesHistoryTab` and `InspectorSettlementView`.
- **Weapon Classes, Formidable Armies, Lopsided Peace, Nuclear Targeting & Engine Performance Sweep (Phase 23 · v1.24.0)**: Tactical weapon roster (Bowmen, Pikemen, Cavalry, Shield Warriors, Basic/Vanguard Warriors) with distinct stats & counters, formidable offensive/defensive warband mustering, lopsided war peace treaties, nuclear strike targeting against enemy housing districts & attacking warbands, and Round 1 + Round 2 simulation/render/snapshot performance sweeps with 100% determinism.
- **Living World History, Named Wars, Multi-Gen Lineages, Great Figures & Game-Feel Polish (Phase 24 · v1.25.0)**: Permanent `600`-entry World Timeline & `250`-war Named Wars Archive, dynamic multi-generation Dynasty Pedigree SVG trees, zero-RNG Great Historical Figures (`Monarch`, `General`, `Architect`, `Scholar`, `Prophet`) & World Records showcase inside Chancellery, cooldown-gated WebAudio SFX, trauma-based impact camera shake, spatial hover entity tooltips, and segmented `0.5x`–`8x` speed controls.
- **Naval Fleet Warfare, Era Warships & Interactive Map Lenses (Phase 25 · v1.26.0)**: Coastal Docks commission 5 Era-scaled warship tiers (`War Longship` → `Missile Destroyer`) for sea battles, trade barge commerce raiding, raid boat interception, and shore bombardment alongside the `M`-hotkey Map Lens overlay, broadside audio cues, MiniMap naval blips, and vessel tooltips.
- **Live Map Heatmaps, Kingdom Action Badges & Performance Pass (Phase 26 · v1.27.0)**: Expanded the `M`-hotkey Map Lens bar to 7 live modes (`Standard`, `Diplomacy`, `Epochs`, `Trade & Sea`, `Density`, `Prosperity`, `Creed`) backed by tick-cached quantized heatmap grids (`mapLensEngine.js`) across 2.5D and 2D views; added a compact Corner Lens Legend (`MapLensLegend.tsx`) with accessible paired color/text swatches and tabular world stats; added pause- and zoom-aware Kingdom Action Badges (`Under Siege`, `Famine`, `Crisis`, `Marching to War`, `Golden Age`, `Wonder %`, `Epoch Ready`) with collision avoidance and enriched hover tooltips; and shipped mip-cached terrain, zoom-adaptive LOD, scalar threat serialization, and a `420` late-game population cap.
- **Epoch 1–10 Dwell Pacing, Strategic Infrastructure, MAD Balance & World Summary (Phase 27 · v1.27.0)**: Enforced `EPOCH_MIN_DWELL_TICKS` per-epoch pacing and 35% knowledge carryover caps (`civilizationAgeSystem.js`) plus Stage 2+ Wonder protection; prioritized first-of-type Epoch 7–10 strategic infrastructure (`settlementEconomy.js`) ahead of duplicate housing sprawl; rotated sabotage targeting (`espionageSystem.js`) and refined `nuclear_stand_down` brinkmanship (`diplomacySystem.js`) so MAD deterrence remains tense without permanent tick locks; shipped queued **Epoch & Wonder Celebration Banners** (`EpochCelebrationBanner.tsx`), the **`🌌 Summary` World Summary Modal** (`WorldSummaryModal.tsx`), inspector MAD & Epoch dwell telemetry, and zoomed-out plaque/badge screen-space collision culling (`overlaysPass.js`).
- **Smooth Keyboard Camera Navigation & Inspectable/Followable Fleets, Warbands & Wildlife (Phase 28 · v1.27.0)**: Added smooth dt-scaled `Arrow Keys` (+ `Shift` sprint) panning across 2.5D isometric and 2D top-down camera projections (`renderer.js`), dedicated `+ / -` keyboard zoom (`zoomBy`) alongside `[ / ]` simulation speed (`App.tsx`), click-to-inspect & live **Follow Camera** tracking for naval vessels, warbands, and wildlife (`godPowers.js`, `worldSnapshot.ts`, `InspectorVesselView.tsx`, `InspectorWarbandView.tsx`, `InspectorAnimalView.tsx`), wildlife hover tooltips, and themed 60fps live selection reticles (`hudPass.js`).
- **Tactical Rail Convoys, SAM Radar Defense, Night Cityscapes, Ambient Audio & Curated Scenarios (Phase 29 · v1.28.0)**: Added Epoch 7–10 `railConvoys` logistics & wartime raiding (`infrastructureSystem.js`), active `radar_station` SAM air/missile interception (`fortificationSystem.js`, `nuclearAndEvents.js`), clickable/followable Trains & Air/Orbital telemetry (`InspectorTrainView.tsx`, `InspectorAgentView.tsx`, `InspectorBuildingView.tsx`), era-evolving night city lights & orbital/SAM beams (`entitiesPass.js`, `overlaysPass.js`, `topDownPass.js`), subtle toggleable `SoundManager` ambient soundscapes (`audio.ts`, `ControlsHeader.tsx`), `🏔️ Raise / 🕳️ Lower` terrain sculpting & `🏛️ Inspire Wonder` (`worldState.js`, `simulation.js`, `godPowers.js`, `Dock.tsx`), and 5 Curated Start Screen Scenarios (`scenarios.js`, `StartScreen.tsx`).
- **Kings, Court Lords, Ruling Councils, Vassals, Personal Ambitions & Dynamic Regimes (Phase 30 · v1.29.0)**: Added `politicsSystem.js` governing Sovereign rulers, 2–4 titled **Court Lords** seated on regime-themed **Ruling Councils** (*Royal Privy Council*, *Grand Senate*, *People's Assembly*, *Military Junta*, *Clan Elders*) with **Policy-Linked Ministerial Offices** and **Roll-Call Decrees** (`conveneSettlementCouncil`), **Vassal Dukes**, deterministic **Personal Ambitions**, autonomous overlord defense & loyal/disloyal vassal levies, **Wars of Independence**, scheduled & snap elections in **Republics** and **Democracies**, wartime coups into **Dictatorships**, civic revolutions & monarchist restorations, rich political telemetry across `chronicleSystem.js`, `overlaysPass.js`, `DiplomacyTab.tsx`, `GovernmentAndLawsTab.tsx`, `CitiesHistoryTab.tsx`, `HeroesAndArchivesTab.tsx`, and `InspectorSettlementView.tsx`, plus a v1.29.0 simulation/render performance & stability pass.
- **4,000-Agent Web Worker Engine, Adaptive Crowd Batching & `Max` (`16x`) Speed (Phase 31 · v1.30.0)**: Offloaded deterministic simulation stepping to a dedicated Web Worker (`simulationWorker.ts`, `workerSimProxy.ts`) communicating via zero-copy transferable `Float32Array` binary SoA `frameBuffer` snapshots (`worldSnapshot.ts`) so the React & Canvas UI stays at 60 FPS even under heavy load; introduced `14`-bucket **Adaptive Crowd Batching** (`entitiesPass.js`, `topDownPass.js`) and `worldToTile` fast coordinate LUTs (`isoMath.js`); raised global population capacity up to `4,000` (`Colossal` scale preset) with `Max` (`16x`) tick-budgeted speed; and shipped StrictMode termination guards, coalesced modal refreshes, and full Chancellery/Divine RPC coverage.

### 6. High-Agent Spatial LOD & Web Worker Architecture
- **Dedicated Web Worker & Zero-Copy Binary SoA `frameBuffer`**: Simulation runs off the UI thread (`simulationWorker.ts`) and streams visible/minimal agent state via transferable `Float32Array` buffers (`AGENTS_STRIDE = 12`).
- **Adaptive Crowd Batching**: Consolidates zoomed-out or dense civilian crowds (`zoom < 8.0` or `visibleCount > 350`) into ~14 color-bucketed Canvas `fill()` paths while preserving detailed monarchs, soldiers, vehicles, and inspected entities.
- **Tier 0 (Focus)**: Full 60Hz cognitive steering and animation.
- **Tier 1 (Periphery)**: Time-sliced updates every 3 ticks.
- **Tier 2 (Macro)**: Background demographic simulation every 12 ticks.
- **O(1) Spatial Partitioning**: Cell-based spatial hashing scaling smoothly up to `4,000` living agents under `Max` (`16x`) tick-budgeted speed.

---

## 🧪 Automated Test Suites (42/42)

1. `tests/soak.mjs` — 1,000+ tick longevity benchmark ensuring 0 crashes and demographic balance.
2. `tests/determinism.mjs` — Bit-exact RNG and state progression across identical seeds and save/load resumes.
3. `tests/gossip.mjs` — Interpersonal gossip networks and emotional memory persistence.
4. `tests/supplychain.mjs` — 9-phase supply chain validation (harvest, forge, stockpile, trade routes, caravans).
5. `tests/warvisible.mjs` — Grudge accumulation and autonomous war declarations.
6. `tests/scenario_warring.mjs` — Default Warring Kingdoms seed and feud resolution.
7. `tests/stress_population.mjs` — 1,500+ agent stress test verifying <32ms/tick with Spatial LOD (~25.6 ms/tick).
8. `tests/war_phase3b.mjs` — Equipment crafting, tactical roles, plundering, and conquest.
9. `tests/dynasty_warfare.mjs` — Dynastic lineages, royal marriages, sieges, and peace conferences.
10. `tests/combat_lethality_lore.mjs` — Mortal combat lethality, slayer titles, named battles, and lore serialization.
11. `tests/phase6_succession_heroes.mjs` — Succession laws, pretenders, civil wars, relics, and Hall of Heroes.
12. `tests/phase6_coastal_river.mjs` — Shoreline docks, fishing boats, river barges, and amphibious raids.
13. `tests/phase7_lakes_bridges.mjs` — Major lakes, wide navigable rivers, and autonomous/divine bridging.
14. `tests/phase8_tactical_mergers.mjs` — Carrying capacity `maxAgents`, tactical ranged combat, and Metropolis mergers.
15. `tests/chaos_diplomacy_nukes_history.mjs` — Multi-front wars, rebellions, causal diplomacy, nuclear strikes, and memorials.
16. `tests/wonders_espionage_archive.mjs` — 3-stage Cultural Wonders, guild sabotage, and Era chronicle filters.
17. `tests/fortifications_siege_breach.mjs` — Perimeter walls, gates, active watchtowers, and physical siege breaches.
18. `tests/modern_nuclear_total_war.mjs` — Epoch 8 Modern & Atomic Age progression, dual rocket artillery, Total Wars, and MAD retaliation.
19. `tests/spawning_and_diplomacy.mjs` — Wall-safe citizen spawning, pioneer colonization, alliances, and diplomatic logs.
20. `tests/deep_structures_ecology_diplomacy.mjs` — Tanks/aircraft overflight, nuclear infrastructure gating, ecology, and vassalage.
21. `tests/era_buildings_upgrades.mjs` — Era 1–6 civic structures, Lv 1–3 upgrades, buffs, and save/load parity.
22. `tests/city_expansion_era_landmarks.mjs` — Distinct Epoch 1–10 monuments, disaster survival, and outward urban sprawl.
23. `tests/historical_lives_and_people.mjs` — Deterministic surnames, inheritance, `lifeHistory`, heirlooms, and people roster.
24. `tests/combatdepth.mjs` — Battlefield wounds, veteran campaign counters, and deterministic combat recovery.
25. `tests/soldiers.mjs` — Professional soldier recruitment, population caps, economy tracking, and save/load parity.
26. `tests/phase13_features.mjs` — World Statistics snapshots, Epoch 2/8 mountain deposits, external border raids, ruin salvage, and stalemate peace.
27. `tests/phase14_features.mjs` — Obsolete wall/road salvage, fallen realms archive, inline renaming, diverse mortality causes, procedural creeds, cemeteries & spirits, paved roads, inter-town visits, and splinter settlements.
28. `tests/phase15_features.mjs` — Dynamic seasons & winter firewood, frozen river ice crossings, Flood/Earthquake/Blizzard disasters, Custom World Builder, refugee resettlement, and small-town coalitions.
29. `tests/phase16_features.mjs` — Seasonal festivals & cultural renown, coalition relief armies, autumn harvest yield bonus, winter foraging frost delay, and heated winter hearth crafting speed.
30. `tests/phase17_features.mjs` — Cultural Prestige Tiers, 240-tick Golden Ages (+15% craft speed), Festival Trade Fairs, refugee shortage-aware jobs & donor/recipient stats, and save/load parity.
31. `tests/phase18_features.mjs` — Coalition threat resolution into enduring alliances, winter timber aid, cold-crisis refugee eligibility, and allied resettlement supply packs.
32. `tests/phase19_features.mjs` — Wartime third-party refugee sanctuary, alliance/peace cooldown reset, and World Statistics cultural prestige & refugee telemetry.
33. `tests/phase20_features.mjs` — Cataclysm impact tracking, allied food/wood disaster relief convoys, recovery settlers, inspector banners, and frontline HUD jump.
34. `tests/ten_epochs_history.mjs` — All 10 Epochs (Stone → Space), Scholar Knowledge progression, Governments & Social Laws, Era Crises & countermeasures, Epoch 9–10 units/buildings/recipes, and schema v1 → v2 save migration.
35. `tests/army_muster_viability.mjs` — Offensive/defensive force thresholds, garrison mobilization, and elimination of hopeless micro-skirmishes.
36. `tests/peace_nukes_weapons.mjs` — Lopsided war peace treaties, nuclear strike targeting of enemy housing & warbands, and tactical weapon class stats/counters.
37. `tests/phase24_history_and_feel.mjs` — Named Wars archive (>20 retained), persistent Milestones timeline & legacy backfill, multi-generation dynasty lineage death/heir tracking, deterministic Great Figures & World Records, and save/load determinism.
38. `tests/phase25_naval_overlays.mjs` — Era 1–10 warship blueprints, naval fleet combat, amphibious raid & trade barge interception, shore bombardment, Chronicle entries, and mid-battle save/load determinism.
39. `tests/phase28_camera_and_inspectables.mjs` — Inspect payloads, live refresh/death/sink/disband cleanup, and click hit-testing across naval vessels, warbands, and wildlife.
40. `tests/phase29_tactical_world_v128.mjs` — Rail convoys & wartime raiding, Radar SAM warhead interception & save/load parity, Terrain sculpting & Wonder boost, and all 5 Curated Scenarios.
41. `tests/politics_lords_vassals_regimes.mjs` — Sovereign/court lord/vassal offices & ambitions, ruling councils & policy-linked ministerial seats, roll-call decrees, overlord defense & vassal levies/rebellions, Republic/Democracy elections, military coups, civic revolutions, Chronicle logs & save/load parity.
42. `tests/worker_colossal_4000.mjs` — Binary SoA `frameBuffer` pack/unpack parity, Worker proxy termination safety, `4,000`-agent Colossal scale at `Max` (`16x`) speed, crowd-batched 60 FPS rendering, divine/council RPCs & save/load round-trip.

---

## 📜 Open Source & Licensing
Aetheria is open source under the [MIT License](../LICENSE).

