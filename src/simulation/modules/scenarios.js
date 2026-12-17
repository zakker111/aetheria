import { Agent } from "../agent.js";
import { Building } from "../building.js";
import { getAgeConfigById } from "../../systems/civilizationAgeSystem.js";

export const CURATED_SCENARIOS = [
  {
    id: "warring",
    name: "Warring Kingdoms",
    icon: "⚔️",
    tagline: "Stone Age feuds across open continents",
    worldConfig: {
      terrainProfile: "continents",
      resourceRichness: "balanced",
      startingSettlements: 3,
      startingEpoch: 1,
      disastersEnabled: true,
    },
  },
  {
    id: "island_armada",
    name: "Island Armada",
    icon: "⛵",
    tagline: "Archipelago fleets, coastal raids & sea trade",
    worldConfig: {
      terrainProfile: "archipelago",
      resourceRichness: "balanced",
      startingSettlements: 4,
      startingEpoch: 4,
      disastersEnabled: true,
    },
  },
  {
    id: "atomic_cold_war",
    name: "Atomic Cold War",
    icon: "☢️",
    tagline: "Radar shields, nuclear deterrence & rail grids",
    worldConfig: {
      terrainProfile: "continents",
      resourceRichness: "abundant",
      startingSettlements: 4,
      startingEpoch: 8,
      disastersEnabled: true,
    },
  },
  {
    id: "golden_builders",
    name: "Golden Renaissance",
    icon: "🏛️",
    tagline: "Rich guilds racing to raise Great Wonders",
    worldConfig: {
      terrainProfile: "continents",
      resourceRichness: "abundant",
      startingSettlements: 3,
      startingEpoch: 5,
      disastersEnabled: false,
    },
  },
  {
    id: "shattered_tribes",
    name: "Shattered Tribes",
    icon: "🔥",
    tagline: "Six clans clashing over sparse highlands",
    worldConfig: {
      terrainProfile: "highlands",
      resourceRichness: "sparse",
      startingSettlements: 6,
      startingEpoch: 1,
      disastersEnabled: true,
    },
  },
];

// Step H: "Warring Kingdoms" starter scenario. Takes the towns founded at
// world init and makes them hereditary rivals: warlike cultures (raised
// belligerence, lowered cooperation) plus pre-seeded grievance feuds that
// resolve through the normal casus-belli pipeline within ~150 ticks —
// instantly watchable conflict without touching default-world behavior.
// Deterministic: no RNG draws; settlement ids are assigned in loop order.
export function applyWarringScenario(sim) {
  const settlements = [...sim.settlementSystem.settlements.values()]
    .sort((a, b) => a.id - b.id);
  for (const s of settlements) {
    const v = s.culture?.values;
    if (v) {
      v.belligerence = Math.min(0.9, (v.belligerence ?? 0.3) + 0.45);
      v.cooperation = Math.max(0.2, (v.cooperation ?? 0.8) - 0.4);
      s.culture.ethos = "Warring Kingdom";
    }
  }
  // Chain rivalries: town 1 vs 2, 2 vs 3, ... plus 1 vs last when possible.
  for (let i = 0; i + 1 < settlements.length; i++) {
    sim.diplomacySystem.seedFeud(settlements[i].id, settlements[i + 1].id, 100);
  }
  if (settlements.length >= 3) {
    sim.diplomacySystem.seedFeud(
      settlements[0].id, settlements[settlements.length - 1].id, 150);
  }
}

function seedBookmarkBuilding(sim, settlement, bx, by, type, { builtInEra = null, customName = null, upgradeTo = 1 } = {}) {
  const world = sim.world;
  const isDry = (tx, ty) =>
    tx >= 3 && ty >= 3 && tx < world.width - 3 && ty < world.height - 3 &&
    (typeof world.isBuildableLand === "function" ? world.isBuildableLand(tx, ty) : world.isWalkable(tx, ty)) &&
    !sim.buildings.some((b) => b && !b.isRuined && Math.floor(b.x) === tx && Math.floor(b.y) === ty);

  if (!isDry(bx, by)) {
    let found = false;
    for (let r = 1; r <= 4 && !found; r++) {
      for (let dy = -r; dy <= r && !found; dy++) {
        for (let dx = -r; dx <= r && !found; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          if (isDry(bx + dx, by + dy)) {
            bx += dx;
            by += dy;
            found = true;
          }
        }
      }
    }
    if (!found) return null;
  }
  const b = new Building(bx, by, type, sim.idGen, settlement.id, settlement.factionId ?? null);
  b.complete = true;
  b.isComplete = true;
  b.constructionProgress = 100;
  if (builtInEra != null) b.builtInEra = builtInEra;
  if (customName) b.customName = customName;
  if (upgradeTo && upgradeTo > 1) {
    for (let lv = 1; lv < upgradeTo; lv++) {
      b.applyUpgrade?.(0);
    }
  }
  sim.buildings.push(b);
  sim.world.addToSpatialIndex(bx, by, b);
  sim.world.entityRegistry?.set(b.id, b);
  if (!settlement.buildings) settlement.buildings = [];
  settlement.buildings.push(b);
  sim._invalidateBuildingCache?.();
  if (b.isHeritage || String(b.buildingType || "").startsWith("monument_")) {
    sim.civilizationAgeSystem?.registerHeritageMonument?.(settlement.id, b, b.builtInEra, null, 0);
  }
  return b;
}

/**
 * Seed any of the 10 Historical Epoch Bookmarks (Epoch 1 Stone Age -> Epoch 10 Space Age).
 * Scales population, infrastructure, monuments, stockpiles, walls, scholars, and governance.
 */
export function applyEpochBookmarkScenario(sim, targetEpoch = 1) {
  const epoch = Math.max(1, Math.min(10, Math.round(Number(targetEpoch) || 1)));
  if (epoch <= 1) return;

  const settlements = [...sim.settlementSystem.settlements.values()]
    .filter((s) => s && !s.ruined && s.center)
    .sort((a, b) => a.id - b.id);
  if (settlements.length === 0) return;

  const epochCfg = getAgeConfigById(epoch);
  const targetPop = Math.min(24, 6 + epoch * 2);
  const jobs = epoch >= 6
    ? ["soldier", "farmer", "miner", "lumberjack", "craftsman", "scholar", "builder"]
    : epoch >= 3
      ? ["soldier", "farmer", "miner", "lumberjack", "craftsman", "scholar", "gatherer"]
      : ["soldier", "farmer", "lumberjack", "gatherer", "hunter", "builder"];

  for (let idx = 0; idx < settlements.length; idx++) {
    const s = settlements[idx];
    const cx = Math.floor(s.center.x);
    const cy = Math.floor(s.center.y);

    let attempts = 0;
    while ((s.agentIds?.size || 0) < targetPop && attempts < 140) {
      attempts++;
      const ax = cx + (sim._rng().next() - 0.5) * 12;
      const ay = cy + (sim._rng().next() - 0.5) * 12;
      const tx = Math.floor(ax);
      const ty = Math.floor(ay);
      if (tx < 3 || ty < 3 || tx >= sim.world.width - 3 || ty >= sim.world.height - 3) continue;
      if (!sim.world.isWalkable(tx, ty)) continue;
      const agent = new Agent(ax, ay, sim.idGen, null, sim.world.rng);
      agent.settlementId = s.id;
      agent.factionId = s.factionId ?? null;
      agent.age = 20 + ((agent.id * 7) % 18);
      agent.lifeStage = "adult";
      const job = jobs[(s.agentIds.size + idx) % jobs.length];
      agent.job = job;
      agent.jobTitle = job.charAt(0).toUpperCase() + job.slice(1);
      sim.addAgent(agent);
      sim.world.addToSpatialIndex(tx, ty, agent);
      s.agentIds.add(agent.id);
      sim.settlementSystem?.agentSettlementMap?.set(agent.id, s.id);
      sim.economySystem?.agentJobs?.set(agent.id, { job, salary: 12 + epoch, satisfaction: 85, assignedAt: 0 });
      agent.addLifeEvent?.("ORIGIN", `Citizen of ${s.name} during the ${epochCfg.name}`, 0, epochCfg.icon, true);
    }
    s.population = s.agentIds?.size || 0;

    // Seed progressive architecture up to the chosen epoch
    const offsets = [
      { dx: -2, dy: -2, type: "workshop", upgradeTo: epoch >= 7 ? 3 : epoch >= 4 ? 2 : 1 },
      { dx: 3, dy: -2, type: "farm", upgradeTo: epoch >= 6 ? 3 : epoch >= 3 ? 2 : 1 },
      { dx: -3, dy: 0, type: "house", upgradeTo: epoch >= 7 ? 3 : epoch >= 4 ? 2 : 1 },
    ];
    if (epoch >= 2) {
      offsets.push(
        { dx: 0, dy: -3, type: "granary", upgradeTo: epoch >= 5 ? 2 : 1 },
        { dx: 5, dy: -2, type: "windmill", upgradeTo: epoch >= 5 ? 2 : 1 },
        { dx: -4, dy: 2, type: "inn", upgradeTo: epoch >= 5 ? 2 : 1 },
      );
    }
    if (epoch >= 3) {
      offsets.push(
        { dx: 2, dy: 3, type: "market", upgradeTo: epoch >= 6 ? 2 : 1 },
        { dx: 2, dy: -4, type: "library", upgradeTo: epoch >= 7 ? 3 : 2 },
        { dx: -2, dy: -4, type: "apothecary", upgradeTo: epoch >= 6 ? 2 : 1 },
        { dx: 0, dy: 3, type: "barracks", upgradeTo: epoch >= 6 ? 2 : 1 },
      );
    }
    if (epoch >= 4) {
      offsets.push({ dx: 3, dy: 1, type: "house", upgradeTo: epoch >= 7 ? 3 : 2 });
    }
    if (epoch >= 5) {
      offsets.push(
        { dx: 4, dy: 0, type: "bank", upgradeTo: epoch >= 7 ? 2 : 1 },
        { dx: -5, dy: 0, type: "castle", upgradeTo: epoch >= 7 ? 2 : 1 },
      );
    }
    if (epoch >= 6) {
      offsets.push({ dx: -1, dy: 4, type: "academy", upgradeTo: epoch >= 8 ? 2 : 1 });
    }
    if (epoch >= 7) {
      offsets.push(
        { dx: -2, dy: 2, type: "factory", upgradeTo: epoch >= 9 ? 3 : 2 },
        { dx: 3, dy: -4, type: "research_lab", upgradeTo: epoch >= 9 ? 2 : 1 },
        { dx: -4, dy: -3, type: "rail_depot", upgradeTo: epoch >= 9 ? 2 : 1 },
      );
    }
    if (epoch >= 8) {
      offsets.push(
        { dx: -4, dy: 4, type: "radar_station", upgradeTo: 1 },
        { dx: -4, dy: -1, type: "nuclear_plant", upgradeTo: 1 },
        { dx: 4, dy: 3, type: "missile_silo", upgradeTo: 1 },
      );
    }
    if (epoch >= 9) {
      offsets.push({ dx: 5, dy: 2, type: "data_hub", upgradeTo: epoch >= 10 ? 2 : 1 });
    }
    if (epoch >= 10) {
      offsets.push({ dx: -5, dy: -4, type: "fusion_lab", upgradeTo: 1 });
    }

    // Current epoch landmark monument (+ ancestral monument from earlier epoch for continuity)
    offsets.push({
      dx: 6,
      dy: -1,
      type: epochCfg.monumentType,
      builtInEra: epoch,
      customName: epochCfg.monumentName,
      upgradeTo: epoch >= 8 ? 2 : 1,
    });
    if (epoch >= 4) {
      const ancestorEpoch = Math.max(1, Math.min(3, (idx % 3) + 1));
      const anc = getAgeConfigById(ancestorEpoch);
      offsets.push({
        dx: -5,
        dy: 4,
        type: anc.monumentType,
        builtInEra: ancestorEpoch,
        customName: anc.monumentName,
        upgradeTo: 2,
      });
    }

    for (const off of offsets) {
      seedBookmarkBuilding(sim, s, cx + off.dx, cy + off.dy, off.type, off);
    }

    // Era-matched stockpile reserves & military supplies
    s.stockpile = {
      ...(s.stockpile || {}),
      food: 40 + epoch * 16,
      wood: 35 + epoch * 14,
      ore: 18 + epoch * 12,
      weapon_sword: epoch >= 3 ? 4 : 0,
      weapon_bow: epoch >= 2 ? 5 : 2,
      armor_shield: epoch >= 3 ? 4 : 0,
    };

    // Set Epoch & seed Knowledge Points cleanly
    sim.civilizationAgeSystem?.setSettlementAge?.(s.id, epoch, true);
    const state = sim.civilizationAgeSystem?.getSettlementAge?.(s.id);
    if (state) {
      state.knowledgePoints = Math.max(state.knowledgePoints || 0, epochCfg.requirements?.knowledge || 0);
    }

    if (epoch >= 8) {
      const prog = sim.civilizationAgeSystem?.getNuclearProgram?.(s.id);
      if (prog) {
        prog.unlocked = true;
        prog.warheads = idx < 2 ? 2 : 1;
        prog.progress = 55;
        prog.doctrine = "deterrence";
      }
    }

    // Sync historical government & laws to the chosen epoch
    sim.governanceSystem?.adoptDefaultForEpoch?.(s.id, epoch, 0);

    if (epoch >= 2) {
      sim.fortificationSystem?.fortifySettlement?.(s.id, { tick: 0 });
    }

    sim.settlementSystem?.recordSettlementHistory?.(s.id, {
      category: 'era',
      icon: epochCfg.icon || '📜',
      title: `Chartered in ${epochCfg.name}`,
      detail: `${s.name} began this era with ${s.population} citizens, ${epochCfg.monumentName || 'monument'}, and ${epochCfg.governmentLabel || 'state law'}.`,
      eraId: epochCfg.id,
      eraName: epochCfg.name,
      tick: 0,
      x: s.center?.x,
      y: s.center?.y,
    });
  }
}

/**
 * "Modern & Nuclear Age" starter scenario for immediate late-era play & development.
 * Advances founding cities into Epoch 8 (Modern & Atomic Age) powers with modern workshops,
 * farms, stockpiles, bastion walls, atomic warheads, and an active devastating Total War.
 */
export function applyModernNuclearScenario(sim) {
  const settlements = [...sim.settlementSystem.settlements.values()]
    .filter((s) => s && !s.ruined && s.center)
    .sort((a, b) => a.id - b.id);
  if (settlements.length === 0) return;

  const jobs = ["soldier", "soldier", "farmer", "miner", "lumberjack", "craftsman", "scholar"];

  for (let idx = 0; idx < settlements.length; idx++) {
    const s = settlements[idx];
    const cx = Math.floor(s.center.x);
    const cy = Math.floor(s.center.y);

    // Expand population to ~18 adults per city
    const targetPop = 18;
    let attempts = 0;
    while ((s.agentIds?.size || 0) < targetPop && attempts < 140) {
      attempts++;
      const ax = cx + (sim._rng().next() - 0.5) * 12;
      const ay = cy + (sim._rng().next() - 0.5) * 12;
      const tx = Math.floor(ax);
      const ty = Math.floor(ay);
      if (tx < 3 || ty < 3 || tx >= sim.world.width - 3 || ty >= sim.world.height - 3) continue;
      if (!sim.world.isWalkable(tx, ty)) continue;
      const agent = new Agent(ax, ay, sim.idGen, null, sim.world.rng);
      agent.settlementId = s.id;
      agent.factionId = s.factionId ?? null;
      agent.age = 20 + ((agent.id * 7) % 18);
      agent.lifeStage = "adult";
      const job = jobs[(s.agentIds.size + idx) % jobs.length];
      agent.job = job;
      agent.jobTitle = job.charAt(0).toUpperCase() + job.slice(1);
      sim.addAgent(agent);
      sim.world.addToSpatialIndex(tx, ty, agent);
      s.agentIds.add(agent.id);
      sim.settlementSystem?.agentSettlementMap?.set(agent.id, s.id);
      sim.economySystem?.agentJobs?.set(agent.id, { job, salary: 16, satisfaction: 88, assignedAt: 0 });
      agent.addLifeEvent?.("ORIGIN", `Modern citizen of ${s.name}`, 0, "🏙️", true);
    }
    s.population = s.agentIds?.size || 0;

    // Seed modern civic, industrial & nuclear complexes PLUS surviving ancient Heritage Landmarks
    const heritageOffsets = idx === 0
      ? [
          { dx: -5, dy: -4, type: "monument_pyramid", builtInEra: 3, customName: "Great Pyramidal Shrine", upgradeTo: 3 },
          { dx: 6, dy: -1, type: "monument_atomic_dome", builtInEra: 8, customName: "Atomic Reactor & Deterrence Dome", upgradeTo: 2 },
        ]
      : idx === 1
      ? [
          { dx: -5, dy: 4, type: "monument_colosseum", builtInEra: 4, customName: "Colosseum of Champions", upgradeTo: 3 },
          { dx: 5, dy: 4, type: "monument_atomic_dome", builtInEra: 8, customName: "Atomic Reactor & Deterrence Dome", upgradeTo: 1 },
        ]
      : [
          { dx: -5, dy: -3, type: "monument_cairn", builtInEra: 1, customName: "Stonehenge Hearth Circle", upgradeTo: 3 },
          { dx: 5, dy: -4, type: "monument_citadel", builtInEra: 5, customName: "Grand Gothic Citadel", upgradeTo: 2 },
          { dx: 5, dy: 3, type: "monument_monolith", builtInEra: 8, customName: "Tactical Sky-Spire Monolith", upgradeTo: 1 },
        ];
    const offsets = [
      { dx: -2, dy: -2, type: "workshop", upgradeTo: idx < 2 ? 3 : 2 },
      { dx: 3, dy: -2, type: "farm", upgradeTo: 2 },
      { dx: -3, dy: 0, type: "house", upgradeTo: idx < 2 ? 3 : 2 },
      { dx: 3, dy: 1, type: "house", upgradeTo: 2 },
      { dx: 0, dy: -3, type: "granary", upgradeTo: 2 },
      { dx: 0, dy: 3, type: "barracks", upgradeTo: 2 },
      { dx: -2, dy: 2, type: "factory", upgradeTo: idx < 2 ? 2 : 1 },
      { dx: 2, dy: 3, type: "market", upgradeTo: 2 },
      { dx: 5, dy: -2, type: "windmill", upgradeTo: 2 },
      { dx: -4, dy: 2, type: "inn", upgradeTo: 2 },
      { dx: 2, dy: -4, type: "library", upgradeTo: idx < 2 ? 3 : 2 },
      { dx: -2, dy: -4, type: "apothecary", upgradeTo: 2 },
      { dx: 4, dy: 0, type: "bank", upgradeTo: 2 },
      { dx: -1, dy: 4, type: "academy", upgradeTo: 1 },
      { dx: -4, dy: 4, type: "radar_station", upgradeTo: 1 },
      ...(idx < 2 ? [
        { dx: 3, dy: -4, type: "research_lab", upgradeTo: 2 },
        { dx: -4, dy: -2, type: "nuclear_plant", upgradeTo: 1 },
        { dx: 4, dy: 3, type: "missile_silo", upgradeTo: 1 },
      ] : []),
      ...heritageOffsets,
    ];
    for (const off of offsets) {
      seedBookmarkBuilding(sim, s, cx + off.dx, cy + off.dy, off.type, off);
    }

    // Rich industrial & military stockpiles
    s.stockpile = {
      ...(s.stockpile || {}),
      food: 165,
      wood: 145,
      ore: 120,
      weapon_sword: 4,
      weapon_bow: 6,
      armor_shield: 4,
    };

    // Militarized modern culture
    if (s.culture?.values) {
      s.culture.values.belligerence = idx < 2 ? 0.84 : 0.72;
      s.culture.values.cooperation = 0.25;
      s.culture.ethos = idx < 2 ? "Nuclear Superpower" : "Modern Republic";
    }

    // Advance powers into Epoch 8 (Modern & Atomic Age)
    const targetEra = 8;
    sim.civilizationAgeSystem?.setSettlementAge?.(s.id, targetEra, true);
    const prog = sim.civilizationAgeSystem?.getNuclearProgram?.(s.id);
    if (prog) {
      prog.unlocked = true;
      prog.warheads = idx < 2 ? 2 : 1;
      prog.progress = 55;
      prog.doctrine = "deterrence";
    }

    sim.governanceSystem?.adoptDefaultForEpoch?.(s.id, targetEra, 0);

    // Fortify perimeter with Reinforced Bastion Walls & Corner Watchtowers
    sim.fortificationSystem?.fortifySettlement?.(s.id, { tick: 0 });

    sim.settlementSystem?.recordSettlementHistory?.(s.id, {
      category: 'era',
      icon: '☢️',
      title: `Atomic Superpower Mobilized`,
      detail: `${s.name} entered Epoch 8 with ${s.population} citizens, bastions, and atomic deterrence.`,
      eraId: targetEra,
      eraName: 'Modern & Atomic Age',
      tick: 0,
      x: s.center?.x,
      y: s.center?.y,
    });
  }

  // Seed geopolitical web: Conventional Combined-Arms Total War (Tanks, Planes, Artillery), Alliance Pact, and Sanctions
  if (settlements.length >= 2 && sim.diplomacySystem) {
    if (settlements.length >= 3) {
      sim.diplomacySystem.formAlliance(settlements[1].id, settlements[2].id, 0);
      sim.diplomacySystem.imposeSanctions(
        settlements[0].id,
        settlements[2].id,
        "Strategic containment & atomic non-proliferation embargo",
        0
      );
      sim.diplomacySystem.seedFeud(settlements[0].id, settlements[2].id, 80);
    }
    sim.diplomacySystem.seedFeud(settlements[0].id, settlements[1].id, 0);
    sim.diplomacySystem.declareWar(
      settlements[0].id,
      settlements[1].id,
      "Mechanized Total War — Armored & Air Offensive",
      0,
      {
        totalWar: true,
        why: `${settlements[0].name} and ${settlements[1].name} mobilized tanks, strike aircraft, and rocket artillery while keeping atomic weapons in last-resort reserve.`,
        drivers: ["Armored & Air Divisions", "Conventional Total War", "Atomic Last-Resort Deterrence"],
        skipAllyCall: true,
      }
    );
  }
}

/**
 * Curated Start-Screen Scenarios: builds on applyEpochBookmarkScenario cleanly
 * without breaking legacy 'warring' or 'modern_nuclear' determinism.
 */
export function applyCuratedScenario(sim, scenarioId) {
  const settlements = [...(sim.settlementSystem?.settlements?.values?.() || [])]
    .filter((s) => s && !s.ruined && s.center)
    .sort((a, b) => a.id - b.id);
  if (settlements.length === 0) return;

  if (scenarioId === "island_armada") {
    applyEpochBookmarkScenario(sim, sim.worldConfig?.startingEpoch ?? 4);
    for (const s of settlements) {
      if (s.culture?.values) {
        s.culture.values.belligerence = 0.68;
        s.culture.values.cooperation = 0.42;
        s.culture.ethos = "Maritime Armada";
      }
      if (s.stockpile) {
        s.stockpile.wood = (s.stockpile.wood || 0) + 55;
        s.stockpile.ore = (s.stockpile.ore || 0) + 30;
      }
    }
    if (sim.diplomacySystem && settlements.length >= 2) {
      for (let i = 0; i + 1 < settlements.length; i++) {
        sim.diplomacySystem.seedFeud(settlements[i].id, settlements[i + 1].id, 110);
      }
    }
    return;
  }

  if (scenarioId === "atomic_cold_war") {
    applyEpochBookmarkScenario(sim, Math.max(8, sim.worldConfig?.startingEpoch ?? 8));
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      if (s.culture?.values) {
        s.culture.values.belligerence = 0.72;
        s.culture.values.cooperation = 0.34;
        s.culture.ethos = i % 2 === 0 ? "Strategic Bloc" : "Atomic Republic";
      }
      const prog = sim.civilizationAgeSystem?.getNuclearProgram?.(s.id);
      if (prog) {
        prog.unlocked = true;
        prog.warheads = Math.max(prog.warheads || 0, 2);
        prog.doctrine = "deterrence";
      }
    }
    if (sim.diplomacySystem && settlements.length >= 2) {
      if (settlements.length >= 4) {
        sim.diplomacySystem.formAlliance(settlements[0].id, settlements[2].id, 0);
        sim.diplomacySystem.formAlliance(settlements[1].id, settlements[3].id, 0);
      }
      sim.diplomacySystem.imposeSanctions(
        settlements[0].id,
        settlements[1].id,
        "Atomic non-proliferation & Cold War embargo",
        0
      );
      sim.diplomacySystem.seedFeud(settlements[0].id, settlements[1].id, 130);
    }
    return;
  }

  if (scenarioId === "golden_builders") {
    applyEpochBookmarkScenario(sim, Math.max(5, sim.worldConfig?.startingEpoch ?? 5));
    for (const s of settlements) {
      if (s.culture?.values) {
        s.culture.values.industriousness = 0.88;
        s.culture.values.cooperation = 0.82;
        s.culture.values.belligerence = 0.22;
        s.culture.ethos = "Renaissance Patron";
        s.culture.culturalRenown = Math.max(s.culture.culturalRenown || 0, 32);
      }
      if (s.stockpile) {
        s.stockpile.food = (s.stockpile.food || 0) + 60;
        s.stockpile.wood = (s.stockpile.wood || 0) + 60;
        s.stockpile.ore = (s.stockpile.ore || 0) + 45;
      }
      sim.civilizationAgeSystem?.commissionWonder?.(s.id, null, 0);
      sim.civilizationAgeSystem?.advanceWonderProgress?.(s.id, 35, 0);
    }
    if (sim.diplomacySystem && settlements.length >= 2) {
      sim.diplomacySystem.formAlliance(settlements[0].id, settlements[1].id, 0);
    }
    return;
  }

  if (scenarioId === "shattered_tribes") {
    applyEpochBookmarkScenario(sim, Math.max(1, sim.worldConfig?.startingEpoch ?? 1));
    for (const s of settlements) {
      if (s.culture?.values) {
        s.culture.values.belligerence = 0.85;
        s.culture.values.cooperation = 0.2;
        s.culture.ethos = "Highland Clan";
      }
    }
    if (sim.diplomacySystem) {
      for (let i = 0; i + 1 < settlements.length; i++) {
        sim.diplomacySystem.seedFeud(settlements[i].id, settlements[i + 1].id, 140);
      }
      if (settlements.length >= 3) {
        sim.diplomacySystem.seedFeud(settlements[0].id, settlements[settlements.length - 1].id, 140);
      }
    }
  }
}
