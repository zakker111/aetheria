// Terrain, Sky, Water, Rivers, Roads, Bridges & Hazard Tile Rendering Pass (2.5D Isometric).

const TERRAIN_CHUNK_SIZE = 16;
const MAX_TERRAIN_CACHE_BYTES = 64 * 1024 * 1024; // 64 MB LRU budget

const SHIMMER_STEPS = 8;
const OCEAN_CHANNEL_FILLS = Array.from({ length: SHIMMER_STEPS }, (_, i) => {
  const s = (i + 0.5) / SHIMMER_STEPS;
  return `rgba(24, 144, 210, ${(0.72 + 0.12 * s).toFixed(3)})`;
});
const OCEAN_STILL_FILLS = Array.from({ length: SHIMMER_STEPS }, (_, i) => {
  const s = (i + 0.5) / SHIMMER_STEPS;
  return `rgba(14, 116, 184, ${(0.72 + 0.1 * s).toFixed(3)})`;
});
const CHANNEL_STROKES = Array.from({ length: SHIMMER_STEPS }, (_, i) => {
  const s = (i + 0.5) / SHIMMER_STEPS;
  return `rgba(224, 242, 254, ${(0.22 + 0.2 * s).toFixed(3)})`;
});
const STILL_STROKES = Array.from({ length: SHIMMER_STEPS }, (_, i) => {
  const s = (i + 0.5) / SHIMMER_STEPS;
  return `rgba(255, 255, 255, ${(0.28 * s).toFixed(3)})`;
});
const RIVER_FILLS = Array.from({ length: SHIMMER_STEPS }, (_, i) => {
  const s = (i + 0.5) / SHIMMER_STEPS;
  return `rgba(56, 189, 248, ${(0.65 + 0.2 * s).toFixed(3)})`;
});

const HAZARD_STEPS = 16;
const SCORCH_FILLS = Array.from({ length: HAZARD_STEPS }, (_, i) => {
  const a = 0.15 + (i / (HAZARD_STEPS - 1)) * 0.70;
  return `rgba(28, 25, 23, ${a.toFixed(3)})`;
});
const RAD_FILLS = Array.from({ length: HAZARD_STEPS }, (_, i) => {
  const a = 0.08 + (i / (HAZARD_STEPS - 1)) * 0.54;
  return `rgba(132, 204, 22, ${a.toFixed(3)})`;
});

export function lerpColor(c1, c2, t) {
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * t);
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * t);
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

export function renderSkyAndBackdrop(r) {
  const time = r.simulation?.clock?.getTime() || { hours: 12 };
  const h = time.hours;

  // Four sky keyframe palettes across 24 hours (Midnight, Dawn, Noon, Dusk)
  const palettes = [
    { h: 0,  top: [2, 6, 23],    btm: [15, 23, 42] },   // Deep Midnight
    { h: 6,  top: [49, 16, 63],  btm: [120, 53, 15] },  // Dawn Amber-Rose
    { h: 12, top: [2, 132, 199], btm: [56, 189, 248] }, // Midday Cerulean
    { h: 18, top: [30, 27, 75],  btm: [154, 52, 18] },  // Sunset Flame-Violet
    { h: 24, top: [2, 6, 23],    btm: [15, 23, 42] }    // Midnight Wrap
  ];

  let k = 0;
  while (k < palettes.length - 1 && h >= palettes[k + 1].h) {
    k++;
  }
  const p1 = palettes[k];
  const p2 = palettes[k + 1] || palettes[k];
  const span = p2.h - p1.h;
  const rawT = span > 0 ? (h - p1.h) / span : 0;
  const t = rawT * rawT * (3 - 2 * rawT); // Smoothstep curve

  const topColor = lerpColor(p1.top, p2.top, t);
  const btmColor = lerpColor(p1.btm, p2.btm, t);

  const grad = r.ctx.createLinearGradient(0, 0, 0, r.canvas.height);
  grad.addColorStop(0, topColor);
  grad.addColorStop(1, btmColor);
  r.ctx.fillStyle = grad;
  r.ctx.fillRect(0, 0, r.canvas.width, r.canvas.height);
}

/**
 * Biome Palette with elevation tinting and slope sunlight.
 */
export function getBiomeColor(r, biome, elevation, sunFactor) {
  const qSun = (sunFactor * 10) | 0;
  const qElev = ((elevation / 10) | 0) * 10;
  const key = `${biome}_${qElev}_${qSun}`;
  let cached = r._biomeColorCache[key];
  if (cached) return cached;

  let base = [22, 163, 74]; // grassland

  switch (biome) {
    case "water":
      base = [30, 58, 138];
      break;
    case "beach":
      base = [254, 243, 199];
      break;
    case "grassland":
      base = [34, 197, 94];
      break;
    case "forest":
      base = [21, 128, 61];
      break;
    case "mountain":
      base = elevation > 85 ? [240, 249, 255] : elevation > 70 ? [214, 211, 209] : [120, 113, 108];
      break;
    case "snow":
      base = [240, 249, 255];
      break;
    case "desert":
      base = [251, 191, 36];
      break;
    case "tundra":
      base = [168, 162, 158];
      break;
    case "savanna":
      base = [132, 204, 22];
      break;
    case "jungle":
      base = [6, 95, 70];
      break;
  }

  const factor = qSun / 10;
  const cr = Math.min(255, (base[0] * factor) | 0);
  const cg = Math.min(255, (base[1] * factor) | 0);
  const cb = Math.min(255, (base[2] * factor) | 0);
  cached = `rgb(${cr},${cg},${cb})`;
  r._biomeColorCache[key] = cached;
  return cached;
}

export function getCliffColor(r, biome, factor) {
  const qFactor = (factor * 10) | 0;
  const key = `cliff_${qFactor}`;
  let cached = r._biomeColorCache[key];
  if (cached) return cached;

  const f = qFactor / 10;
  const cr = (80 * f) | 0;
  const cg = (75 * f) | 0;
  const cb = (71 * f) | 0;
  cached = `rgb(${cr},${cg},${cb})`;
  r._biomeColorCache[key] = cached;
  return cached;
}

function drawTerrainTileRange(r, ctx, x0, x1, y0, y1, originX, originY, zoom, tilt, hScale) {
  const world = r.world;
  const w = world.width;
  const h = world.height;
  const tileW = zoom * 2.8;
  const tileH = tileW * tilt;
  const halfW = tileW * 0.5;
  const halfH = tileH * 0.5;
  const hFactor = zoom * hScale * 0.22;

  const minD = x0 + y0;
  const maxD = x1 + y1;

  for (let d = minD; d <= maxD; d++) {
    const startX = Math.max(x0, d - y1);
    const endX = Math.min(x1, d - y0);

    for (let x = startX; x <= endX; x++) {
      const y = d - x;
      const idx = y * w + x;
      const biome = world.biome ? world.biome[idx] : "grassland";

      const zN = r.getTileElevation(x, y);
      const zE = r.getTileElevation(x + 1, y);
      const zS = r.getTileElevation(x + 1, y + 1);
      const zW = r.getTileElevation(x, y + 1);

      const dx0 = x - x0;
      const dy0 = y - y0;
      const dx1 = dx0 + 1;
      const dy1 = dy0 + 1;

      const pNx = originX + (dx0 - dy0) * halfW;
      const pNy = originY + (dx0 + dy0) * halfH - (zN - 20) * hFactor;

      const pEx = originX + (dx1 - dy0) * halfW;
      const pEy = originY + (dx1 + dy0) * halfH - (zE - 20) * hFactor;

      const pSx = originX + (dx1 - dy1) * halfW;
      const pSy = originY + (dx1 + dy1) * halfH - (zS - 20) * hFactor;

      const pWx = originX + (dx0 - dy1) * halfW;
      const pWy = originY + (dx0 + dy1) * halfH - (zW - 20) * hFactor;

      const southZ = y + 1 < h ? zW : 0;
      const southZ2 = (y + 1 < h && x + 1 < w) ? zS : 0;

      if ((zW - southZ) >= 2 || (zS - southZ2) >= 2) {
        const dropZ_W = southZ > 0 ? southZ : 0;
        const dropZ_S = southZ2 > 0 ? southZ2 : 0;
        const pW_dropY = originY + (dx0 + dy1) * halfH - (dropZ_W - 20) * hFactor;
        const pS_dropY = originY + (dx1 + dy1) * halfH - (dropZ_S - 20) * hFactor;

        ctx.beginPath();
        ctx.moveTo(pWx, pWy);
        ctx.lineTo(pSx, pSy);
        ctx.lineTo(pSx, pS_dropY);
        ctx.lineTo(pWx, pW_dropY);
        ctx.closePath();
        ctx.fillStyle = getCliffColor(r, biome, 0.65);
        ctx.fill();
      }

      const eastZ = x + 1 < w ? zE : 0;
      if ((zE - eastZ) >= 2 || (zS - southZ2) >= 2) {
        const dropZ_E = eastZ > 0 ? eastZ : 0;
        const dropZ_S = southZ2 > 0 ? southZ2 : 0;
        const pE_dropY = originY + (dx1 + dy0) * halfH - (dropZ_E - 20) * hFactor;
        const pS_dropY = originY + (dx1 + dy1) * halfH - (dropZ_S - 20) * hFactor;

        ctx.beginPath();
        ctx.moveTo(pEx, pEy);
        ctx.lineTo(pSx, pSy);
        ctx.lineTo(pSx, pS_dropY);
        ctx.lineTo(pEx, pE_dropY);
        ctx.closePath();
        ctx.fillStyle = getCliffColor(r, biome, 0.82);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.moveTo(pNx, pNy);
      ctx.lineTo(pEx, pEy);
      ctx.lineTo(pSx, pSy);
      ctx.lineTo(pWx, pWy);
      ctx.closePath();

      const slopeX = (zE + zS) - (zN + zW);
      const slopeY = (zW + zS) - (zN + zE);
      const sunFactor = 1.0 - (slopeX * 0.008) - (slopeY * 0.008);
      const clampedSun = sunFactor < 0.65 ? 0.65 : sunFactor > 1.35 ? 1.35 : sunFactor;

      ctx.fillStyle = getBiomeColor(r, biome, zN, clampedSun);
      ctx.fill();
    }
  }
}

function buildTerrainChunk(r, cx, cy, renderZoom, zKey) {
  const world = r.world;
  const w = world.width;
  const h = world.height;
  const tilt = r.camera.tilt;
  const hScale = r.camera.heightScale;

  const x0 = cx * TERRAIN_CHUNK_SIZE;
  const y0 = cy * TERRAIN_CHUNK_SIZE;
  const bx1 = Math.min(w - 1, x0 + TERRAIN_CHUNK_SIZE);
  const by1 = Math.min(h - 1, y0 + TERRAIN_CHUNK_SIZE);

  let minZ = 100;
  let maxZ = 0;
  const maxScanX = Math.min(w - 1, bx1 + 1);
  const maxScanY = Math.min(h - 1, by1 + 1);
  for (let sy = y0; sy <= maxScanY; sy++) {
    for (let sx = x0; sx <= maxScanX; sx++) {
      const z = r.getTileElevation(sx, sy);
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }

  const tileW = renderZoom * 2.8;
  const halfW = tileW * 0.5;
  const halfH = halfW * tilt;
  const hFactor = renderZoom * hScale * 0.22;

  const spanX = bx1 - x0 + 1;
  const spanY = by1 - y0 + 1;
  const minRelX = -spanY * halfW - 2;
  const maxRelX = spanX * halfW + 2;
  const padTop = Math.ceil(Math.max(0, maxZ - 20) * hFactor) + 4;
  const padBot = Math.ceil(Math.max(0, 20 - minZ) * hFactor) + 4;

  const canvasW = Math.max(4, Math.ceil(maxRelX - minRelX));
  const canvasH = Math.max(4, Math.ceil((spanX + spanY) * halfH + padTop + padBot));
  const ox = -minRelX;
  const oy = padTop;

  const offscreen = document.createElement("canvas");
  offscreen.width = canvasW;
  offscreen.height = canvasH;
  const cCtx = offscreen.getContext("2d");

  drawTerrainTileRange(r, cCtx, x0, bx1, y0, by1, ox, oy, renderZoom, tilt, hScale);

  const bytes = canvasW * canvasH * 4;
  const chunkId = cy * 1024 + cx;
  const exactKey = zKey * 1048576 + chunkId;
  const entry = {
    cx,
    cy,
    zKey,
    zoom: renderZoom,
    world,
    canvas: offscreen,
    ox,
    oy,
    w: canvasW,
    h: canvasH,
    bytes,
    exactKey,
  };

  if (!r._terrainChunks) r._terrainChunks = new Map();
  if (!r._terrainChunksLatest) r._terrainChunksLatest = new Map();
  const prev = r._terrainChunks.get(exactKey);
  if (prev) {
    r._terrainCacheBytes = (r._terrainCacheBytes || 0) - prev.bytes;
    r._terrainChunks.delete(exactKey);
  }
  r._terrainChunks.set(exactKey, entry);
  r._terrainChunksLatest.set(chunkId, entry);
  r._terrainCacheBytes = (r._terrainCacheBytes || 0) + bytes;

  while (r._terrainCacheBytes > MAX_TERRAIN_CACHE_BYTES && r._terrainChunks.size > 1) {
    const oldestKey = r._terrainChunks.keys().next().value;
    const oldest = r._terrainChunks.get(oldestKey);
    r._terrainChunks.delete(oldestKey);
    if (oldest) {
      r._terrainCacheBytes -= oldest.bytes;
      const latestId = oldest.cy * 1024 + oldest.cx;
      if (r._terrainChunksLatest.get(latestId) === oldest) {
        r._terrainChunksLatest.delete(latestId);
      }
    }
  }

  return entry;
}

/**
 * Renders 2.5D elevated terrain tiles, facets, slope shading, and 3D vertical drop cliffs.
 * Uses 16x16 offscreen canvas chunk caching in browser environments with seamless bleed tiles.
 */
export function render25DTerrain(r, minX, maxX, minY, maxY) {
  const world = r.world;
  if (!world) return;
  const zoom = r.camera.zoom;
  const tilt = r.camera.tilt;
  const hScale = r.camera.heightScale;

  if (typeof document === "undefined") {
    const centerX = r.canvas.width * 0.5;
    const centerY = r.canvas.height * 0.5;
    const tileW = zoom * 2.8;
    const tileH = tileW * tilt;
    const originX = centerX + (-r.camera.x + r.camera.y) * (tileW * 0.5);
    const originY = centerY + (-r.camera.x - r.camera.y) * (tileH * 0.5);
    drawTerrainTileRange(r, r.ctx, minX, maxX, minY, maxY, originX, originY, zoom, tilt, hScale);
    return;
  }

  if (
    r._terrainCachedWorld !== world ||
    r._terrainCachedSeed !== world.seed ||
    r._terrainCachedHScale !== hScale ||
    r._terrainCachedTilt !== tilt
  ) {
    if (r._terrainChunks) r._terrainChunks.clear();
    if (r._terrainChunksLatest) r._terrainChunksLatest.clear();
    r._terrainCacheBytes = 0;
    r._terrainCachedWorld = world;
    r._terrainCachedSeed = world.seed;
    r._terrainCachedHScale = hScale;
    r._terrainCachedTilt = tilt;
  }

  const ctx = r.ctx;
  const w = world.width;
  const h = world.height;
  const centerX = r.canvas.width * 0.5;
  const centerY = r.canvas.height * 0.5;
  const canvasW = r.canvas.width;
  const canvasH = r.canvas.height;
  const tileW = zoom * 2.8;
  const halfW = tileW * 0.5;
  const halfH = halfW * tilt;
  const hFactor = zoom * hScale * 0.22;
  const camX = r.camera.x;
  const camY = r.camera.y;

  const targetZoom = r.camera.targetZoom ?? zoom;
  const isZooming = Math.abs(targetZoom - zoom) > 0.02;
  const zKey = Math.max(4, Math.round(zoom * 4));
  const cacheZoom = zKey * 0.25;

  const minCX = Math.max(0, minX >> 4);
  const maxCX = Math.min((w - 1) >> 4, maxX >> 4);
  const minCY = Math.max(0, minY >> 4);
  const maxCY = Math.min((h - 1) >> 4, maxY >> 4);

  const minChunkD = minCX + minCY;
  const maxChunkD = maxCX + maxCY;

  for (let cd = minChunkD; cd <= maxChunkD; cd++) {
    const startCX = Math.max(minCX, cd - maxCY);
    const endCX = Math.min(maxCX, cd - minCY);

    for (let cx = startCX; cx <= endCX; cx++) {
      const cy = cd - cx;
      const x0 = cx * TERRAIN_CHUNK_SIZE;
      const y0 = cy * TERRAIN_CHUNK_SIZE;
      const dx0 = x0 - camX;
      const dy0 = y0 - camY;
      const screenOriginX = centerX + (dx0 - dy0) * halfW;
      const screenOriginY = centerY + (dx0 + dy0) * halfH;

      // Coarse viewport bounds check before building/drawing chunk
      const approxMinX = screenOriginX - 17 * halfW;
      const approxMaxX = screenOriginX + 17 * halfW;
      const approxMinY = screenOriginY - 120 * hFactor;
      const approxMaxY = screenOriginY + 34 * halfH + 25 * hFactor;
      if (approxMaxX < -24 || approxMinX > canvasW + 24 || approxMaxY < -24 || approxMinY > canvasH + 24) {
        continue;
      }

      const chunkId = cy * 1024 + cx;
      const exactKey = zKey * 1048576 + chunkId;
      let chunk = r._terrainChunks ? r._terrainChunks.get(exactKey) : null;
      if (chunk) {
        // Refresh MRU position
        r._terrainChunks.delete(exactKey);
        r._terrainChunks.set(exactKey, chunk);
      } else if (isZooming && r._terrainChunksLatest) {
        chunk = r._terrainChunksLatest.get(chunkId) || null;
      }
      if (!chunk) {
        chunk = buildTerrainChunk(r, cx, cy, cacheZoom, zKey);
      }

      const scale = zoom / chunk.zoom;
      if (Math.abs(scale - 1) < 1e-4) {
        ctx.drawImage(chunk.canvas, screenOriginX - chunk.ox, screenOriginY - chunk.oy);
      } else {
        ctx.drawImage(
          chunk.canvas,
          screenOriginX - chunk.ox * scale,
          screenOriginY - chunk.oy * scale,
          chunk.w * scale,
          chunk.h * scale
        );
      }
    }
  }
}

/**
 * Water bodies & glistening rivers in 2.5D.
 */
export function render25DWaterAndRivers(r, minX, maxX, minY, maxY) {
  const world = r.world;
  if (!world || (!world.biome && !world.riverFlow)) return;
  const ctx = r.ctx;
  const zoom = r.camera.zoom;
  const now = r._frameNow;
  const w = world.width;
  const centerX = r.canvas.width * 0.5;
  const centerY = r.canvas.height * 0.5;
  const canvasW = r.canvas.width;
  const canvasH = r.canvas.height;
  const tileW = zoom * 2.8;
  const halfW = tileW * 0.5;
  const halfH = halfW * r.camera.tilt;
  const hFactor = zoom * r.camera.heightScale * 0.22;
  const camX = r.camera.x;
  const camY = r.camera.y;
  const biomes = world.biome;
  const riverFlows = world.riverFlow;
  const iceTiles = world._winterIceActive ? world.iceTiles : null;
  const timePhase = now * 0.003;

  for (let y = minY; y <= maxY; y++) {
    const rowBase = y * w;
    for (let x = minX; x <= maxX; x++) {
      const idx = rowBase + x;
      const isOceanLake = biomes ? biomes[idx] === "water" : false;
      const riverFlow = riverFlows ? riverFlows[idx] : 0;
      const hasRiver = riverFlow > 0.28 && !isOceanLake;
      const isFrozen = iceTiles ? iceTiles[idx] > 0 : false;

      if (!isOceanLake && !hasRiver && !isFrozen) continue;

      const elev = isOceanLake ? 14 : r.getTileElevation(x, y);
      const dropElev = (elev - 20) * hFactor;
      const dx0 = x - camX, dy0 = y - camY;
      const dx1 = dx0 + 1, dy1 = dy0 + 1;

      const pNx = centerX + (dx0 - dy0) * halfW;
      const pNy = centerY + (dx0 + dy0) * halfH - dropElev;
      const pEx = centerX + (dx1 - dy0) * halfW;
      const pEy = centerY + (dx1 + dy0) * halfH - dropElev;
      const pSx = centerX + (dx1 - dy1) * halfW;
      const pSy = centerY + (dx1 + dy1) * halfH - dropElev;
      const pWx = centerX + (dx0 - dy1) * halfW;
      const pWy = centerY + (dx0 + dy1) * halfH - dropElev;

      if (pEx < -16 || pWx > canvasW + 16 || pSy < -16 || pNy > canvasH + 16) {
        continue;
      }

      ctx.beginPath();
      ctx.moveTo(pNx, pNy);
      ctx.lineTo(pEx, pEy);
      ctx.lineTo(pSx, pSy);
      ctx.lineTo(pWx, pWy);
      ctx.closePath();

      if (isFrozen) {
        ctx.fillStyle = "rgba(186, 230, 253, 0.78)";
        ctx.fill();
        if (zoom >= 4.5) {
          ctx.strokeStyle = "rgba(240, 249, 255, 0.72)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo((pNx + pWx) * 0.5, (pNy + pWy) * 0.5);
          ctx.lineTo((pEx + pSx) * 0.5, (pEy + pSy) * 0.5);
          ctx.stroke();
        }
        continue;
      }

      const sinVal = Math.sin(timePhase + x * 1.5 + y * 2.1);
      const shimmerNorm = 0.5 + 0.5 * sinVal;
      const sIdx = shimmerNorm >= 1 ? SHIMMER_STEPS - 1 : shimmerNorm <= 0 ? 0 : (shimmerNorm * SHIMMER_STEPS) | 0;
      if (isOceanLake) {
        const isFlowingChannel = riverFlow >= 0.45;
        ctx.fillStyle = isFlowingChannel ? OCEAN_CHANNEL_FILLS[sIdx] : OCEAN_STILL_FILLS[sIdx];
        ctx.fill();

        if (zoom >= 5 && (isFlowingChannel || (zoom >= 6 && sIdx >= 5))) {
          ctx.strokeStyle = isFlowingChannel ? CHANNEL_STROKES[sIdx] : STILL_STROKES[sIdx];
          ctx.lineWidth = isFlowingChannel ? Math.max(1, zoom * 0.1) : 1;
          ctx.beginPath();
          ctx.moveTo((pNx + pWx) * 0.5, (pNy + pWy) * 0.5);
          ctx.lineTo((pEx + pSx) * 0.5, (pEy + pSy) * 0.5);
          ctx.stroke();
        }
      } else if (hasRiver) {
        ctx.fillStyle = RIVER_FILLS[sIdx];
        ctx.fill();

        if (zoom >= 5) {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
          ctx.lineWidth = Math.max(1, zoom * 0.12);
          ctx.beginPath();
          ctx.moveTo((pNx + pSx) * 0.5 - 2, (pNy + pSy) * 0.5);
          ctx.lineTo((pNx + pSx) * 0.5 + 2, (pNy + pSy) * 0.5);
          ctx.stroke();
        }
      }
    }
  }
}

/**
 * 2.5D Roads, desire-paths, bridges, craters, radiation fallout, and burning ground.
 */
export function render25DRoadsAndBridges(r, minX, maxX, minY, maxY) {
  const world = r.world;
  if (!world) return;
  const bridges = world.bridgeTiles;
  const roads = world.roadTiles;
  const fires = world.fireTiles;
  const scorched = world.scorchedTiles;
  const craters = world.craterTiles;
  const rads = world.radiationTiles;
  if (!bridges && !roads && !fires && !scorched && !craters && !rads) return;

  const ctx = r.ctx;
  const zoom = r.camera.zoom;
  const w = world.width;
  const now = r._frameNow;
  const pN = r._pN, pE = r._pE, pS = r._pS, pW = r._pW, pTmp = r._pTmp;
  const footTraffic = world.footTraffic;
  const firePhase = now * 0.015;
  const radPhase = now * 0.006;

  for (let y = minY; y <= maxY; y++) {
    const rowBase = y * w;
    for (let x = minX; x <= maxX; x++) {
      const idx = rowBase + x;
      const isBridge = bridges ? bridges[idx] !== 0 : false;
      const roadTier = roads ? roads[idx] : 0;
      const isRoad = roadTier !== 0;
      const fireVal = fires ? fires[idx] : 0;
      const scorchVal = scorched ? scorched[idx] : 0;
      const craterVal = craters ? craters[idx] : 0;
      const radVal = rads ? rads[idx] : 0;
      if (!isBridge && !isRoad && fireVal <= 0 && scorchVal <= 0 && craterVal <= 0 && radVal <= 0) continue;

      const elev = r.getTileElevation(x, y);

      if (scorchVal > 0) {
        r.worldToScreenFast(x, y, elev, pN);
        r.worldToScreenFast(x + 1, y, elev, pE);
        r.worldToScreenFast(x + 1, y + 1, elev, pS);
        r.worldToScreenFast(x, y + 1, elev, pW);

        const sIdx = Math.min(HAZARD_STEPS - 1, Math.max(0, ((scorchVal / 255) * (HAZARD_STEPS - 1)) | 0));
        ctx.fillStyle = SCORCH_FILLS[sIdx];
        ctx.beginPath();
        ctx.moveTo(pN.x, pN.y);
        ctx.lineTo(pE.x, pE.y);
        ctx.lineTo(pS.x, pS.y);
        ctx.lineTo(pW.x, pW.y);
        ctx.closePath();
        ctx.fill();
      }

      if (craterVal > 0) {
        r.worldToScreenFast(x + 0.5, y + 0.5, elev, pTmp);
        const intensity = craterVal >= 220 ? 1 : craterVal / 220;
        const rx = Math.max(3, zoom * 0.72 * (0.65 + 0.35 * intensity));
        const ry = rx * 0.52;
        ctx.fillStyle = "rgba(15, 13, 12, 0.85)";
        ctx.beginPath();
        ctx.ellipse(pTmp.x, pTmp.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(87, 83, 78, 0.75)";
        ctx.lineWidth = Math.max(1, zoom * 0.08);
        ctx.beginPath();
        ctx.ellipse(pTmp.x, pTmp.y - 0.5, rx * 1.05, ry * 1.05, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (radVal > 0) {
        r.worldToScreenFast(x, y, elev, pN);
        r.worldToScreenFast(x + 1, y, elev, pE);
        r.worldToScreenFast(x + 1, y + 1, elev, pS);
        r.worldToScreenFast(x, y + 1, elev, pW);
        const radStrength = radVal >= 255 ? 1 : radVal / 255;
        const pulse = 0.75 + 0.25 * Math.sin(radPhase + x * 0.9 + y * 1.1);
        const norm = Math.min(1, radStrength * pulse);
        const rIdx = Math.min(HAZARD_STEPS - 1, Math.max(0, (norm * (HAZARD_STEPS - 1)) | 0));
        ctx.fillStyle = RAD_FILLS[rIdx];
        ctx.beginPath();
        ctx.moveTo(pN.x, pN.y);
        ctx.lineTo(pE.x, pE.y);
        ctx.lineTo(pS.x, pS.y);
        ctx.lineTo(pW.x, pW.y);
        ctx.closePath();
        ctx.fill();
      }

      if (isBridge) {
        r.worldToScreenFast(x, y, elev + 2, pN);
        r.worldToScreenFast(x + 1, y, elev + 2, pE);
        r.worldToScreenFast(x + 1, y + 1, elev + 2, pS);
        r.worldToScreenFast(x, y + 1, elev + 2, pW);

        ctx.fillStyle = "#854d0e";
        ctx.beginPath();
        ctx.moveTo(pN.x, pN.y);
        ctx.lineTo(pE.x, pE.y);
        ctx.lineTo(pS.x, pS.y);
        ctx.lineTo(pW.x, pW.y);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "#451a03";
        ctx.lineWidth = 1;
        ctx.stroke();

        if (zoom >= 6) {
          ctx.strokeStyle = "#a16207";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(pW.x, pW.y - 3);
          ctx.lineTo(pS.x, pS.y - 3);
          ctx.moveTo(pN.x, pN.y - 3);
          ctx.lineTo(pE.x, pE.y - 3);
          ctx.stroke();
        }
      } else if (isRoad) {
        if (roadTier >= 2) {
          r.worldToScreenFast(x + 0.08, y + 0.08, elev, pN);
          r.worldToScreenFast(x + 0.92, y + 0.08, elev, pE);
          r.worldToScreenFast(x + 0.92, y + 0.92, elev, pS);
          r.worldToScreenFast(x + 0.08, y + 0.92, elev, pW);

          ctx.fillStyle = "rgba(148, 163, 184, 0.9)";
          ctx.beginPath();
          ctx.moveTo(pN.x, pN.y);
          ctx.lineTo(pE.x, pE.y);
          ctx.lineTo(pS.x, pS.y);
          ctx.lineTo(pW.x, pW.y);
          ctx.closePath();
          ctx.fill();

          if (zoom >= 6) {
            ctx.strokeStyle = "rgba(226, 232, 240, 0.55)";
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        } else {
          r.worldToScreenFast(x + 0.15, y + 0.15, elev, pN);
          r.worldToScreenFast(x + 0.85, y + 0.15, elev, pE);
          r.worldToScreenFast(x + 0.85, y + 0.85, elev, pS);
          r.worldToScreenFast(x + 0.15, y + 0.85, elev, pW);

          const traffic = footTraffic ? footTraffic[idx] : 0;
          ctx.fillStyle = traffic >= 15 ? "rgba(180, 160, 130, 0.82)" : "rgba(195, 180, 155, 0.65)";
          ctx.beginPath();
          ctx.moveTo(pN.x, pN.y);
          ctx.lineTo(pE.x, pE.y);
          ctx.lineTo(pS.x, pS.y);
          ctx.lineTo(pW.x, pW.y);
          ctx.closePath();
          ctx.fill();
        }
      }

      if (fireVal > 0) {
        r.worldToScreenFast(x + 0.5, y + 0.5, elev, pTmp);
        const flicker = 0.6 + 0.4 * Math.sin(firePhase + x * 3.1 + y * 4.7);
        const fs = Math.max(4, zoom * 0.9 * flicker);
        const fx = pTmp.x;
        const fy = pTmp.y;

        ctx.fillStyle = "rgba(40, 10, 0, 0.65)";
        ctx.beginPath();
        ctx.ellipse(fx, fy, fs * 0.6, fs * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();

        const cy = fy - fs * 0.5;
        ctx.fillStyle = "rgba(220, 38, 38, 0.38)";
        ctx.beginPath();
        ctx.arc(fx, cy, fs * 0.85, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(249, 115, 22, 0.82)";
        ctx.beginPath();
        ctx.arc(fx, cy, fs * 0.55, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(255, 240, 120, 0.95)";
        ctx.beginPath();
        ctx.arc(fx, cy, fs * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
