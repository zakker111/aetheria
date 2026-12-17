// Cached Heatmap Field, Creed Aura & Kingdom Action Badge Resolver.
// Pure read-only presentation cache: never mutates simulation state or consumes RNG.

import { emitLensTelemetry } from "../../state/worldUiStore";

export const LENS_CELL_SIZE = 4;

export const DENSITY_LEVEL_FILLS = [
  null,
  "rgba(14, 165, 233, 0.20)",
  "rgba(34, 197, 94, 0.27)",
  "rgba(245, 158, 11, 0.36)",
  "rgba(239, 68, 68, 0.44)",
];

export const PROSPERITY_LEVEL_FILLS = {
  [-3]: "rgba(220, 38, 38, 0.46)",
  [-2]: "rgba(249, 115, 22, 0.34)",
  [-1]: "rgba(234, 179, 8, 0.22)",
  0: null,
  1: "rgba(52, 211, 153, 0.22)",
  2: "rgba(16, 185, 129, 0.32)",
  3: "rgba(250, 204, 21, 0.38)",
};

function ensureLensCache(r, world, sim) {
  const w = world?.width || 160;
  const h = world?.height || 160;
  const cols = Math.max(1, Math.ceil(w / LENS_CELL_SIZE));
  const rows = Math.max(1, Math.ceil(h / LENS_CELL_SIZE));
  const total = cols * rows;

  let c = r._lensCache;
  if (!c || c.cols !== cols || c.rows !== rows || c.world !== world || c.sim !== sim) {
    c = {
      world,
      sim,
      w,
      h,
      cols,
      rows,
      total,
      tick: -1,
      gridTick: -1,
      mode: null,
      rawDensity: new Float32Array(total),
      rawProsperity: new Float32Array(total),
      densityBins: new Uint8Array(total),
      prosperityBins: new Int8Array(total),
      settlementMeta: new Map(),
      orderedBadges: [],
      creedLinks: [],
      telemetry: null,
      badgeBoxes: [],
    };
    r._lensCache = c;
  }
  return c;
}

function getActionBadgePriorityAndDisplay({
  s,
  pop,
  foodPerCapita,
  underSiege,
  hasBreach,
  activeCrisis,
  marchingWar,
  unrest,
  isGoldenAge,
  wonder,
  epochReady,
  tradeRouteCount,
}) {
  if (underSiege) {
    return {
      key: "siege",
      icon: "⚔️",
      label: hasBreach ? "Wall Breached" : "Under Siege",
      color: "#ef4444",
      borderColor: "rgba(239, 68, 68, 0.85)",
      bgColor: "rgba(69, 10, 10, 0.92)",
      textColor: "#fecaca",
      priority: 100,
    };
  }
  if (activeCrisis && activeCrisis.crisisId === "famine") {
    return {
      key: "famine",
      icon: "🥀",
      label: "Famine",
      color: "#ef4444",
      borderColor: "rgba(239, 68, 68, 0.82)",
      bgColor: "rgba(69, 10, 10, 0.92)",
      textColor: "#fecaca",
      priority: 94,
    };
  }
  if (pop > 0 && foodPerCapita < 1.2) {
    return {
      key: "famine",
      icon: "🥀",
      label: `Famine · ${foodPerCapita.toFixed(1)}f`,
      color: "#ef4444",
      borderColor: "rgba(239, 68, 68, 0.82)",
      bgColor: "rgba(69, 10, 10, 0.92)",
      textColor: "#fecaca",
      priority: 92,
    };
  }
  if (activeCrisis) {
    return {
      key: "crisis",
      icon: activeCrisis.icon || "⚠️",
      label: activeCrisis.name || "Crisis",
      color: "#f97316",
      borderColor: "rgba(249, 115, 22, 0.82)",
      bgColor: "rgba(67, 20, 7, 0.92)",
      textColor: "#fed7aa",
      priority: 86,
    };
  }
  if (marchingWar) {
    return {
      key: "war",
      icon: "🛡️",
      label: "Marching to War",
      color: "#f87171",
      borderColor: "rgba(248, 113, 113, 0.78)",
      bgColor: "rgba(45, 14, 18, 0.92)",
      textColor: "#fecaca",
      priority: 78,
    };
  }
  if (unrest >= 55) {
    return {
      key: "unrest",
      icon: "🔥",
      label: `Unrest ${Math.round(unrest)}%`,
      color: "#f59e0b",
      borderColor: "rgba(245, 158, 11, 0.80)",
      bgColor: "rgba(46, 26, 8, 0.92)",
      textColor: "#fde68a",
      priority: 70,
    };
  }
  if (isGoldenAge) {
    return {
      key: "golden_age",
      icon: "✨",
      label: "Golden Age",
      color: "#fbbf24",
      borderColor: "rgba(251, 191, 36, 0.82)",
      bgColor: "rgba(38, 28, 8, 0.92)",
      textColor: "#fef08a",
      priority: 62,
    };
  }
  if (wonder && !wonder.complete && (wonder.progress > 0 || wonder.stage > 0)) {
    const pct = Math.max(1, Math.min(99, Math.round(wonder.progress || 0)));
    return {
      key: "wonder",
      icon: wonder.icon || "🏛️",
      label: `Wonder ${pct}%`,
      color: "#38bdf8",
      borderColor: "rgba(56, 189, 248, 0.78)",
      bgColor: "rgba(12, 28, 46, 0.92)",
      textColor: "#bae6fd",
      priority: 56,
    };
  }
  if (epochReady) {
    return {
      key: "epoch_ready",
      icon: "⬆️",
      label: "Epoch Ready",
      color: "#a78bfa",
      borderColor: "rgba(167, 139, 250, 0.80)",
      bgColor: "rgba(30, 20, 56, 0.92)",
      textColor: "#ddd6fe",
      priority: 50,
    };
  }
  if (tradeRouteCount >= 2) {
    return {
      key: "trade",
      icon: "⚖️",
      label: `Trade Boom · ${tradeRouteCount}`,
      color: "#22d3ee",
      borderColor: "rgba(34, 211, 238, 0.75)",
      bgColor: "rgba(10, 32, 42, 0.92)",
      textColor: "#a5f3fc",
      priority: 44,
    };
  }
  if (s.growthTrend === "growing" || (pop > 0 && foodPerCapita >= 3.5)) {
    return {
      key: "growing",
      icon: "🌱",
      label: "Growing",
      color: "#34d399",
      borderColor: "rgba(52, 211, 153, 0.68)",
      bgColor: "rgba(12, 34, 26, 0.90)",
      textColor: "#a7f3d0",
      priority: 32,
    };
  }
  return {
    key: "stable",
    icon: "🏘️",
    label: "Stable",
    color: "#94a3b8",
    borderColor: "rgba(148, 163, 184, 0.48)",
    bgColor: "rgba(15, 23, 42, 0.88)",
    textColor: "#cbd5e1",
    priority: 20,
  };
}

export function updateMapLensCache(r, forceGrid = false) {
  const world = r.world;
  const sim = r.simulation;
  if (!world || !sim) return null;

  const cache = ensureLensCache(r, world, sim);
  const tickNow = sim.clock?.tick ?? 0;
  const mode = r.mapOverlayMode || "standard";
  const paused = Boolean(r._isFrozen || (r._simSpeed ?? 1) === 0);
  const modeChanged = cache.mode !== mode;
  const tickChanged = cache.tick !== tickNow;

  if (!tickChanged && !modeChanged && !forceGrid && cache.telemetry) {
    if (cache.telemetry.paused !== paused) {
      cache.telemetry = { ...cache.telemetry, paused };
      emitLensTelemetry(cache.telemetry);
    }
    return cache;
  }

  cache.tick = tickNow;
  cache.mode = mode;

  const settlements = sim.settlementSystem?.settlements;
  const agents = sim.agents || [];
  const agentsFrame = sim.agentsFrame || null;
  const warbands = sim.warfareSystem?.warbands;
  const activeWarsList = sim.diplomacySystem?.activeWars || [];
  const treaties = sim.diplomacySystem?.treaties || [];
  const relations = sim.diplomacySystem?.relations;
  const routes = sim.tradeSystem?.tradeRoutes || [];
  const vessels = sim.navalSystem?.vessels || [];
  const activeCrises = sim.crisisSystem?.activeCrises || [];
  const ageSys = sim.civilizationAgeSystem;
  const govSys = sim.governanceSystem;
  const relSys = sim.religionSystem;
  const fortSys = sim.fortificationSystem;

  // Map active wars, trade routes, crises, and warbands by settlement ID in single passes
  const warSids = new Set();
  const tradeCountBySid = new Map();
  const crisisBySid = new Map();
  const activeWarbandSids = new Set();
  const activeWarbandPositions = [];
  let activeWarsCount = 0;
  let activeTradeRoutesCount = 0;

  for (let i = 0; i < activeWarsList.length; i++) {
    const w = activeWarsList[i];
    if (!w?.active) continue;
    activeWarsCount++;
    if (w.attackerId != null) warSids.add(w.attackerId);
    if (w.defenderId != null) warSids.add(w.defenderId);
  }
  for (let i = 0; i < routes.length; i++) {
    const rt = routes[i];
    if (!rt?.active) continue;
    activeTradeRoutesCount++;
    tradeCountBySid.set(rt.from, (tradeCountBySid.get(rt.from) || 0) + 1);
    tradeCountBySid.set(rt.to, (tradeCountBySid.get(rt.to) || 0) + 1);
  }
  for (let i = 0; i < activeCrises.length; i++) {
    const cr = activeCrises[i];
    if (!cr || cr.resolved || cr.targetSettlementId == null) continue;
    if (!crisisBySid.has(cr.targetSettlementId)) {
      crisisBySid.set(cr.targetSettlementId, cr);
    }
  }
  if (warbands) {
    for (const wb of warbands.values()) {
      if (!wb?.active || wb.state === "destroyed") continue;
      activeWarbandPositions.push(wb);
      if (
        wb.settlementId != null &&
        (wb.state === "marching" ||
          wb.state === "engaging" ||
          wb.state === "sieging" ||
          wb.state === "clashing" ||
          wb.state === "breaching")
      ) {
        activeWarbandSids.add(wb.settlementId);
      }
    }
  }

  // Count living agents and per-settlement creed follower counts in one O(agents) pass
  let totalPop = 0;
  const creedCountsBySid = new Map();
  const globalCreedCounts = new Map();
  if (agentsFrame) {
    for (let i = 0; i < agentsFrame.count; i++) {
      if ((agentsFrame.flags0[i] & 1) !== 0) totalPop++;
    }
  } else {
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a || !a.alive) continue;
      totalPop++;
      const bId = a.religion?.beliefId;
      if (bId) {
        globalCreedCounts.set(bId, (globalCreedCounts.get(bId) || 0) + 1);
        if (a.settlementId != null) {
          let m = creedCountsBySid.get(a.settlementId);
          if (!m) {
            m = new Map();
            creedCountsBySid.set(a.settlementId, m);
          }
          m.set(bId, (m.get(bId) || 0) + 1);
        }
      }
    }
  }

  // Settlement metadata + action badge resolution
  cache.settlementMeta.clear();
  cache.orderedBadges.length = 0;

  let activeRealms = 0;
  let prosperousCount = 0;
  let strainedCount = 0;
  let famineCount = 0;
  let goldenAgeCount = 0;
  let topEpochId = 1;
  let topEpochName = "Stone Age";
  let topEpochIcon = "🪨";
  const distinctCreeds = new Set();

  if (settlements) {
    for (const s of settlements.values()) {
      if (!s?.center || s.ruined || s.tier === "Ruins" || s.status === "ruined") continue;
      activeRealms++;

      const pop = s.population ?? (s.agentIds ? s.agentIds.size : 0);
      const food = s.stockpile?.food ?? 0;
      const wood = s.stockpile?.wood ?? 0;
      const ore = s.stockpile?.ore ?? 0;
      const foodPerCapita = pop > 0 ? food / pop : food > 0 ? 5 : 2;

      const age = ageSys?.getSettlementAgeSummary?.(s.id) || ageSys?.getSettlementAge?.(s.id);
      const ageId = age?.id ?? age?.ageId ?? 1;
      if (ageId > topEpochId) {
        topEpochId = ageId;
        topEpochName = age?.name || topEpochName;
        topEpochIcon = age?.icon || topEpochIcon;
      }
      const wonder = age?.wonder || ageSys?.getWonderState?.(s.id) || null;
      const nextReq = age?.nextRequirements;
      const epochReady = Boolean(nextReq?.civicReady && nextReq?.knowledgeReady && !nextReq?.isMaxEpoch);

      const gov = govSys?.getSettlementGovernance?.(s.id, { includeCatalog: false });
      const unrest = gov?.unrest ?? 0;
      const fort = fortSys?.getSettlementFortificationSummary?.(s.id);
      const hasBreach = Boolean((fort?.breaches || 0) > 0 && warSids.has(s.id));

      // Check proximity of hostile warband for Under Siege detection
      const sRad = (s.radius || 8) + 7;
      const sRadSq = sRad * sRad;
      let underSiege = false;
      for (let i = 0; i < activeWarbandPositions.length; i++) {
        const wb = activeWarbandPositions[i];
        if (wb.settlementId === s.id) continue;
        if (wb.state === "retreating") continue;
        const dx = (wb.x ?? 0) - s.center.x;
        const dy = (wb.y ?? 0) - s.center.y;
        if (dx * dx + dy * dy <= sRadSq) {
          // Confirm hostility or external raid
          if (wb.isExternalRaid) {
            underSiege = true;
            break;
          }
          const rel = relations && wb.settlementId != null
            ? relations.get(
                sim.diplomacySystem?.getRelationKey?.(s.id, wb.settlementId) ||
                  `${Math.min(s.id, wb.settlementId)}_${Math.max(s.id, wb.settlementId)}`
              )
            : null;
          if (rel?.status === "war" || warSids.has(s.id)) {
            underSiege = true;
            break;
          }
        }
      }

      const activeCrisis = crisisBySid.get(s.id) || null;
      const isGoldenAge = (s.culture?.goldenAgeUntil || 0) >= tickNow && (s.culture?.goldenAgeUntil || 0) > 0;
      if (isGoldenAge) goldenAgeCount++;

      const tradeRouteCount = tradeCountBySid.get(s.id) || 0;
      const marchingWar = activeWarbandSids.has(s.id) || warSids.has(s.id);

      // Prosperity score in [-100, +100]
      let prosperityScore = 0;
      if (foodPerCapita >= 5) prosperityScore += 36;
      else if (foodPerCapita >= 2.8) prosperityScore += 20;
      else if (foodPerCapita >= 1.4) prosperityScore += 2;
      else if (foodPerCapita >= 0.8) prosperityScore -= 38;
      else prosperityScore -= 72;

      const materialRes = wood + ore * 1.4;
      if (materialRes >= 140) prosperityScore += 22;
      else if (materialRes >= 60) prosperityScore += 10;
      else if (materialRes < 18) prosperityScore -= 12;

      if (isGoldenAge) prosperityScore += 32;
      if (tradeRouteCount >= 2) prosperityScore += 14;
      if (unrest >= 55) prosperityScore -= 28;
      else if (unrest >= 30) prosperityScore -= 10;
      if (activeCrisis) prosperityScore -= activeCrisis.crisisId === "famine" ? 45 : 25;
      if (underSiege) prosperityScore -= 32;
      prosperityScore = Math.max(-100, Math.min(100, Math.round(prosperityScore)));

      let prosperityTier = "healthy";
      if ((pop > 0 && foodPerCapita < 1.2) || activeCrisis?.crisisId === "famine" || prosperityScore <= -45) {
        prosperityTier = "famine";
        famineCount++;
      } else if (prosperityScore < -5) {
        prosperityTier = "strained";
        strainedCount++;
      } else if (prosperityScore >= 40 || isGoldenAge) {
        prosperityTier = "booming";
        prosperousCount++;
      } else {
        prosperousCount++;
      }

      // Creed info
      const domCreedId =
        relSys?.getDominantSettlementCreed?.(s) || s.culture?.beliefId || "solar_creed";
      const creedObj = relSys?.getCreed?.(domCreedId) || {
        id: domCreedId,
        name: "Local Faith",
        icon: "🕯️",
        color: "#a855f7",
        tenetType: "ancestral",
      };
      distinctCreeds.add(creedObj.id || domCreedId);

      const sCreedMap = creedCountsBySid.get(s.id);
      let followerTotal = 0;
      let domFollowers = 0;
      if (sCreedMap) {
        for (const [cid, cnt] of sCreedMap.entries()) {
          followerTotal += cnt;
          if (cid === (creedObj.id || domCreedId)) domFollowers = cnt;
        }
      }
      const sharePct = followerTotal > 0 ? Math.round((domFollowers / followerTotal) * 100) : 100;

      const action = getActionBadgePriorityAndDisplay({
        s,
        pop,
        foodPerCapita,
        underSiege,
        hasBreach,
        activeCrisis,
        marchingWar,
        unrest,
        isGoldenAge,
        wonder,
        epochReady,
        tradeRouteCount,
      });

      const meta = {
        id: s.id,
        settlement: s,
        pop,
        food,
        foodPerCapita,
        prosperityScore,
        prosperityTier,
        isGoldenAge,
        unrest,
        tradeRouteCount,
        creed: {
          id: creedObj.id || domCreedId,
          name: creedObj.name || "Faith",
          icon: creedObj.icon || "🕯️",
          color: creedObj.color || "#a855f7",
          tenetType: creedObj.tenetType || "ancestral",
          sharePct,
        },
        action,
      };
      cache.settlementMeta.set(s.id, meta);
      cache.orderedBadges.push(meta);
    }
  }

  // Sort badges by priority * 1000 + pop so urgent alerts & major capitals win collision checks
  cache.orderedBadges.sort((a, b) => {
    const scoreA = a.action.priority * 1000 + a.pop;
    const scoreB = b.action.priority * 1000 + b.pop;
    return scoreB - scoreA;
  });

  // Dominant world creed (with settlement fallback if agents lack beliefId)
  let topCreedId = null;
  let topCreedCount = -1;
  for (const [cid, cnt] of globalCreedCounts.entries()) {
    if (cnt > topCreedCount) {
      topCreedCount = cnt;
      topCreedId = cid;
    }
  }
  let topCreedObj = topCreedId ? relSys?.getCreed?.(topCreedId) : null;
  if (!topCreedObj && cache.orderedBadges.length > 0) {
    let bestPop = -1;
    for (let i = 0; i < cache.orderedBadges.length; i++) {
      const m = cache.orderedBadges[i];
      if (m.pop > bestPop) {
        bestPop = m.pop;
        topCreedObj = m.creed;
      }
    }
  }
  if (!topCreedObj) {
    topCreedObj = relSys?.getCreed?.("solar_creed") || {
      name: "Solar Creed",
      icon: "☀️",
      color: "#f59e0b",
    };
  }

  // Creed doctrinal links between neighboring realms
  cache.creedLinks.length = 0;
  let schismCount = 0;
  if (relSys && cache.orderedBadges.length > 1) {
    const maxDistSq = Math.pow(Math.max(52, cache.w * 0.45), 2);
    const list = cache.orderedBadges;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (a.creed.id === b.creed.id) continue;
        const dx = a.settlement.center.x - b.settlement.center.x;
        const dy = a.settlement.center.y - b.settlement.center.y;
        if (dx * dx + dy * dy > maxDistSq) continue;
        const compat = relSys.getCreedCompatibility(a.creed.id, b.creed.id);
        if (compat <= -0.35) {
          schismCount++;
          cache.creedLinks.push({ a: a.settlement, b: b.settlement, kind: "schism", compat });
        } else if (compat >= 0.55) {
          cache.creedLinks.push({ a: a.settlement, b: b.settlement, kind: "harmony", compat });
        }
      }
    }
  }

  // Recompute coarse world heatmap grids (throttled at 4x/8x unless mode changed or paused)
  const simSpeed = r._simSpeed ?? 1;
  const gridInterval = simSpeed >= 4 ? 3 : 1;
  const needsGrid =
    forceGrid ||
    modeChanged ||
    paused ||
    cache.gridTick < 0 ||
    tickNow - cache.gridTick >= gridInterval;

  let denseClusters = 0;
  if (needsGrid && (mode === "density" || mode === "prosperity")) {
    cache.gridTick = tickNow;
    const cols = cache.cols;
    const rows = cache.rows;
    const rawD = cache.rawDensity;
    const rawP = cache.rawProsperity;
    const dBins = cache.densityBins;
    const pBins = cache.prosperityBins;

    const w = cache.w;
    const h = cache.h;

    if (mode === "density") {
      rawD.fill(0);
      // 1. Agents (crowd intensity + slight neighbor bleed)
      if (agentsFrame) {
        for (let i = 0; i < agentsFrame.count; i++) {
          if ((agentsFrame.flags0[i] & 1) === 0) continue;
          const ax = agentsFrame.x[i];
          const ay = agentsFrame.y[i];
          if (!Number.isFinite(ax) || !Number.isFinite(ay)) continue;
          const cx = Math.max(0, Math.min(cols - 1, (ax / LENS_CELL_SIZE) | 0));
          const cy = Math.max(0, Math.min(rows - 1, (ay / LENS_CELL_SIZE) | 0));
          const idx = cy * cols + cx;
          rawD[idx] += 2.2;
          if (cx > 0) rawD[idx - 1] += 0.6;
          if (cx + 1 < cols) rawD[idx + 1] += 0.6;
          if (cy > 0) rawD[idx - cols] += 0.6;
          if (cy + 1 < rows) rawD[idx + cols] += 0.6;
        }
      } else {
        for (let i = 0; i < agents.length; i++) {
          const a = agents[i];
          if (!a || !a.alive || !Number.isFinite(a.x) || !Number.isFinite(a.y)) continue;
          const cx = Math.max(0, Math.min(cols - 1, (a.x / LENS_CELL_SIZE) | 0));
          const cy = Math.max(0, Math.min(rows - 1, (a.y / LENS_CELL_SIZE) | 0));
          const idx = cy * cols + cx;
          rawD[idx] += 2.2;
          if (cx > 0) rawD[idx - 1] += 0.6;
          if (cx + 1 < cols) rawD[idx + 1] += 0.6;
          if (cy > 0) rawD[idx - cols] += 0.6;
          if (cy + 1 < rows) rawD[idx + cols] += 0.6;
        }
      }

      // 2. Road & bridge traffic corridors
      const roads = world.roadTiles;
      const bridges = world.bridgeTiles;
      if (roads || bridges) {
        for (let y = 0; y < h; y++) {
          const cy = Math.min(rows - 1, (y / LENS_CELL_SIZE) | 0);
          const rowBase = y * w;
          const cellRow = cy * cols;
          for (let x = 0; x < w; x++) {
            const tileIdx = rowBase + x;
            const rd = roads ? roads[tileIdx] : 0;
            const br = bridges ? bridges[tileIdx] : 0;
            if (rd > 0 || br > 0) {
              const cx = Math.min(cols - 1, (x / LENS_CELL_SIZE) | 0);
              rawD[cellRow + cx] += br > 0 ? 0.55 : rd >= 2 ? 0.36 : 0.18;
            }
          }
        }
      }

      // 3. Active warbands
      for (let i = 0; i < activeWarbandPositions.length; i++) {
        const wb = activeWarbandPositions[i];
        if (!Number.isFinite(wb.x) || !Number.isFinite(wb.y)) continue;
        const cx = Math.max(0, Math.min(cols - 1, (wb.x / LENS_CELL_SIZE) | 0));
        const cy = Math.max(0, Math.min(rows - 1, (wb.y / LENS_CELL_SIZE) | 0));
        rawD[cy * cols + cx] += 3.0;
      }

      // Quantize to 0..4
      for (let i = 0; i < cache.total; i++) {
        const v = rawD[i];
        let bin = 0;
        if (v >= 16) {
          bin = 4;
          denseClusters++;
        } else if (v >= 9) {
          bin = 3;
          denseClusters++;
        } else if (v >= 4) {
          bin = 2;
        } else if (v >= 1.2) {
          bin = 1;
        }
        dBins[i] = bin;
      }
    } else if (mode === "prosperity") {
      rawP.fill(0);
      // 1. Radiate settlement prosperity over territory radius
      for (const meta of cache.settlementMeta.values()) {
        const s = meta.settlement;
        const radCells = Math.ceil(((s.radius || 8) + 4) / LENS_CELL_SIZE);
        const scx = Math.max(0, Math.min(cols - 1, (s.center.x / LENS_CELL_SIZE) | 0));
        const scy = Math.max(0, Math.min(rows - 1, (s.center.y / LENS_CELL_SIZE) | 0));
        const minCx = Math.max(0, scx - radCells);
        const maxCx = Math.min(cols - 1, scx + radCells);
        const minCy = Math.max(0, scy - radCells);
        const maxCy = Math.min(rows - 1, scy + radCells);
        const radSq = radCells * radCells + 0.5;

        for (let cy = minCy; cy <= maxCy; cy++) {
          const dy = cy - scy;
          const rowOff = cy * cols;
          for (let cx = minCx; cx <= maxCx; cx++) {
            const dx = cx - scx;
            const dSq = dx * dx + dy * dy;
            if (dSq > radSq) continue;
            const falloff = 1 - Math.sqrt(dSq) / (radCells + 0.5);
            rawP[rowOff + cx] += meta.prosperityScore * falloff;
          }
        }
      }

      // 2. Productive buildings lift wealth; fires/radiation depress it
      const bList = sim.buildings || [];
      for (let i = 0; i < bList.length; i++) {
        const b = bList[i];
        if (!b || b.isRuined || !b.complete) continue;
        const bt = b.buildingType;
        let bonus = 0;
        if (bt === "market" || bt === "bank" || bt === "factory" || bt === "dock") bonus = 18;
        else if (bt === "farm" || bt === "workshop" || bt === "granary") bonus = 11;
        else if (bt === "temple" || bt === "library") bonus = 8;
        if (bonus === 0) continue;
        const cx = Math.max(0, Math.min(cols - 1, (b.x / LENS_CELL_SIZE) | 0));
        const cy = Math.max(0, Math.min(rows - 1, (b.y / LENS_CELL_SIZE) | 0));
        rawP[cy * cols + cx] += bonus;
      }

      const fires = (sim._fireActive || world._fireActive) ? world.fireTiles : null;
      const rads = world._radiationActive ? world.radiationTiles : null;
      if (fires || rads) {
        for (let y = 0; y < h; y += 2) {
          const cy = Math.min(rows - 1, (y / LENS_CELL_SIZE) | 0);
          const rowBase = y * w;
          const cellRow = cy * cols;
          for (let x = 0; x < w; x += 2) {
            const tIdx = rowBase + x;
            if ((fires && fires[tIdx] > 0) || (rads && rads[tIdx] > 0)) {
              const cx = Math.min(cols - 1, (x / LENS_CELL_SIZE) | 0);
              rawP[cellRow + cx] -= 30;
            }
          }
        }
      }

      // Quantize prosperity into [-3..+3]
      for (let i = 0; i < cache.total; i++) {
        const v = rawP[i];
        let bin = 0;
        if (v >= 55) bin = 3;
        else if (v >= 22) bin = 2;
        else if (v >= 7) bin = 1;
        else if (v <= -42) bin = -3;
        else if (v <= -18) bin = -2;
        else if (v <= -6) bin = -1;
        pBins[i] = bin;
      }
    }
  } else if (mode === "density") {
    for (let i = 0; i < cache.total; i++) {
      if (cache.densityBins[i] >= 3) denseClusters++;
    }
  }

  let alliances = 0;
  for (let i = 0; i < treaties.length; i++) {
    if (treaties[i]?.type === "DEFENSIVE_ALLIANCE") alliances++;
  }

  const telemetry = {
    mode,
    tick: tickNow,
    paused,
    totalPop,
    activeRealms,
    activeWars: activeWarsCount,
    alliances,
    topEpochName,
    topEpochIcon,
    tradeRoutes: activeTradeRoutesCount,
    vesselsCount: vessels.length,
    denseClusters,
    prosperousCount,
    strainedCount,
    famineCount,
    goldenAgeCount,
    creedCount: distinctCreeds.size,
    schismCount,
    dominantCreedName: topCreedObj.name || "Solar Creed",
    dominantCreedIcon: topCreedObj.icon || "☀️",
    dominantCreedColor: topCreedObj.color || "#f59e0b",
    badgeCount: cache.orderedBadges.length,
  };
  cache.telemetry = telemetry;
  emitLensTelemetry(telemetry);
  return cache;
}
