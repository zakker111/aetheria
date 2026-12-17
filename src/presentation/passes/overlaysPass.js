// Map Overlays, Heatmaps, Kingdom Action Badges, Diplomacy Lines, Warbands, Monuments, Combat FX & Atmosphere Pass.
import {
  LENS_CELL_SIZE,
  DENSITY_LEVEL_FILLS,
  PROSPERITY_LEVEL_FILLS,
  updateMapLensCache,
} from "./mapLensEngine.js";
import { getBattleQuipEntry } from "../../core/combatQuips.js";

const _rgbaCache = new Map();

const ALPHA_STEPS = 16;
function makeAlphaLut(rgb) {
  const arr = new Array(ALPHA_STEPS);
  for (let i = 0; i < ALPHA_STEPS; i++) {
    arr[i] = `rgba(${rgb}, ${(i / (ALPHA_STEPS - 1)).toFixed(2)})`;
  }
  return arr;
}
function alphaLut(lut, alpha) {
  const idx = alpha <= 0 ? 0 : alpha >= 1 ? ALPHA_STEPS - 1 : ((alpha * (ALPHA_STEPS - 1) + 0.5) | 0);
  return lut[idx];
}

const LUT_RADAR_BEAM = makeAlphaLut("52, 211, 153");
const LUT_RADAR_CORE = makeAlphaLut("110, 231, 183");
const LUT_FUSION_GLOW = makeAlphaLut("34, 211, 238");
const LUT_FUSION_CORE = makeAlphaLut("165, 243, 252");
const LUT_IND_GLOW = makeAlphaLut("56, 189, 248");
const LUT_IND_CORE = makeAlphaLut("125, 211, 252");
const LUT_TUNGSTEN_GLOW = makeAlphaLut("254, 240, 138");
const LUT_TUNGSTEN_CORE = makeAlphaLut("254, 249, 195");
const LUT_GAS_GLOW = makeAlphaLut("251, 191, 36");
const LUT_GAS_CORE = makeAlphaLut("253, 224, 71");
const LUT_HEARTH_GLOW = makeAlphaLut("251, 146, 60");
const LUT_HEARTH_CORE = makeAlphaLut("253, 186, 116");
const LUT_TRAIN_ELEC = makeAlphaLut("103, 232, 249");

export function hexToRgba(hex, alpha) {
  if (typeof hex !== "string" || !hex.startsWith("#")) return `rgba(239, 68, 68, ${alpha})`;
  const key = `${hex}_${alpha}`;
  let cached = _rgbaCache.get(key);
  if (cached) return cached;
  let h = hex.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const cr = parseInt(h.slice(0, 2), 16) || 239;
  const cg = parseInt(h.slice(2, 4), 16) || 68;
  const cb = parseInt(h.slice(4, 6), 16) || 68;
  cached = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
  if (_rgbaCache.size > 512) _rgbaCache.clear();
  _rgbaCache.set(key, cached);
  return cached;
}

export function renderSettlementTerritories(r) {
  const settlements = r.simulation?.settlementSystem?.settlements;
  if (!settlements || settlements.size === 0) return;
  const ctx = r.ctx;
  const is25D = r.camera.is25D;
  const zoom = r.camera.zoom;
  const radScale = is25D ? zoom * 1.4 : zoom;
  const screen = r._pTmp;
  const cw = r.canvas.width;
  const ch = r.canvas.height;
  const tickNow = r.simulation?.clock?.tick ?? 0;
  const ageSys = r.simulation?.civilizationAgeSystem;
  const activeWars = r.simulation?.diplomacySystem?.activeWars || [];
  const warSet = r._plaqueWarSet || (r._plaqueWarSet = new Set());
  warSet.clear();
  for (let i = 0; i < activeWars.length; i++) {
    const w = activeWars[i];
    if (w && w.active) {
      warSet.add(w.attackerId);
      warSet.add(w.defenderId);
    }
  }

  const candidates = r._plaqueCandidates || (r._plaqueCandidates = []);
  candidates.length = 0;

  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";

  for (const s of settlements.values()) {
    if (!s.center) continue;
    r.worldToScreenFast(s.center.x, s.center.y, null, screen);
    const rad = (s.radius || 8) * radScale;
    const cullPad = rad + 110;
    if (screen.x < -cullPad || screen.x > cw + cullPad || screen.y < -cullPad || screen.y > ch + cullPad) {
      continue;
    }

    const isRuined = Boolean(s.ruined || s.tier === "Ruins" || s.status === "ruined");
    const isGoldenAge = !isRuined && (s.culture?.goldenAgeUntil || 0) >= tickNow && (s.culture?.goldenAgeUntil || 0) > 0;
    const ageObj = !isRuined && ageSys?.getSettlementAge ? ageSys.getSettlementAge(s.id) : null;
    const eraId = ageObj?.ageId || 1;
    const nukes = !isRuined && ageSys?.getNuclearProgram ? (ageSys.getNuclearProgram(s.id)?.warheads || 0) : 0;
    const atWar = !isRuined && warSet.has(s.id);
    const isSpace = eraId >= 10;

    ctx.strokeStyle = isRuined
      ? "rgba(148, 163, 184, 0.4)"
      : isSpace
        ? "rgba(168, 85, 247, 0.72)"
        : isGoldenAge
          ? "rgba(251, 191, 36, 0.72)"
          : (s.factionColor || "rgba(251, 191, 36, 0.45)");
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, rad, 0, Math.PI * 2);
    ctx.stroke();

    const popCount = s.population ?? (s.agentIds ? s.agentIds.size : (s.agents?.length || 0));
    const priority =
      (isRuined ? 0 : 10000) +
      (isSpace ? 500 : 0) +
      (nukes > 0 ? 250 : 0) +
      (atWar ? 180 : 0) +
      (isGoldenAge ? 120 : 0) +
      Math.min(500, popCount * 4) +
      eraId * 10;

    candidates.push({
      s,
      sx: screen.x,
      sy: screen.y,
      rad,
      isRuined,
      isGoldenAge,
      isSpace,
      nukes,
      atWar,
      popCount,
      priority,
    });
  }

  ctx.setLineDash([]);
  if (candidates.length > 1) {
    candidates.sort((a, b) => (b.priority - a.priority) || (a.s.id - b.s.id));
  }

  const boxes = r._plaqueBoxes || (r._plaqueBoxes = []);
  boxes.length = 0;
  const isZoomedOut = zoom < 8.5;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const s = c.s;
    const tierIcon = s.tierIcon || "🏰";
    const sName = s.name || (c.isRuined ? "Ruins" : "Settlement");
    if (
      s._plaquePop !== c.popCount ||
      s._plaqueName !== sName ||
      s._plaqueIcon !== tierIcon ||
      s._plaqueRuined !== c.isRuined ||
      s._plaqueGolden !== c.isGoldenAge ||
      s._plaqueSpace !== c.isSpace ||
      s._plaqueNukes !== c.nukes
    ) {
      s._plaquePop = c.popCount;
      s._plaqueName = sName;
      s._plaqueIcon = tierIcon;
      s._plaqueRuined = c.isRuined;
      s._plaqueGolden = c.isGoldenAge;
      s._plaqueSpace = c.isSpace;
      s._plaqueNukes = c.nukes;
      if (c.isRuined) {
        s._plaqueTxt = `🏚️ ${sName} (Abandoned)`;
      } else {
        const prefix = c.isSpace ? "🛰️ " : c.isGoldenAge ? "✨ " : "";
        const nukeTag = c.nukes > 0 ? ` · ☢️${c.nukes}` : "";
        s._plaqueTxt = `${prefix}${tierIcon} ${sName} (${c.popCount}${nukeTag})`;
      }
      s._plaqueW = Math.ceil(ctx.measureText(s._plaqueTxt).width) + 16;
    }

    const txt = s._plaqueTxt;
    const w = s._plaqueW;
    let plaqueY = is25D ? c.sy - c.rad - 20 : c.sy - Math.min(c.rad, 42) - 22;
    const bx1 = c.sx - w * 0.5;
    const bx2 = bx1 + w;
    if (bx2 < 0 || bx1 > cw) continue;

    let overlaps = false;
    for (let j = 0; j < boxes.length; j++) {
      const b = boxes[j];
      if (bx1 < b.x2 + 6 && bx2 > b.x1 - 6 && plaqueY < b.y2 + 4 && plaqueY + 22 > b.y1 - 4) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) {
      if (isZoomedOut) continue;
      // When zoomed in, attempt one vertical offset before skipping
      const altY = plaqueY - 25;
      let altOverlaps = false;
      for (let j = 0; j < boxes.length; j++) {
        const b = boxes[j];
        if (bx1 < b.x2 + 6 && bx2 > b.x1 - 6 && altY < b.y2 + 4 && altY + 22 > b.y1 - 4) {
          altOverlaps = true;
          break;
        }
      }
      if (altOverlaps) continue;
      plaqueY = altY;
    }

    if (plaqueY + 22 < 0 || plaqueY > ch) continue;
    boxes.push({ x1: bx1, y1: plaqueY, x2: bx2, y2: plaqueY + 22 });

    ctx.fillStyle = c.isRuined
      ? "rgba(30, 25, 25, 0.9)"
      : c.isSpace
        ? "rgba(24, 16, 42, 0.92)"
        : c.isGoldenAge
          ? "rgba(30, 27, 16, 0.9)"
          : "rgba(15, 23, 42, 0.88)";
    ctx.fillRect(bx1, plaqueY, w, 22);
    ctx.strokeStyle = c.isRuined
      ? "#64748b"
      : c.isSpace
        ? "#a855f7"
        : c.nukes > 0 && c.atWar
          ? "#84cc16"
          : c.isGoldenAge
            ? "#fbbf24"
            : (s.factionColor || "#f59e0b");
    ctx.strokeRect(bx1, plaqueY, w, 22);
    ctx.fillStyle = c.isRuined
      ? "#cbd5e1"
      : c.isSpace
        ? "#f3e8ff"
        : c.isGoldenAge
          ? "#fef3c7"
          : "#f8fafc";
    ctx.fillText(txt, c.sx, plaqueY + 14.5);
  }
  ctx.restore();
}

export function renderDiplomacyLines(r) {
  if (!r.simulation?.diplomacySystem || !r.simulation?.settlementSystem) return;
  const relations = r.simulation.diplomacySystem.relations;
  const settlements = r.simulation.settlementSystem.settlements;
  if (!relations || relations.size === 0) return;

  const ctx = r.ctx;
  const p1 = r._pN;
  const p2 = r._pE;
  let saved = false;
  for (const rel of relations.values()) {
    if (rel.status === "peace" && rel.score < 80) continue;
    const s1 = settlements.get(rel.settlementA);
    const s2 = settlements.get(rel.settlementB);
    if (!s1?.center || !s2?.center) continue;

    if (!saved) {
      ctx.save();
      ctx.setLineDash([8, 6]);
      saved = true;
    }
    r.worldToScreenFast(s1.center.x, s1.center.y, null, p1);
    r.worldToScreenFast(s2.center.x, s2.center.y, null, p2);

    ctx.strokeStyle = rel.status === "war" ? "#ef4444" : "#22c55e";
    ctx.lineWidth = rel.status === "war" ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
  if (saved) ctx.restore();
}

function renderQuantizedLensGrid(r, cache, mode) {
  const ctx = r.ctx;
  const is25D = r.camera.is25D;
  const zoom = r.camera.zoom;
  const cw = r.canvas.width;
  const ch = r.canvas.height;
  const cols = cache.cols;
  const rows = cache.rows;
  const bins = mode === "density" ? cache.densityBins : cache.prosperityBins;
  const keys = mode === "density" ? [1, 2, 3, 4] : [-3, -2, -1, 1, 2, 3];
  const fills = mode === "density" ? DENSITY_LEVEL_FILLS : PROSPERITY_LEVEL_FILLS;

  let minCx = 0;
  let maxCx = cols - 1;
  let minCy = 0;
  let maxCy = rows - 1;

  if (!is25D) {
    const startX = Math.max(0, Math.floor(r.camera.x - cw / 2 / zoom));
    const startY = Math.max(0, Math.floor(r.camera.y - ch / 2 / zoom));
    const endX = Math.min(cache.w, Math.ceil(r.camera.x + cw / 2 / zoom));
    const endY = Math.min(cache.h, Math.ceil(r.camera.y + ch / 2 / zoom));
    minCx = Math.max(0, (startX / LENS_CELL_SIZE) | 0);
    maxCx = Math.min(cols - 1, (endX / LENS_CELL_SIZE) | 0);
    minCy = Math.max(0, (startY / LENS_CELL_SIZE) | 0);
    maxCy = Math.min(rows - 1, (endY / LENS_CELL_SIZE) | 0);

    const centerX = cw * 0.5;
    const centerY = ch * 0.5;
    const camX = r.camera.x;
    const camY = r.camera.y;
    const cellPx = LENS_CELL_SIZE * zoom + 0.6;

    for (let k = 0; k < keys.length; k++) {
      const level = keys[k];
      const fill = fills[level];
      if (!fill) continue;
      ctx.fillStyle = fill;
      ctx.beginPath();
      let any = false;
      for (let cy = minCy; cy <= maxCy; cy++) {
        const wy = cy * LENS_CELL_SIZE;
        const sy = centerY + (wy - camY) * zoom;
        const rowOff = cy * cols;
        for (let cx = minCx; cx <= maxCx; cx++) {
          if (bins[rowOff + cx] !== level) continue;
          const wx = cx * LENS_CELL_SIZE;
          const sx = centerX + (wx - camX) * zoom;
          ctx.rect(sx, sy, cellPx, cellPx);
          any = true;
        }
      }
      if (any) ctx.fill();
    }
    return;
  }

  // 2.5D Isometric batched diamonds hugging terrain elevation
  const p0 = r._pN;
  const p1 = r._pE;
  const p2 = r._pS;
  const p3 = r._pW;
  const pad = Math.max(60, zoom * LENS_CELL_SIZE * 2.5);

  if (typeof r.screenToWorld === "function") {
    const cTL = r.screenToWorld(0, 0);
    const cTR = r.screenToWorld(cw, 0);
    const cBL = r.screenToWorld(0, ch);
    const cBR = r.screenToWorld(cw, ch);
    const minWX = Math.max(0, Math.min(cTL.x, cTR.x, cBL.x, cBR.x) - LENS_CELL_SIZE);
    const maxWX = Math.min(cache.w, Math.max(cTL.x, cTR.x, cBL.x, cBR.x) + LENS_CELL_SIZE);
    const minWY = Math.max(0, Math.min(cTL.y, cTR.y, cBL.y, cBR.y) - LENS_CELL_SIZE);
    const maxWY = Math.min(cache.h, Math.max(cTL.y, cTR.y, cBL.y, cBR.y) + LENS_CELL_SIZE);
    minCx = Math.max(0, (minWX / LENS_CELL_SIZE) | 0);
    maxCx = Math.min(cols - 1, (maxWX / LENS_CELL_SIZE) | 0);
    minCy = Math.max(0, (minWY / LENS_CELL_SIZE) | 0);
    maxCy = Math.min(rows - 1, (maxWY / LENS_CELL_SIZE) | 0);
  }

  for (let k = 0; k < keys.length; k++) {
    const level = keys[k];
    const fill = fills[level];
    if (!fill) continue;
    ctx.fillStyle = fill;
    ctx.beginPath();
    let any = false;

    for (let cy = minCy; cy <= maxCy; cy++) {
      const wy0 = cy * LENS_CELL_SIZE;
      const wy1 = Math.min(cache.h, wy0 + LENS_CELL_SIZE);
      const rowOff = cy * cols;
      for (let cx = minCx; cx <= maxCx; cx++) {
        if (bins[rowOff + cx] !== level) continue;
        const wx0 = cx * LENS_CELL_SIZE;
        const wx1 = Math.min(cache.w, wx0 + LENS_CELL_SIZE);

        r.worldToScreenFast(wx0, wy0, null, p0);
        if (p0.x < -pad || p0.x > cw + pad || p0.y < -pad || p0.y > ch + pad) {
          continue;
        }
        r.worldToScreenFast(wx1, wy0, null, p1);
        r.worldToScreenFast(wx1, wy1, null, p2);
        r.worldToScreenFast(wx0, wy1, null, p3);

        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.closePath();
        any = true;
      }
    }
    if (any) ctx.fill();
  }
}

export function renderMapLensOverlay(r) {
  const mode = r.mapOverlayMode || "standard";
  const cache = updateMapLensCache(r);
  if (mode === "standard") return;

  const sim = r.simulation;
  const settlements = sim?.settlementSystem?.settlements;
  if (!sim || !settlements) return;

  const ctx = r.ctx;
  const is25D = r.camera.is25D;
  const radScale = is25D ? r.camera.zoom * 1.4 : r.camera.zoom;
  const zoom = r.camera.zoom;
  const screen = r._pTmp;

  ctx.save();

  if (mode === "diplomacy") {
    const polSys = sim.politicsSystem;
    const regimeIconMap = {
      monarchy: "👑",
      tribal: "🛖",
      republic: "🏛️",
      democracy: "🗳️",
      dictatorship: "🦅",
    };

    // Translucent faction influence zones
    for (const s of settlements.values()) {
      if (!s?.center || s.ruined) continue;
      const p = r.worldToScreen(s.center.x, s.center.y);
      const rad = (s.radius || 8) * radScale;
      ctx.fillStyle = hexToRgba(s.factionColor || "#38bdf8", 0.16);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Overlord <-> Vassal fealty tethers (gold solid line)
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    for (const v of settlements.values()) {
      if (!v?.center || v.ruined) continue;
      const overlordId = v.overlordId ?? v.tributeTo ?? null;
      if (overlordId == null || overlordId === v.id) continue;
      const ov = settlements.get(overlordId);
      if (!ov?.center || ov.ruined) continue;
      const pv = r.worldToScreen(v.center.x, v.center.y);
      const po = r.worldToScreen(ov.center.x, ov.center.y);
      const midX = (pv.x + po.x) * 0.5;
      const midY = (pv.y + po.y) * 0.5;
      const vPol = polSys?.getSettlementPolitics?.(v.id);
      const fealty = vPol?.overlord?.fealty ?? null;

      ctx.strokeStyle = "rgba(245, 158, 11, 0.90)";
      ctx.lineWidth = 2.6;
      ctx.setLineDash([6, 3]);
      ctx.beginPath();
      ctx.moveTo(po.x, po.y);
      ctx.lineTo(pv.x, pv.y);
      ctx.stroke();

      ctx.setLineDash([]);
      const vTag = fealty != null ? `👑 VASSAL · ${Math.round(fealty)}%` : "👑 VASSAL";
      const tw = ctx.measureText(vTag).width + 10;
      ctx.fillStyle = "rgba(38, 24, 6, 0.92)";
      ctx.fillRect(midX - tw * 0.5, midY - 22, tw, 15);
      ctx.strokeStyle = "rgba(245, 158, 11, 0.72)";
      ctx.lineWidth = 1;
      ctx.strokeRect(midX - tw * 0.5, midY - 22, tw, 15);
      ctx.fillStyle = "#fde68a";
      ctx.fillText(vTag, midX, midY - 11);
    }

    // Diplomatic network chords (war / alliance / tension)
    const relations = sim.diplomacySystem?.relations;
    const screen2 = r._pTmp2 || (r._pTmp2 = { x: 0, y: 0 });
    if (relations && relations.size > 0) {
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      for (const rel of relations.values()) {
        const s1 = settlements.get(rel.settlementA);
        const s2 = settlements.get(rel.settlementB);
        if (!s1?.center || !s2?.center || s1.ruined || s2.ruined) continue;
        r.worldToScreenFast(s1.center.x, s1.center.y, null, screen);
        r.worldToScreenFast(s2.center.x, s2.center.y, null, screen2);
        const midX = (screen.x + screen2.x) * 0.5;
        const midY = (screen.y + screen2.y) * 0.5;

        if (rel.status === "war") {
          ctx.strokeStyle = "rgba(239, 68, 68, 0.88)";
          ctx.lineWidth = 3.2;
          ctx.setLineDash([10, 5]);
        } else if (rel.status === "alliance") {
          ctx.strokeStyle = "rgba(34, 197, 94, 0.85)";
          ctx.lineWidth = 2.6;
          ctx.setLineDash([]);
        } else if (rel.status === "tension" || rel.score < 42) {
          ctx.strokeStyle = "rgba(245, 158, 11, 0.65)";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 4]);
        } else {
          continue;
        }

        ctx.beginPath();
        ctx.moveTo(screen.x, screen.y);
        ctx.lineTo(screen2.x, screen2.y);
        ctx.stroke();

        ctx.setLineDash([]);
        const tag = rel.status === "war" ? "⚔️ WAR" : rel.status === "alliance" ? "🤝 ALLY" : "⚠️ TENSE";
        const tw = ctx.measureText(tag).width + 10;
        ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
        ctx.fillRect(midX - tw * 0.5, midY - 9, tw, 16);
        ctx.fillStyle = rel.status === "war" ? "#fca5a5" : rel.status === "alliance" ? "#86efac" : "#fde68a";
        ctx.fillText(tag, midX, midY + 3);
      }
    }

    // Regime & Vassal status strip per settlement
    if (polSys) {
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      for (const s of settlements.values()) {
        if (!s?.center || s.ruined) continue;
        const pol = polSys.getSettlementPolitics?.(s.id);
        if (!pol) continue;
        r.worldToScreenFast(s.center.x, s.center.y, null, screen);
        const rad = (s.radius || 8) * radScale;
        const rIcon = regimeIconMap[pol.regimeKind] || "🏛️";
        const vassalSuffix = pol.vassals?.length > 0
          ? ` · ${pol.vassals.length} Vassal${pol.vassals.length > 1 ? "s" : ""}`
          : pol.overlord
            ? ` · Vassal (${pol.overlord.fealty}%)`
            : "";
        const label = `${rIcon} ${pol.regimeLabel}${vassalSuffix}`;
        const tw = ctx.measureText(label).width + 12;
        const boxY = screen.y + Math.min(26, rad * 0.35);
        ctx.fillStyle = "rgba(15, 23, 42, 0.90)";
        ctx.fillRect(screen.x - tw * 0.5, boxY, tw, 17);
        ctx.strokeStyle = pol.regimeKind === "dictatorship"
          ? "#fb7185"
          : pol.regimeKind === "democracy"
            ? "#38bdf8"
            : pol.regimeKind === "republic"
              ? "#34d399"
              : "#fbbf24";
        ctx.lineWidth = 1.1;
        ctx.strokeRect(screen.x - tw * 0.5, boxY, tw, 17);
        ctx.fillStyle = "#f8fafc";
        ctx.fillText(label, screen.x, boxY + 12);
      }
    }
  } else if (mode === "epochs") {
    const ageSys = sim.civilizationAgeSystem;
    ctx.font = "bold 10.5px sans-serif";
    ctx.textAlign = "center";

    for (const s of settlements.values()) {
      if (!s?.center || s.ruined) continue;
      const age = ageSys?.getSettlementAgeSummary?.(s.id) || ageSys?.getSettlementAge?.(s.id);
      const col = age?.color || "#fbbf24";
      r.worldToScreenFast(s.center.x, s.center.y, null, screen);
      const rad = (s.radius || 8) * radScale;

      ctx.fillStyle = hexToRgba(col, 0.18);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, rad, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, rad, 0, Math.PI * 2);
      ctx.stroke();

      const eraLabel = age
        ? `${age.icon || "⏳"} Epoch ${age.id ?? age.ageId ?? 1} · ${age.name}${age.scholarFocus ? " 📚" : ""}`
        : "🪨 Epoch 1 · Stone Age";
      const tw = ctx.measureText(eraLabel).width + 14;
      const boxY = screen.y + Math.min(26, rad * 0.35);
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.fillRect(screen.x - tw * 0.5, boxY, tw, 18);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(screen.x - tw * 0.5, boxY, tw, 18);
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(eraLabel, screen.x, boxY + 13);
    }
  } else if (mode === "trade_naval") {
    // 1. Trade routes (land caravans in amber, river/sea barges in cyan)
    const routes = sim.tradeSystem?.tradeRoutes || [];
    const screen2 = r._pTmp2 || (r._pTmp2 = { x: 0, y: 0 });
    ctx.font = "bold 9.5px sans-serif";
    ctx.textAlign = "center";
    for (let i = 0; i < routes.length; i++) {
      const route = routes[i];
      if (!route?.active) continue;
      const s1 = settlements.get(route.from);
      const s2 = settlements.get(route.to);
      if (!s1?.center || !s2?.center || s1.ruined || s2.ruined) continue;
      r.worldToScreenFast(s1.center.x, s1.center.y, null, screen);
      r.worldToScreenFast(s2.center.x, s2.center.y, null, screen2);
      const isSea = route.transportMode === "barge";

      ctx.strokeStyle = isSea ? "rgba(34, 211, 238, 0.85)" : "rgba(251, 191, 36, 0.78)";
      ctx.lineWidth = isSea ? 2.5 : 2.0;
      ctx.setLineDash(isSea ? [9, 5] : [4, 5]);
      ctx.beginPath();
      ctx.moveTo(screen.x, screen.y);
      ctx.lineTo(screen2.x, screen2.y);
      ctx.stroke();

      const midX = (screen.x + screen2.x) * 0.5;
      const midY = (screen.y + screen2.y) * 0.5;
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(midX - 24, midY - 8, 48, 15);
      ctx.fillStyle = isSea ? "#67e8f9" : "#fde68a";
      ctx.fillText(isSea ? "⛴️ SEA" : "🐪 LAND", midX, midY + 3);
    }

    // 2. Active docks halo
    const buildings = sim.buildings || [];
    const minX = r._lastMinX ?? 0;
    const maxX = r._lastMaxX ?? Infinity;
    const minY = r._lastMinY ?? 0;
    const maxY = r._lastMaxY ?? Infinity;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (!b || b.isRuined || b.buildingType !== "dock") continue;
      if (b.x < minX - 2 || b.x > maxX + 2 || b.y < minY - 2 || b.y > maxY + 2) continue;
      r.worldToScreenFast(b.x, b.y, null, screen);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.8)";
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, Math.max(8, zoom * 0.75), 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. Naval vessel vectors (patrol / warship target / barge cargo tags)
    const vessels = sim.navalSystem?.vessels || [];
    for (let i = 0; i < vessels.length; i++) {
      const v = vessels[i];
      if (!v) continue;
      r.worldToScreenFast(v.x, v.y, 14, screen);
      if (v.targetX != null && v.targetY != null) {
        r.worldToScreenFast(v.targetX, v.targetY, 14, screen2);
        ctx.strokeStyle = v.kind === "warship"
          ? (v.state === "engaging" ? "rgba(239, 68, 68, 0.85)" : "rgba(56, 189, 248, 0.55)")
          : v.kind === "raid"
            ? "rgba(248, 113, 113, 0.8)"
            : "rgba(34, 211, 238, 0.4)";
        ctx.lineWidth = v.kind === "warship" && v.state === "engaging" ? 2.0 : 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(screen.x, screen.y);
        ctx.lineTo(screen2.x, screen2.y);
        ctx.stroke();
      }
      if (v.kind === "warship" || (v.kind === "barge" && (v.cargo?.amount || 0) > 0)) {
        ctx.setLineDash([]);
        const label = v.kind === "warship"
          ? `⚓ ${v.vesselClass || "Warship"}`
          : `📦 ${v.cargo.amount} ${v.cargo.resource}`;
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
        ctx.fillRect(screen.x - tw * 0.5, screen.y - 26, tw, 15);
        ctx.fillStyle = v.kind === "warship" ? "#7dd3fc" : "#fde047";
        ctx.fillText(label, screen.x, screen.y - 15);
      }
    }
  } else if (mode === "density" && cache) {
    renderQuantizedLensGrid(r, cache, "density");

    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    const cw = r.canvas.width;
    const ch = r.canvas.height;
    for (const meta of cache.settlementMeta.values()) {
      const s = meta.settlement;
      r.worldToScreenFast(s.center.x, s.center.y, null, screen);
      const rad = (s.radius || 8) * radScale;
      const cullPad = rad + 110;
      if (screen.x < -cullPad || screen.x > cw + cullPad || screen.y < -cullPad || screen.y > ch + cullPad) {
        continue;
      }
      const tierTag = meta.pop >= 32 ? "Dense Hub" : meta.pop >= 16 ? "Active Town" : "Outpost";
      const label = `👥 ${meta.pop} · ${tierTag}`;
      const tw = ctx.measureText(label).width + 12;
      const boxY = screen.y + Math.min(26, rad * 0.35);

      ctx.strokeStyle = meta.pop >= 32 ? "rgba(239, 68, 68, 0.78)" : "rgba(245, 158, 11, 0.65)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, rad, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.fillRect(screen.x - tw * 0.5, boxY, tw, 17);
      ctx.strokeStyle = meta.pop >= 32 ? "#ef4444" : "#f59e0b";
      ctx.lineWidth = 1;
      ctx.strokeRect(screen.x - tw * 0.5, boxY, tw, 17);
      ctx.fillStyle = "#fef3c7";
      ctx.fillText(label, screen.x, boxY + 12);
    }
  } else if (mode === "prosperity" && cache) {
    renderQuantizedLensGrid(r, cache, "prosperity");

    // Highlight active trade routes lightly so supply links read clearly
    const routes = sim.tradeSystem?.tradeRoutes || [];
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = "rgba(250, 204, 21, 0.55)";
    for (let i = 0; i < routes.length; i++) {
      const rt = routes[i];
      if (!rt?.active) continue;
      const s1 = settlements.get(rt.from);
      const s2 = settlements.get(rt.to);
      if (!s1?.center || !s2?.center || s1.ruined || s2.ruined) continue;
      r.worldToScreenFast(s1.center.x, s1.center.y, null, r._pN);
      r.worldToScreenFast(s2.center.x, s2.center.y, null, r._pE);
      ctx.beginPath();
      ctx.moveTo(r._pN.x, r._pN.y);
      ctx.lineTo(r._pE.x, r._pE.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    const cw = r.canvas.width;
    const ch = r.canvas.height;
    for (const meta of cache.settlementMeta.values()) {
      const s = meta.settlement;
      r.worldToScreenFast(s.center.x, s.center.y, null, screen);
      const rad = (s.radius || 8) * radScale;
      const cullPad = rad + 110;
      if (screen.x < -cullPad || screen.x > cw + cullPad || screen.y < -cullPad || screen.y > ch + cullPad) {
        continue;
      }

      let ringCol = "#10b981";
      let statusWord = "Thriving";
      let textCol = "#a7f3d0";
      if (meta.prosperityTier === "famine") {
        ringCol = "#ef4444";
        statusWord = "Famine";
        textCol = "#fecaca";
      } else if (meta.prosperityTier === "strained") {
        ringCol = "#f59e0b";
        statusWord = "Strained";
        textCol = "#fde68a";
      } else if (meta.prosperityTier === "booming") {
        ringCol = "#facc15";
        statusWord = meta.isGoldenAge ? "Golden Age" : "Booming";
        textCol = "#fef08a";
      }

      ctx.strokeStyle = ringCol;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, rad, 0, Math.PI * 2);
      ctx.stroke();

      const label = `🌾 ${meta.foodPerCapita.toFixed(1)}f/p · ${statusWord}`;
      const tw = ctx.measureText(label).width + 12;
      const boxY = screen.y + Math.min(26, rad * 0.35);
      ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
      ctx.fillRect(screen.x - tw * 0.5, boxY, tw, 17);
      ctx.strokeStyle = ringCol;
      ctx.lineWidth = 1;
      ctx.strokeRect(screen.x - tw * 0.5, boxY, tw, 17);
      ctx.fillStyle = textCol;
      ctx.fillText(label, screen.x, boxY + 12);
    }
  } else if (mode === "creed" && cache) {
    // 1. Creed territory spheres
    const cw = r.canvas.width;
    const ch = r.canvas.height;
    for (const meta of cache.settlementMeta.values()) {
      const s = meta.settlement;
      const col = meta.creed.color || "#a855f7";
      r.worldToScreenFast(s.center.x, s.center.y, null, screen);
      const rad = (s.radius || 8) * radScale;
      const cullPad = rad + 110;
      if (screen.x < -cullPad || screen.x > cw + cullPad || screen.y < -cullPad || screen.y > ch + cullPad) {
        continue;
      }

      ctx.fillStyle = hexToRgba(col, 0.19);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, rad, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = hexToRgba(col, 0.82);
      ctx.lineWidth = 2.0;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 2. Temple & Shrine radiance halos
    const buildings = sim.buildings || [];
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (!b || b.isRuined || !b.complete) continue;
      if (b.buildingType !== "temple" && b.buildingType !== "shrine" && b.buildingType !== "church") continue;
      const ownerMeta = b.settlementId != null ? cache.settlementMeta.get(b.settlementId) : null;
      const col = ownerMeta?.creed?.color || "#a855f7";
      r.worldToScreenFast(b.x, b.y, null, screen);
      const haloR = Math.max(9, zoom * 1.15);
      ctx.fillStyle = hexToRgba(col, 0.22);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, haloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(col, 0.85);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, haloR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. Doctrinal Schism / Concord chords
    ctx.font = "bold 9.5px sans-serif";
    ctx.textAlign = "center";
    for (let i = 0; i < cache.creedLinks.length; i++) {
      const link = cache.creedLinks[i];
      r.worldToScreenFast(link.a.center.x, link.a.center.y, null, r._pN);
      r.worldToScreenFast(link.b.center.x, link.b.center.y, null, r._pE);
      const isSchism = link.kind === "schism";
      ctx.strokeStyle = isSchism ? "rgba(244, 63, 94, 0.82)" : "rgba(56, 189, 248, 0.72)";
      ctx.lineWidth = isSchism ? 2.2 : 1.6;
      ctx.setLineDash(isSchism ? [7, 5] : [3, 4]);
      ctx.beginPath();
      ctx.moveTo(r._pN.x, r._pN.y);
      ctx.lineTo(r._pE.x, r._pE.y);
      ctx.stroke();

      ctx.setLineDash([]);
      const midX = (r._pN.x + r._pE.x) * 0.5;
      const midY = (r._pN.y + r._pE.y) * 0.5;
      const tag = isSchism ? "⚡ SCHISM" : "🕊️ CONCORD";
      const tw = ctx.measureText(tag).width + 10;
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.fillRect(midX - tw * 0.5, midY - 8, tw, 15);
      ctx.fillStyle = isSchism ? "#fda4af" : "#7dd3fc";
      ctx.fillText(tag, midX, midY + 3);
    }

    // 4. Settlement dominant creed labels
    ctx.font = "bold 10px sans-serif";
    for (const meta of cache.settlementMeta.values()) {
      const s = meta.settlement;
      r.worldToScreenFast(s.center.x, s.center.y, null, screen);
      const rad = (s.radius || 8) * radScale;
      const label = `${meta.creed.icon} ${meta.creed.name} · ${meta.creed.sharePct}%`;
      const tw = ctx.measureText(label).width + 12;
      const boxY = screen.y + Math.min(26, rad * 0.35);
      ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
      ctx.fillRect(screen.x - tw * 0.5, boxY, tw, 17);
      ctx.strokeStyle = meta.creed.color || "#a855f7";
      ctx.lineWidth = 1.1;
      ctx.strokeRect(screen.x - tw * 0.5, boxY, tw, 17);
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(label, screen.x, boxY + 12);
    }
  }

  ctx.restore();
}

export function renderKingdomActionBadges(r) {
  const cache = updateMapLensCache(r);
  if (!cache || cache.orderedBadges.length === 0) return;

  const zoom = r.camera.zoom;
  const isPaused = Boolean(r._isFrozen || (r._simSpeed ?? 1) === 0);
  // Auto-appear at mid/far zoom (< 8.5) OR whenever paused for static world inspection
  if (!isPaused && zoom >= 8.5) return;

  const ctx = r.ctx;
  const is25D = r.camera.is25D;
  const radScale = is25D ? zoom * 1.4 : zoom;
  const cw = r.canvas.width;
  const ch = r.canvas.height;
  const screen = r._pTmp;

  if (!r._badgeWidthCache) r._badgeWidthCache = new Map();
  const widthCache = r._badgeWidthCache;
  const boxes = cache.badgeBoxes;
  boxes.length = 0;

  ctx.save();
  ctx.font = "600 10.5px sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 1;

  for (let i = 0; i < cache.orderedBadges.length; i++) {
    const meta = cache.orderedBadges[i];
    const s = meta.settlement;
    const act = meta.action;
    if (!s?.center || !act) continue;

    r.worldToScreenFast(s.center.x, s.center.y, null, screen);
    const rad = (s.radius || 8) * radScale;
    const plaqueY = is25D ? screen.y - rad - 20 : screen.y - Math.min(rad, 42) - 22;
    const badgeY = plaqueY + 24;
    if (screen.x < -120 || screen.x > cw + 120 || badgeY < -30 || badgeY > ch + 30) {
      continue;
    }

    const txt = `${act.icon} ${act.label}`;
    let tw = widthCache.get(txt);
    if (tw === undefined) {
      tw = Math.ceil(ctx.measureText(txt).width) + 14;
      if (widthCache.size > 256) widthCache.clear();
      widthCache.set(txt, tw);
    }

    const bx1 = screen.x - tw * 0.5;
    const bx2 = bx1 + tw;
    const by1 = badgeY;
    const by2 = badgeY + 18;

    // Screen-space collision avoidance against neighboring plaques and higher-priority badges
    const plaqueBoxes = r._plaqueBoxes;
    let overlaps = false;
    if (plaqueBoxes && plaqueBoxes.length > 0) {
      for (let j = 0; j < plaqueBoxes.length; j++) {
        const p = plaqueBoxes[j];
        if (bx1 < p.x2 + 4 && bx2 > p.x1 - 4 && by1 < p.y2 + 1 && by2 > p.y1 - 1) {
          overlaps = true;
          break;
        }
      }
    }
    if (!overlaps) {
      for (let j = 0; j < boxes.length; j++) {
        const b = boxes[j];
        if (bx1 < b.x2 + 4 && bx2 > b.x1 - 4 && by1 < b.y2 + 3 && by2 > b.y1 - 3) {
          overlaps = true;
          break;
        }
      }
    }
    if (overlaps) continue;
    boxes.push({ x1: bx1, y1: by1, x2: bx2, y2: by2 });

    ctx.fillStyle = act.bgColor;
    ctx.fillRect(bx1, by1, tw, 18);
    ctx.strokeStyle = act.borderColor;
    ctx.strokeRect(bx1, by1, tw, 18);
    ctx.fillStyle = act.textColor;
    ctx.fillText(txt, screen.x, by1 + 12.5);
  }

  ctx.restore();
}

export function renderWarbandMarkers(r) {
  const wf = r.simulation?.warfareSystem;
  if (!wf || !wf.warbands || wf.warbands.size === 0) return;
  const ctx = r.ctx;
  const zoom = r.camera.zoom;
  const tick = r.simulation.clock?.tick ?? 0;
  const screen = r._pTmp;
  const cw = r.canvas.width;
  const ch = r.canvas.height;
  const detailed = zoom >= 5.5;

  for (const wb of wf.warbands.values()) {
    if (!wb.active || wb.state === "destroyed") continue;
    const coords = r.getEntityRenderCoords(wb);
    const cx = coords.x, cy = coords.y;
    if (cx === undefined || cy === undefined) continue;
    r.worldToScreenFast(cx, cy, null, screen);
    if (screen.x < -80 || screen.y < -80 || screen.x > cw + 80 || screen.y > ch + 80) {
      continue;
    }
    const size = wb.markerSize || wb.soldiers.length || 1;
    const rx = Math.max(10, Math.min(46, size * 2.4)) * (zoom / 20);
    const ry = rx * 0.55;
    const breaching = wb.state === "breaching";
    const engaging = wb.state === "engaging" || wb.state === "sieging" || wb.state === "clashing" || breaching;
    const routing = wb.state === "retreating" || (wb.markerMorale !== undefined && wb.markerMorale <= 25);
    const banner = wb.bannerColor || "#ef4444";

    ctx.save();

    ctx.beginPath();
    ctx.ellipse(screen.x, screen.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = routing ? "rgba(148, 163, 184, 0.28)" : hexToRgba(banner, 0.30);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = routing ? "rgba(148, 163, 184, 0.75)" : banner;
    if (routing) ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (detailed) {
      const pipCount = Math.min(size, 24);
      const pipR = Math.max(1.2, zoom * 0.05);
      const angleStep = (Math.PI * 2) / pipCount;
      const baseAngle = tick * 0.002;
      ctx.beginPath();
      for (let i = 0; i < pipCount; i++) {
        const ang = baseAngle + i * angleStep;
        const px = screen.x + Math.cos(ang) * (rx - 3);
        const py = screen.y + Math.sin(ang) * (ry - 2);
        ctx.moveTo(px + pipR, py);
        ctx.arc(px, py, pipR, 0, Math.PI * 2);
      }
      ctx.fillStyle = routing ? "#94a3b8" : banner;
      ctx.fill();
    }

    const barW = rx * 1.6;
    const morale = Math.max(0, Math.min(100, wb.markerMorale ?? wb.morale ?? 100));
    ctx.fillStyle = "rgba(15, 23, 42, 0.7)";
    ctx.fillRect(screen.x - barW / 2, screen.y - ry - 12, barW, 4);
    ctx.fillStyle = morale > 60 ? "#22c55e" : morale > 30 ? "#f59e0b" : "#ef4444";
    ctx.fillRect(screen.x - barW / 2, screen.y - ry - 12, barW * (morale / 100), 4);

    if (detailed || engaging) {
      ctx.font = `bold ${Math.max(9, zoom * 0.45)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(248, 250, 252, 0.9)";
      const eraTag = (wb.eraId || 1) >= 10 ? " 🛰️" : (wb.eraId || 1) >= 8 ? " 🚀" : (wb.eraId || 1) === 7 ? " ⚙️" : "";
      const cargo = wb.plunderCargo ? ((wb.plunderCargo.food || 0) + (wb.plunderCargo.wood || 0) + (wb.plunderCargo.ore || 0)) : 0;
      const lootTag = cargo > 0 ? ` 💰${cargo}` : "";
      const raidPrefix = wb.isExternalRaid ? "🏴 " : "";
      ctx.fillText(`${raidPrefix}${wb.settlementName || "Warband"}${eraTag} (${size})${lootTag}`, screen.x, screen.y - ry - 16);
    }

    if (engaging) {
      const pulse = 1 + 0.15 * Math.sin(tick * 0.35);
      ctx.font = `${Math.max(14, zoom * 0.8) * pulse}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(breaching ? "🧱" : "⚔️", screen.x, screen.y + 4);

      if (detailed) {
        for (let s = 0; s < 3; s++) {
          const phase = ((tick * 0.05) + s * 0.33 + wb.id * 0.17) % 1;
          const wobble = Math.sin((tick * 0.1) + s * 2.1 + wb.id) * 4;
          const smX = screen.x + wobble + (s - 1) * rx * 0.4;
          const smY = screen.y - ry - phase * 26;
          ctx.beginPath();
          ctx.arc(smX, smY, 3 + phase * 6, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(120, 120, 128, ${0.45 * (1 - phase)})`;
          ctx.fill();
        }
      }

      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y, rx + 3, ry + 2, 0, 0, Math.PI * 2);
      ctx.strokeStyle = breaching
        ? `rgba(249, 115, 22, ${0.40 + 0.25 * Math.sin(tick * 0.3)})`
        : `rgba(239, 68, 68, ${0.35 + 0.25 * Math.sin(tick * 0.3)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (routing) {
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(100, 116, 139, 0.18)";
      ctx.fill();
      ctx.font = `${Math.max(12, zoom * 0.6)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("🏳️", screen.x, screen.y + 4);
    }

    ctx.restore();
  }
}

export function renderSkullMonuments(r, minX = 0, maxX = Infinity, minY = 0, maxY = Infinity) {
  const monuments = r.world?.skullMonuments;
  if (!monuments || monuments.length === 0) return;
  const ctx = r.ctx;
  const zoom = r.camera.zoom;
  const screen = r._pTmp;
  const cw = r.canvas.width;
  const ch = r.canvas.height;
  ctx.save();
  for (let i = 0; i < monuments.length; i++) {
    const m = monuments[i];
    if (m.x < minX - 2 || m.x > maxX + 2 || m.y < minY - 2 || m.y > maxY + 2) continue;
    const elev = r.getInterpolatedElevation(m.x, m.y);
    r.worldToScreenFast(m.x, m.y, elev, screen);
    if (screen.x < -36 || screen.y < -36 || screen.x > cw + 36 || screen.y > ch + 36) continue;

    const baseR = Math.max(3, zoom * 0.36);
    ctx.fillStyle = m.kind === "nuke" ? "rgba(132, 204, 22, 0.35)" : "rgba(28, 25, 23, 0.72)";
    ctx.beginPath();
    ctx.ellipse(screen.x, screen.y + 1, baseR * 1.15, baseR * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    const glyph = m.kind === "nuke" ? "☢️" : m.kind === "city_ruin" ? "🏚️" : "💀";
    ctx.font = `${Math.max(10, zoom * 0.75)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(glyph, screen.x, screen.y - 2);

    if (zoom >= 11 && m.label) {
      ctx.font = "600 10px sans-serif";
      ctx.fillStyle = "rgba(241, 245, 249, 0.88)";
      const text = m.casualties > 0 ? `${m.label} (${m.casualties})` : m.label;
      ctx.fillText(text, screen.x, screen.y + Math.max(10, zoom * 0.5));
    }
  }
  ctx.restore();
}

export function renderCombatEffects(r) {
  if (!r.simulation?.warfareSystem?.combatEffects) return;
  const effects = r.simulation.warfareSystem.combatEffects;
  if (effects.length === 0) return;
  const ctx = r.ctx;
  const screen = r._pTmp;
  const pFrom = r._pN;
  const pTo = r._pE;
  const cw = r.canvas.width;
  const ch = r.canvas.height;
  const zoom = r.camera.zoom;
  ctx.save();
  for (const eff of effects) {
    r.worldToScreenFast(eff.x, eff.y, null, screen);
    if (eff.type !== "nuke" && (screen.x < -90 || screen.y < -90 || screen.x > cw + 90 || screen.y > ch + 90)) {
      continue;
    }
    if (zoom < 6 && (eff.type === "resource_gain" || eff.type === "shield_block")) {
      continue;
    }
    const maxDur =
      eff.type === "nuke" ? 55 :
      eff.type === "spirit" ? 36 :
      eff.type === "loot" ? 32 :
      eff.type === "bomb_blast" ? 26 :
      eff.type === "casualty" ? 25 :
      eff.type === "casualty_splatter" ? 24 :
      eff.type === "sam_intercept" || eff.type === "wall_breach" ? 24 :
      eff.type === "resource_gain" ? 22 :
      eff.type === "catapult_boulder" ? 18 :
      eff.type === "tank_shell" || eff.type === "air_strafing" || eff.type === "orbital_beam" ? 18 :
      eff.type === "blood_hit" ? 17 :
      eff.type === "crit_slash" ? 16 :
      eff.type === "knockback_dust" ? 12 : 15;
    const progress = Math.max(0, Math.min(1, 1 - (eff.duration / maxDur)));
    const alpha = Math.max(0, 1 - progress);

    // Optional subtle micro-shake when fresh heavy hits/bombs land inside viewport
    if (
      r._shakeEnabled &&
      r._simSpeed > 0 &&
      r._reducedMotion !== true &&
      screen.x >= 0 && screen.x <= cw && screen.y >= 0 && screen.y <= ch &&
      ((eff.type === "crit_slash" && eff.duration >= 15) || (eff.type === "bomb_blast" && eff.duration >= 21))
    ) {
      const simTickNow = r.simulation?.clock?.tick ?? 0;
      if (r._lastBattleShakeTick !== simTickNow) {
        r._lastBattleShakeTick = simTickNow;
        r.triggerScreenShake?.(eff.type === "bomb_blast" ? 0.22 : 0.11);
      }
    }

    ctx.save();
    ctx.globalAlpha = alpha;

    if (eff.type === "nuke") {
      if (progress < 0.14) {
        ctx.fillStyle = `rgba(255, 255, 240, ${(1 - progress / 0.14) * 0.38})`;
        ctx.fillRect(0, 0, r.canvas.width, r.canvas.height);
      }
      const shockR = 14 + progress * Math.max(95, r.camera.zoom * 11);
      ctx.strokeStyle = `rgba(251, 146, 60, ${alpha})`;
      ctx.lineWidth = Math.max(2, (1 - progress) * 7);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, shockR, 0, Math.PI * 2);
      ctx.stroke();

      const stemH = Math.min(1, progress * 1.6) * Math.max(32, r.camera.zoom * 3.4);
      const capR = Math.max(14, r.camera.zoom * 1.6 * (0.5 + progress * 0.85));
      ctx.fillStyle = `rgba(234, 88, 12, ${alpha * 0.55})`;
      ctx.fillRect(screen.x - capR * 0.2, screen.y - stemH, capR * 0.4, stemH);

      ctx.fillStyle = "rgba(87, 83, 78, 0.32)";
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y - stemH, capR, capR * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(249, 115, 22, 0.85)";
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y - stemH, capR * 0.72, capR * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(254, 249, 195, 0.92)";
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y - stemH, capR * 0.35, capR * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (eff.type === "blood_hit") {
      if (eff.fromX !== undefined && eff.fromY !== undefined) r.worldToScreenFast(eff.fromX, eff.fromY, null, pFrom);
      else { pFrom.x = screen.x - 10; pFrom.y = screen.y; }
      let dirX = screen.x - pFrom.x;
      let dirY = screen.y - pFrom.y;
      const dLen = Math.hypot(dirX, dirY);
      if (dLen > 0.05) { dirX /= dLen; dirY /= dLen; }
      else { dirX = 1; dirY = -0.25; }
      const scale = Math.max(0.7, zoom * 0.085);
      // Red impact splash on ground
      ctx.fillStyle = "rgba(153, 27, 27, 0.58)";
      ctx.beginPath();
      ctx.ellipse(screen.x + dirX * 4 * scale, screen.y + 1, (5 + progress * 6) * scale, (2.6 + progress * 3) * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      // Directional arterial droplets arcing outward
      for (let d = 0; d < 5; d++) {
        const spread = (d - 2) * 0.42;
        const cs = Math.cos(spread), sn = Math.sin(spread);
        const vx = dirX * cs - dirY * sn;
        const vy = dirX * sn + dirY * cs;
        const travel = (5 + d * 2.1) * progress * scale * 2.1;
        const arc = Math.sin(progress * Math.PI) * (5 + (d & 1) * 3) * scale;
        const px = screen.x + vx * travel;
        const py = screen.y - 7 * scale + vy * travel * 0.7 - arc + progress * progress * 6 * scale;
        ctx.fillStyle = (d & 1) === 0 ? "#dc2626" : "#ef4444";
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.4, (2.4 - d * 0.22) * scale), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (eff.type === "crit_slash") {
      if (eff.fromX !== undefined && eff.fromY !== undefined) r.worldToScreenFast(eff.fromX, eff.fromY, null, pFrom);
      else { pFrom.x = screen.x - 10; pFrom.y = screen.y; }
      const angle = Math.atan2(screen.y - pFrom.y, screen.x - pFrom.x);
      const scale = Math.max(0.8, zoom * 0.095);
      const ey = screen.y - 8 * scale;
      // Expanding golden-crimson shock ring
      ctx.strokeStyle = "rgba(253, 224, 71, 0.85)";
      ctx.lineWidth = Math.max(1.5, (1 - progress) * 3.2);
      ctx.beginPath();
      ctx.arc(screen.x, ey, (6 + progress * 16) * scale, 0, Math.PI * 2);
      ctx.stroke();
      // White-hot sweeping crescent slash
      ctx.save();
      ctx.translate(screen.x, ey);
      ctx.rotate(angle);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(2, (1 - progress * 0.6) * 3.6);
      ctx.beginPath();
      ctx.arc(0, 0, (10 + progress * 6) * scale, -0.95, 0.95);
      ctx.stroke();
      ctx.strokeStyle = "#f97316";
      ctx.lineWidth = Math.max(1.4, (1 - progress * 0.6) * 2.2);
      ctx.beginPath();
      ctx.arc(-2 * scale, 0, (8 + progress * 4) * scale, -0.8, 0.8);
      ctx.stroke();
      ctx.restore();
      // Flying impact sparks
      const sp = (7 + progress * 18) * scale;
      ctx.fillStyle = "#fef08a";
      for (let k = 0; k < 6; k++) {
        const a = angle + (k - 2.5) * 0.55;
        ctx.fillRect(screen.x + Math.cos(a) * sp - 1.5, ey + Math.sin(a) * sp - 1.5, 3, 3);
      }
    } else if (eff.type === "knockback_dust") {
      if (eff.fromX !== undefined && eff.fromY !== undefined) r.worldToScreenFast(eff.fromX, eff.fromY, null, pFrom);
      else { pFrom.x = screen.x - 8; pFrom.y = screen.y; }
      let dirX = screen.x - pFrom.x;
      let dirY = screen.y - pFrom.y;
      const dLen = Math.hypot(dirX, dirY);
      if (dLen > 0.05) { dirX /= dLen; dirY /= dLen; }
      else { dirX = 1; dirY = 0; }
      const scale = Math.max(0.7, zoom * 0.085);
      for (let i = 0; i < 3; i++) {
        const back = -i * 5 * scale - progress * 6 * scale;
        const rad = (3.2 + progress * 4.5 + i * 0.8) * scale;
        ctx.fillStyle = i === 0 ? "rgba(214, 211, 209, 0.62)" : "rgba(168, 162, 158, 0.45)";
        ctx.beginPath();
        ctx.arc(screen.x + dirX * back, screen.y - 2 - progress * 4 * scale + dirY * back * 0.5, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (eff.type === "casualty_splatter") {
      const scale = Math.max(0.75, zoom * 0.09);
      ctx.fillStyle = "rgba(127, 29, 29, 0.68)";
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y + 1, (9 + progress * 8) * scale, (4.5 + progress * 4) * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tumbling flying helmet/shield prop
      const tossX = screen.x + Math.sin((eff.x + eff.y) * 3.1) * 14 * progress * scale;
      const tossY = screen.y - 8 * scale - Math.sin(progress * Math.PI) * 18 * scale + progress * 8 * scale;
      ctx.save();
      ctx.translate(tossX, tossY);
      ctx.rotate(progress * 6.5);
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2.5, 3.6 * scale), Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(-1, -4.5 * scale, 2, 3 * scale);
      ctx.restore();
    } else if (eff.type === "catapult_boulder") {
      if (eff.fromX !== undefined && eff.fromY !== undefined) r.worldToScreenFast(eff.fromX, eff.fromY, null, pFrom);
      else { pFrom.x = screen.x; pFrom.y = screen.y; }
      if (eff.toX !== undefined && eff.toY !== undefined) r.worldToScreenFast(eff.toX, eff.toY, null, pTo);
      else { pTo.x = screen.x; pTo.y = screen.y; }
      const arcH = Math.max(18, Math.hypot(pTo.x - pFrom.x, pTo.y - pFrom.y) * 0.35);
      const bx = pFrom.x + (pTo.x - pFrom.x) * progress;
      const by = pFrom.y + (pTo.y - pFrom.y) * progress - Math.sin(progress * Math.PI) * arcH;
      ctx.strokeStyle = "rgba(249, 115, 22, 0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pFrom.x, pFrom.y - 4);
      ctx.quadraticCurveTo((pFrom.x + pTo.x) * 0.5, Math.min(pFrom.y, pTo.y) - arcH, pTo.x, pTo.y);
      ctx.stroke();

      ctx.fillStyle = "#57534e";
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(3, r.camera.zoom * 0.25), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.arc(bx, by - 1, Math.max(1.8, r.camera.zoom * 0.14), 0, Math.PI * 2);
      ctx.fill();
    } else if (eff.type === "shield_block") {
      const rad = 4 + progress * 15;
      ctx.strokeStyle = "rgba(147, 197, 253, 0.92)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y - 6, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#fef08a";
      for (let sp = 0; sp < 4; sp++) {
        const a = sp * 1.57 + 0.5;
        const rSp = rad * 0.95;
        ctx.fillRect(screen.x + Math.cos(a) * rSp - 1.2, screen.y - 6 + Math.sin(a) * rSp - 1.2, 2.5, 2.5);
      }
      ctx.font = `${Math.max(11, r.camera.zoom * 0.9)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("🛡️", screen.x, screen.y - 12 - progress * 8);
    } else if (eff.type === "casualty") {
      ctx.fillStyle = `rgba(185, 28, 28, ${(0.4 * alpha).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y + 1, 8 + progress * 6, 4 + progress * 3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `${Math.max(14, r.camera.zoom * 1.3)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("💀", screen.x, screen.y - 10 - progress * 16);
    } else if (eff.type === "explosion" || eff.type === "bomb_blast") {
      const isBomb = eff.type === "bomb_blast";
      const blastR = (isBomb ? 14 : 10) + progress * (isBomb ? 34 : 26);
      const ey = screen.y - 4;
      ctx.fillStyle = isBomb ? "rgba(239, 68, 68, 0.48)" : "rgba(249, 115, 22, 0.45)";
      ctx.beginPath();
      ctx.arc(screen.x, ey, blastR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isBomb ? "rgba(239, 68, 68, 0.85)" : "rgba(249, 115, 22, 0.78)";
      ctx.beginPath();
      ctx.arc(screen.x, ey, blastR * 0.58, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 251, 235, 0.95)";
      ctx.beginPath();
      ctx.arc(screen.x, ey, blastR * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isBomb ? "rgba(248, 113, 113, 0.7)" : "rgba(251, 146, 60, 0.6)";
      ctx.lineWidth = isBomb ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.arc(screen.x, ey, blastR * 1.15, 0, Math.PI * 2);
      ctx.stroke();
    } else if (eff.type === "sam_intercept") {
      if (eff.fromX !== undefined && eff.fromY !== undefined) r.worldToScreenFast(eff.fromX, eff.fromY, null, pFrom);
      else { pFrom.x = screen.x; pFrom.y = screen.y; }
      if (eff.toX !== undefined && eff.toY !== undefined) r.worldToScreenFast(eff.toX, eff.toY, null, pTo);
      else { pTo.x = screen.x; pTo.y = screen.y; }
      const lift = Math.max(16, r.camera.zoom * 1.5);
      const mx = pFrom.x + (pTo.x - pFrom.x) * progress;
      const my = pFrom.y - 6 + ((pTo.y - lift) - (pFrom.y - 6)) * progress - Math.sin(progress * Math.PI) * 18;
      ctx.strokeStyle = "rgba(52, 211, 153, 0.72)";
      ctx.lineWidth = 2.0;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pFrom.x, pFrom.y - 6);
      ctx.quadraticCurveTo((pFrom.x + pTo.x) * 0.5, Math.min(pFrom.y, pTo.y) - lift - 18, pTo.x, pTo.y - lift);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pTo.x, pTo.y - lift, 6 + progress * 8, 0, Math.PI * 2);
      ctx.stroke();
    } else if (eff.type === "orbital_beam") {
      if (eff.toX !== undefined && eff.toY !== undefined) r.worldToScreenFast(eff.toX, eff.toY, null, pTo);
      else { pTo.x = screen.x; pTo.y = screen.y; }
      const topY = Math.max(0, pTo.y - Math.max(110, r.camera.zoom * 9));
      ctx.strokeStyle = "rgba(168, 85, 247, 0.65)";
      ctx.lineWidth = Math.max(5, r.camera.zoom * 0.45);
      ctx.beginPath();
      ctx.moveTo(pTo.x, topY);
      ctx.lineTo(pTo.x, pTo.y);
      ctx.stroke();
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = Math.max(2, r.camera.zoom * 0.16);
      ctx.beginPath();
      ctx.moveTo(pTo.x, topY);
      ctx.lineTo(pTo.x, pTo.y);
      ctx.stroke();
      ctx.strokeStyle = "#c084fc";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(pTo.x, pTo.y, 8 + progress * 16, (8 + progress * 16) * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (eff.type === "air_strafing") {
      if (eff.fromX !== undefined && eff.fromY !== undefined) r.worldToScreenFast(eff.fromX, eff.fromY, null, pFrom);
      else { pFrom.x = screen.x; pFrom.y = screen.y; }
      if (eff.toX !== undefined && eff.toY !== undefined) r.worldToScreenFast(eff.toX, eff.toY, null, pTo);
      else { pTo.x = screen.x; pTo.y = screen.y; }
      const lift = Math.max(22, r.camera.zoom * 2.15);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2.1;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pFrom.x - 4, pFrom.y - lift);
      ctx.lineTo(pTo.x - 2, pTo.y - 4);
      ctx.moveTo(pFrom.x + 4, pFrom.y - lift);
      ctx.lineTo(pTo.x + 2, pTo.y - 4);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (eff.type === "musket_shot" || eff.type === "tracer_fire" || eff.type === "artillery_shell" || eff.type === "tank_shell") {
      if (eff.fromX !== undefined && eff.fromY !== undefined) r.worldToScreenFast(eff.fromX, eff.fromY, null, pFrom);
      else { pFrom.x = screen.x; pFrom.y = screen.y; }
      if (eff.toX !== undefined && eff.toY !== undefined) r.worldToScreenFast(eff.toX, eff.toY, null, pTo);
      else { pTo.x = screen.x; pTo.y = screen.y; }
      ctx.strokeStyle = eff.type === "tracer_fire" ? "#38bdf8" : eff.type === "tank_shell" ? "#facc15" : eff.type === "artillery_shell" ? "#f97316" : "#fbbf24";
      ctx.lineWidth = eff.type === "artillery_shell" || eff.type === "tank_shell" ? 3.2 : 1.6;
      ctx.beginPath();
      ctx.moveTo(pFrom.x, pFrom.y - 8);
      ctx.lineTo(pTo.x, pTo.y - 8);
      ctx.stroke();
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(pFrom.x, pFrom.y - 8, eff.type === "tank_shell" ? 4.5 : 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(148, 163, 184, ${(0.45 * alpha).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(pFrom.x, pFrom.y - 10 - progress * 8, 3 + progress * 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (eff.type === "wall_hit" || eff.type === "wall_breach") {
      const isBreach = eff.type === "wall_breach";
      const spread = progress * (isBreach ? 22 : 13);
      ctx.fillStyle = isBreach ? "rgba(100, 116, 139, 0.72)" : "rgba(148, 163, 184, 0.7)";
      ctx.beginPath();
      ctx.arc(screen.x, screen.y - 6 - progress * 8, 5 + progress * (isBreach ? 14 : 7), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#475569";
      ctx.fillRect(screen.x + spread, screen.y - 6 - spread * 0.7, 3, 3);
      ctx.fillRect(screen.x - spread, screen.y - 8 - spread * 0.5, 3, 3);
      ctx.fillRect(screen.x + spread * 0.5, screen.y - 4 + spread * 0.4, 2.5, 2.5);
      if (isBreach) {
        ctx.font = `${Math.max(12, r.camera.zoom * 1.1)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("🧱", screen.x, screen.y - 12 - progress * 12);
      }
    } else if (eff.type === "arrow") {
      if (eff.fromX !== undefined && eff.fromY !== undefined) {
        r.worldToScreenFast(eff.fromX, eff.fromY, null, pFrom);
        if (eff.toX !== undefined && eff.toY !== undefined) r.worldToScreenFast(eff.toX, eff.toY, null, pTo);
        else { pTo.x = screen.x; pTo.y = screen.y; }
        const ax = pFrom.x + (pTo.x - pFrom.x) * progress;
        const ay = pFrom.y - 10 + (pTo.y - pFrom.y) * progress - Math.sin(progress * Math.PI) * 14;
        ctx.strokeStyle = "#fde68a";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax - (pTo.x - pFrom.x) * 0.12, ay - (pTo.y - pFrom.y) * 0.12 + 3);
        ctx.stroke();
      } else {
        ctx.font = `${Math.max(11, r.camera.zoom * 0.9)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("🏹", screen.x, screen.y - 8 - progress * 10);
      }
    } else if (eff.type === "loot") {
      const floatY = screen.y - 12 - progress * 22;
      ctx.font = `bold ${Math.max(11, r.camera.zoom * 0.72)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      const label = eff.label || "💰 Loot!";
      const tw = ctx.measureText(label).width + 10;
      ctx.fillRect(screen.x - tw / 2, floatY - 11, tw, 15);
      ctx.fillStyle = "#fde047";
      ctx.fillText(label, screen.x, floatY);
    } else if (eff.type === "resource_gain") {
      const floatY = screen.y - 10 - progress * 16;
      ctx.font = `bold ${Math.max(10, r.camera.zoom * 0.65)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = eff.color || "#bbf7d0";
      ctx.fillText(eff.label || "+1", screen.x, floatY);
    } else if (eff.type === "spirit") {
      const floatY = screen.y - 10 - progress * 24;
      const sway = Math.sin(progress * Math.PI * 3) * 4;
      ctx.fillStyle = `rgba(125, 211, 252, ${(0.35 * alpha).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(screen.x + sway, floatY - 4, 8 + progress * 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `${Math.max(13, r.camera.zoom * 0.9)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#e0f2fe";
      ctx.fillText("👻", screen.x + sway, floatY);
      if (eff.label) {
        ctx.font = `600 ${Math.max(9, r.camera.zoom * 0.45)}px sans-serif`;
        ctx.fillText(eff.label, screen.x + sway, floatY - 12);
      }
    } else {
      const sparkDist = progress * 14;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(screen.x + sparkDist * 0.85, screen.y - 8 - sparkDist * 0.85, 2.8, 2.8);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(screen.x + sparkDist, screen.y - 8 - sparkDist, 2.5, 2.5);
      ctx.fillRect(screen.x - sparkDist, screen.y - 8 - sparkDist, 2.5, 2.5);
      ctx.fillRect(screen.x + sparkDist * 0.75, screen.y - 8 + sparkDist * 0.75, 2.2, 2.2);
      ctx.fillRect(screen.x - sparkDist * 0.75, screen.y - 8 + sparkDist * 0.75, 2.2, 2.2);
      ctx.fillStyle = "#fb923c";
      ctx.fillRect(screen.x, screen.y - 10 - sparkDist * 1.15, 2.2, 2.2);

      if (zoom >= 7) {
        ctx.font = `${Math.max(12, r.camera.zoom * 1.0)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("⚔️", screen.x, screen.y - 10 - progress * 10);
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Overview / mid-zoom Clash Beacons highlighting active brawls, sieges, and naval battles.
 * Fades out smoothly once zoomed in close so soldiers stay unobstructed.
 */
export function renderBattleClashBeacons(r) {
  const sim = r.simulation;
  if (!sim) return;
  const zoom = r.camera.zoom;
  if (zoom >= 14.5) return;

  const fade = zoom <= 10.5 ? 1 : Math.max(0, (14.5 - zoom) / 4.0);
  if (fade <= 0.04) return;

  const beacons = [];
  const addBeacon = (x, y, kind = "clash") => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i];
      if ((b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) < 64) {
        if (kind === "siege" || kind === "nuke") b.kind = kind;
        return;
      }
    }
    beacons.push({ x, y, kind });
  };

  const warbands = sim.warfareSystem?.warbands;
  if (warbands) {
    for (const wb of warbands.values()) {
      if (!wb || !wb.active) continue;
      if (wb.state === "engaging" || wb.state === "clashing" || wb.state === "sieging" || wb.state === "breaching") {
        const bx = wb.centroidX ?? wb.x;
        const by = wb.centroidY ?? wb.y;
        addBeacon(bx, by, (wb.state === "sieging" || wb.state === "breaching") ? "siege" : "clash");
      }
    }
  }
  const vessels = sim.navalSystem?.vessels;
  if (Array.isArray(vessels)) {
    for (let i = 0; i < vessels.length; i++) {
      const v = vessels[i];
      if (v && v.kind === "warship" && (v.state === "engaging" || v.state === "bombarding")) {
        addBeacon(v.x, v.y, "naval");
      }
    }
  }
  const effects = sim.warfareSystem?.combatEffects;
  if (Array.isArray(effects)) {
    for (let i = 0; i < effects.length; i++) {
      const eff = effects[i];
      if (!eff) continue;
      if (eff.type === "nuke" || eff.type === "bomb_blast" || eff.type === "crit_slash" || eff.type === "blood_hit") {
        addBeacon(eff.x, eff.y, eff.type === "nuke" ? "nuke" : "clash");
      }
    }
  }
  if (beacons.length === 0) return;

  const ctx = r.ctx;
  const cw = r.canvas.width;
  const ch = r.canvas.height;
  const screen = r._pTmp;
  const reduced = r._reducedMotion === true;
  const pulse = reduced ? 0.5 : (0.5 + 0.5 * Math.sin(r._frameNow * 0.006));

  ctx.save();
  ctx.globalAlpha = fade;
  for (let i = 0; i < beacons.length; i++) {
    const b = beacons[i];
    const elev = r.getInterpolatedElevation(b.x, b.y);
    r.worldToScreenFast(b.x, b.y, elev, screen);
    if (screen.x < -50 || screen.y < -50 || screen.x > cw + 50 || screen.y > ch + 50) continue;

    const ringR = Math.max(14, zoom * 1.45) + pulse * 10;
    const strokeCol = b.kind === "nuke" ? "#a3e635" : b.kind === "siege" ? "#fb923c" : b.kind === "naval" ? "#38bdf8" : "#ef4444";

    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
    ctx.beginPath();
    ctx.arc(screen.x, screen.y - 2, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = "12px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(b.kind === "nuke" ? "☢️" : b.kind === "siege" ? "🔥" : b.kind === "naval" ? "⚓" : "⚔️", screen.x, screen.y - 1.5);
  }
  ctx.restore();
}

/**
 * Comic battle speech bubbles & panic quips over fighting soldiers when zoomed in.
 * Caps visible bubbles cleanly with screen-space overlap avoidance.
 */
export function renderCombatSpeechBubbles(r) {
  const sim = r.simulation;
  if (!sim || r.camera.zoom < 8.5) return;

  const ctx = r.ctx;
  const cw = r.canvas.width;
  const ch = r.canvas.height;
  const cxMid = cw * 0.5;
  const cyMid = ch * 0.5;
  const zoom = r.camera.zoom;
  const tickNow = sim.clock?.tick ?? 0;
  const screen = r._pTmp;

  const candidates = [];
  const agFrame = sim.agentsFrame;
  if (agFrame && agFrame.count > 0) {
    for (let i = 0; i < agFrame.count; i++) {
      const f0 = agFrame.flags0[i];
      if ((f0 & 1) === 0) continue;
      const qId = (agFrame.flags1[i] >>> 20) & 0x3f;
      if (qId <= 0) continue;
      const entry = getBattleQuipEntry(qId);
      if (!entry) continue;
      const wx = agFrame.x[i];
      const wy = agFrame.y[i];
      const elev = r.getInterpolatedElevation(wx, wy);
      r.worldToScreenFast(wx, wy, elev, screen);
      if (screen.x < 40 || screen.x > cw - 40 || screen.y < 52 || screen.y > ch - 20) continue;
      const dSq = (screen.x - cxMid) * (screen.x - cxMid) + (screen.y - cyMid) * (screen.y - cyMid);
      const prio = entry.tone === "panic" ? 3 : (entry.tone === "crit" || entry.tone === "victory") ? 2 : 1;
      candidates.push({ sx: screen.x, sy: screen.y, entry, dSq, prio, id: agFrame.id[i] });
    }
  } else if (Array.isArray(sim.agents)) {
    const ags = sim.agents;
    for (let i = 0; i < ags.length; i++) {
      const a = ags[i];
      if (!a || !a.alive || !a._quipId || (a._quipUntilTick || 0) <= tickNow) continue;
      const entry = getBattleQuipEntry(a._quipId);
      if (!entry) continue;
      const elev = r.getInterpolatedElevation(a.x, a.y);
      r.worldToScreenFast(a.x, a.y, elev, screen);
      if (screen.x < 40 || screen.x > cw - 40 || screen.y < 52 || screen.y > ch - 20) continue;
      const dSq = (screen.x - cxMid) * (screen.x - cxMid) + (screen.y - cyMid) * (screen.y - cyMid);
      const prio = entry.tone === "panic" ? 3 : (entry.tone === "crit" || entry.tone === "victory") ? 2 : 1;
      candidates.push({ sx: screen.x, sy: screen.y, entry, dSq, prio, id: a.id });
    }
  }
  if (candidates.length === 0) return;

  candidates.sort((a, b) => (b.prio - a.prio) || (a.dSq - b.dSq) || (a.id - b.id));

  const s = Math.max(3, zoom * 0.48);
  const placed = [];
  ctx.save();
  ctx.font = "700 10.5px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = 0; i < candidates.length && placed.length < 6; i++) {
    const c = candidates[i];
    const text = c.entry.text;
    const tw = ctx.measureText(text).width;
    const bw = Math.ceil(tw + 14);
    const bh = 20;
    const bx = Math.max(6, Math.min(cw - bw - 6, c.sx - bw * 0.5));
    const by = c.sy - s * 2.55 - bh - 6;
    if (by < 44) continue;

    let overlaps = false;
    for (let j = 0; j < placed.length; j++) {
      const p = placed[j];
      if (bx < p.x + p.w + 6 && bx + bw + 6 > p.x && by < p.y + p.h + 4 && by + bh + 4 > p.y) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    placed.push({ x: bx, y: by, w: bw, h: bh });

    const isPanic = c.entry.tone === "panic";
    const isCrit = c.entry.tone === "crit";
    ctx.fillStyle = isPanic ? "#fff1f2" : "#fffbeb";
    ctx.strokeStyle = isPanic ? "#be123c" : isCrit ? "#b45309" : "#0f172a";
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 6);
    ctx.fill();
    ctx.stroke();

    // Speech pointer tail
    const tipX = Math.max(bx + 8, Math.min(bx + bw - 8, c.sx));
    ctx.beginPath();
    ctx.moveTo(tipX - 4, by + bh - 0.5);
    ctx.lineTo(tipX, by + bh + 5.5);
    ctx.lineTo(tipX + 4, by + bh - 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isPanic ? "#9f1239" : "#0f172a";
    ctx.fillText(text, bx + bw * 0.5, by + bh * 0.5 + 0.5);
  }
  ctx.restore();
}

function getCloudSprite(r) {
  if (r._cloudSprite) return r._cloudSprite;
  if (typeof document === "undefined") return null;
  const sprite = document.createElement("canvas");
  sprite.width = 128;
  sprite.height = 128;
  const sCtx = sprite.getContext("2d");
  const grad = sCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.7, "rgba(240, 245, 255, 0.8)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  sCtx.fillStyle = grad;
  sCtx.beginPath();
  sCtx.arc(64, 64, 64, 0, Math.PI * 2);
  sCtx.fill();
  r._cloudSprite = sprite;
  return sprite;
}

export function renderClouds(r) {
  const ctx = r.ctx;
  const dtFactor = Math.min(3, (r._frameDtSec || 0.01667) * 60);
  const screen = r._pN;
  const ground = r._pE;
  const zoom = r.camera.zoom;
  const sprite = getCloudSprite(r);

  for (let i = 0; i < r.clouds.length; i++) {
    const c = r.clouds[i];
    if (!r._isFrozen) {
      c.x += c.speed * dtFactor;
      if (c.x > r.world.width + 30) c.x = -30;
    }

    r.worldToScreenFast(c.x, c.y, 120, screen);
    r.worldToScreenFast(c.x, c.y, 25, ground);
    const rad = c.size * zoom * 0.4;

    ctx.fillStyle = `rgba(0, 0, 0, ${(c.opacity * 0.4).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(ground.x, ground.y, c.size * zoom * 0.35, c.size * zoom * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();

    if (sprite) {
      const prevAlpha = ctx.globalAlpha;
      ctx.globalAlpha = c.opacity;
      ctx.drawImage(sprite, screen.x - rad, screen.y - rad, rad * 2, rad * 2);
      ctx.globalAlpha = prevAlpha;
    } else {
      ctx.fillStyle = `rgba(240, 245, 255, ${c.opacity})`;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, rad * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function renderWeather(r) {
  const ws = r.simulation?.weatherSystem;
  if (!ws) return;
  const ctx = r.ctx;
  const now = r._frameNow;
  const w = r.canvas.width;
  const h = r.canvas.height;
  const weather = ws.currentWeather;
  const season = r.simulation?.clock?.getSeason?.() || "spring";

  // Gentle seasonal ambient tint (zero chunk-cache rebuilds)
  if (season === "autumn" && weather !== "snow" && weather !== "blizzard") {
    ctx.fillStyle = "rgba(217, 119, 6, 0.045)";
    ctx.fillRect(0, 0, w, h);
  } else if (season === "winter" && weather !== "drought") {
    ctx.fillStyle = "rgba(186, 230, 253, 0.065)";
    ctx.fillRect(0, 0, w, h);
  }

  if (weather === "rain" || weather === "storm") {
    const dropCount = weather === "storm" ? 220 : 120;
    ctx.save();
    ctx.strokeStyle = weather === "storm" ? "rgba(186, 230, 253, 0.55)" : "rgba(224, 242, 254, 0.40)";
    ctx.lineWidth = weather === "storm" ? 1.5 : 1.0;

    const speed = weather === "storm" ? 0.8 : 0.5;
    const slant = weather === "storm" ? 8 : 4;
    const len = weather === "storm" ? 22 : 14;

    ctx.beginPath();
    for (let i = 0; i < dropCount; i++) {
      const px = (i * 37 + (now * speed * 0.4) * (1 + (i % 5) * 0.2)) % (w + 100) - 50;
      const py = (i * 97 + now * speed * 1.5) % (h + 50) - 30;
      ctx.moveTo(px, py);
      ctx.lineTo(px - slant, py + len);
    }
    ctx.stroke();

    ctx.fillStyle = weather === "storm" ? "rgba(15, 23, 42, 0.28)" : "rgba(30, 41, 59, 0.14)";
    ctx.fillRect(0, 0, w, h);

    const tickNow = r.simulation?.clock?.tick ?? 0;
    const lr = ws.recentLightning;
    const lightningActive = Boolean(lr && (typeof lr.expiresTick === "number" ? lr.expiresTick > tickNow : lr.expires > now));
    if (lightningActive) {
      let remainingMs = 350;
      if (typeof lr.expiresTick === "number") {
        const lKey = `${lr.tick}_${lr.x}_${lr.y}`;
        if (!r._lightningFx || r._lightningFx.key !== lKey) {
          r._lightningFx = { key: lKey, startMs: now };
        }
        remainingMs = Math.max(0, 350 - (now - r._lightningFx.startMs));
      } else {
        remainingMs = Math.max(0, lr.expires - now);
      }
      if (remainingMs > 0) {
        const alpha = Math.max(0, Math.min(0.65, remainingMs / 350));
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.fillRect(0, 0, w, h);

        const screen = r.worldToScreen(lr.x, lr.y);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(screen.x + Math.sin(now * 0.1) * 20, 0);
        ctx.lineTo(screen.x - 15, screen.y * 0.35);
        ctx.lineTo(screen.x + 20, screen.y * 0.7);
        ctx.lineTo(screen.x, screen.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (weather === "snow" || weather === "blizzard") {
    const isBlizzard = weather === "blizzard";
    const flakeCount = isBlizzard ? 210 : 110;
    ctx.save();
    ctx.fillStyle = isBlizzard ? "rgba(224, 242, 254, 0.18)" : "rgba(224, 242, 254, 0.08)";
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = isBlizzard ? "rgba(248, 250, 252, 0.85)" : "rgba(240, 249, 255, 0.72)";
    const fallSpeed = isBlizzard ? 0.42 : 0.14;
    const windSpeed = isBlizzard ? 0.55 : 0.06;
    for (let i = 0; i < flakeCount; i++) {
      const sway = isBlizzard ? 0 : Math.sin(now * 0.002 + i) * 14;
      const px = (i * 53 + now * windSpeed * (1 + (i % 4) * 0.15) + sway) % (w + 60) - 30;
      const py = (i * 89 + now * fallSpeed * (0.8 + (i % 3) * 0.25)) % (h + 40) - 20;
      const rad = isBlizzard ? 1.8 + (i % 3) * 0.7 : 1.5 + (i % 2) * 0.8;
      ctx.fillRect(px, py, rad, isBlizzard ? rad * 0.8 : rad);
    }
    ctx.restore();
  } else if (weather === "drought") {
    ctx.save();
    const pulse = 0.05 + 0.03 * Math.sin(now * 0.002);
    ctx.fillStyle = `rgba(245, 158, 11, ${pulse})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // Active environmental disaster ring / flash
  const d = ws.recentDisaster;
  const tickNow = r.simulation?.clock?.tick ?? 0;
  const disasterActive = Boolean(d && (typeof d.expiresTick === "number" ? d.expiresTick >= tickNow : d.expires > now));
  if (disasterActive) {
    let progress = 0;
    let ringVisible = true;
    if (typeof d.expiresTick === "number") {
      if (!r._disasterFxMap) r._disasterFxMap = new Map();
      const dKey = `${d.tick}_${d.x}_${d.y}`;
      let startMs = r._disasterFxMap.get(dKey);
      if (startMs === undefined) {
        if (r._disasterFxMap.size > 16) r._disasterFxMap.clear();
        startMs = now;
        r._disasterFxMap.set(dKey, startMs);
      }
      const elapsed = Math.max(0, now - startMs);
      if (elapsed > 1800) ringVisible = false;
      progress = Math.min(1, elapsed / 1800);
    } else {
      const remaining = Math.max(0, d.expires - now);
      progress = 1 - Math.min(1, remaining / 1800);
    }
    if (ringVisible) {
      const screen = r.worldToScreen(d.x, d.y);
      const maxR = Math.max(48, (d.radius || 8) * r.camera.zoom * 1.45);
      const ringR = Math.max(10, progress * maxR);
      ctx.save();
      if (d.kind === "flood") {
        ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - progress) * 0.85})`;
        ctx.lineWidth = Math.max(2, (1 - progress) * 7);
        ctx.beginPath();
        ctx.ellipse(screen.x, screen.y, ringR, ringR * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (d.kind === "earthquake") {
        ctx.strokeStyle = `rgba(217, 119, 6, ${(1 - progress) * 0.9})`;
        ctx.lineWidth = Math.max(2, (1 - progress) * 8);
        ctx.beginPath();
        ctx.ellipse(screen.x, screen.y, ringR, ringR * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(120, 113, 108, ${(1 - progress) * 0.65})`;
        ctx.beginPath();
        ctx.ellipse(screen.x, screen.y, ringR * 0.62, ringR * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (d.kind === "blizzard") {
        ctx.strokeStyle = `rgba(186, 230, 253, ${(1 - progress) * 0.8})`;
        ctx.lineWidth = Math.max(2, (1 - progress) * 5);
        ctx.beginPath();
        ctx.ellipse(screen.x, screen.y, ringR, ringR * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

export function renderDayNightLighting(r) {
  const time = r.simulation?.clock?.getTime() || { hours: 12 };
  const h = time.hours;
  const ctx = r.ctx;
  const w = r.canvas.width;
  const height = r.canvas.height;

  const angle = ((h - 1) / 24) * Math.PI * 2;
  const nightIntensity = Math.max(0, -Math.cos(angle));
  if (nightIntensity > 0.02) {
    const alpha = (Math.round(nightIntensity * 0.42 * 50) * 0.02).toFixed(2);
    ctx.fillStyle = `rgba(10, 20, 50, ${alpha})`;
    ctx.fillRect(0, 0, w, height);
    if (nightIntensity > 0.14) {
      renderNightCityLights(r, nightIntensity);
    }
  }

  const duskDist = Math.abs(h - 18.5);
  if (duskDist < 2.5) {
    const duskAlpha = (Math.round(Math.max(0, (1 - duskDist / 2.5) * 0.16) * 50) * 0.02).toFixed(2);
    ctx.fillStyle = `rgba(234, 88, 12, ${duskAlpha})`;
    ctx.fillRect(0, 0, w, height);
  }

  const dawnDist = Math.abs(h - 6.5);
  if (dawnDist < 2.5) {
    const dawnAlpha = (Math.round(Math.max(0, (1 - dawnDist / 2.5) * 0.14) * 50) * 0.02).toFixed(2);
    ctx.fillStyle = `rgba(192, 132, 252, ${dawnAlpha})`;
    ctx.fillRect(0, 0, w, height);
  }
}

/**
 * Era-evolving city lights at night: flickering hearths (Era 1-4), golden lantern districts (Era 5-7),
 * electric tungsten + radar sweeps + cyan fusion cores (Era 8-10), plus rail convoy headlamps.
 */
function renderNightCityLights(r, nightIntensity) {
  const sim = r.simulation;
  if (!sim) return;
  const ctx = r.ctx;
  const zoom = r.camera.zoom;
  const now = r._frameNow;
  const cw = r.canvas.width;
  const ch = r.canvas.height;
  const screen = r._pTmp;

  ctx.save();
  const baseGlow = Math.min(1, nightIntensity * 1.15);

  // 1. Buildings: warm hearths -> golden lanterns -> tungsten/cyan/radar beacons
  const buildings = sim.buildings;
  if (buildings && buildings.length > 0) {
    const radScale = Math.max(4, zoom * 0.78);
    const minX = r._lastMinX ?? 0;
    const maxX = r._lastMaxX ?? Infinity;
    const minY = r._lastMinY ?? 0;
    const maxY = r._lastMaxY ?? Infinity;
    const sculptEpoch = r._terrainSculptEpoch || 0;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (!b || b.isRuined || !b.complete) continue;
      if (b.health !== undefined && b.health <= 0) continue;
      if (b.x < minX - 2 || b.x > maxX + 2 || b.y < minY - 2 || b.y > maxY + 2) continue;
      let elev;
      if (b._elevEpoch === sculptEpoch && b._elevX === b.x && b._elevY === b.y) {
        elev = b._elevVal;
      } else {
        elev = r.getInterpolatedElevation(b.x, b.y);
        b._elevEpoch = sculptEpoch;
        b._elevX = b.x;
        b._elevY = b.y;
        b._elevVal = elev;
      }
      r.worldToScreenFast(b.x, b.y, elev, screen);
      if (screen.x < -36 || screen.y < -36 || screen.x > cw + 36 || screen.y > ch + 36) continue;

      const eraId = b.settlementId != null ? r.getSettlementAgeId(b.settlementId) : 1;
      const bt = b.buildingType || "house";
      const ly = screen.y - radScale * 0.42;

      if (bt === "radar_station") {
        // Rotating emerald radar sweep line + beacon
        const sweepAngle = now * 0.0028 + (b.id || 0);
        const sweepR = Math.max(12, zoom * 1.45);
        ctx.fillStyle = alphaLut(LUT_RADAR_BEAM, 0.22 * baseGlow);
        ctx.beginPath();
        ctx.arc(screen.x, ly, sweepR, sweepAngle, sweepAngle + 0.65);
        ctx.lineTo(screen.x, ly);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = alphaLut(LUT_RADAR_CORE, 0.85 * baseGlow);
        ctx.beginPath();
        ctx.arc(screen.x, ly, Math.max(2, radScale * 0.24), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      if (bt === "fusion_lab" || bt === "data_hub" || bt === "monument_quantum_nexus" || bt === "monument_orbital_ring") {
        const pulse = 0.8 + 0.2 * Math.sin(now * 0.004 + (b.id || 0));
        ctx.fillStyle = alphaLut(LUT_FUSION_GLOW, 0.24 * baseGlow * pulse);
        ctx.beginPath();
        ctx.arc(screen.x, ly, radScale * 1.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = alphaLut(LUT_FUSION_CORE, 0.72 * baseGlow);
        ctx.beginPath();
        ctx.arc(screen.x, ly, Math.max(2, radScale * 0.32), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      if (eraId >= 8) {
        // Electric tungsten grids & neon factory beacons
        const isIndustrial = bt === "factory" || bt === "rail_depot" || bt === "nuclear_plant" || bt === "missile_silo";
        ctx.fillStyle = isIndustrial
          ? alphaLut(LUT_IND_GLOW, 0.22 * baseGlow)
          : alphaLut(LUT_TUNGSTEN_GLOW, 0.25 * baseGlow);
        ctx.beginPath();
        ctx.arc(screen.x, ly, radScale * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isIndustrial
          ? alphaLut(LUT_IND_CORE, 0.68 * baseGlow)
          : alphaLut(LUT_TUNGSTEN_CORE, 0.74 * baseGlow);
        ctx.fillRect(screen.x - radScale * 0.24, ly - radScale * 0.14, Math.max(2, radScale * 0.2), Math.max(2, radScale * 0.2));
        ctx.fillRect(screen.x + radScale * 0.06, ly - radScale * 0.14, Math.max(2, radScale * 0.2), Math.max(2, radScale * 0.2));
      } else if (eraId >= 5) {
        // Golden gaslamp / lantern corridor warmth
        const flicker = 0.88 + 0.12 * Math.sin(now * 0.006 + (b.id || 0));
        ctx.fillStyle = alphaLut(LUT_GAS_GLOW, 0.24 * baseGlow * flicker);
        ctx.beginPath();
        ctx.arc(screen.x, ly, radScale * 0.88, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = alphaLut(LUT_GAS_CORE, 0.66 * baseGlow);
        ctx.beginPath();
        ctx.arc(screen.x, ly, Math.max(1.8, radScale * 0.24), 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Early-era flickering warm hearth ember
        const flicker = 0.72 + 0.28 * Math.sin(now * 0.011 + (b.id || i) * 2.1);
        ctx.fillStyle = alphaLut(LUT_HEARTH_GLOW, 0.22 * baseGlow * flicker);
        ctx.beginPath();
        ctx.arc(screen.x, ly, radScale * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = alphaLut(LUT_HEARTH_CORE, 0.58 * baseGlow * flicker);
        ctx.beginPath();
        ctx.arc(screen.x, ly, Math.max(1.5, radScale * 0.19), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 2. Settlement Center Plaza Hearths / Floodlights
  if (sim.settlementSystem?.settlements) {
    const plazaR = Math.max(12, zoom * 1.55);
    for (const s of sim.settlementSystem.settlements.values()) {
      if (!s || s.ruined || !s.center) continue;
      const elev = r.getInterpolatedElevation(s.center.x, s.center.y);
      r.worldToScreenFast(s.center.x, s.center.y, elev, screen);
      if (screen.x < -50 || screen.y < -50 || screen.x > cw + 50 || screen.y > ch + 50) continue;
      const eraId = r.getSettlementAgeId(s.id);
      ctx.fillStyle = eraId >= 9
        ? alphaLut(LUT_IND_GLOW, 0.16 * baseGlow)
        : eraId >= 7
          ? alphaLut(LUT_TUNGSTEN_GLOW, 0.18 * baseGlow)
          : alphaLut(LUT_HEARTH_GLOW, 0.18 * baseGlow);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y - zoom * 0.25, plazaR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Moving Rail Convoy Headlamps cutting through the dark
  const convoys = sim.infrastructureSystem?.railConvoys;
  if (convoys && convoys.length > 0) {
    for (let i = 0; i < convoys.length; i++) {
      const c = convoys[i];
      if (!c || c.state === "wrecked") continue;
      const coords = r.getEntityRenderCoords(c);
      const elev = r.getInterpolatedElevation(coords.x, coords.y);
      r.worldToScreenFast(coords.x, coords.y, elev, screen);
      if (screen.x < -40 || screen.y < -40 || screen.x > cw + 40 || screen.y > ch + 40) continue;
      const isElec = (c.eraId || 7) >= 9;
      ctx.fillStyle = isElec
        ? alphaLut(LUT_TRAIN_ELEC, 0.35 * baseGlow)
        : alphaLut(LUT_TUNGSTEN_GLOW, 0.36 * baseGlow);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y - zoom * 0.22, Math.max(8, zoom * 1.15), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

export function renderVisualEffects(r, visualRng) {
  const now = r._frameNow;
  const ctx = r.ctx;
  if (r.visualEffects.length > 0) {
    let writeIdx = 0;
    for (let i = 0; i < r.visualEffects.length; i++) {
      const fx = r.visualEffects[i];
      if (now - fx.start < fx.duration) {
        r.visualEffects[writeIdx++] = fx;
      }
    }
    r.visualEffects.length = writeIdx;
  }

  for (const fx of r.visualEffects) {
    const elapsed = now - fx.start;
    const progress = elapsed / fx.duration;
    const screen = r.worldToScreen(fx.x, fx.y);

    if (fx.type === "smite") {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
      ctx.lineWidth = Math.max(3, (1 - progress) * 8);
      ctx.beginPath();
      ctx.moveTo(screen.x - 30 + visualRng.next() * 20, 0);
      ctx.lineTo(screen.x + 10, screen.y * 0.4);
      ctx.lineTo(screen.x - 15, screen.y * 0.7);
      ctx.lineTo(screen.x, screen.y);
      ctx.stroke();

      ctx.strokeStyle = `rgba(239, 68, 68, ${1 - progress})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, progress * 60, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.type === "bless" || fx.type === "bounty") {
      const rayW = (1 - progress) * 40;
      const grad = ctx.createLinearGradient(screen.x, 0, screen.x, screen.y);
      grad.addColorStop(0, "rgba(251, 191, 36, 0.6)");
      grad.addColorStop(1, "rgba(251, 191, 36, 0.1)");
      ctx.fillStyle = grad;
      ctx.fillRect(screen.x - rayW / 2, 0, rayW, screen.y);

      ctx.strokeStyle = `rgba(251, 191, 36, ${1 - progress})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, progress * 45, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.type === "raise_terrain" || fx.type === "lower_terrain" || fx.type === "inspire_wonder") {
      const waveR = Math.max(12, progress * Math.max(70, r.camera.zoom * 7.5));
      ctx.strokeStyle = fx.type === "raise_terrain"
        ? `rgba(163, 230, 53, ${Math.max(0, 1 - progress)})`
        : fx.type === "lower_terrain"
          ? `rgba(56, 189, 248, ${Math.max(0, 1 - progress)})`
          : `rgba(251, 191, 36, ${Math.max(0, 1 - progress)})`;
      ctx.lineWidth = Math.max(2, (1 - progress) * 5);
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y, waveR, waveR * 0.56, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.type === "flood" || fx.type === "earthquake" || fx.type === "blizzard") {
      const waveR = Math.max(14, progress * Math.max(90, r.camera.zoom * 11));
      ctx.strokeStyle = fx.type === "flood"
        ? `rgba(56, 189, 248, ${Math.max(0, 1 - progress)})`
        : fx.type === "blizzard"
          ? `rgba(224, 242, 254, ${Math.max(0, 1 - progress)})`
          : `rgba(217, 119, 6, ${Math.max(0, 1 - progress)})`;
      ctx.lineWidth = Math.max(2, (1 - progress) * 6);
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y, waveR, waveR * 0.56, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.type === "nuke") {
      if (progress < 0.16) {
        const flashAlpha = (1 - progress / 0.16) * 0.45;
        ctx.fillStyle = `rgba(255, 255, 240, ${flashAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, r.canvas.width, r.canvas.height);
      }
      const waveR = Math.max(12, progress * Math.max(110, r.camera.zoom * 14));
      ctx.strokeStyle = `rgba(251, 146, 60, ${Math.max(0, 1 - progress)})`;
      ctx.lineWidth = Math.max(2, (1 - progress) * 8);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, waveR, 0, Math.PI * 2);
      ctx.stroke();

      const cloudAlpha = Math.max(0, 1 - progress * 0.85);
      const rise = Math.min(1, progress * 1.7) * Math.max(36, r.camera.zoom * 3.8);
      const capR = Math.max(16, r.camera.zoom * 1.9 * (0.45 + progress * 0.9));
      ctx.fillStyle = `rgba(234, 88, 12, ${(cloudAlpha * 0.55).toFixed(3)})`;
      ctx.fillRect(screen.x - capR * 0.22, screen.y - rise, capR * 0.44, rise);
      ctx.fillStyle = `rgba(68, 64, 60, ${(cloudAlpha * 0.45).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y - rise, capR, capR * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(249, 115, 22, ${(cloudAlpha * 0.85).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y - rise, capR * 0.72, capR * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(254, 249, 195, ${(cloudAlpha * 0.92).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y - rise, capR * 0.35, capR * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function renderSpectralSpirits(r) {
  const spirits = r.simulation?.spectralSpirits;
  if (!spirits || spirits.length === 0) return;
  const ctx = r.ctx;
  const zoom = r.camera.zoom;
  const now = r._frameNow;
  const screen = r._pTmp;

  ctx.save();
  if (zoom >= 9) {
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
  }

  for (let i = 0; i < spirits.length; i++) {
    const sp = spirits[i];
    if (!sp) continue;
    r.worldToScreenFast(sp.x, sp.y, null, screen);
    if (screen.x < -60 || screen.y < -60 || screen.x > r.canvas.width + 60 || screen.y > r.canvas.height + 60) {
      continue;
    }
    const hoverY = screen.y - Math.max(8, zoom * 0.55) + Math.sin(now * 0.005 + (sp.id || i)) * 4;
    const rad = Math.max(5, zoom * 0.42);

    ctx.fillStyle = "rgba(167, 139, 250, 0.24)";
    ctx.beginPath();
    ctx.arc(screen.x, hoverY, rad * 2.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(103, 232, 249, 0.48)";
    ctx.beginPath();
    ctx.arc(screen.x, hoverY, rad * 1.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(224, 242, 254, 0.88)";
    ctx.beginPath();
    ctx.arc(screen.x, hoverY - rad * 0.15, rad * 0.65, Math.PI, 0);
    ctx.lineTo(screen.x + rad * 0.65, hoverY + rad * 0.7);
    ctx.lineTo(screen.x + rad * 0.2, hoverY + rad * 0.42);
    ctx.lineTo(screen.x, hoverY + rad * 0.75);
    ctx.lineTo(screen.x - rad * 0.25, hoverY + rad * 0.42);
    ctx.lineTo(screen.x - rad * 0.65, hoverY + rad * 0.7);
    ctx.closePath();
    ctx.fill();

    if (zoom >= 9 && sp.name) {
      ctx.fillStyle = "rgba(186, 230, 253, 0.95)";
      ctx.fillText(`👻 ${sp.name}`, screen.x, hoverY - rad * 1.1);
    }
  }
  ctx.restore();
}
