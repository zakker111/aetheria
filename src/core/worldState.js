// World state management (doc 02: terrain truth, entity state, spatial indexes)
// Phase 8: Procedural Terrain & Hydrology - Milestone 8.1 & 8.2
import { RNG } from "./rng.js";

// Shared immutable result for empty spatial-index cells (avoids allocating a
// fresh array on every miss; callers only read/iterate it).
const EMPTY_CELL = Object.freeze([]);

// Canonical strict weak ordering for spatial-index entity IDs (numbers before
// string IDs like animal 'a21', avoiding NaN subtraction that corrupts sort order).
function _cmpEntityId(a, b) {
  const ia = a.id;
  const ib = b.id;
  if (typeof ia === 'number' && typeof ib === 'number') return ia - ib;
  if (typeof ia === 'number') return -1;
  if (typeof ib === 'number') return 1;
  return ia < ib ? -1 : (ia > ib ? 1 : 0);
}

export class WorldState {
  constructor(width = 160, height = 160, seed = Date.now(), options = {}) {
    this.width = width;
    this.height = height;
    this.seed = seed;
    this.worldConfig = options.worldConfig ? { ...options.worldConfig } : { terrainProfile: 'continents' };
    this.rng = new RNG(seed);

    // Phase 8: Enhanced terrain data with heightmap (0-100 scale)
    this.elevation = new Float32Array(width * height); // Height 0-100
    this.moisture = new Float32Array(width * height);
    this.temperature = new Float32Array(width * height);
    this.waterLevel = new Float32Array(width * height); // Water depth 0-10
    this.biome = new Array(width * height).fill('ocean'); // Biome type per tile
    
    // River data
    this.riverFlow = new Float32Array(width * height); // Water flow intensity
    this.isRiverSource = new Uint8Array(width * height); // River source markers

    // Road network: persistent ground layer (0/1 per tile). Emergent paths are
    // trampled by foot traffic; planned roads are stamped by InfrastructureSystem.
    this.roadTiles = new Uint8Array(width * height);
    // Foot-traffic heat map: counts tile entries; hot tiles become desire-paths.
    this.footTraffic = new Uint16Array(width * height);
    // Persistent fire ground layer: per-tile remaining burn ticks (0 = no fire)
    this.fireTiles = new Uint16Array(width * height);
    // Scorched earth layer: per-tile charring intensity (0 = pristine, 255 = charred ash)
    this.scorchedTiles = new Uint8Array(width * height);
    this._scorchedActive = false;
    // Blast crater layer: per-tile crater depth/rim intensity (0 = flat, 255 = deep crater)
    this.craterTiles = new Uint8Array(width * height);
    this._craterActive = false;
    // Nuclear fallout layer: per-tile radiation intensity (0 = safe, 255 = lethal fallout)
    this.radiationTiles = new Uint8Array(width * height);
    this._radiationActive = false;
    // Persistent battlefield monuments & razed city cairns (bounded, JSON-safe)
    this.skullMonuments = [];
    this.nextMonumentId = 1;
    this.bridgeTiles = new Uint8Array(width * height); // 1 = bridge deck (walkable over water)
    this._bridgeActive = false;
    this._roadActive = false;
    this.lakeTiles = new Uint8Array(width * height); // >0 = inland lake id (freezes in winter; rivers do not)
    this.iceTiles = new Uint8Array(width * height); // 1 = seasonal winter ice sheet on frozen lakes
    this._winterIceActive = false;

    // Spatial index for fast queries (doc 02: spatial indexes)
    this.spatialIndex = new Map();
    this.spatialGrid = new Array(width * height);
    // Shared per-tick perception scan cache (see _getScan). Never serialized;
    // always empty at tick boundaries because updateAgents() clears it.
    // Perf: epoch-stamped instead of clear-on-mutate. Mutating the spatial
    // index only bumps `_scanEpoch` (O(1)); entries carry the epoch they were
    // built under and are treated as misses when it doesn't match. The old
    // design cleared the whole Map on EVERY add/remove — with agents crossing
    // tiles constantly that thrashed the cache back to near-zero hit rate and
    // burned CPU rebuilding identical scans plus churned Map memory (GC).
    this._scanCache = new Map();
    this._scanBucketCache = new Map();
    this._agentScanCache = new Map();
    this._resourceScanCache = new Map();
    this._scanEpoch = 0;
    this._blockCols = Math.ceil(width / 4);
    const numBlocks = this._blockCols * Math.ceil(height / 4);
    this._blockCounts = new Uint16Array(numBlocks);
    this._agentBlockCounts = new Uint16Array(numBlocks);
    this._resBlockCounts = new Uint16Array(numBlocks);
    this._animalBlockCounts = new Uint16Array(numBlocks);
    this._resSpatialSeq = 0;
    this._bldSpatialSeq = 0;
    this._staticBucketCache = new Map();
    this._staticBucketResSeq = -1;
    this._staticBucketBldSeq = -1;
    this._persistentResCache = new Map();
    this._persistentResSeq = -1;
    this._radActiveCount = -1;
    // Sim clock is wired by Simulation after construction; used only to bound
    // cache growth across ticks (stale-by-epoch entries are pruned, never read).
    this.clock = null;
    this._scanCacheTick = -1;

    // Entity registry: id -> entity (O(1) lookups; kept in sync by add/removeFromSpatialIndex)
    this.entityRegistry = new Map();

    // Derived caches (doc 02: derived/temporary caches may be rebuilt)
    this._tilesCache = null;
    this.simulation = null;
    this.eventBus = null;

    if (!options.skipTerrain) {
      this.generateTerrain();
    }
  }

  // Compatibility getter for tests and external systems
  get tiles() {
    if (!this._tilesCache) {
      this._tilesCache = [];
      for (let y = 0; y < this.height; y++) {
        for (let x = 0; x < this.width; x++) {
          this._tilesCache.push(this.getTerrain(x, y));
        }
      }
    }
    return this._tilesCache;
  }

  // Helper to get single entity at tile
  getEntityAt(x, y) {
    const list = this.getEntitiesAt(x, y);
    return list && list.length > 0 ? list[0] : null;
  }

  // O(1) entity lookup by id (used by combat/religion/ui systems)
  getEntityById(id) {
    return this.entityRegistry.get(id) || null;
  }

  // Event bus triggering compatibility
  get events() {
    return {
      trigger: (eventName, data) => {
        const bus = this.eventBus || this.simulation?.eventBus;
        if (bus) {
          bus.emit(eventName, data);
        }
      }
    };
  }

  get agents() {
    return this.simulation ? this.simulation.agents : [];
  }

  get factions() {
    return this.simulation && this.simulation.factionSystem ? this.simulation.factionSystem.factions : new Map();
  }

  /**
   * Phase 8 Milestone 8.2: Improved noise generation with multiple octaves
   */
  generateTerrain() {
    // Step 1: Generate base elevation with multi-octave Perlin-like noise
    this.generateHeightmap();
    
    // Step 2: Generate moisture distribution
    this.generateMoisture();
    
    // Step 3: Calculate temperature based on latitude and elevation
    this.generateTemperature();
    
    // Step 4: Carve rivers from high points to edges
    this.carveRivers();
    
    // Step 5: Assign biomes based on elevation, moisture, temperature
    this.assignBiomes();
    
    // Step 6: Place resources based on biome
  }

  /**
   * Milestone 8.2: Generate heightmap using layered noise
   */
  generateHeightmap() {
    const baseFreq = 0.05; // Base frequency for continental shapes
    
    const profile = this.worldConfig?.terrainProfile || 'continents';
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = y * this.width + x;
        
        // Multi-octave noise for natural-looking continents
        let elevation = 0;
        let amplitude = 1.0;
        let frequency = baseFreq;
        let maxVal = 0;
        
        // 4 octaves of noise
        for (let o = 0; o < 4; o++) {
          elevation += this.smoothNoise(x * frequency, y * frequency) * amplitude;
          maxVal += amplitude;
          amplitude *= 0.5;
          frequency *= 2;
        }
        
        elevation /= maxVal; // Normalize to 0-1
        
        // Add continental shelf effect
        const distFromCenter = Math.sqrt(
          Math.pow((x - this.width/2) / (this.width/2), 2) + 
          Math.pow((y - this.height/2) / (this.height/2), 2)
        );
        const continentMask = Math.max(0, 1 - distFromCenter * 0.8);
        
        if (profile === 'archipelago') {
          const islandRidge = this.smoothNoise(x * 0.085 + 313, y * 0.085 + 313);
          elevation = elevation * 0.55 + islandRidge * 0.30 + continentMask * 0.15 - 0.12;
        } else if (profile === 'highlands') {
          const alpineRidge = this.smoothNoise(x * 0.065 + 719, y * 0.065 + 719);
          elevation = elevation * 0.58 + alpineRidge * 0.24 + continentMask * 0.18 + 0.14;
        } else {
          elevation = elevation * 0.7 + continentMask * 0.3;
        }
        
        this.elevation[idx] = Math.max(0, Math.min(100, elevation * 100)); // Scale to 0-100
      }
    }
  }

  /**
   * Milestone 8.2: Generate moisture map
   */
  generateMoisture() {
    const baseFreq = 0.08;
    
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = y * this.width + x;
        
        let moisture = 0;
        let amplitude = 1.0;
        let frequency = baseFreq;
        let maxVal = 0;
        
        for (let o = 0; o < 3; o++) {
          moisture += this.smoothNoise(x * frequency + 1000, y * frequency + 1000) * amplitude;
          maxVal += amplitude;
          amplitude *= 0.5;
          frequency *= 2;
        }
        
        moisture /= maxVal;
        this.moisture[idx] = Math.max(0, Math.min(1, moisture));
      }
    }
  }

  /**
   * Milestone 8.2: Generate temperature based on latitude and elevation
   */
  generateTemperature() {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = y * this.width + x;
        
        // Temperature decreases from equator (center) to poles (edges)
        const latFactor = Math.abs((y / this.height) - 0.5) * 2; // 0 at center, 1 at edges
        const baseTemp = 1.0 - latFactor * 0.6; // Warmer at equator
        
        // Temperature decreases with elevation
        const elevFactor = this.elevation[idx] / 100;
        const tempDrop = elevFactor * 0.4;
        
        // Add some noise
        const noise = (this.smoothNoise(x * 0.05, y * 0.05) - 0.5) * 0.2;
        
        this.temperature[idx] = Math.max(0, Math.min(1, baseTemp - tempDrop + noise));
      }
    }
  }

  /**
   * Milestone 8.4 + Watershed Hydrology: Major lakes connected naturally by meandering rivers
   */
  carveRivers() {
    const W = this.width;
    const H = this.height;
    this.lakeTiles.fill(0);
    const lakeGrid = this.lakeTiles;

    // 1. Carve major inland/valley lakes and record their watershed elevations
    const majorLakes = this.carveMajorLakes(lakeGrid);
    this.lakes = majorLakes;
    this.riverConnections = [];

    // Sort lakes from highest basin elevation to lowest so rivers drain naturally downhill
    const sortedLakes = [...majorLakes].sort((a, b) => b.baseElev - a.baseElev);

    // 2. Connect upper lakes to downstream lower lakes with natural meandering rivers
    const hasDownstream = new Set();
    // Track upstream ancestors per lake id so rivers never loop into an upstream feeder lake
    const upstreamMap = new Map(sortedLakes.map(l => [l.id, new Set()]));
    for (let i = 0; i < sortedLakes.length - 1; i++) {
      const upper = sortedLakes[i];
      let bestTarget = null;
      let bestScore = Infinity;

      // Prefer the nearest strictly lower lake, or nearest remaining lower-ranked lake
      for (let j = i + 1; j < sortedLakes.length; j++) {
        const lower = sortedLakes[j];
        const dist = Math.hypot(lower.x - upper.x, lower.y - upper.y);
        const dropBonus = Math.max(0, upper.baseElev - lower.baseElev) * 0.25;
        const score = dist - dropBonus;
        if (score < bestScore) {
          bestScore = score;
          bestTarget = lower;
        }
      }

      if (bestTarget) {
        const outlet = this.findLakeShorePoint(upper, upper.id, bestTarget.x, bestTarget.y, lakeGrid);
        const inlet = this.findLakeShorePoint(bestTarget, bestTarget.id, upper.x, upper.y, lakeGrid);
        const blockedLakes = upstreamMap.get(upper.id);
        const res = this.carveRiverChannel(outlet.x, outlet.y, inlet.x, inlet.y, {
          sourceLake: upper,
          targetLake: bestTarget,
          lakeGrid,
          blockedLakeIds: blockedLakes,
          startHalfWidth: 1.15,
          endHalfWidth: 1.55,
          flowStrength: 0.78,
          meanderRatio: 0.16
        });
        if (res && res.connected) {
          const actualToId = res.reachedLakeId || bestTarget.id;
          hasDownstream.add(upper.id);
          this.riverConnections.push({ fromLakeId: upper.id, toLakeId: actualToId });
          // Propagate upper and all its ancestors into actualToId's upstream set
          const targetUp = upstreamMap.get(actualToId);
          if (targetUp) {
            targetUp.add(upper.id);
            if (blockedLakes) {
              for (const ancId of blockedLakes) targetUp.add(ancId);
            }
          }
        }
      }
    }

    // 3. Carve natural outflow river(s) from terminal lake(s) toward map edge/sea
    const terminalLakes = sortedLakes.filter(l => !hasDownstream.has(l.id));
    if (terminalLakes.length === 0 && sortedLakes.length > 0) {
      terminalLakes.push(sortedLakes[sortedLakes.length - 1]);
    }
    for (const lake of terminalLakes.slice(0, 2)) {
      const edgeLeft = lake.x;
      const edgeRight = W - 1 - lake.x;
      const edgeTop = lake.y;
      const edgeBottom = H - 1 - lake.y;
      const minEdge = Math.min(edgeLeft, edgeRight, edgeTop, edgeBottom);
      let goalX = lake.x;
      let goalY = lake.y;
      if (minEdge === edgeLeft) goalX = 1;
      else if (minEdge === edgeRight) goalX = W - 2;
      else if (minEdge === edgeTop) goalY = 1;
      else goalY = H - 2;

      const outlet = this.findLakeShorePoint(lake, lake.id, goalX, goalY, lakeGrid);
      this.carveRiverChannel(outlet.x, outlet.y, goalX, goalY, {
        sourceLake: lake,
        targetLake: null,
        lakeGrid,
        startHalfWidth: 1.25,
        endHalfWidth: 1.85,
        flowStrength: 0.82,
        meanderRatio: 0.14
      });
    }

    // 4. Carve highland feeder streams that naturally join upper lakes or rivers
    const sources = [];
    const numSources = Math.max(4, Math.min(7, Math.floor((W * H) / 2300)));
    const margin = Math.max(4, Math.floor(Math.min(W, H) * 0.06));

    for (let attempt = 0; attempt < numSources * 8 && sources.length < numSources; attempt++) {
      const x = margin + Math.floor(this.rng.next() * Math.max(1, W - margin * 2));
      const y = margin + Math.floor(this.rng.next() * Math.max(1, H - margin * 2));
      const idx = y * W + x;

      if (this.elevation[idx] > 46 && this.moisture[idx] > 0.30 && this.waterLevel[idx] < 1.0) {
        const farEnough = sources.every(s => Math.hypot(s.x - x, s.y - y) > Math.min(W, H) * 0.16);
        if (farEnough) {
          sources.push({ x, y });
          this.isRiverSource[idx] = 1;
        }
      }
    }

    if (sources.length < 3) {
      for (let attempt = 0; attempt < 60 && sources.length < 3; attempt++) {
        const x = margin + Math.floor(this.rng.next() * Math.max(1, W - margin * 2));
        const y = margin + Math.floor(this.rng.next() * Math.max(1, H - margin * 2));
        const idx = y * W + x;
        if (this.elevation[idx] > 35 && this.waterLevel[idx] < 1.0) {
          sources.push({ x, y });
          this.isRiverSource[idx] = 1;
        }
      }
    }

    for (const source of sources) {
      let targetLake = null;
      let goalX = source.x < W * 0.5 ? 1 : W - 2;
      let goalY = source.y;
      const edgeDist = Math.min(source.x, W - 1 - source.x, source.y, H - 1 - source.y);
      if (edgeDist === source.x) { goalX = 1; goalY = source.y; }
      else if (edgeDist === W - 1 - source.x) { goalX = W - 2; goalY = source.y; }
      else if (edgeDist === source.y) { goalX = source.x; goalY = 1; }
      else { goalX = source.x; goalY = H - 2; }

      let bestDist = edgeDist * 1.45;
      for (const lake of majorLakes) {
        const d = Math.hypot(lake.x - source.x, lake.y - source.y);
        if (d >= lake.radius + 4 && d < bestDist) {
          bestDist = d;
          targetLake = lake;
        }
      }
      if (targetLake) {
        const inlet = this.findLakeShorePoint(targetLake, targetLake.id, source.x, source.y, lakeGrid);
        goalX = inlet.x;
        goalY = inlet.y;
      }

      this.carveRiverChannel(source.x, source.y, goalX, goalY, {
        sourceLake: null,
        targetLake,
        lakeGrid,
        startHalfWidth: 0.85,
        endHalfWidth: 1.45,
        flowStrength: 0.68,
        meanderRatio: 0.15,
        isFeederStream: true
      });
    }
  }

  /**
   * Carve 2-4 large organic inland lakes scaled to world dimensions.
   */
  carveMajorLakes(lakeGrid = null) {
    const W = this.width;
    const H = this.height;
    const minDim = Math.min(W, H);
    const numLakes = Math.max(2, Math.min(4, Math.floor((W * H) / 3600)));
    const margin = Math.max(10, Math.floor(minDim * 0.14));
    const minSpacing = minDim * 0.24;
    const lakes = [];

    for (let attempt = 0; attempt < 150 && lakes.length < numLakes; attempt++) {
      const cx = margin + Math.floor(this.rng.next() * Math.max(1, W - margin * 2));
      const cy = margin + Math.floor(this.rng.next() * Math.max(1, H - margin * 2));
      const idx = cy * W + cx;

      // Prefer natural lowlands / valley basins
      if (this.elevation[idx] > 58 && attempt < 95) continue;
      if (!lakes.every(l => Math.hypot(l.x - cx, l.y - cy) >= minSpacing)) continue;

      const baseR = Math.max(6, Math.floor(minDim * 0.072));
      const jitterR = Math.floor(this.rng.next() * Math.max(3, Math.floor(minDim * 0.036)));
      const radius = baseR + jitterR;
      const lakeId = lakes.length + 1;
      const baseElev = this.elevation[idx];

      this.createLake(cx, cy, radius, lakeId, lakeGrid);
      lakes.push({ id: lakeId, x: cx, y: cy, radius, baseElev });
    }

    return lakes;
  }

  /**
   * Locate an actual shoreline water tile on a lake facing a target point, preferring low rim terrain.
   */
  findLakeShorePoint(lake, lakeId, targetX, targetY, lakeGrid) {
    const W = this.width;
    const H = this.height;
    const baseAngle = Math.atan2(targetY - lake.y, targetX - lake.x);
    let bestX = Math.max(2, Math.min(W - 3, Math.round(lake.x + Math.cos(baseAngle) * lake.radius * 0.75)));
    let bestY = Math.max(2, Math.min(H - 3, Math.round(lake.y + Math.sin(baseAngle) * lake.radius * 0.75)));
    let bestScore = Infinity;

    const maxStep = Math.ceil(lake.radius * 1.45) + 2;
    for (let angleIdx = -3; angleIdx <= 3; angleIdx++) {
      const angle = baseAngle + angleIdx * 0.16;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      let lastWaterX = -1;
      let lastWaterY = -1;

      for (let step = 1; step <= maxStep; step++) {
        const px = Math.round(lake.x + cos * step);
        const py = Math.round(lake.y + sin * step);
        if (px < 2 || py < 2 || px >= W - 2 || py >= H - 2) break;
        const idx = py * W + px;
        const inLake = lakeGrid ? lakeGrid[idx] === lakeId : this.waterLevel[idx] >= 2.0;
        if (inLake) {
          lastWaterX = px;
          lastWaterY = py;
        } else if (lastWaterX >= 0) {
          // Found shoreline boundary tile (lastWaterX, lastWaterY is water, px, py is bank)
          const rimElev = this.elevation[idx];
          const anglePenalty = Math.abs(angleIdx) * 4.5;
          const score = rimElev + anglePenalty;
          if (score < bestScore) {
            bestScore = score;
            bestX = lastWaterX;
            bestY = lastWaterY;
          }
          break;
        }
      }
    }

    return { x: bestX, y: bestY };
  }

  /**
   * Carve a continuous, organically meandering river channel with soft riparian banks
   * and flared inlets/outlets so rivers link seamlessly with lakes and coasts.
   */
  carveRiverChannel(startX, startY, goalX, goalY, options = {}) {
    const W = this.width;
    const H = this.height;
    const {
      sourceLake = null,
      targetLake = null,
      lakeGrid = null,
      blockedLakeIds = null,
      startHalfWidth = 1.0,
      endHalfWidth = 1.6,
      flowStrength = 0.75,
      meanderRatio = 0.15,
      isFeederStream = false
    } = options;

    const totalDx = goalX - startX;
    const totalDy = goalY - startY;
    const totalDist = Math.max(1, Math.hypot(totalDx, totalDy));
    const fwdX = totalDx / totalDist;
    const fwdY = totalDy / totalDist;
    const perpX = -fwdY;
    const perpY = fwdX;

    const phase = this.rng.next() * Math.PI * 2;
    const amp = Math.min(7.5, Math.max(2.0, totalDist * meanderRatio));
    const cycles = Math.max(1.0, totalDist / 24);
    const maxSteps = Math.max(40, Math.floor(totalDist * 2.6) + 25);

    let x = startX;
    let y = startY;
    let lastDx = Math.round(fwdX);
    let lastDy = Math.round(fwdY);
    const visited = new Set();
    let steps = 0;
    let joinedWater = false;
    let reachedLakeId = 0;

    // Initial cove flare when exiting a source lake so the mouth opens organically
    if (sourceLake) {
      this._stampRiverTile(x, y, startHalfWidth + 0.45, Math.min(0.9, flowStrength + 0.06), true);
    }

    while (steps < maxSteps) {
      const idx = y * W + x;
      visited.add(idx);

      const proj = Math.max(0, Math.min(1, ((x - startX) * fwdX + (y - startY) * fwdY) / totalDist));
      const baseHalfWidth = startHalfWidth + (endHalfWidth - startHalfWidth) * proj;

      // Check if we hit an allowed destination lake or tributary confluence
      const hitLakeId = lakeGrid ? lakeGrid[idx] : 0;
      const isBlockedLake = blockedLakeIds && hitLakeId > 0 && blockedLakeIds.has(hitLakeId);
      const inOtherLake = hitLakeId > 0 && (!sourceLake || hitLakeId !== sourceLake.id) && !isBlockedLake;
      const hitExistingRiver = isFeederStream && steps > 6 && this.riverFlow[idx] >= 0.55 && hitLakeId === 0;

      // Stamp water channel and gentle sloped valley banks
      const isMouthFlare = inOtherLake || (targetLake && Math.hypot(x - goalX, y - goalY) < 2.8);
      this._stampRiverTile(
        x,
        y,
        isMouthFlare ? baseHalfWidth + 0.45 : baseHalfWidth,
        flowStrength,
        true
      );

      // Stop smoothly after penetrating 2 tiles into the destination lake water (flared inlet)
      if (inOtherLake && steps >= 3) {
        reachedLakeId = hitLakeId;
        const stepX = Math.max(1, Math.min(W - 2, Math.round(x + fwdX)));
        const stepY = Math.max(1, Math.min(H - 2, Math.round(y + fwdY)));
        this._stampRiverTile(stepX, stepY, baseHalfWidth + 0.55, flowStrength, false);
        if (targetLake) {
          const step2X = Math.max(1, Math.min(W - 2, Math.round(stepX + fwdX)));
          const step2Y = Math.max(1, Math.min(H - 2, Math.round(stepY + fwdY)));
          this._stampRiverTile(step2X, step2Y, baseHalfWidth + 0.45, flowStrength * 0.85, false);
        }
        joinedWater = true;
        break;
      }

      if (hitExistingRiver) {
        // Tributary confluence blends into the main river
        this._stampRiverTile(x, y, baseHalfWidth + 0.35, flowStrength, false);
        joinedWater = true;
        break;
      }

      // Reached target coordinates or map coastal edge
      if (x <= 1 || x >= W - 2 || y <= 1 || y >= H - 2) {
        joinedWater = true;
        break;
      }
      if (!targetLake && Math.hypot(x - goalX, y - goalY) <= 1.5) {
        joinedWater = true;
        break;
      }

      // Compute smooth meandering waypoint slightly ahead along the watershed corridor
      const lookProj = Math.min(1, proj + Math.min(0.18, 4.5 / totalDist));
      const envelope = Math.sin(Math.PI * lookProj);
      const wave = Math.sin(lookProj * Math.PI * 2 * cycles + phase) +
                   0.4 * Math.sin(lookProj * Math.PI * 4 * cycles + phase * 1.6);
      const lateralOffset = envelope * amp * wave * 0.65;

      let wpX = startX + fwdX * (lookProj * totalDist) + perpX * lateralOffset;
      let wpY = startY + fwdY * (lookProj * totalDist) + perpY * lateralOffset;
      if (targetLake && (lookProj > 0.86 || Math.hypot(goalX - x, goalY - y) < 6)) {
        wpX = targetLake.x;
        wpY = targetLake.y;
      }

      let bestScore = Infinity;
      let nextX = x;
      let nextY = y;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
          const nIdx = ny * W + nx;
          if (visited.has(nIdx)) continue;

          // Never turn back into our own source lake once we've exited the shoreline rim
          const nLakeId = lakeGrid ? lakeGrid[nIdx] : 0;
          if (sourceLake && steps >= 2 && nLakeId === sourceLake.id) continue;

          const distWp = Math.hypot(wpX - nx, wpY - ny);
          const elev = this.elevation[nIdx];
          const dot = dx * lastDx + dy * lastDy;

          // Gently pull toward allowed target lakes or river confluences; skirt around upstream lakes
          let waterPull = 0;
          if (nLakeId > 0) {
            if (blockedLakeIds && blockedLakeIds.has(nLakeId)) {
              waterPull = 45;
            } else if (!sourceLake || nLakeId !== sourceLake.id) {
              waterPull = -24;
            }
          } else if (isFeederStream && steps > 6 && this.riverFlow[nIdx] >= 0.55) {
            waterPull = -14;
          }

          const score = distWp * 1.15 + elev * 0.22 - dot * 0.85 + waterPull;
          if (score < bestScore) {
            bestScore = score;
            nextX = nx;
            nextY = ny;
          }
        }
      }

      if (nextX === x && nextY === y) {
        // Fallback unvisited check directly toward goal so river channels never break mid-valley
        let fallbackScore = Infinity;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
            const d = Math.hypot(goalX - nx, goalY - ny);
            const nIdx = ny * W + nx;
            if (!visited.has(nIdx) && d < fallbackScore) {
              fallbackScore = d;
              nextX = nx;
              nextY = ny;
            }
          }
        }
        if (nextX === x && nextY === y) break;
      }

      lastDx = nextX - x;
      lastDy = nextY - y;
      x = nextX;
      y = nextY;
      steps++;
    }

    return { connected: joinedWater || steps > 2, reachedLakeId };
  }

  /**
   * Stamp a river tile brush with navigable water core and gently sloped riparian banks.
   */
  _stampRiverTile(cx, cy, halfWidth, flowStrength, gradeBanks = true) {
    const W = this.width;
    const H = this.height;
    const bankOuter = gradeBanks ? halfWidth + 2.2 : halfWidth;
    const rCeil = Math.ceil(bankOuter);
    const coreSq = halfWidth * halfWidth;
    const outerSq = bankOuter * bankOuter;

    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const dSq = dx * dx + dy * dy;
        if (dSq > outerSq) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (tx < 0 || tx >= W || ty < 0 || ty >= H) continue;
        const idx = ty * W + tx;

        if (dSq <= coreSq) {
          this.riverFlow[idx] = Math.max(this.riverFlow[idx], flowStrength);
          this.waterLevel[idx] = Math.max(this.waterLevel[idx], 1.85);
          this.elevation[idx] = Math.min(this.elevation[idx], 13.0);
        } else if (gradeBanks && this.waterLevel[idx] < 1.4) {
          const dist = Math.sqrt(dSq);
          const bankT = Math.min(1, (dist - halfWidth) / 2.2);
          const targetBankElev = 17.5 + bankT * 14.5;
          if (this.elevation[idx] > targetBankElev) {
            this.elevation[idx] = this.elevation[idx] * 0.35 + targetBankElev * 0.65;
          }
          this.moisture[idx] = Math.min(1, this.moisture[idx] + (1 - bankT) * 0.25);
        }
      }
    }
  }

  /**
   * Legacy compatibility alias for single-river callers.
   */
  carveSingleRiver(startX, startY, majorLakes = [], isOutflow = false) {
    const W = this.width;
    const H = this.height;
    let goalX = startX < W * 0.5 ? 1 : W - 2;
    let goalY = startY;
    let targetLake = null;
    if (!isOutflow && majorLakes.length > 0) {
      let bestD = Infinity;
      for (const l of majorLakes) {
        const d = Math.hypot(l.x - startX, l.y - startY);
        if (d >= 10 && d < bestD) {
          bestD = d;
          targetLake = l;
          goalX = l.x;
          goalY = l.y;
        }
      }
    }
    return this.carveRiverChannel(startX, startY, goalX, goalY, { targetLake });
  }

  /**
   * Create an organic-shoreline lake at specified location with gently sloped banks.
   */
  createLake(centerX, centerY, radius, lakeId = 0, lakeGrid = null) {
    const outer = Math.ceil(radius * 1.35) + 3;
    for (let dy = -outer; dy <= outer; dy++) {
      for (let dx = -outer; dx <= outer; dx++) {
        const x = centerX + dx;
        const y = centerY + dy;
        if (x < 0 || x >= this.width || y < 0 || y >= this.height) continue;

        const dist = Math.hypot(dx, dy);
        // Layered organic shore variation via deterministic smoothNoise
        const n1 = this.smoothNoise(x * 0.18, y * 0.18);
        const n2 = this.smoothNoise(x * 0.36 + 73, y * 0.36 + 73);
        const effRadius = radius * (0.76 + 0.32 * n1 + 0.14 * n2);
        const idx = y * this.width + x;

        if (dist <= effRadius) {
          this.waterLevel[idx] = Math.max(this.waterLevel[idx], 2.2);
          this.riverFlow[idx] = Math.max(this.riverFlow[idx], 0.22);
          this.elevation[idx] = Math.min(this.elevation[idx], 12.5);
          this.biome[idx] = 'water';
          const targetGrid = lakeGrid || this.lakeTiles;
          if (targetGrid) targetGrid[idx] = lakeId > 0 ? lakeId : 1;
        } else if (dist <= effRadius + 3.0) {
          // Fertile gently sloped lakeshore rim
          const rimT = Math.min(1, (dist - effRadius) / 3.0);
          this.moisture[idx] = Math.min(1, this.moisture[idx] + (1 - rimT * 0.4) * 0.32);
          if (this.waterLevel[idx] < 1.4) {
            const targetBank = 16.5 + rimT * 15.0;
            if (this.elevation[idx] > targetBank) {
              this.elevation[idx] = this.elevation[idx] * 0.4 + targetBank * 0.6;
            }
          }
        }
      }
    }
  }

  /**
   * Milestone 8.3: Assign biomes based on elevation, moisture, and temperature
   */
  assignBiomes() {
    const isArchipelago = this.worldConfig?.terrainProfile === 'archipelago';
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = y * this.width + x;
        const elev = this.elevation[idx];
        const moist = this.moisture[idx];
        const temp = this.temperature[idx];
        const water = this.waterLevel[idx];
        const flow = this.riverFlow[idx];

        // Wide rivers, lakes, and archipelago ocean straits resolve to navigable 'water' biome
        if (water > 1.4 || flow >= 0.45 || (isArchipelago && elev < 24)) {
          this.biome[idx] = 'water';
          if (isArchipelago && elev < 24 && water < 1.5) {
            this.waterLevel[idx] = 2.0;
          }
        } else if (elev < 16) {
          this.biome[idx] = 'beach';
        } else if (elev > 80) {
          this.biome[idx] = temp < 0.3 ? 'snow' : 'mountain';
        } else if (elev > 60) {
          this.biome[idx] = 'highland';
        } else if (moist < 0.2) {
          this.biome[idx] = temp > 0.6 ? 'desert' : 'tundra';
        } else if (moist < 0.4) {
          this.biome[idx] = temp > 0.5 ? 'savanna' : 'grassland';
        } else if (moist > 0.7) {
          this.biome[idx] = temp > 0.6 ? 'jungle' : 'forest';
        } else {
          this.biome[idx] = 'grassland';
        }
      }
    }
  }

  /**
   * Place resources based on biome types
   */
  placeResources() {
    // Resource placement logic will be implemented in ResourceSystem
    // This method marks tiles as resource-rich for later spawning
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = y * this.width + x;
        const biome = this.biome[idx];
        
        // Mark resource potential (actual spawning done by ResourceSystem)
        if (biome === 'mountain' || biome === 'highland') {
          // Mountains have ore deposits
          if (this.rng.next() < 0.3) {
            // Mark for ore spawning
          }
        } else if (biome === 'forest' || biome === 'jungle') {
          // Forests have trees
          if (this.rng.next() < 0.6) {
            // Mark for wood spawning
          }
        } else if (biome === 'grassland' || biome === 'savanna') {
          // Plains have wheat/food
          if (this.rng.next() < 0.4) {
            // Mark for food spawning
          }
        } else if (biome === 'water') {
          // Water has fish
          if (this.rng.next() < 0.3) {
            // Mark for fish spawning
          }
        }
      }
    }
  }

  /**
   * Smooth noise function for terrain generation
   */
  smoothNoise(x, y) {
    // Get integer and fractional parts
    const intX = Math.floor(x);
    const intY = Math.floor(y);
    const fracX = x - intX;
    const fracY = y - intY;
    
    // Get corner values
    const v1 = this.hashNoise(intX, intY);
    const v2 = this.hashNoise(intX + 1, intY);
    const v3 = this.hashNoise(intX, intY + 1);
    const v4 = this.hashNoise(intX + 1, intY + 1);
    
    // Bilinear interpolation
    const i1 = v1 * (1 - fracX) + v2 * fracX;
    const i2 = v3 * (1 - fracX) + v4 * fracX;
    
    return i1 * (1 - fracY) + i2 * fracY;
  }

  /**
   * Hash-based noise for consistent random values
   */
  hashNoise(x, y) {
    const n = Math.sin(x * 12.9898 + y * 78.233 + this.seed) * 43758.5453;
    return n - Math.floor(n);
  }

  /**
   * Legacy noise functions for backward compatibility
   */
  noise(x, y) {
    const n = Math.sin(x * 12.9898 + this.seed) * 43758.5453;
    return n - Math.floor(n);
  }

  noise2D(x, y) {
    const n = Math.sin(x * 12.9898 + y * 78.233 + this.seed) * 43758.5453;
    return n - Math.floor(n);
  }

  getTerrain(x, y) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) {
      return null;
    }
    const idx = y * this.width + x;
    return {
      elevation: this.elevation[idx],
      moisture: this.moisture[idx],
      temperature: this.temperature[idx],
      waterLevel: this.waterLevel[idx],
      biome: this.biome[idx],
      riverFlow: this.riverFlow[idx],
      type: this.biome[idx] // Use pre-computed biome
    };
  }

  getTerrainType(elevation, moisture, temperature) {
    // Legacy function - use assignBiomes instead
    if (elevation < 25) return "water";
    if (elevation < 30) return "beach";
    if (elevation > 75) {
      return temperature < 0.3 ? "snow" : "mountain";
    }
    
    if (moisture < 0.2) {
      return temperature > 0.6 ? "desert" : "tundra";
    }
    if (moisture < 0.4) {
      return temperature > 0.5 ? "savanna" : "grassland";
    }
    if (moisture > 0.7) {
      return temperature > 0.6 ? "jungle" : "forest";
    }
    
    return "grassland";
  }

  isWalkable(x, y) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    const idx = y * this.width + x;
    if (this._bridgeActive && this.bridgeTiles && this.bridgeTiles[idx] === 1) return true;
    const b = this.biome[idx];
    if (b === undefined) return false;
    if (b === 'mountain' || b === 'water' || b === 'deep_water') return false;
    return !(this.waterLevel[idx] > 0.3);
  }

  isWaterTile(x, y) {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 0 || tx >= this.width || ty < 0 || ty >= this.height) return false;
    const idx = ty * this.width + tx;
    const b = this.biome[idx];
    if (b === 'water' || b === 'deep_water' || b === 'ocean' || b === 'lake' || b === 'river') return true;
    if (this.waterLevel[idx] > 0.3) return true;
    if (this.lakeTiles && this.lakeTiles[idx] > 0) return true;
    if (this.riverFlow && this.riverFlow[idx] > 0.05) return true;
    return false;
  }

  isBuildableLand(x, y) {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 0 || tx >= this.width || ty < 0 || ty >= this.height) return false;
    const idx = ty * this.width + tx;
    if (this._bridgeActive && this.bridgeTiles && this.bridgeTiles[idx] === 1) return false;
    const b = this.biome[idx];
    if (b === undefined || b === 'mountain') return false;
    return !this.isWaterTile(tx, ty);
  }

  countDryNeighbors(tx, ty, radius = 1) {
    let dry = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < 1 || ny < 1 || nx >= this.width - 1 || ny >= this.height - 1) continue;
        if (this.isBuildableLand(nx, ny)) dry++;
      }
    }
    return dry;
  }

  findNearestDryLand(cx, cy, maxRadius = 16, { minDryNeighbors = 0, margin = 2 } = {}) {
    const baseTx = Math.max(margin, Math.min(this.width - 1 - margin, Math.floor(cx)));
    const baseTy = Math.max(margin, Math.min(this.height - 1 - margin, Math.floor(cy)));
    for (let r = 0; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (r > 0 && Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const tx = baseTx + dx;
          const ty = baseTy + dy;
          if (tx < margin || ty < margin || tx >= this.width - margin || ty >= this.height - margin) continue;
          if (!this.isBuildableLand(tx, ty)) continue;
          if (minDryNeighbors > 0 && this.countDryNeighbors(tx, ty, 1) < minDryNeighbors) continue;
          return { tx, ty, x: tx + 0.5, y: ty + 0.5 };
        }
      }
    }
    return null;
  }

  isTilePassableForAgent(x, y, agent = null) {
    if (agent && (agent.combatRole === 'plane' || agent.combat?.isFlying)) {
      return x >= 1 && y >= 1 && x < this.width - 1 && y < this.height - 1;
    }
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const frozenIce = Boolean(
      this._winterIceActive &&
      ix >= 0 && iy >= 0 && ix < this.width && iy < this.height &&
      this.iceTiles[iy * this.width + ix] === 1
    );
    if (!frozenIce && !this.isWalkable(ix, iy)) return false;
    const fort = agent ? this.simulation?.fortificationSystem : null;
    if (fort && fort.segments && fort.segments.size > 0) {
      const wg = fort._wallGrid;
      if (wg && fort._wallGridW === this.width && ix >= 0 && iy >= 0 && ix < this.width && iy < this.height) {
        const code = wg[iy * this.width + ix];
        if (code === 0) return true;
        if (code === 1) return false;
      }
      if (fort.isBlockedForAgent(ix, iy, agent)) return false;
    }
    return true;
  }

  isFrozenIce(x, y) {
    if (!this._winterIceActive) return false;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return false;
    return this.iceTiles[iy * this.width + ix] === 1;
  }

  /**
   * Freeze inland lakes during deep winter (or blizzards) so citizens and
   * caravans can cross frozen lakes on foot, while rivers stay flowing and
   * unfrozen. Thaws cleanly when spring/clear weather returns.
   */
  updateSeasonalIce(season, weather = 'clear') {
    const shouldFreeze = season === 'winter' || weather === 'blizzard';
    if (!shouldFreeze) {
      if (this._winterIceActive) {
        this.iceTiles.fill(0);
        this._winterIceActive = false;
      }
      return false;
    }
    if (this._winterIceActive) return true;
    const len = this.width * this.height;
    let frozenCount = 0;
    for (let i = 0; i < len; i++) {
      const isLake = this.lakeTiles && this.lakeTiles[i] > 0 && this.biome[i] === 'water';
      if (isLake) {
        this.iceTiles[i] = 1;
        frozenCount++;
      } else {
        this.iceTiles[i] = 0;
      }
    }
    this._winterIceActive = frozenCount > 0;
    return this._winterIceActive;
  }

  // Bridge network accessors (persistent ground layer, survives save/load).
  isBridge(x, y) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    return this.bridgeTiles[y * this.width + x] === 1;
  }

  setBridge(x, y, on = true) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    this.bridgeTiles[y * this.width + x] = on ? 1 : 0;
    if (on) this._bridgeActive = true;
    return true;
  }

  /**
   * Sculpt terrain elevation in a smooth diamond/radial brush and recalculate biomes cleanly.
   * Preserves active settlement center tiles from drowning abruptly into deep water.
   */
  sculptTerrain(cx, cy, delta, radius = 2.5, protectedCenters = []) {
    const W = this.width;
    const H = this.height;
    const tx0 = Math.floor(cx);
    const ty0 = Math.floor(cy);
    const rCeil = Math.max(1, Math.ceil(radius));
    let changedTiles = 0;
    let raisedToLand = 0;
    let loweredToWater = 0;

    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const x = tx0 + dx;
        const y = ty0 + dy;
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        const dist = Math.hypot(dx, dy);
        if (dist > radius + 0.35) continue;

        const falloff = Math.max(0.25, 1 - dist / (radius + 0.65));
        const idx = y * W + x;
        const prevElev = this.elevation[idx] ?? 25;
        const prevBiome = this.biome[idx];

        let protectedCenter = false;
        if (delta < 0 && Array.isArray(protectedCenters)) {
          for (let p = 0; p < protectedCenters.length; p++) {
            const pc = protectedCenters[p];
            if (pc && Math.hypot(pc.x - x, pc.y - y) <= 2.2) {
              protectedCenter = true;
              break;
            }
          }
        }

        const minElev = protectedCenter ? 18 : 2;
        const nextElev = Math.max(minElev, Math.min(98, prevElev + delta * falloff));
        this.elevation[idx] = nextElev;

        const moist = this.moisture[idx] ?? 0.5;
        const temp = this.temperature[idx] ?? 0.5;

        if (nextElev < 14 && !protectedCenter) {
          this.waterLevel[idx] = Math.max(2.0, 2.2 - nextElev * 0.04);
          this.biome[idx] = 'water';
          if (this.roadTiles) this.roadTiles[idx] = 0;
          if (prevBiome !== 'water') loweredToWater++;
        } else {
          this.waterLevel[idx] = 0;
          if (this.riverFlow) this.riverFlow[idx] = 0;
          if (this.lakeTiles) this.lakeTiles[idx] = 0;
          if (this.iceTiles) this.iceTiles[idx] = 0;

          if (nextElev < 18) this.biome[idx] = 'beach';
          else if (nextElev > 80) this.biome[idx] = temp < 0.3 ? 'snow' : 'mountain';
          else if (nextElev > 62) this.biome[idx] = 'highland';
          else if (moist < 0.2) this.biome[idx] = temp > 0.6 ? 'desert' : 'tundra';
          else if (moist > 0.66) this.biome[idx] = temp > 0.6 ? 'jungle' : 'forest';
          else this.biome[idx] = 'grassland';

          if (prevBiome === 'water' && this.biome[idx] !== 'water') raisedToLand++;
        }

        if (Math.abs(nextElev - prevElev) >= 0.05 || prevBiome !== this.biome[idx]) {
          changedTiles++;
        }
      }
    }

    if (changedTiles > 0) {
      this._tilesCache = null;
      this._scanEpoch = (this._scanEpoch + 1) | 0;
    }

    return {
      changedTiles,
      raisedToLand,
      loweredToWater,
      centerX: tx0,
      centerY: ty0,
      radius: rCeil,
    };
  }

  // Road network accessors (persistent ground layer: 1 = dirt road, 2 = paved stone road)
  isRoad(x, y) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    return this.roadTiles[y * this.width + x] > 0;
  }

  isPavedRoad(x, y) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    return this.roadTiles[y * this.width + x] === 2;
  }

  setRoad(x, y, on = true) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    const idx = y * this.width + x;
    if (!this.isWalkable(x, y)) return false;
    const val = typeof on === 'number' ? on : (on ? 1 : 0);
    this.roadTiles[idx] = val;
    if (val > 0) this._roadActive = true;
    return true;
  }

  // Fire layer accessors: tiles hold remaining burn ticks (deterministic decay).
  isBurning(x, y) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    return this.fireTiles[y * this.width + x] > 0;
  }

  startFire(x, y, duration = 60) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    const fx = x | 0, fy = y | 0;
    const idx = fy * this.width + fx;
    this.fireTiles[idx] = Math.max(this.fireTiles[idx], duration);
    if (this.scorchedTiles) {
      this.scorchedTiles[idx] = Math.min(255, (this.scorchedTiles[idx] || 0) + 120);
      this._scorchedActive = true;
      if (this._scorchMinX === undefined || this._scorchMaxX < this._scorchMinX) {
        this._scorchMinX = fx; this._scorchMaxX = fx;
        this._scorchMinY = fy; this._scorchMaxY = fy;
      } else {
        if (fx < this._scorchMinX) this._scorchMinX = fx;
        if (fx > this._scorchMaxX) this._scorchMaxX = fx;
        if (fy < this._scorchMinY) this._scorchMinY = fy;
        if (fy > this._scorchMaxY) this._scorchMaxY = fy;
      }
    }
    if (this._fireMinX === undefined || this._fireMaxX === undefined || this._fireMaxX < this._fireMinX) {
      this._fireMinX = fx;
      this._fireMaxX = fx;
      this._fireMinY = fy;
      this._fireMaxY = fy;
    } else {
      if (fx < this._fireMinX) this._fireMinX = fx;
      if (fx > this._fireMaxX) this._fireMaxX = fx;
      if (fy < this._fireMinY) this._fireMinY = fy;
      if (fy > this._fireMaxY) this._fireMaxY = fy;
    }
    // Perf: wake the fire tick loop in Simulation.updateEnvironment()
    if (this.simulation) this.simulation._fireActive = true;
    return true;
  }

  isScorched(x, y) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    return this.scorchedTiles ? this.scorchedTiles[y * this.width + x] > 0 : false;
  }

  scorchTile(x, y, amount = 100) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    const fx = x | 0, fy = y | 0;
    const idx = fy * this.width + fx;
    if (this.scorchedTiles) {
      this.scorchedTiles[idx] = Math.min(255, (this.scorchedTiles[idx] || 0) + amount);
      if (this.scorchedTiles[idx] > 0) {
        this._scorchedActive = true;
        if (this._scorchMinX === undefined || this._scorchMaxX < this._scorchMinX) {
          this._scorchMinX = fx; this._scorchMaxX = fx;
          this._scorchMinY = fy; this._scorchMaxY = fy;
        } else {
          if (fx < this._scorchMinX) this._scorchMinX = fx;
          if (fx > this._scorchMaxX) this._scorchMaxX = fx;
          if (fy < this._scorchMinY) this._scorchMinY = fy;
          if (fy > this._scorchMaxY) this._scorchMaxY = fy;
        }
      }
    }
  }

  addCrater(x, y, radius = 1, intensity = 210) {
    if (!this.craterTiles) return;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const r = Math.max(0, Math.min(8, Math.floor(radius)));
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = cx + dx;
        const ty = cy + dy;
        if (tx < 0 || tx >= this.width || ty < 0 || ty >= this.height) continue;
        const dist = Math.hypot(dx, dy);
        if (dist > r + 0.35) continue;
        const idx = ty * this.width + tx;
        if (this.biome && this.biome[idx] === 'water') continue;
        const falloff = r === 0 ? 1 : Math.max(0.35, 1 - (dist / (r + 0.6)));
        const val = Math.round(intensity * falloff);
        this.craterTiles[idx] = Math.min(255, Math.max(this.craterTiles[idx] || 0, val));
        if (val > 0) this._craterActive = true;
        this.scorchTile(tx, ty, Math.round(val * 0.85));
      }
    }
  }

  addFallout(x, y, radius = 4, intensity = 220) {
    if (!this.radiationTiles) return;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const r = Math.max(1, Math.min(10, Math.floor(radius)));
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = cx + dx;
        const ty = cy + dy;
        if (tx < 0 || tx >= this.width || ty < 0 || ty >= this.height) continue;
        const dist = Math.hypot(dx, dy);
        if (dist > r + 0.25) continue;
        const idx = ty * this.width + tx;
        const falloff = Math.max(0.25, 1 - (dist / (r + 0.5)));
        const val = Math.round(intensity * falloff);
        this.radiationTiles[idx] = Math.min(255, Math.max(this.radiationTiles[idx] || 0, val));
        if (val > 0) {
          if (this._radMinX === undefined || this._radMaxX < this._radMinX) {
            this._radMinX = tx; this._radMaxX = tx;
            this._radMinY = ty; this._radMaxY = ty;
          } else {
            if (tx < this._radMinX) this._radMinX = tx;
            if (tx > this._radMaxX) this._radMaxX = tx;
            if (ty < this._radMinY) this._radMinY = ty;
            if (ty > this._radMaxY) this._radMaxY = ty;
          }
        }
      }
    }
    this._radiationActive = true;
    this._radActiveCount = -1;
  }

  addSkullMonument(name, x, y, casualties = 1, kind = 'battle', tick = 0) {
    if (!Array.isArray(this.skullMonuments)) this.skullMonuments = [];
    const mx = Math.max(1, Math.min(this.width - 2, x));
    const my = Math.max(1, Math.min(this.height - 2, y));
    // Merge into nearby monument of the same kind within 5 tiles
    for (const mon of this.skullMonuments) {
      if (Math.hypot(mon.x - mx, mon.y - my) <= 5.0) {
        mon.casualties = (mon.casualties || 0) + Math.max(1, casualties);
        mon.tick = Math.max(mon.tick || 0, tick);
        if (kind === 'nuke' || kind === 'city_ruin') {
          mon.kind = kind;
          if (name) mon.name = name;
        }
        return mon;
      }
    }
    const mon = {
      id: this.nextMonumentId++,
      name: name || 'Field of Fallen Warriors',
      x: mx,
      y: my,
      casualties: Math.max(1, casualties),
      kind, // 'battle' | 'city_ruin' | 'nuke'
      tick
    };
    this.skullMonuments.push(mon);
    if (this.skullMonuments.length > 32) {
      // Prune oldest routine battle marker first, preserving nuclear/razed-city sites when possible
      const idx = this.skullMonuments.findIndex(m => m.kind === 'battle');
      this.skullMonuments.splice(idx >= 0 ? idx : 0, 1);
    }
    return mon;
  }

  /**
   * Advance the fire layer one tick: decay burn timers and spread to
   * adjacent flammable tiles (forests/grasslands). Deterministic — uses no
   * RNG draws; spread is gated on tile fuel and a fixed tick parity so
   * fires creep rather than explode. Returns count of burning tiles.
   */
  updateFires(tick) {
    const w = this.width, h = this.height;
    const ft = this.fireTiles;
    const st = this.scorchedTiles;
    const moist = this.moisture;
    const water = this.waterLevel;
    const roads = this.roadTiles;
    const bridges = this.bridgeTiles;
    const weather = this.simulation?.weatherSystem?.currentWeather || 'clear';
    const isDrought = weather === 'drought';
    const isWet = weather === 'rain' || weather === 'storm';

    let burning = 0;
    // Perf: reuse scratch buffers instead of allocating arrays/objects per tick.
    if (!this._fireScratch || this._fireScratchCap !== ft.length) {
      this._fireScratch = new Int32Array(ft.length);
      this._fireScratchCap = ft.length;
    }
    const cand = this._fireScratch;
    let candCount = 0;
    // Slower spread cadence (every 6 ticks normally, 4 in drought; never in rain/storm)
    const spreadInterval = isDrought ? 4 : 6;
    const spread = !isWet && (tick % spreadInterval) === 0;
    const MAX_BURNING = isDrought ? 36 : 20;
    const forestThreshold = isDrought ? 56 : 30; // ~12% normal, ~22% drought
    const grassThreshold = isDrought ? 28 : 10;  // ~4% normal, ~11% drought
    const maxForestMoisture = isDrought ? 0.92 : 0.78;
    const maxGrassMoisture = isDrought ? 0.65 : 0.40;

    const scanMinX = this._fireMinX !== undefined ? Math.max(0, this._fireMinX) : 0;
    const scanMaxX = this._fireMaxX !== undefined ? Math.min(w - 1, this._fireMaxX) : w - 1;
    const scanMinY = this._fireMinY !== undefined ? Math.max(0, this._fireMinY) : 0;
    const scanMaxY = this._fireMaxY !== undefined ? Math.min(h - 1, this._fireMaxY) : h - 1;
    let fMinX = w, fMaxX = -1, fMinY = h, fMaxY = -1;
    for (let y = scanMinY; y <= scanMaxY; y++) {
      const row = y * w;
      for (let x = scanMinX; x <= scanMaxX; x++) {
        const idx = row + x;
        const burn = ft[idx];
        if (burn <= 0) continue;
        burning++;
        const nextBurn = burn - 1;
        ft[idx] = nextBurn;
        if (nextBurn > 0) {
          if (x < fMinX) fMinX = x;
          if (x > fMaxX) fMaxX = x;
          if (y < fMinY) fMinY = y;
          if (y > fMaxY) fMaxY = y;
        }
        if (st) {
          st[idx] = Math.min(255, st[idx] + 2);
        }
        // Only actively blazing tiles (burn >= 10) can throw sparks
        if (spread && burn >= 10 && burning < MAX_BURNING) {
          if (x > 0) {
            const nidx = idx - 1;
            if (ft[nidx] <= 0 && (!st || st[nidx] < 45) && (!water || water[nidx] <= 0) && (!roads || !roads[nidx]) && (!bridges || !bridges[nidx])) {
              const b = this.biome[nidx];
              const m = moist ? moist[nidx] : 0.5;
              const hash = ((nidx * 73856093) ^ (tick * 19349663)) & 255;
              if ((b === 'forest' || b === 'jungle' || b === 'savanna') && m < maxForestMoisture && hash < forestThreshold) {
                cand[candCount++] = nidx;
              } else if ((b === 'grassland' || b === 'plains') && m < maxGrassMoisture && hash < grassThreshold) {
                cand[candCount++] = nidx;
              }
            }
          }
          if (x < w - 1) {
            const nidx = idx + 1;
            if (ft[nidx] <= 0 && (!st || st[nidx] < 45) && (!water || water[nidx] <= 0) && (!roads || !roads[nidx]) && (!bridges || !bridges[nidx])) {
              const b = this.biome[nidx];
              const m = moist ? moist[nidx] : 0.5;
              const hash = ((nidx * 73856093) ^ (tick * 19349663)) & 255;
              if ((b === 'forest' || b === 'jungle' || b === 'savanna') && m < maxForestMoisture && hash < forestThreshold) {
                cand[candCount++] = nidx;
              } else if ((b === 'grassland' || b === 'plains') && m < maxGrassMoisture && hash < grassThreshold) {
                cand[candCount++] = nidx;
              }
            }
          }
          if (y > 0) {
            const nidx = idx - w;
            if (ft[nidx] <= 0 && (!st || st[nidx] < 45) && (!water || water[nidx] <= 0) && (!roads || !roads[nidx]) && (!bridges || !bridges[nidx])) {
              const b = this.biome[nidx];
              const m = moist ? moist[nidx] : 0.5;
              const hash = ((nidx * 73856093) ^ (tick * 19349663)) & 255;
              if ((b === 'forest' || b === 'jungle' || b === 'savanna') && m < maxForestMoisture && hash < forestThreshold) {
                cand[candCount++] = nidx;
              } else if ((b === 'grassland' || b === 'plains') && m < maxGrassMoisture && hash < grassThreshold) {
                cand[candCount++] = nidx;
              }
            }
          }
          if (y < h - 1) {
            const nidx = idx + w;
            if (ft[nidx] <= 0 && (!st || st[nidx] < 45) && (!water || water[nidx] <= 0) && (!roads || !roads[nidx]) && (!bridges || !bridges[nidx])) {
              const b = this.biome[nidx];
              const m = moist ? moist[nidx] : 0.5;
              const hash = ((nidx * 73856093) ^ (tick * 19349663)) & 255;
              if ((b === 'forest' || b === 'jungle' || b === 'savanna') && m < maxForestMoisture && hash < forestThreshold) {
                cand[candCount++] = nidx;
              } else if ((b === 'grassland' || b === 'plains') && m < maxGrassMoisture && hash < grassThreshold) {
                cand[candCount++] = nidx;
              }
            }
          }
        }
      }
    }
    const newBurnDuration = isDrought ? 22 : 16;
    let sMinX = this._scorchMinX !== undefined ? this._scorchMinX : w;
    let sMaxX = this._scorchMaxX !== undefined ? this._scorchMaxX : -1;
    let sMinY = this._scorchMinY !== undefined ? this._scorchMinY : h;
    let sMaxY = this._scorchMaxY !== undefined ? this._scorchMaxY : -1;
    for (let i = 0; i < candCount && burning < MAX_BURNING; i++) {
      const nidx = cand[i];
      if (ft[nidx] <= 0) {
        ft[nidx] = newBurnDuration;
        const nx = nidx % w;
        const ny = (nidx / w) | 0;
        if (nx < fMinX) fMinX = nx;
        if (nx > fMaxX) fMaxX = nx;
        if (ny < fMinY) fMinY = ny;
        if (ny > fMaxY) fMaxY = ny;
        if (st) {
          st[nidx] = Math.min(255, (st[nidx] || 0) + 90);
          if (nx < sMinX) sMinX = nx;
          if (nx > sMaxX) sMaxX = nx;
          if (ny < sMinY) sMinY = ny;
          if (ny > sMaxY) sMaxY = ny;
        }
        burning++;
      }
    }
    this._fireMinX = fMinX;
    this._fireMaxX = fMaxX;
    this._fireMinY = fMinY;
    this._fireMaxY = fMaxY;
    if (burning > 0 && st) {
      this._scorchedActive = true;
      this._scorchMinX = Math.min(sMinX, fMinX);
      this._scorchMaxX = Math.max(sMaxX, fMaxX);
      this._scorchMinY = Math.min(sMinY, fMinY);
      this._scorchMaxY = Math.max(sMaxY, fMaxY);
    }
    return burning;
  }

  /**
   * Naturally recover scorched tiles back to green after fires extinguish.
   * Rain/storm accelerate recovery; droughts slow it; heavy radiation pauses regrowth.
   */
  updateScorchRecovery(tick) {
    const st = this.scorchedTiles;
    if (!st || !this._scorchedActive) {
      this._scorchedActive = false;
      return 0;
    }
    const weather = this.simulation?.weatherSystem?.currentWeather?.type || this.simulation?.weatherSystem?.currentWeather || 'clear';
    const isWet = weather === 'rain' || weather === 'storm';
    const isDrought = weather === 'drought';
    const interval = isWet ? 8 : isDrought ? 24 : 12;
    if ((tick % interval) !== 0) return -1;

    const w = this.width, h = this.height;
    const ft = this.fireTiles;
    const rt = this.radiationTiles;
    const step = isWet ? 3 : 1;
    const scanMinX = this._scorchMinX !== undefined ? Math.max(0, this._scorchMinX) : 0;
    const scanMaxX = this._scorchMaxX !== undefined ? Math.min(w - 1, this._scorchMaxX) : w - 1;
    const scanMinY = this._scorchMinY !== undefined ? Math.max(0, this._scorchMinY) : 0;
    const scanMaxY = this._scorchMaxY !== undefined ? Math.min(h - 1, this._scorchMaxY) : h - 1;
    let nMinX = w, nMaxX = -1, nMinY = h, nMaxY = -1;
    let active = 0;
    for (let y = scanMinY; y <= scanMaxY; y++) {
      const row = y * w;
      for (let x = scanMinX; x <= scanMaxX; x++) {
        const i = row + x;
        const val = st[i];
        if (val <= 0) continue;
        if ((ft && ft[i] > 0) || (rt && rt[i] > 40)) {
          active++;
          if (x < nMinX) nMinX = x;
          if (x > nMaxX) nMaxX = x;
          if (y < nMinY) nMinY = y;
          if (y > nMaxY) nMaxY = y;
          continue;
        }
        const next = Math.max(0, val - step);
        st[i] = next;
        if (next > 0) {
          active++;
          if (x < nMinX) nMinX = x;
          if (x > nMaxX) nMaxX = x;
          if (y < nMinY) nMinY = y;
          if (y > nMaxY) nMaxY = y;
        }
      }
    }
    this._scorchMinX = nMinX;
    this._scorchMaxX = nMaxX;
    this._scorchMinY = nMinY;
    this._scorchMaxY = nMaxY;
    this._scorchedActive = active > 0;
    return active;
  }

  countFires() {
    let n = 0;
    for (let i = 0; i < this.fireTiles.length; i++) {
      if (this.fireTiles[i] > 0) n++;
    }
    return n;
  }

  getCrater(x, y) {
    const fx = Math.floor(x), fy = Math.floor(y);
    if (fx < 0 || fy < 0 || fx >= this.width || fy >= this.height || !this.craterTiles) return 0;
    return this.craterTiles[fy * this.width + fx] || 0;
  }

  getRadiation(x, y) {
    const fx = Math.floor(x), fy = Math.floor(y);
    if (fx < 0 || fy < 0 || fx >= this.width || fy >= this.height || !this.radiationTiles) return 0;
    return this.radiationTiles[fy * this.width + fx] || 0;
  }

  /**
   * Advance nuclear fallout decay deterministically. Returns active irradiated tile count.
   */
  updateRadiation(tick) {
    if (!this.radiationTiles || !this._radiationActive) {
      this._radActiveCount = 0;
      return 0;
    }
    const weather = this.simulation?.weatherSystem?.currentWeather?.type || this.simulation?.weatherSystem?.currentWeather || 'clear';
    const isWet = weather === 'rain' || weather === 'storm';
    const decayNow = isWet ? (tick % 2 === 0) : (tick % 4 === 0);
    if (!decayNow && this._radActiveCount >= 0) {
      return this._radActiveCount;
    }
    const w = this.width, h = this.height;
    const rt = this.radiationTiles;
    const scanMinX = this._radMinX !== undefined ? Math.max(0, this._radMinX) : 0;
    const scanMaxX = this._radMaxX !== undefined ? Math.min(w - 1, this._radMaxX) : w - 1;
    const scanMinY = this._radMinY !== undefined ? Math.max(0, this._radMinY) : 0;
    const scanMaxY = this._radMaxY !== undefined ? Math.min(h - 1, this._radMaxY) : h - 1;
    let rMinX = w, rMaxX = -1, rMinY = h, rMaxY = -1;
    let active = 0;
    for (let y = scanMinY; y <= scanMaxY; y++) {
      const row = y * w;
      for (let x = scanMinX; x <= scanMaxX; x++) {
        const i = row + x;
        let v = rt[i];
        if (v > 0) {
          if (decayNow) {
            v = v - 1;
            rt[i] = v;
          }
          if (v > 0) {
            active++;
            if (x < rMinX) rMinX = x;
            if (x > rMaxX) rMaxX = x;
            if (y < rMinY) rMinY = y;
            if (y > rMaxY) rMaxY = y;
          }
        }
      }
    }
    this._radMinX = rMinX;
    this._radMaxX = rMaxX;
    this._radMinY = rMinY;
    this._radMaxY = rMaxY;
    this._radActiveCount = active;
    this._radiationActive = active > 0;
    return active;
  }

  /**
   * Get slope between two adjacent tiles
   */
  getSlope(x1, y1, x2, y2) {
    const idx1 = y1 * this.width + x1;
    const idx2 = y2 * this.width + x2;
    return Math.abs(this.elevation[idx1] - this.elevation[idx2]);
  }

  /**
   * Tile accessor used by infrastructure systems. Returns terrain data plus a
   * normalized slope (0..1 over the 0-100 elevation scale) and passability.
   */
  getTile(x, y) {
    const t = this.getTerrain(x, y);
    if (!t) return null;
    let slope = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = this.getTerrain(x + dx, y + dy);
      if (n) slope = Math.max(slope, Math.abs(n.elevation - t.elevation));
    }
    return {
      ...t,
      slope: slope / 100,
      // Passability must agree with isWalkable(): mountains and any water
      // (lakes/rivers/ocean) are impassable unless bridged.
      passable: this.isWalkable(x, y),
      mountain: t.type === 'mountain',
      water: t.waterLevel > 0.3 || t.type === 'water' || t.type === 'ocean' || t.type === 'deep_water'
    };
  }

  /**
   * Fertility multiplier for a tile given the current season. Pure function —
   * deterministic and save-safe (season derives from clock tick).
   */
  static seasonFertility(season) {
    switch (season) {
      case 'spring': return 1.1;
      case 'summer': return 1.0;
      case 'autumn': return 0.8;
      case 'winter': return 0.25;
      default: return 1.0;
    }
  }

  // Spatial indexing for fast entity lookup.
  // Cell keys are numeric (y * width + x) — string keys ("x,y") allocated a
  // new string per query and dominated the tick loop once perception started
  // hitting the index every agent-tick. Cells keep insertion order (some
  // callers rely on it); removal is swap-with-last, which is why duplicate
  // registrations of one entity in a cell must be avoided.
  _cellKey(x, y) {
    return y * this.width + x;
  }

  // NOTE: x/y may be FLOAT positions here — Math.floor runs exactly once, in
  // _cellKey. (The old contract required callers to pre-floor; mixing both
  // floors was harmless but moveToward's per-step remove/add pair made
  // spatial maintenance ~3% of total CPU.)
  addToSpatialIndex(x, y, entity) {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    if (fx < 0 || fy < 0 || fx >= this.width || fy >= this.height) return;
    const key = fy * this.width + fx;
    let cell = this.spatialGrid[key];
    if (!cell) {
      cell = [];
      this.spatialGrid[key] = cell;
      this.spatialIndex.set(key, cell);
    }
    cell.push(entity);
    cell._sorted = false;
    const bIdx = (fy >> 2) * this._blockCols + (fx >> 2);
    this._blockCounts[bIdx]++;
    // Track registration cell so updateMovedAgents() can relocate the entry
    // without scanning. Must stay in sync with every add/remove path.
    if (entity) {
      if (entity.type === 'agent') this._agentBlockCounts[bIdx]++;
      else if (entity.type === 'resource') { this._resBlockCounts[bIdx]++; this._resSpatialSeq++; }
      else if (entity.type === 'building') { this._bldSpatialSeq++; }
      else if (entity.type === 'animal') { this._animalBlockCounts[bIdx]++; }
      entity._sx = fx;
      entity._sy = fy;
    }
    // Scan cache holds raw cell lists — any mutation invalidates it all.
    this.invalidateScanCache();
  }

  removeFromSpatialIndex(x, y, entity) {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    if (fx < 0 || fy < 0 || fx >= this.width || fy >= this.height) return;
    const key = fy * this.width + fx;
    const cell = this.spatialGrid[key];
    if (!cell) return;
    const idx = cell.indexOf(entity);
    if (idx >= 0) {
      // splice (not swap-remove): preserves the canonical id order that
      // getEntitiesAt() stamps with _sorted — swap-remove would silently
      // scramble a sorted cell and break resume determinism.
      cell.splice(idx, 1);
      cell._sorted = false; // conservative: removal invalidates stamped order
      const bIdx = (fy >> 2) * this._blockCols + (fx >> 2);
      if (this._blockCounts[bIdx] > 0) this._blockCounts[bIdx]--;
      if (entity) {
        if (entity.type === 'agent' && this._agentBlockCounts[bIdx] > 0) this._agentBlockCounts[bIdx]--;
        else if (entity.type === 'resource') {
          if (this._resBlockCounts[bIdx] > 0) this._resBlockCounts[bIdx]--;
          this._resSpatialSeq++;
        } else if (entity.type === 'building') {
          this._bldSpatialSeq++;
        } else if (entity.type === 'animal' && this._animalBlockCounts[bIdx] > 0) {
          this._animalBlockCounts[bIdx]--;
        }
      }
    }
    if (cell.length === 0) {
      this.spatialGrid[key] = undefined;
      this.spatialIndex.delete(key);
    }
    if (entity) {
      entity._sx = undefined;
      entity._sy = undefined;
    }
    this.invalidateScanCache();
  }

  // Batched per-tick index maintenance for moving entities.
  updateMovedAgents(moved) {
    if (!moved || moved.length === 0) return;
    this._suppressInvalidate = true;
    let changed = false;
    try {
      for (let i = 0; i < moved.length; i++) {
        const e = moved[i];
        const nx = Math.floor(e.x);
        const ny = Math.floor(e.y);
        if (e._sx === nx && e._sy === ny) continue;
        changed = true;
        if (e._sx !== undefined) {
          this.removeFromSpatialIndex(e._sx, e._sy, e);
        }
        this.addToSpatialIndex(nx, ny, e);
      }
    } finally {
      this._suppressInvalidate = false;
      if (changed) this.invalidateScanCache();
    }
  }

  reconcileSpatialEntitiesSlice(agents, sliceIdx, sliceCount = 8) {
    if (!agents || agents.length === 0) return;
    this._suppressInvalidate = true;
    let changed = false;
    try {
      for (let i = sliceIdx; i < agents.length; i += sliceCount) {
        const e = agents[i];
        if (!e || e.alive === false) continue;
        const nx = Math.floor(e.x);
        const ny = Math.floor(e.y);
        if (e._sx === nx && e._sy === ny) continue;
        changed = true;
        if (e._sx !== undefined) {
          this.removeFromSpatialIndex(e._sx, e._sy, e);
        }
        this.addToSpatialIndex(nx, ny, e);
      }
    } finally {
      this._suppressInvalidate = false;
      if (changed) this.invalidateScanCache();
    }
  }

  // Periodically rebuild the spatial index from authoritative entity lists.
  // Agents move every tick without re-registering, so the index drifts;
  // this corrects stale cells and prunes dead/removed entities.
  rebuildSpatialIndex(agents, resources, buildings, animals = []) {
    this._suppressInvalidate = true;
    try {
      for (const key of this.spatialIndex.keys()) {
        this.spatialGrid[key] = undefined;
      }
      this.spatialIndex.clear();
      this._blockCounts.fill(0);
      this._agentBlockCounts.fill(0);
      this._resBlockCounts.fill(0);
      this._animalBlockCounts.fill(0);
      this._resSpatialSeq++;
      this._bldSpatialSeq++;
      for (const agent of agents) {
        if (agent.alive !== false) this.addToSpatialIndex(Math.floor(agent.x), Math.floor(agent.y), agent);
      }
      for (const resource of resources) {
        if (resource.depleted === true || resource.amount <= 0) continue;
        this.addToSpatialIndex(Math.floor(resource.x), Math.floor(resource.y), resource);
      }
      for (const building of buildings) {
        if (building.destroyed === true) continue;
        this.addToSpatialIndex(Math.floor(building.x), Math.floor(building.y), building);
      }
      for (const animal of animals) {
        if (animal.alive === false) continue;
        this.addToSpatialIndex(Math.floor(animal.x), Math.floor(animal.y), animal);
      }
    } finally {
      this._suppressInvalidate = false;
      this.invalidateScanCache();
    }
  }

  getEntitiesAt(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return EMPTY_CELL;
    const cell = this.spatialGrid[y * this.width + x];
    if (!cell || cell.length === 0) return EMPTY_CELL;
    // Determinism: the index is maintained incrementally (swap-remove in
    // removeFromSpatialIndex, batch relocation in updateMovedAgents), so cell
    // insertion order can differ between a fresh run and a save/load resume.
    // Consumers that pick "the first match" would then diverge. Return cells
    // in canonical id order (ids are numeric — never string-compare).
    if (cell.length > 1 && !cell._sorted) {
      cell.sort(_cmpEntityId);
      cell._sorted = true;
    }
    return cell;
  }

  getEntitiesNear(x, y, radius) {
    // Single allocation grown with push; bounds-clamped + 4x4 coarse block pruning
    // skips empty terrain blocks in O(1).
    const entities = [];
    const r = Math.max(0, radius | 0);
    const minX = Math.max(0, x - r), maxX = Math.min(this.width - 1, x + r);
    const minY = Math.max(0, y - r), maxY = Math.min(this.height - 1, y + r);
    const rSq = radius * radius;
    const w = this.width;
    const grid = this.spatialGrid;
    const bCounts = this._blockCounts;
    const bCols = this._blockCols;
    const minBy = minY >> 2, maxBy = maxY >> 2;
    const minBx = minX >> 2, maxBx = maxX >> 2;

    for (let by = minBy; by <= maxBy; by++) {
      const bRowOffset = by * bCols;
      const yStart = Math.max(minY, by << 2);
      const yEnd = Math.min(maxY, (by << 2) + 3);
      for (let bx = minBx; bx <= maxBx; bx++) {
        if (bCounts[bRowOffset + bx] === 0) continue;
        const xStart = Math.max(minX, bx << 2);
        const xEnd = Math.min(maxX, (bx << 2) + 3);
        for (let cy = yStart; cy <= yEnd; cy++) {
          const dy = cy - y;
          const dySq = dy * dy;
          const rowOffset = cy * w;
          for (let cx = xStart; cx <= xEnd; cx++) {
            const dx = cx - x;
            if (dx * dx + dySq > rSq) continue;
            const cell = grid[rowOffset + cx];
            if (cell && cell.length > 0) {
              if (cell.length > 1 && !cell._sorted) {
                cell.sort(_cmpEntityId);
                cell._sorted = true;
              }
              for (let i = 0; i < cell.length; i++) entities.push(cell[i]);
            }
          }
        }
      }
    }
    return entities;
  }

  // ── Shared per-tick scan cache ─────────────────────────────────────────
  _getScan(x, y, r) {
    const key = ((y * this.width + x) << 6) | (r & 63);
    let pair = this._scanCache.get(key);
    if (pair !== undefined) return pair;
    const list = this.getEntitiesNear(x, y, r);
    pair = list.length > 1 ? list.sort(_cmpEntityId) : list;
    this._scanCache.set(key, pair);
    return pair;
  }

  // Type-partitioned canonical scan cache: traverses 4x4 blocks directly into
  // { agents, resources, buildings, animals } without allocating an intermediate list.
  // Static resources and buildings persist across agent-movement invalidations via
  // _staticBucketCache until a resource or building actually enters/leaves the spatial index.
  _getScanBuckets(x, y, r) {
    const key = ((y * this.width + x) << 6) | (r & 63);
    let buckets = this._scanBucketCache.get(key);
    if (buckets !== undefined) return buckets;

    if (this._staticBucketResSeq !== this._resSpatialSeq || this._staticBucketBldSeq !== this._bldSpatialSeq) {
      if (this._staticBucketCache.size > 0) this._staticBucketCache.clear();
      this._staticBucketResSeq = this._resSpatialSeq;
      this._staticBucketBldSeq = this._bldSpatialSeq;
    }

    const staticPair = this._staticBucketCache.get(key);
    const agents = [];
    const animals = [];
    let resources;
    let buildings;

    const cachedFull = staticPair === undefined ? this._scanCache.get(key) : undefined;

    if (staticPair !== undefined) {
      resources = staticPair.resources;
      buildings = staticPair.buildings;
      const ir = Math.max(0, r | 0);
      const minX = Math.max(0, x - ir), maxX = Math.min(this.width - 1, x + ir);
      const minY = Math.max(0, y - ir), maxY = Math.min(this.height - 1, y + ir);
      const rSq = r * r;
      const w = this.width;
      const grid = this.spatialGrid;
      const aCounts = this._agentBlockCounts;
      const aniCounts = this._animalBlockCounts;
      const bCols = this._blockCols;
      const minBy = minY >> 2, maxBy = maxY >> 2;
      const minBx = minX >> 2, maxBx = maxX >> 2;

      for (let by = minBy; by <= maxBy; by++) {
        const bRowOffset = by * bCols;
        const yStart = Math.max(minY, by << 2);
        const yEnd = Math.min(maxY, (by << 2) + 3);
        for (let bx = minBx; bx <= maxBx; bx++) {
          const bIdx = bRowOffset + bx;
          if (aCounts[bIdx] === 0 && aniCounts[bIdx] === 0) continue;
          const xStart = Math.max(minX, bx << 2);
          const xEnd = Math.min(maxX, (bx << 2) + 3);
          for (let cy = yStart; cy <= yEnd; cy++) {
            const dy = cy - y;
            const dySq = dy * dy;
            const rowOffset = cy * w;
            for (let cx = xStart; cx <= xEnd; cx++) {
              const dx = cx - x;
              if (dx * dx + dySq > rSq) continue;
              const cell = grid[rowOffset + cx];
              if (cell && cell.length > 0) {
                for (let i = 0; i < cell.length; i++) {
                  const e = cell[i];
                  const t = e.type;
                  if (t === 'agent') agents.push(e);
                  else if (t === 'animal' && e.alive !== false) animals.push(e);
                }
              }
            }
          }
        }
      }
      if (agents.length > 1) agents.sort((a, b) => a.id - b.id);
      if (animals.length > 1) animals.sort(_cmpEntityId);
    } else if (cachedFull !== undefined) {
      resources = [];
      buildings = [];
      for (let i = 0; i < cachedFull.length; i++) {
        const e = cachedFull[i];
        const t = e.type;
        if (t === 'agent') agents.push(e);
        else if (t === 'resource') resources.push(e);
        else if (t === 'building') buildings.push(e);
        else if (t === 'animal' && e.alive !== false) animals.push(e);
      }
      if (this._staticBucketCache.size > 4096) this._staticBucketCache.clear();
      this._staticBucketCache.set(key, { resources, buildings });
    } else {
      resources = [];
      buildings = [];
      const ir = Math.max(0, r | 0);
      const minX = Math.max(0, x - ir), maxX = Math.min(this.width - 1, x + ir);
      const minY = Math.max(0, y - ir), maxY = Math.min(this.height - 1, y + ir);
      const rSq = r * r;
      const w = this.width;
      const grid = this.spatialGrid;
      const bCounts = this._blockCounts;
      const bCols = this._blockCols;
      const minBy = minY >> 2, maxBy = maxY >> 2;
      const minBx = minX >> 2, maxBx = maxX >> 2;

      for (let by = minBy; by <= maxBy; by++) {
        const bRowOffset = by * bCols;
        const yStart = Math.max(minY, by << 2);
        const yEnd = Math.min(maxY, (by << 2) + 3);
        for (let bx = minBx; bx <= maxBx; bx++) {
          if (bCounts[bRowOffset + bx] === 0) continue;
          const xStart = Math.max(minX, bx << 2);
          const xEnd = Math.min(maxX, (bx << 2) + 3);
          for (let cy = yStart; cy <= yEnd; cy++) {
            const dy = cy - y;
            const dySq = dy * dy;
            const rowOffset = cy * w;
            for (let cx = xStart; cx <= xEnd; cx++) {
              const dx = cx - x;
              if (dx * dx + dySq > rSq) continue;
              const cell = grid[rowOffset + cx];
              if (cell && cell.length > 0) {
                for (let i = 0; i < cell.length; i++) {
                  const e = cell[i];
                  const t = e.type;
                  if (t === 'agent') agents.push(e);
                  else if (t === 'resource') resources.push(e);
                  else if (t === 'building') buildings.push(e);
                  else if (t === 'animal' && e.alive !== false) animals.push(e);
                }
              }
            }
          }
        }
      }
      if (agents.length > 1) agents.sort((a, b) => a.id - b.id);
      if (resources.length > 1) resources.sort(_cmpEntityId);
      if (buildings.length > 1) buildings.sort(_cmpEntityId);
      if (animals.length > 1) animals.sort(_cmpEntityId);
      if (this._staticBucketCache.size > 4096) this._staticBucketCache.clear();
      this._staticBucketCache.set(key, { resources, buildings });
    }

    buckets = { agents, resources, buildings, animals };
    this._scanBucketCache.set(key, buckets);
    return buckets;
  }

  // Persistent static bucket getter (resources + buildings only). Never invalidated by agent movement.
  _getStaticBuckets(x, y, r) {
    const key = ((y * this.width + x) << 6) | (r & 63);
    if (this._staticBucketResSeq !== this._resSpatialSeq || this._staticBucketBldSeq !== this._bldSpatialSeq) {
      if (this._staticBucketCache.size > 0) this._staticBucketCache.clear();
      this._staticBucketResSeq = this._resSpatialSeq;
      this._staticBucketBldSeq = this._bldSpatialSeq;
    }
    let staticPair = this._staticBucketCache.get(key);
    if (staticPair !== undefined) return staticPair;

    const cachedBucket = this._scanBucketCache.get(key);
    if (cachedBucket !== undefined) {
      staticPair = { resources: cachedBucket.resources, buildings: cachedBucket.buildings };
      if (this._staticBucketCache.size > 4096) this._staticBucketCache.clear();
      this._staticBucketCache.set(key, staticPair);
      return staticPair;
    }

    const resources = [];
    const buildings = [];
    const ir = Math.max(0, r | 0);
    const minX = Math.max(0, x - ir), maxX = Math.min(this.width - 1, x + ir);
    const minY = Math.max(0, y - ir), maxY = Math.min(this.height - 1, y + ir);
    const rSq = r * r;
    const w = this.width;
    const grid = this.spatialGrid;
    const bCounts = this._blockCounts;
    const bCols = this._blockCols;
    const minBy = minY >> 2, maxBy = maxY >> 2;
    const minBx = minX >> 2, maxBx = maxX >> 2;

    for (let by = minBy; by <= maxBy; by++) {
      const bRowOffset = by * bCols;
      const yStart = Math.max(minY, by << 2);
      const yEnd = Math.min(maxY, (by << 2) + 3);
      for (let bx = minBx; bx <= maxBx; bx++) {
        if (bCounts[bRowOffset + bx] === 0) continue;
        const xStart = Math.max(minX, bx << 2);
        const xEnd = Math.min(maxX, (bx << 2) + 3);
        for (let cy = yStart; cy <= yEnd; cy++) {
          const dy = cy - y;
          const dySq = dy * dy;
          const rowOffset = cy * w;
          for (let cx = xStart; cx <= xEnd; cx++) {
            const dx = cx - x;
            if (dx * dx + dySq > rSq) continue;
            const cell = grid[rowOffset + cx];
            if (cell && cell.length > 0) {
              for (let i = 0; i < cell.length; i++) {
                const e = cell[i];
                const t = e.type;
                if (t === 'resource') resources.push(e);
                else if (t === 'building') buildings.push(e);
              }
            }
          }
        }
      }
    }
    if (resources.length > 1) resources.sort(_cmpEntityId);
    if (buildings.length > 1) buildings.sort(_cmpEntityId);
    staticPair = { resources, buildings };
    if (this._staticBucketCache.size > 4096) this._staticBucketCache.clear();
    this._staticBucketCache.set(key, staticPair);
    return staticPair;
  }

  // Deterministic bounded outward ring fill for agent perception:
  // Scans concentric Chebyshev rings around (fx, fy) with cell-level canonical ID order
  // and stops as soon as nearbyAgents & nearbyAnimals reach their caps, eliminating O(N log N)
  // full-neighborhood sorts inside dense megacities.
  _scanDynamicCell(cx, cy, ax, ay, rSq, selfId, outAgents, maxAgents, outAnimals, maxAnimals) {
    const bIdx = (cy >> 2) * this._blockCols + (cx >> 2);
    const wantAg = outAgents.length < maxAgents && this._agentBlockCounts[bIdx] > 0;
    const wantAn = outAnimals.length < maxAnimals && this._animalBlockCounts[bIdx] > 0;
    if (!wantAg && !wantAn) return;
    const cell = this.spatialGrid[cy * this.width + cx];
    if (!cell || cell.length === 0) return;
    if (cell.length > 1 && !cell._sorted) {
      cell.sort(_cmpEntityId);
      cell._sorted = true;
    }
    for (let i = 0, len = cell.length; i < len; i++) {
      const e = cell[i];
      const t = e.type;
      if (t === 'agent') {
        if (wantAg && outAgents.length < maxAgents && e.id !== selfId) {
          const dx = e.x - ax;
          const dy = e.y - ay;
          if (dx * dx + dy * dy <= rSq) outAgents.push(e);
        }
      } else if (t === 'animal') {
        if (wantAn && outAnimals.length < maxAnimals && e.alive !== false) {
          const dx = e.x - ax;
          const dy = e.y - ay;
          if (dx * dx + dy * dy <= rSq) outAnimals.push(e);
        }
      }
    }
  }

  _fillDynamicPerception(fx, fy, ax, ay, radius, rSq, selfId, outAgents, maxAgents, outAnimals, maxAnimals) {
    const w = this.width;
    const h = this.height;
    const grid = this.spatialGrid;
    const aniCounts = this._animalBlockCounts;
    const bCols = this._blockCols;
    const r = Math.max(0, radius | 0);
    const maxRing = Math.min(r, Math.max(fx, w - 1 - fx, fy, h - 1 - fy));

    if (fx >= 0 && fx < w && fy >= 0 && fy < h) {
      this._scanDynamicCell(fx, fy, ax, ay, rSq, selfId, outAgents, maxAgents, outAnimals, maxAnimals);
    }

    let reachedRing = maxRing + 1;
    for (let ring = 1; ring <= maxRing; ring++) {
      if (outAgents.length >= maxAgents) {
        reachedRing = ring;
        break;
      }
      const x0 = Math.max(0, fx - ring);
      const x1 = Math.min(w - 1, fx + ring);

      if (fy - ring >= 0) {
        const cy = fy - ring;
        for (let cx = x0; cx <= x1; cx++) {
          this._scanDynamicCell(cx, cy, ax, ay, rSq, selfId, outAgents, maxAgents, outAnimals, maxAnimals);
          if (outAgents.length >= maxAgents && outAnimals.length >= maxAnimals) return;
        }
      }
      if (fy + ring < h) {
        const cy = fy + ring;
        for (let cx = x0; cx <= x1; cx++) {
          this._scanDynamicCell(cx, cy, ax, ay, rSq, selfId, outAgents, maxAgents, outAnimals, maxAnimals);
          if (outAgents.length >= maxAgents && outAnimals.length >= maxAnimals) return;
        }
      }
      const iy0 = Math.max(0, fy - ring + 1);
      const iy1 = Math.min(h - 1, fy + ring - 1);
      if (fx - ring >= 0) {
        const cx = fx - ring;
        for (let cy = iy0; cy <= iy1; cy++) {
          this._scanDynamicCell(cx, cy, ax, ay, rSq, selfId, outAgents, maxAgents, outAnimals, maxAnimals);
          if (outAgents.length >= maxAgents && outAnimals.length >= maxAnimals) return;
        }
      }
      if (fx + ring < w) {
        const cx = fx + ring;
        for (let cy = iy0; cy <= iy1; cy++) {
          this._scanDynamicCell(cx, cy, ax, ay, rSq, selfId, outAgents, maxAgents, outAnimals, maxAnimals);
          if (outAgents.length >= maxAgents && outAnimals.length >= maxAnimals) return;
        }
      }
    }

    // Fast 4x4 block scan for remaining animals once nearbyAgents cap is satisfied
    if (reachedRing <= maxRing && outAnimals.length < maxAnimals) {
      const minX = Math.max(0, fx - r), maxX = Math.min(w - 1, fx + r);
      const minY = Math.max(0, fy - r), maxY = Math.min(h - 1, fy + r);
      const minBy = minY >> 2, maxBy = maxY >> 2;
      const minBx = minX >> 2, maxBx = maxX >> 2;
      const startLen = outAnimals.length;
      for (let by = minBy; by <= maxBy; by++) {
        const bRow = by * bCols;
        const yS = Math.max(minY, by << 2);
        const yE = Math.min(maxY, (by << 2) + 3);
        for (let bx = minBx; bx <= maxBx; bx++) {
          if (aniCounts[bRow + bx] === 0) continue;
          const xS = Math.max(minX, bx << 2);
          const xE = Math.min(maxX, (bx << 2) + 3);
          for (let cy = yS; cy <= yE; cy++) {
            const rowOff = cy * w;
            for (let cx = xS; cx <= xE; cx++) {
              const rDx = cx > fx ? cx - fx : fx - cx;
              const rDy = cy > fy ? cy - fy : fy - cy;
              const ringD = rDx > rDy ? rDx : rDy;
              if (ringD < reachedRing) continue;
              const cell = grid[rowOff + cx];
              if (!cell || cell.length === 0) continue;
              for (let i = 0; i < cell.length; i++) {
                const e = cell[i];
                if (e.type === 'animal' && e.alive !== false) {
                  const dx = e.x - ax;
                  const dy = e.y - ay;
                  if (dx * dx + dy * dy <= rSq) outAnimals.push(e);
                }
              }
            }
          }
        }
      }
      if (outAnimals.length > startLen + 1) {
        // Canonical deterministic ordering by (id) among newly collected outer animals, keeping inner animals first
        const tail = outAnimals.slice(startLen).sort(_cmpEntityId);
        outAnimals.length = startLen;
        for (let i = 0; i < tail.length && outAnimals.length < maxAnimals; i++) {
          outAnimals.push(tail[i]);
        }
      } else if (outAnimals.length > maxAnimals) {
        outAnimals.length = maxAnimals;
      }
    }
  }

  // Zero-allocation spatial agent visitor within Chebyshev/Euclidean radius r
  _forEachNearbyAgentCell(fx, fy, r, fn) {
    const ir = Math.max(0, r | 0);
    const minX = Math.max(0, fx - ir), maxX = Math.min(this.width - 1, fx + ir);
    const minY = Math.max(0, fy - ir), maxY = Math.min(this.height - 1, fy + ir);
    const rSq = r * r;
    const w = this.width;
    const grid = this.spatialGrid;
    const aCounts = this._agentBlockCounts;
    const bCols = this._blockCols;
    const minBy = minY >> 2, maxBy = maxY >> 2;
    const minBx = minX >> 2, maxBx = maxX >> 2;

    for (let by = minBy; by <= maxBy; by++) {
      const bRowOffset = by * bCols;
      const yStart = Math.max(minY, by << 2);
      const yEnd = Math.min(maxY, (by << 2) + 3);
      for (let bx = minBx; bx <= maxBx; bx++) {
        if (aCounts[bRowOffset + bx] === 0) continue;
        const xStart = Math.max(minX, bx << 2);
        const xEnd = Math.min(maxX, (bx << 2) + 3);
        for (let cy = yStart; cy <= yEnd; cy++) {
          const dy = cy - fy;
          const dySq = dy * dy;
          const rowOffset = cy * w;
          for (let cx = xStart; cx <= xEnd; cx++) {
            const dx = cx - fx;
            if (dx * dx + dySq > rSq) continue;
            const cell = grid[rowOffset + cx];
            if (cell && cell.length > 0) {
              for (let i = 0; i < cell.length; i++) {
                const e = cell[i];
                if (e.type === 'agent') fn(e);
              }
            }
          }
        }
      }
    }
  }

  // Lightweight agent-only spatial scan: avoids allocating or sorting
  // resource/building/animal buckets for callers that only inspect agents.
  _getAgentScan(x, y, r) {
    const key = ((y * this.width + x) << 6) | (r & 63);
    let agents = this._agentScanCache.get(key);
    if (agents !== undefined) return agents;

    const cachedBucket = this._scanBucketCache.get(key);
    if (cachedBucket !== undefined) {
      this._agentScanCache.set(key, cachedBucket.agents);
      return cachedBucket.agents;
    }

    agents = [];
    const cachedFull = this._scanCache.get(key);
    if (cachedFull !== undefined) {
      for (let i = 0; i < cachedFull.length; i++) {
        const e = cachedFull[i];
        if (e.type === 'agent') agents.push(e);
      }
    } else {
      const ir = Math.max(0, r | 0);
      const minX = Math.max(0, x - ir), maxX = Math.min(this.width - 1, x + ir);
      const minY = Math.max(0, y - ir), maxY = Math.min(this.height - 1, y + ir);
      const rSq = r * r;
      const w = this.width;
      const grid = this.spatialGrid;
      const aCounts = this._agentBlockCounts;
      const bCols = this._blockCols;
      const minBy = minY >> 2, maxBy = maxY >> 2;
      const minBx = minX >> 2, maxBx = maxX >> 2;

      for (let by = minBy; by <= maxBy; by++) {
        const bRowOffset = by * bCols;
        const yStart = Math.max(minY, by << 2);
        const yEnd = Math.min(maxY, (by << 2) + 3);
        for (let bx = minBx; bx <= maxBx; bx++) {
          if (aCounts[bRowOffset + bx] === 0) continue;
          const xStart = Math.max(minX, bx << 2);
          const xEnd = Math.min(maxX, (bx << 2) + 3);
          for (let cy = yStart; cy <= yEnd; cy++) {
            const dy = cy - y;
            const dySq = dy * dy;
            const rowOffset = cy * w;
            for (let cx = xStart; cx <= xEnd; cx++) {
              const dx = cx - x;
              if (dx * dx + dySq > rSq) continue;
              const cell = grid[rowOffset + cx];
              if (cell && cell.length > 0) {
                for (let i = 0; i < cell.length; i++) {
                  const e = cell[i];
                  if (e.type === 'agent') agents.push(e);
                }
              }
            }
          }
        }
      }
      if (agents.length > 1) agents.sort((a, b) => a.id - b.id);
    }

    this._agentScanCache.set(key, agents);
    return agents;
  }

  _getResourceScan(x, y, r) {
    const key = ((y * this.width + x) << 6) | (r & 63);
    if (this._persistentResSeq !== this._resSpatialSeq) {
      if (this._persistentResCache.size > 0) this._persistentResCache.clear();
      this._persistentResSeq = this._resSpatialSeq;
    }
    let resources = this._persistentResCache.get(key);
    if (resources !== undefined) return resources;

    const cachedBucket = this._scanBucketCache.get(key);
    if (cachedBucket !== undefined) {
      if (this._persistentResCache.size > 4096) this._persistentResCache.clear();
      this._persistentResCache.set(key, cachedBucket.resources);
      return cachedBucket.resources;
    }

    if (this._staticBucketResSeq === this._resSpatialSeq) {
      const staticPair = this._staticBucketCache.get(key);
      if (staticPair !== undefined) {
        if (this._persistentResCache.size > 4096) this._persistentResCache.clear();
        this._persistentResCache.set(key, staticPair.resources);
        return staticPair.resources;
      }
    }

    resources = [];
    const cachedFull = this._scanCache.get(key);
    if (cachedFull !== undefined) {
      for (let i = 0; i < cachedFull.length; i++) {
        const e = cachedFull[i];
        if (e.type === 'resource') resources.push(e);
      }
    } else {
      const ir = Math.max(0, r | 0);
      const minX = Math.max(0, x - ir), maxX = Math.min(this.width - 1, x + ir);
      const minY = Math.max(0, y - ir), maxY = Math.min(this.height - 1, y + ir);
      const rSq = r * r;
      const w = this.width;
      const grid = this.spatialGrid;
      const rCounts = this._resBlockCounts;
      const bCols = this._blockCols;
      const minBy = minY >> 2, maxBy = maxY >> 2;
      const minBx = minX >> 2, maxBx = maxX >> 2;

      for (let by = minBy; by <= maxBy; by++) {
        const bRowOffset = by * bCols;
        const yStart = Math.max(minY, by << 2);
        const yEnd = Math.min(maxY, (by << 2) + 3);
        for (let bx = minBx; bx <= maxBx; bx++) {
          if (rCounts[bRowOffset + bx] === 0) continue;
          const xStart = Math.max(minX, bx << 2);
          const xEnd = Math.min(maxX, (bx << 2) + 3);
          for (let cy = yStart; cy <= yEnd; cy++) {
            const dy = cy - y;
            const dySq = dy * dy;
            const rowOffset = cy * w;
            for (let cx = xStart; cx <= xEnd; cx++) {
              const dx = cx - x;
              if (dx * dx + dySq > rSq) continue;
              const cell = grid[rowOffset + cx];
              if (cell && cell.length > 0) {
                for (let i = 0; i < cell.length; i++) {
                  const e = cell[i];
                  if (e.type === 'resource') resources.push(e);
                }
              }
            }
          }
        }
      }
      if (resources.length > 1) resources.sort(_cmpEntityId);
    }

    if (this._persistentResCache.size > 4096) this._persistentResCache.clear();
    this._persistentResCache.set(key, resources);
    return resources;
  }

  invalidateScanCache() {
    if (this._suppressInvalidate) return;
    if (this._scanCache.size > 0) this._scanCache.clear();
    if (this._scanBucketCache.size > 0) this._scanBucketCache.clear();
    if (this._agentScanCache.size > 0) this._agentScanCache.clear();
    if (this._resourceScanCache.size > 0) this._resourceScanCache.clear();
  }

  // Helper methods for systems to query nearby entities without intermediate full-list allocations
  _getNearbyByType(fx, fy, r, wantAgent) {
    const out = [];
    const ir = Math.max(0, r | 0);
    const minX = Math.max(0, fx - ir), maxX = Math.min(this.width - 1, fx + ir);
    const minY = Math.max(0, fy - ir), maxY = Math.min(this.height - 1, fy + ir);
    const rSq = r * r;
    const w = this.width;
    const grid = this.spatialGrid;
    const bCounts = wantAgent ? this._agentBlockCounts : this._blockCounts;
    const bCols = this._blockCols;
    const minBy = minY >> 2, maxBy = maxY >> 2;
    const minBx = minX >> 2, maxBx = maxX >> 2;

    for (let by = minBy; by <= maxBy; by++) {
      const bRowOffset = by * bCols;
      const yStart = Math.max(minY, by << 2);
      const yEnd = Math.min(maxY, (by << 2) + 3);
      for (let bx = minBx; bx <= maxBx; bx++) {
        if (bCounts[bRowOffset + bx] === 0) continue;
        const xStart = Math.max(minX, bx << 2);
        const xEnd = Math.min(maxX, (bx << 2) + 3);
        for (let cy = yStart; cy <= yEnd; cy++) {
          const dy = cy - fy;
          const dySq = dy * dy;
          const rowOffset = cy * w;
          for (let cx = xStart; cx <= xEnd; cx++) {
            const dx = cx - fx;
            if (dx * dx + dySq > rSq) continue;
            const cell = grid[rowOffset + cx];
            if (cell && cell.length > 0) {
              if (cell.length > 1 && !cell._sorted) {
                cell.sort(_cmpEntityId);
                cell._sorted = true;
              }
              for (let i = 0; i < cell.length; i++) {
                const e = cell[i];
                if (wantAgent) {
                  if (e.type === 'agent' && e.alive) out.push(e);
                } else if (e.type === 'building') {
                  out.push(e);
                }
              }
            }
          }
        }
      }
    }
    return out;
  }

  getNearbyAgents(x, y, radius) {
    return this._getNearbyByType(Math.floor(x), Math.floor(y), Math.ceil(radius), true);
  }

  getNearbyBuildings(x, y, radius) {
    return this._getNearbyByType(Math.floor(x), Math.floor(y), Math.ceil(radius), false);
  }

  serialize() {
    return {
      width: this.width,
      height: this.height,
      seed: this.seed,
      rngState: this.rng.getState(), // determinism: terrain gen advanced the stream; persist position
      elevation: Array.from(this.elevation),
      moisture: Array.from(this.moisture),
      temperature: Array.from(this.temperature),
      waterLevel: Array.from(this.waterLevel),
      biome: [...this.biome],
      riverFlow: Array.from(this.riverFlow),
      isRiverSource: Array.from(this.isRiverSource),
      roadTiles: Array.from(this.roadTiles),
      footTraffic: Array.from(this.footTraffic),
      fireTiles: Array.from(this.fireTiles),
      scorchedTiles: Array.from(this.scorchedTiles),
      craterTiles: Array.from(this.craterTiles || []),
      radiationTiles: Array.from(this.radiationTiles || []),
      skullMonuments: Array.isArray(this.skullMonuments) ? this.skullMonuments.map(m => ({ ...m })) : [],
      nextMonumentId: this.nextMonumentId || 1,
      bridgeTiles: Array.from(this.bridgeTiles),
      lakeTiles: Array.from(this.lakeTiles),
      worldConfig: this.worldConfig ? { ...this.worldConfig } : { terrainProfile: 'continents' }
    };
  }

  static deserialize(data) {
    const world = new WorldState(data.width, data.height, data.seed, {
      worldConfig: data.worldConfig || { terrainProfile: 'continents' }
    });
    // determinism: restore RNG stream position from the save (terrain gen in
    // the constructor above advanced it); fall back to legacy saves.
    if (data.rngState) {
      world.rng.setState(data.rngState);
    } else {
      world.rng.setState({ seed: data.seed, state: data.seed });
    }
    world.elevation = new Float32Array(data.elevation);
    world.moisture = new Float32Array(data.moisture);
    world.temperature = new Float32Array(data.temperature);
    world.waterLevel = new Float32Array(data.waterLevel || new Float32Array(data.width * data.height));
    world.biome = data.biome || new Array(data.width * data.height).fill('plains');
    world.riverFlow = new Float32Array(data.riverFlow || new Float32Array(data.width * data.height));
    world.isRiverSource = new Uint8Array(data.isRiverSource || new Uint8Array(data.width * data.height));
    world.roadTiles = new Uint8Array(data.roadTiles || new Uint8Array(data.width * data.height));
    world.footTraffic = new Uint16Array(data.footTraffic || new Uint16Array(data.width * data.height));
    world.fireTiles = new Uint16Array(data.fireTiles || new Uint16Array(data.width * data.height));
    world.scorchedTiles = new Uint8Array(data.scorchedTiles || new Uint8Array(data.width * data.height));
    world.craterTiles = new Uint8Array(data.craterTiles || new Uint8Array(data.width * data.height));
    world.radiationTiles = new Uint8Array(data.radiationTiles || new Uint8Array(data.width * data.height));
    world.skullMonuments = Array.isArray(data.skullMonuments) ? data.skullMonuments.map(m => ({ ...m })) : [];
    world.nextMonumentId = data.nextMonumentId || (world.skullMonuments.length + 1);
    world._radiationActive = world.radiationTiles.some(v => v > 0);
    world._radMinX = undefined;
    world._radActiveCount = -1;
    world._scorchedActive = world.scorchedTiles.some(v => v > 0);
    world._scorchMinX = undefined;
    world._craterActive = world.craterTiles.some(v => v > 0);
    world._roadActive = world.roadTiles.some(v => v > 0);
    world.bridgeTiles = new Uint8Array(data.bridgeTiles || new Uint8Array(data.width * data.height));
    world._bridgeActive = world.bridgeTiles.some(v => v > 0);
    if (Array.isArray(data.lakeTiles)) {
      world.lakeTiles = new Uint8Array(data.lakeTiles);
    } else {
      const reconstructed = new Uint8Array(data.width * data.height);
      for (let i = 0; i < reconstructed.length; i++) {
        if (world.biome[i] === 'water' && world.waterLevel[i] >= 2.15 && world.riverFlow[i] > 0 && world.riverFlow[i] < 0.45) {
          reconstructed[i] = 1;
        }
      }
      world.lakeTiles = reconstructed;
    }
    return world;
  }
}
