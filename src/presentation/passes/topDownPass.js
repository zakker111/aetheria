// 2D Top-Down Fallback Rendering Pass.
import { getBiomeColor } from "./terrainPass.js";
import { render25DResource, render25DBuilding, render25DGroundItem } from "./structuresPass.js";
import {
  render25DAnimal,
  render25DVessel,
  render25DAgent,
  render25DTrain,
  createCrowdBatchPool,
  resetCrowdBatchPool,
  pushCrowdBatchPip,
  flushCrowdBatch,
  getCrowdBucketFromFlags,
  getCrowdBucketFromAgent
} from "./entitiesPass.js";
import { fillScratchAgentFromPacked, SPECIES_ENUM } from "../../worker/frameBuffer";
import {
  renderSkullMonuments,
  renderWarbandMarkers,
  renderCombatEffects,
  renderBattleClashBeacons,
  renderCombatSpeechBubbles,
  renderSettlementTerritories,
  renderDiplomacyLines,
  renderMapLensOverlay,
  renderKingdomActionBadges,
  renderSpectralSpirits
} from "./overlaysPass.js";

const HAZARD_STEPS = 16;
const TD_SCORCH_FILLS = Array.from({ length: HAZARD_STEPS }, (_, i) => {
  const a = 0.18 + (i / (HAZARD_STEPS - 1)) * 0.70;
  return `rgba(24, 20, 18, ${a.toFixed(3)})`;
});
const TD_RAD_FILLS = Array.from({ length: HAZARD_STEPS }, (_, i) => {
  const a = 0.08 + (i / (HAZARD_STEPS - 1)) * 0.52;
  return `rgba(132, 204, 22, ${a.toFixed(3)})`;
});
const SMOKE_STEPS = 8;
const TD_SMOKE_FILLS = Array.from({ length: SMOKE_STEPS }, (_, i) => {
  const a = 0.45 * (1 - (i + 0.5) / SMOKE_STEPS);
  return `rgba(50, 45, 45, ${a.toFixed(3)})`;
});

const TD_TILE_PX = 4;

function ensureTopDownTerrainCanvas(r, world) {
  const w = world.width;
  const h = world.height;
  if (
    r._topDownTerrainCanvas &&
    r._topDownTerrainWorld === world &&
    r._topDownTerrainSeed === world.seed &&
    r._topDownTerrainW === w &&
    r._topDownTerrainH === h
  ) {
    return r._topDownTerrainCanvas;
  }
  const off = document.createElement("canvas");
  off.width = w * TD_TILE_PX;
  off.height = h * TD_TILE_PX;
  const oCtx = off.getContext("2d");
  const biomes = world.biome;
  const elevations = world.elevation;
  for (let y = 0; y < h; y++) {
    const rowBase = y * w;
    const py = y * TD_TILE_PX;
    for (let x = 0; x < w; x++) {
      const idx = rowBase + x;
      const biome = biomes ? biomes[idx] : "grassland";
      const elev = elevations ? elevations[idx] : 50;
      oCtx.fillStyle = getBiomeColor(r, biome, elev, 1.0);
      oCtx.fillRect(x * TD_TILE_PX, py, TD_TILE_PX, TD_TILE_PX);
    }
  }
  r._topDownTerrainCanvas = off;
  r._topDownTerrainWorld = world;
  r._topDownTerrainSeed = world.seed;
  r._topDownTerrainW = w;
  r._topDownTerrainH = h;
  return off;
}

export function render2DScene(r) {
  const ctx = r.ctx;
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, r.canvas.width, r.canvas.height);

  const world = r.world;
  if (!world) return;
  const zoom = r.camera.zoom;
  const startX = Math.max(0, Math.floor(r.camera.x - r.canvas.width / 2 / zoom));
  const startY = Math.max(0, Math.floor(r.camera.y - r.canvas.height / 2 / zoom));
  const endX = Math.min(world.width, Math.ceil(r.camera.x + r.canvas.width / 2 / zoom));
  const endY = Math.min(world.height, Math.ceil(r.camera.y + r.canvas.height / 2 / zoom));

  if (r.simulation) {
    if (typeof r.simulation.setViewportBounds === "function") {
      r.simulation.setViewportBounds({ minX: startX, maxX: endX, minY: startY, maxY: endY, zoom });
    }
    r.simulation.selectedEntityId = r.selectedEntity ? r.selectedEntity.id : null;
  }

  const now = r._frameNow;
  const w = world.width;
  const biomes = world.biome;
  const elevations = world.elevation;
  const hasIce = Boolean(world._winterIceActive && world.iceTiles);
  const hasBridges = world._bridgeActive === undefined ? Boolean(world.bridgeTiles) : Boolean(world._bridgeActive && world.bridgeTiles);
  const hasRoads = world._roadActive === undefined ? Boolean(world.roadTiles) : Boolean(world._roadActive && world.roadTiles);
  const hasScorch = world._scorchedActive === undefined ? Boolean(world.scorchedTiles) : Boolean(world._scorchedActive && world.scorchedTiles);
  const hasCraters = world._craterActive === undefined ? Boolean(world.craterTiles) : Boolean(world._craterActive && world.craterTiles);
  const hasRads = world._radiationActive === undefined ? Boolean(world.radiationTiles) : Boolean(world._radiationActive && world.radiationTiles);
  const simFire = r.simulation?._fireActive;
  const hasFires = simFire !== undefined
    ? Boolean((simFire || world._fireActive) && world.fireTiles)
    : (world._fireActive !== undefined ? Boolean(world._fireActive && world.fireTiles) : Boolean(world.fireTiles));

  const iceTiles = hasIce ? world.iceTiles : null;
  const bridges = hasBridges ? world.bridgeTiles : null;
  const roads = hasRoads ? world.roadTiles : null;
  const scorched = hasScorch ? world.scorchedTiles : null;
  const craters = hasCraters ? world.craterTiles : null;
  const rads = hasRads ? world.radiationTiles : null;
  const fires = hasFires ? world.fireTiles : null;
  const hasAnyOverlay = hasIce || hasBridges || hasRoads || hasScorch || hasCraters || hasRads || hasFires;

  const screenBuf = r._pTmp;
  const centerX = r.canvas.width * 0.5;
  const centerY = r.canvas.height * 0.5;
  const camX = r.camera.x;
  const camY = r.camera.y;

  const hasBrowserCanvas = typeof document !== "undefined";
  if (hasBrowserCanvas) {
    const terrainCanvas = ensureTopDownTerrainCanvas(r, world);
    const prevSmoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    const spanW = endX - startX;
    const spanH = endY - startY;
    if (spanW > 0 && spanH > 0) {
      const dx = centerX + (startX - camX) * zoom;
      const dy = centerY + (startY - camY) * zoom;
      ctx.drawImage(
        terrainCanvas,
        startX * TD_TILE_PX,
        startY * TD_TILE_PX,
        spanW * TD_TILE_PX,
        spanH * TD_TILE_PX,
        dx,
        dy,
        spanW * zoom,
        spanH * zoom
      );
    }
    ctx.imageSmoothingEnabled = prevSmoothing;
  }

  if (!hasBrowserCanvas || hasAnyOverlay) {
    for (let y = startY; y < endY; y++) {
      const rowBase = y * w;
      const sy = centerY + (y - camY) * zoom;
      for (let x = startX; x < endX; x++) {
        const idx = rowBase + x;
        const sx = centerX + (x - camX) * zoom;

        if (!hasBrowserCanvas) {
          const biome = biomes ? biomes[idx] : "grassland";
          const elev = elevations ? elevations[idx] : 50;
          ctx.fillStyle = getBiomeColor(r, biome, elev, 1.0);
          ctx.fillRect(sx, sy, zoom + 0.5, zoom + 0.5);
        }

        if (iceTiles && iceTiles[idx] > 0) {
          ctx.fillStyle = "rgba(186, 230, 253, 0.72)";
          ctx.fillRect(sx, sy, zoom + 0.5, zoom + 0.5);
        }

        if (bridges && bridges[idx]) {
          ctx.fillStyle = "#854d0e";
          ctx.fillRect(sx, sy, zoom, zoom);
        } else if (roads && roads[idx]) {
          if (roads[idx] >= 2) {
            ctx.fillStyle = "rgba(148, 163, 184, 0.9)";
            ctx.fillRect(sx, sy, zoom, zoom);
            if (zoom >= 5.5) {
              ctx.fillStyle = "rgba(226, 232, 240, 0.45)";
              ctx.fillRect(sx + zoom * 0.15, sy + zoom * 0.15, Math.max(1, zoom * 0.7), Math.max(1, zoom * 0.7));
            }
          } else {
            ctx.fillStyle = "rgba(195, 180, 155, 0.7)";
            ctx.fillRect(sx, sy, zoom, zoom);
          }
        }

        if (scorched && scorched[idx] > 0) {
          const sIdx = Math.min(HAZARD_STEPS - 1, Math.max(0, ((scorched[idx] / 255) * (HAZARD_STEPS - 1)) | 0));
          ctx.fillStyle = TD_SCORCH_FILLS[sIdx];
          ctx.fillRect(sx, sy, zoom + 0.5, zoom + 0.5);
        }
        if (craters && craters[idx] > 0) {
          ctx.fillStyle = "rgba(15, 13, 12, 0.85)";
          ctx.beginPath();
          ctx.arc(sx + zoom * 0.5, sy + zoom * 0.5, Math.max(2, zoom * 0.42), 0, Math.PI * 2);
          ctx.fill();
        }
        if (rads && rads[idx] > 0) {
          const radPulse = 0.75 + 0.25 * Math.sin(now * 0.006 + x + y);
          const norm = Math.min(1, (rads[idx] / 255) * radPulse);
          const rIdx = Math.min(HAZARD_STEPS - 1, Math.max(0, (norm * (HAZARD_STEPS - 1)) | 0));
          ctx.fillStyle = TD_RAD_FILLS[rIdx];
          ctx.fillRect(sx, sy, zoom + 0.5, zoom + 0.5);
        }

        if (fires && fires[idx] > 0) {
          const flicker = 0.7 + 0.3 * Math.sin(now * 0.018 + x * 4.3 + y * 6.7);
          const fs = Math.max(3, zoom * 0.85 * flicker);
          const cx = sx + zoom * 0.5;
          const cy = sy + zoom * 0.5;

          if (zoom >= 5.5) {
            ctx.fillStyle = "rgba(239, 68, 68, 0.32)";
            ctx.beginPath();
            ctx.arc(cx, cy, fs * 1.45, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = "rgba(30, 10, 5, 0.8)";
            ctx.beginPath();
            ctx.arc(cx, cy, fs * 0.45, 0, Math.PI * 2);
            ctx.fill();
          }

          const fcy = cy - fs * 0.25;
          ctx.fillStyle = "rgba(234, 88, 12, 0.82)";
          ctx.beginPath();
          ctx.arc(cx, fcy, fs * 0.7, 0, Math.PI * 2);
          ctx.fill();

          if (zoom >= 5.5) {
            ctx.fillStyle = "rgba(245, 158, 11, 0.9)";
            ctx.beginPath();
            ctx.arc(cx, fcy, fs * 0.45, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = "#fffbeb";
            ctx.beginPath();
            ctx.arc(cx, fcy, fs * 0.22, 0, Math.PI * 2);
            ctx.fill();

            const smokePhase = ((now * 0.003 + x * 0.7 + y * 1.3) % 1);
            const smIdx = Math.min(SMOKE_STEPS - 1, Math.max(0, (smokePhase * SMOKE_STEPS) | 0));
            ctx.fillStyle = TD_SMOKE_FILLS[smIdx];
            ctx.beginPath();
            ctx.arc(cx + Math.sin(now * 0.005 + x) * 2, cy - fs * 0.7 - smokePhase * 10, 2 + smokePhase * 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }

  if (r.simulation.resources) {
    const resList = r.simulation.resources;
    for (let i = 0; i < resList.length; i++) {
      const res = resList[i];
      if (res.destroyed) continue;
      if (res.x < startX - 2 || res.x > endX + 2 || res.y < startY - 2 || res.y > endY + 2) continue;
      r.worldToScreenFast(res.x, res.y, 20, screenBuf);
      render25DResource(r, res, screenBuf, 20);
    }
  }
  if (zoom >= 5.5 && r.simulation.groundItems) {
    const giList = r.simulation.groundItems;
    for (let i = 0; i < giList.length; i++) {
      const it = giList[i];
      if (it.destroyed || (typeof it.total === "function" && it.total() <= 0)) continue;
      if (it.x < startX - 2 || it.x > endX + 2 || it.y < startY - 2 || it.y > endY + 2) continue;
      r.worldToScreenFast(it.x, it.y, 20, screenBuf);
      render25DGroundItem(r, it, screenBuf);
    }
  }
  if (r.simulation.buildings) {
    const bList = r.simulation.buildings;
    const tickNow = r.simulation?.clock?.tick ?? 0;
    for (let i = 0; i < bList.length; i++) {
      const b = bList[i];
      if (b.x < startX - 2 || b.x > endX + 2 || b.y < startY - 2 || b.y > endY + 2) continue;
      r.worldToScreenFast(b.x, b.y, 20, screenBuf);
      if (b.isRuined || (b.health !== undefined && b.health <= 0)) {
        const ruinAge = b.ruinedAtTick != null ? Math.max(0, tickNow - b.ruinedAtTick) : 0;
        const isFresh = ruinAge < 120;
        const isOvergrown = ruinAge > 450;
        const rSize = Math.max(8, zoom * 0.9);
        ctx.fillStyle = isOvergrown ? "#292524" : "#1c1917";
        ctx.fillRect(screenBuf.x - rSize * 0.5, screenBuf.y - rSize * 0.5, rSize, rSize);
        ctx.strokeStyle = isOvergrown ? "#78716c" : "#475569";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(screenBuf.x - rSize * 0.5, screenBuf.y - rSize * 0.5, rSize, rSize);
        ctx.strokeStyle = isOvergrown ? "#44403c" : "#0f172a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(screenBuf.x - rSize * 0.4, screenBuf.y - rSize * 0.35);
        ctx.lineTo(screenBuf.x + rSize * 0.35, screenBuf.y + rSize * 0.25);
        ctx.moveTo(screenBuf.x + rSize * 0.3, screenBuf.y - rSize * 0.3);
        ctx.lineTo(screenBuf.x - rSize * 0.25, screenBuf.y + rSize * 0.35);
        ctx.stroke();
        if (isFresh) {
          ctx.fillStyle = "#f97316";
          ctx.fillRect(screenBuf.x - 1, screenBuf.y - 1, 3, 3);
        } else if (isOvergrown) {
          ctx.fillStyle = "#15803d";
          ctx.fillRect(screenBuf.x - rSize * 0.35, screenBuf.y - rSize * 0.35, Math.max(2, rSize * 0.28), Math.max(2, rSize * 0.28));
          ctx.fillStyle = "#4d7c0f";
          ctx.fillRect(screenBuf.x + rSize * 0.1, screenBuf.y + rSize * 0.08, Math.max(2, rSize * 0.24), Math.max(2, rSize * 0.24));
        }
      } else {
        render25DBuilding(r, b, screenBuf, 20);
      }
    }
  }
  if (r.simulation.fortificationSystem?.segments) {
    for (const seg of r.simulation.fortificationSystem.segments.values()) {
      if (seg.x < startX - 1 || seg.x > endX + 1 || seg.y < startY - 1 || seg.y > endY + 1) continue;
      r.worldToScreenFast(seg.x, seg.y, 20, screenBuf);
      if (seg.state === "breach" || seg.hp <= 0) {
        ctx.fillStyle = "rgba(71, 85, 105, 0.6)";
        ctx.fillRect(screenBuf.x + zoom * 0.15, screenBuf.y + zoom * 0.15, zoom * 0.3, zoom * 0.3);
        ctx.fillRect(screenBuf.x + zoom * 0.55, screenBuf.y + zoom * 0.5, zoom * 0.25, zoom * 0.25);
      } else if (seg.kind === "gate") {
        ctx.fillStyle = "#b45309";
        ctx.fillRect(screenBuf.x + 1, screenBuf.y + 1, Math.max(3, zoom - 2), Math.max(3, zoom - 2));
        ctx.fillStyle = "#fbbf24";
        ctx.fillRect(screenBuf.x + zoom * 0.35, screenBuf.y + zoom * 0.35, Math.max(2, zoom * 0.3), Math.max(2, zoom * 0.3));
      } else {
        ctx.fillStyle = seg.tierKey === "palisade" ? "#78350f" : seg.tierKey === "bastion" ? "#334155" : "#64748b";
        ctx.fillRect(screenBuf.x, screenBuf.y, zoom, zoom);
      }
    }
  }
  const anf = r.simulation.animalsFrame;
  if (anf) {
    const scratchAnimal = r._scratchAnimal || (r._scratchAnimal = { id: 0, species: "deer", x: 0, y: 0, _fromX: 0, _fromY: 0, alive: true, _facing: 1, _animCycle: 0, _movingHoldUntil: 0 });
    for (let i = 0; i < anf.count; i++) {
      const ax = anf.x[i];
      const ay = anf.y[i];
      if (ax < startX - 2 || ax > endX + 2 || ay < startY - 2 || ay > endY + 2) continue;
      const coords = r.getPackedCoords ? r.getPackedCoords(ax, ay, anf.prevX[i], anf.prevY[i]) : { x: ax, y: ay };
      r.worldToScreenFast(coords.x, coords.y, 20, screenBuf);
      const f = anf.flags[i];
      scratchAnimal.id = anf.id[i];
      scratchAnimal.x = ax;
      scratchAnimal.y = ay;
      scratchAnimal._fromX = anf.prevX[i];
      scratchAnimal._fromY = anf.prevY[i];
      scratchAnimal.species = SPECIES_ENUM[f & 0x7] || "deer";
      render25DAnimal(r, scratchAnimal, screenBuf, 20);
    }
  } else if (r.simulation.animalSystem?.animals) {
    const anList = r.simulation.animalSystem.animals;
    for (let i = 0; i < anList.length; i++) {
      const an = anList[i];
      if (an.alive === false) continue;
      if (an.x < startX - 2 || an.x > endX + 2 || an.y < startY - 2 || an.y > endY + 2) continue;
      const coords = r.getEntityRenderCoords(an);
      r.worldToScreenFast(coords.x, coords.y, 20, screenBuf);
      render25DAnimal(r, an, screenBuf, 20);
    }
  }
  if (r.simulation.navalSystem?.vessels) {
    const vList = r.simulation.navalSystem.vessels;
    for (let i = 0; i < vList.length; i++) {
      const v = vList[i];
      if (v.x < startX - 2 || v.x > endX + 2 || v.y < startY - 2 || v.y > endY + 2) continue;
      const coords = r.getEntityRenderCoords(v);
      r.worldToScreenFast(coords.x, coords.y, 20, screenBuf);
      render25DVessel(r, v, screenBuf, 20);
    }
  }
  if (r.simulation.infrastructureSystem?.railConvoys) {
    const tList = r.simulation.infrastructureSystem.railConvoys;
    for (let i = 0; i < tList.length; i++) {
      const c = tList[i];
      if (!c || c.state === "wrecked") continue;
      if (c.x < startX - 2 || c.x > endX + 2 || c.y < startY - 2 || c.y > endY + 2) continue;
      const coords = r.getEntityRenderCoords(c);
      r.worldToScreenFast(coords.x, coords.y, 20, screenBuf);
      render25DTrain(r, c, screenBuf, 20);
    }
  }

  const crowdPool = r._crowdBatchPool || (r._crowdBatchPool = createCrowdBatchPool());
  resetCrowdBatchPool(crowdPool);
  const selectedId = r.selectedEntity ? (r.selectedEntity.id ?? r.selectedEntity.entity?.id ?? null) : null;
  const batchHeads = zoom >= 4.2;
  const agFrame = r.simulation.agentsFrame;

  if (agFrame) {
    let visibleCount = 0;
    if (zoom >= 8.0 && agFrame.count > 0) {
      for (let i = 0; i < agFrame.count; i++) {
        if ((agFrame.flags0[i] & 1) === 0) continue;
        const ax = agFrame.x[i];
        const ay = agFrame.y[i];
        if (ax >= startX - 2 && ax <= endX + 2 && ay >= startY - 2 && ay <= endY + 2) {
          visibleCount++;
          if (visibleCount > 350) break;
        }
      }
    }
    const useBatch = zoom < 8.0 || visibleCount > 350;
    const scratchAgent = r._scratchAgent || (r._scratchAgent = {});
    const palette = r.simulation.palette || [];

    for (let i = 0; i < agFrame.count; i++) {
      const f0 = agFrame.flags0[i];
      if ((f0 & 1) === 0) continue;
      const ax = agFrame.x[i];
      const ay = agFrame.y[i];
      if (ax < startX - 2 || ax > endX + 2 || ay < startY - 2 || ay > endY + 2) continue;
      const coords = r.getPackedCoords ? r.getPackedCoords(ax, ay, agFrame.prevX[i], agFrame.prevY[i]) : { x: ax, y: ay };
      r.worldToScreenFast(coords.x, coords.y, 20, screenBuf);
      const isFlying = (f0 & (1 << 11)) !== 0;
      const isTank = (f0 & (1 << 10)) !== 0;
      const isMonarch = (f0 & (1 << 1)) !== 0;
      const isMilitary = (f0 & (1 << 2)) !== 0;
      const isRaider = (f0 & (1 << 3)) !== 0;
      const jobIdx = (f0 >>> 16) & 0x1f;
      const isSelected = selectedId != null && agFrame.id[i] === selectedId;

      if (!useBatch || isMonarch || isMilitary || isRaider || isTank || isFlying || jobIdx === 8 || isSelected) {
        fillScratchAgentFromPacked(agFrame, i, palette, scratchAgent);
        render25DAgent(r, scratchAgent, screenBuf, 20);
      } else {
        pushCrowdBatchPip(crowdPool, getCrowdBucketFromFlags(f0), screenBuf.x, screenBuf.y, batchHeads);
      }
    }
    flushCrowdBatch(ctx, crowdPool, zoom, false);
  } else if (r.simulation.agents) {
    const agList = r.simulation.agents;
    let visibleCount = 0;
    if (zoom >= 8.0 && agList.length > 0) {
      for (let i = 0; i < agList.length; i++) {
        const a = agList[i];
        if (!a.alive) continue;
        if (a.x >= startX - 2 && a.x <= endX + 2 && a.y >= startY - 2 && a.y <= endY + 2) {
          visibleCount++;
          if (visibleCount > 350) break;
        }
      }
    }
    const useBatch = zoom < 8.0 || visibleCount > 350;
    for (let i = 0; i < agList.length; i++) {
      const a = agList[i];
      if (!a.alive) continue;
      if (a.x < startX - 2 || a.x > endX + 2 || a.y < startY - 2 || a.y > endY + 2) continue;
      const coords = r.getEntityRenderCoords(a);
      r.worldToScreenFast(coords.x, coords.y, 20, screenBuf);
      const combatRole = a.combatRole || a.combat?.weaponType;
      const isFlying = combatRole === "plane" || a.combat?.isFlying;
      const isPriority =
        a.isMonarch ||
        a.militaryDuty ||
        a.job === "soldier" ||
        a.isExternalRaider ||
        combatRole === "tank" ||
        isFlying ||
        (selectedId != null && a.id === selectedId);
      if (!useBatch || isPriority) {
        render25DAgent(r, a, screenBuf, 20);
      } else {
        pushCrowdBatchPip(crowdPool, getCrowdBucketFromAgent(a), screenBuf.x, screenBuf.y, batchHeads);
      }
    }
    flushCrowdBatch(ctx, crowdPool, zoom, false);
  }

  renderSpectralSpirits(r);
  renderDiplomacyLines(r);
  renderSettlementTerritories(r);
  renderMapLensOverlay(r);
  renderSkullMonuments(r, startX, endX, startY, endY);
  renderWarbandMarkers(r);
  renderCombatEffects(r);
  renderBattleClashBeacons(r);
  renderCombatSpeechBubbles(r);
  renderKingdomActionBadges(r);
}
