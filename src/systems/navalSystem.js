/**
 * Naval & Coastal/River System (Phase 6)
 * Handles deterministic coastal/river Docks, Fishing Boats, River Barges for trade,
 * and Amphibious Raid longboats for warbands crossing water or unbridged rivers.
 *
 * Strictly deterministic: zero Math.random(), zero sim._rng() calls so existing
 * world seed streams remain undisturbed.
 */

import { BUILDING_TYPES } from '../core/constants.js';
import { Building } from '../simulation/building.js';

const WATER_DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1]
];

const WARSHIP_BLUEPRINTS = [
  {
    minEra: 8,
    tier: 'destroyer',
    label: 'Missile Destroyer',
    maxHp: 540,
    damage: 74,
    range: 7.8,
    speed: 0.48,
    cooldown: 8,
    woodCost: 16,
    oreCost: 24,
    projectile: 'tracer_fire'
  },
  {
    minEra: 7,
    tier: 'ironclad',
    label: 'Steam Ironclad',
    maxHp: 380,
    damage: 54,
    range: 6.4,
    speed: 0.43,
    cooldown: 9,
    woodCost: 18,
    oreCost: 18,
    projectile: 'artillery_shell'
  },
  {
    minEra: 6,
    tier: 'frigate',
    label: 'Broadside Frigate',
    maxHp: 265,
    damage: 38,
    range: 5.6,
    speed: 0.41,
    cooldown: 10,
    woodCost: 22,
    oreCost: 10,
    projectile: 'musket_shot'
  },
  {
    minEra: 3,
    tier: 'galley',
    label: 'Armored Galley',
    maxHp: 175,
    damage: 25,
    range: 4.5,
    speed: 0.37,
    cooldown: 11,
    woodCost: 16,
    oreCost: 5,
    projectile: 'catapult_boulder'
  },
  {
    minEra: 1,
    tier: 'longship',
    label: 'War Longship',
    maxHp: 110,
    damage: 16,
    range: 3.6,
    speed: 0.34,
    cooldown: 12,
    woodCost: 10,
    oreCost: 0,
    projectile: 'arrow'
  }
];

export function getWarshipBlueprint(eraId = 1) {
  const e = Number.isFinite(eraId) ? eraId : 1;
  for (let i = 0; i < WARSHIP_BLUEPRINTS.length; i++) {
    if (e >= WARSHIP_BLUEPRINTS[i].minEra) {
      return WARSHIP_BLUEPRINTS[i];
    }
  }
  return WARSHIP_BLUEPRINTS[WARSHIP_BLUEPRINTS.length - 1];
}

export class NavalSystem {
  constructor(simulation) {
    this.sim = simulation;
    this.vessels = [];
    this.nextVesselId = 1;
    this._battleLogCooldown = new Map();
    this.stats = {
      fishingTrips: 0,
      fishCaught: 0,
      bargeDeliveries: 0,
      bargeCargoMoved: 0,
      amphibiousRaids: 0,
      amphibiousLandings: 0,
      warshipsCommissioned: 0,
      navalBattles: 0,
      vesselsSunk: 0,
      bargesIntercepted: 0,
      raidsIntercepted: 0
    };
    this._bfsStamp = null;
    this._bfsParent = null;
    this._bfsQueue = null;
    this._bfsToken = 0;
  }

  _ensureBfsBuffers(size) {
    if (!this._bfsStamp || this._bfsStamp.length < size) {
      this._bfsStamp = new Int32Array(size);
      this._bfsParent = new Int32Array(size);
    }
    this._bfsToken = (this._bfsToken + 1) | 0;
    if (this._bfsToken <= 0) {
      this._bfsStamp.fill(0);
      this._bfsToken = 1;
    }
    return this._bfsToken;
  }

  /**
   * True if tile (tx, ty) is navigable water (ocean/sea/lake biome, deep waterLevel, or river channel).
   */
  isWaterTile(tx, ty) {
    const world = this.sim?.world;
    if (!world) return false;
    const x = Math.floor(tx);
    const y = Math.floor(ty);
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return false;
    const idx = y * world.width + x;
    const biome = world.biome ? world.biome[idx] : null;
    if (biome === 'water' || biome === 'ocean' || biome === 'deep_water') return true;
    if (world.waterLevel && world.waterLevel[idx] > 0.3) return true;
    if (world.riverFlow && world.riverFlow[idx] > 0.28) return true;
    return false;
  }

  /**
   * Deterministic spiral scan for nearest navigable water tile within maxR.
   */
  findNearestWaterTile(cx, cy, maxR = 8) {
    const world = this.sim?.world;
    if (!world) return null;
    const ix = Math.floor(cx);
    const iy = Math.floor(cy);

    let best = null;
    let bestD2 = Infinity;

    for (let r = 0; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = ix + dx;
          const y = iy + dy;
          if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue;
          if (!this.isWaterTile(x, y)) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = { tx: x, ty: y, x: x + 0.5, y: y + 0.5 };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /**
   * Find a walkable shoreline tile near (cx, cy) that directly borders water,
   * avoiding existing buildings within clearance radius 2.
   */
  findShorelineSite(cx, cy, minR = 2, maxR = 16) {
    const world = this.sim?.world;
    if (!world) return null;
    const ix = Math.floor(cx);
    const iy = Math.floor(cy);
    const buildings = this.sim.buildings || [];

    for (let r = minR; r <= maxR; r++) {
      let best = null;
      let bestD2 = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = ix + dx;
          const y = iy + dy;
          if (x < 3 || y < 3 || x >= world.width - 3 || y >= world.height - 3) continue;
          if (!world.isWalkable(x, y) || this.isWaterTile(x, y)) continue;

          // Must border at least one orthogonal water tile (preferred) or diagonal water tile
          let waterNeighbor = null;
          for (let d = 0; d < 4; d++) {
            const nx = x + WATER_DIRS[d][0];
            const ny = y + WATER_DIRS[d][1];
            if (this.isWaterTile(nx, ny)) {
              waterNeighbor = { wx: nx + 0.5, wy: ny + 0.5 };
              break;
            }
          }
          if (!waterNeighbor) continue;

          // Clear of existing buildings
          let blocked = false;
          for (let i = 0; i < buildings.length; i++) {
            const b = buildings[i];
            if (Math.abs(b.x - x) <= 2 && Math.abs(b.y - y) <= 2) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;

          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = { x, y, waterX: waterNeighbor.wx, waterY: waterNeighbor.wy };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /**
   * True if a connected water path exists between two water coordinates.
   */
  hasWaterPath(wx1, wy1, wx2, wy2, maxExpand = 1400) {
    const world = this.sim?.world;
    if (!world) return false;
    const W = world.width;
    const H = world.height;
    const startX = Math.max(0, Math.min(W - 1, Math.floor(wx1)));
    const startY = Math.max(0, Math.min(H - 1, Math.floor(wy1)));
    const goalX = Math.max(0, Math.min(W - 1, Math.floor(wx2)));
    const goalY = Math.max(0, Math.min(H - 1, Math.floor(wy2)));

    if (!this.isWaterTile(startX, startY) || !this.isWaterTile(goalX, goalY)) return false;
    if ((goalX - startX) * (goalX - startX) + (goalY - startY) * (goalY - startY) <= 6.25) return true;

    const size = W * H;
    const token = this._ensureBfsBuffers(size);
    const stamp = this._bfsStamp;
    const qCap = Math.min(size, maxExpand * 8 + 64);
    if (!this._bfsQueue || this._bfsQueue.length < qCap) {
      this._bfsQueue = new Int32Array(Math.max(size, qCap));
    }
    const queue = this._bfsQueue;

    const startKey = startY * W + startX;
    stamp[startKey] = token;
    queue[0] = startKey;
    let qLen = 1;
    let expanded = 0;

    for (let head = 0; head < qLen && expanded < maxExpand; head++) {
      const cKey = queue[head];
      const cx = cKey % W;
      const cy = (cKey / W) | 0;
      expanded++;
      if ((goalX - cx) * (goalX - cx) + (goalY - cy) * (goalY - cy) <= 6.25) {
        return true;
      }
      for (let d = 0; d < WATER_DIRS.length; d++) {
        const nx = cx + WATER_DIRS[d][0];
        const ny = cy + WATER_DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const nKey = ny * W + nx;
        if (stamp[nKey] === token) continue;
        if (!this.isWaterTile(nx, ny)) continue;
        stamp[nKey] = token;
        queue[qLen++] = nKey;
      }
    }
    return false;
  }

  /**
   * True if a trade route between s1 and s2 can operate via connected river/coastal barge.
   */
  routeUsesWater(s1, s2) {
    if (!s1?.center || !s2?.center) return false;
    const buildings = this.sim.buildings || [];
    const dock1 = buildings.find(b => b.settlementId === s1.id && b.buildingType === BUILDING_TYPES.DOCK && !b.isRuined);
    const dock2 = buildings.find(b => b.settlementId === s2.id && b.buildingType === BUILDING_TYPES.DOCK && !b.isRuined);

    const w1 = this.findNearestWaterTile(dock1?.x ?? s1.center.x, dock1?.y ?? s1.center.y, 14);
    const w2 = this.findNearestWaterTile(dock2?.x ?? s2.center.x, dock2?.y ?? s2.center.y, 14);
    if (!w1 || !w2) return false;

    // Must actually share a connected waterway (prevents barges stranded on isolated lakes)
    if (!this.hasWaterPath(w1.x, w1.y, w2.x, w2.y, 1400)) return false;

    if (dock1 && dock2) return true;

    // Check if the direct line crosses unbridged water tiles
    const steps = Math.max(4, Math.ceil(Math.hypot(s2.center.x - s1.center.x, s2.center.y - s1.center.y)));
    let waterHits = 0;
    for (let i = 1; i < steps; i++) {
      const px = Math.floor(s1.center.x + ((s2.center.x - s1.center.x) * i) / steps);
      const py = Math.floor(s1.center.y + ((s2.center.y - s1.center.y) * i) / steps);
      if (this.isWaterTile(px, py) && !this.sim.world?.isBridge?.(px, py)) {
        waterHits++;
        if (waterHits >= 1) return true;
      }
    }
    return Boolean(dock1 || dock2);
  }

  /**
   * Bounded deterministic BFS over water tiles from (sx, sy) toward (tx, ty).
   * Returns next waypoint { x, y } on water, or null if disconnected.
   */
  findNextWaterStep(sx, sy, tx, ty, maxExpand = 500) {
    const world = this.sim?.world;
    if (!world) return null;
    const W = world.width;
    const H = world.height;
    const startX = Math.max(0, Math.min(W - 1, Math.floor(sx)));
    const startY = Math.max(0, Math.min(H - 1, Math.floor(sy)));
    const goalX = Math.max(0, Math.min(W - 1, Math.floor(tx)));
    const goalY = Math.max(0, Math.min(H - 1, Math.floor(ty)));

    if (startX === goalX && startY === goalY) return { x: goalX + 0.5, y: goalY + 0.5 };

    const size = W * H;
    const token = this._ensureBfsBuffers(size);
    const stamp = this._bfsStamp;
    const parent = this._bfsParent;
    const qCap = Math.min(size, maxExpand * 8 + 64);
    if (!this._bfsQueue || this._bfsQueue.length < qCap) {
      this._bfsQueue = new Int32Array(Math.max(size, qCap));
    }
    const queue = this._bfsQueue;

    const startKey = startY * W + startX;
    stamp[startKey] = token;
    parent[startKey] = -1;
    queue[0] = startKey;
    let qLen = 1;

    let bestNode = -1;
    let bestDistSq = (goalX - startX) * (goalX - startX) + (goalY - startY) * (goalY - startY);
    let expanded = 0;

    for (let head = 0; head < qLen && expanded < maxExpand; head++) {
      const cKey = queue[head];
      const cx = cKey % W;
      const cy = (cKey / W) | 0;
      expanded++;

      if (cx === goalX && cy === goalY) {
        bestNode = cKey;
        break;
      }

      for (let d = 0; d < WATER_DIRS.length; d++) {
        const nx = cx + WATER_DIRS[d][0];
        const ny = cy + WATER_DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const nKey = ny * W + nx;
        if (stamp[nKey] === token) continue;
        if (!this.isWaterTile(nx, ny)) continue;

        stamp[nKey] = token;
        parent[nKey] = cKey;
        queue[qLen++] = nKey;

        const d2 = (goalX - nx) * (goalX - nx) + (goalY - ny) * (goalY - ny);
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestNode = nKey;
        }
        if (nx === goalX && ny === goalY) {
          bestNode = nKey;
          head = qLen;
          break;
        }
      }
    }

    if (bestNode === -1 || bestNode === startKey) return null;

    let cur = bestNode;
    let prev = parent[cur];
    let guard = 0;
    while (prev !== -1 && prev !== startKey && guard++ < maxExpand) {
      cur = prev;
      prev = parent[cur];
    }
    const rx = cur % W;
    const ry = (cur / W) | 0;
    return { x: rx + 0.5, y: ry + 0.5 };
  }

  /**
   * Place a Dock blueprint via God Power (snaps water clicks to nearest walkable shore tile).
   */
  placeDockBlueprint(x, y) {
    const world = this.sim?.world;
    if (!world) return { success: false, reason: 'No world' };
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 2 || ty < 2 || tx >= world.width - 2 || ty >= world.height - 2) {
      return { success: false, reason: 'Out of bounds' };
    }

    let site = null;
    if (world.isWalkable(tx, ty) && !this.isWaterTile(tx, ty)) {
      // Clicked on land: check if it borders water directly or find nearby shore
      for (let d = 0; d < WATER_DIRS.length; d++) {
        const wx = tx + WATER_DIRS[d][0];
        const wy = ty + WATER_DIRS[d][1];
        if (this.isWaterTile(wx, wy)) {
          site = { x: tx, y: ty, waterX: wx + 0.5, waterY: wy + 0.5 };
          break;
        }
      }
    }
    if (!site) {
      site = this.findShorelineSite(tx, ty, 0, 5);
    }
    if (!site) {
      return { success: false, reason: 'Docks must be placed on shoreline tiles bordering river or ocean water!' };
    }

    let nearestS = null;
    let minSDist = 28.0;
    if (this.sim.settlementSystem) {
      for (const s of this.sim.settlementSystem.settlements.values()) {
        if (!s.center) continue;
        const d = Math.hypot(s.center.x - site.x, s.center.y - site.y);
        if (d < minSDist) {
          minSDist = d;
          nearestS = s;
        }
      }
    }

    const sid = nearestS ? nearestS.id : null;
    const fid = nearestS ? nearestS.factionId : null;
    const dock = new Building(site.x, site.y, BUILDING_TYPES.DOCK, this.sim.idGen, sid, fid);
    dock.constructionProgress = 0;
    dock.complete = false;
    dock.facingWaterX = site.waterX;
    dock.facingWaterY = site.waterY;
    this.sim.buildings.push(dock);
    world.addToSpatialIndex(site.x, site.y, dock);
    this.sim._occStamp = -1;
    this.sim._invalidateBuildingCache?.();
    if (nearestS) {
      if (!nearestS.buildings) nearestS.buildings = [];
      nearestS.buildings.push(dock);
    }

    this.sim.eventBus?.emit('BLUEPRINT_PLACED', {
      type: BUILDING_TYPES.DOCK,
      settlementName: nearestS?.name || null,
      x: site.x,
      y: site.y
    });

    return { success: true, dock, settlement: nearestS };
  }

  /**
   * Pick a deterministic coastal/river fishing patch offset from dock water anchor.
   */
  findFishingSpot(wx, wy, salt = 0) {
    const dirIdx = Math.abs(Math.floor(salt)) % 8;
    for (let k = 0; k < 8; k++) {
      const dir = WATER_DIRS[(dirIdx + k) % 8];
      for (let dist = 6; dist >= 2; dist--) {
        const cx = Math.floor(wx + dir[0] * dist);
        const cy = Math.floor(wy + dir[1] * dist);
        if (this.isWaterTile(cx, cy)) {
          return { x: cx + 0.5, y: cy + 0.5 };
        }
      }
    }
    return { x: wx, y: wy };
  }

  /**
   * Main per-tick naval update: plans docks for coastal/river towns, spawns
   * fishing boats & river trade barges, and advances all active vessels.
   */
  update(tick = 0) {
    if (!this.sim || !this.sim.world) return;

    if (tick % 30 === 0) {
      this.planSettlementDocks();
      this.ensureFishingVessels();
      this.ensureBargeVessels();
      this.ensureWarshipVessels(tick);
    }

    for (let i = 0; i < this.vessels.length; i++) {
      const v = this.vessels[i];
      if (!v || v._sunk) continue;
      v.ageTicks = (v.ageTicks || 0) + 1;

      if (v.kind === 'fishing') {
        this.updateFishingVessel(v);
      } else if (v.kind === 'barge') {
        const keep = this.updateBargeVessel(v);
        if (!keep) v._sunk = true;
      } else if (v.kind === 'raid') {
        const keep = this.updateRaidVessel(v);
        if (!keep) v._sunk = true;
      } else if (v.kind === 'warship') {
        const keep = this.updateWarshipVessel(v, tick);
        if (!keep) v._sunk = true;
      }
    }

    for (let i = this.vessels.length - 1; i >= 0; i--) {
      if (!this.vessels[i] || this.vessels[i]._sunk) {
        this.vessels.splice(i, 1);
      }
    }
  }

  planSettlementDocks() {
    const settlements = this.sim.settlementSystem?.settlements;
    if (!settlements) return;
    const buildings = this.sim.buildings || [];
    const tickNow = this.sim.clock?.tick ?? 0;
    const inlandCache = this._inlandSkipCache || (this._inlandSkipCache = new Map());

    for (const s of settlements.values()) {
      if (s.ruined || !s.center) continue;
      const pop = s.population || s.agentIds?.size || 0;
      if (pop < 4) continue;

      const sBlds = Array.isArray(s.buildings) && s.buildings.length > 0 ? s.buildings : buildings;
      let hasDock = false;
      let pending = 0;
      for (let i = 0; i < sBlds.length; i++) {
        const b = sBlds[i];
        if (!b || b.settlementId !== s.id || b.isRuined) continue;
        if (!b.complete) pending++;
        if (b.buildingType === BUILDING_TYPES.DOCK) {
          hasDock = true;
          break;
        }
      }
      if (hasDock || pending >= 2) continue;

      const cached = inlandCache.get(s.id);
      const sx = Math.floor(s.center.x);
      const sy = Math.floor(s.center.y);
      if (cached && cached.x === sx && cached.y === sy && (tickNow - cached.tick) < 180) {
        continue;
      }

      const site = this.findShorelineSite(s.center.x, s.center.y, 2, 16);
      if (!site) {
        inlandCache.set(s.id, { tick: tickNow, x: sx, y: sy });
        continue;
      }

      const dock = new Building(site.x, site.y, BUILDING_TYPES.DOCK, this.sim.idGen, s.id, s.factionId ?? null);
      dock.constructionProgress = 0;
      dock.complete = false;
      dock.facingWaterX = site.waterX;
      dock.facingWaterY = site.waterY;
      this.sim.buildings.push(dock);
      this.sim.world.addToSpatialIndex(site.x, site.y, dock);
      this.sim._occStamp = -1;
      this.sim._invalidateBuildingCache?.();
      if (!s.buildings) s.buildings = [];
      s.buildings.push(dock);

      this.sim.eventBus?.emit('BLUEPRINT_PLACED', {
        type: BUILDING_TYPES.DOCK,
        settlementName: s.name,
        x: site.x,
        y: site.y
      });
    }
  }

  ensureFishingVessels() {
    const buildings = this.sim.buildings || [];
    for (let i = 0; i < buildings.length; i++) {
      const dock = buildings[i];
      if (!dock.complete || dock.isRuined || dock.buildingType !== BUILDING_TYPES.DOCK) continue;

      const exists = this.vessels.some(v => v.kind === 'fishing' && v.homeDockId === dock.id);
      if (exists) continue;

      const waterAnchor = this.findNearestWaterTile(dock.x, dock.y, 4);
      if (!waterAnchor) continue;

      const settlement = dock.settlementId != null ? this.sim.settlementSystem?.settlements.get(dock.settlementId) : null;
      const spot = this.findFishingSpot(waterAnchor.x, waterAnchor.y, dock.id || this.nextVesselId);

      const id = this.nextVesselId++;
      this.vessels.push({
        id,
        kind: 'fishing',
        name: `${settlement?.name || 'Harbor'} Fisher #${id}`,
        settlementId: dock.settlementId ?? null,
        factionId: dock.factionId ?? null,
        homeDockId: dock.id,
        homeWaterX: waterAnchor.x,
        homeWaterY: waterAnchor.y,
        x: waterAnchor.x,
        y: waterAnchor.y,
        targetX: spot.x,
        targetY: spot.y,
        state: 'outbound',
        cargo: { resource: 'food', amount: 0, capacity: 5 },
        harvestTicks: 0,
        routeId: null,
        targetSettlementId: null,
        warbandId: null,
        bannerColor: settlement?.bannerColor || '#38bdf8',
        facing: 1,
        ageTicks: 0
      });
    }
  }

  ensureBargeVessels() {
    const routes = this.sim.tradeSystem?.tradeRoutes || [];
    const settlements = this.sim.settlementSystem?.settlements;
    if (!settlements) return;

    for (let i = 0; i < routes.length; i++) {
      const route = routes[i];
      if (!route.active) continue;
      if (route.transportMode !== 'barge') {
        const s1 = settlements.get(route.from);
        const s2 = settlements.get(route.to);
        if (s1 && s2 && this.routeUsesWater(s1, s2)) {
          route.transportMode = 'barge';
        } else {
          continue;
        }
      }

      const activeBarge = this.vessels.some(v => v.kind === 'barge' && v.routeId === route.id);
      if (activeBarge) continue;

      const fromS = settlements.get(route.from);
      const toS = settlements.get(route.to);
      if (!fromS || !toS || fromS.ruined || toS.ruined) continue;

      // Prefer a dock if present, else nearest water tile to settlement center
      const buildings = this.sim.buildings || [];
      const fromDock = buildings.find(b => b.complete && !b.isRuined && b.buildingType === BUILDING_TYPES.DOCK && b.settlementId === fromS.id);
      const toDock = buildings.find(b => b.complete && !b.isRuined && b.buildingType === BUILDING_TYPES.DOCK && b.settlementId === toS.id);

      const startW = this.findNearestWaterTile(fromDock?.x ?? fromS.center.x, fromDock?.y ?? fromS.center.y, 14);
      const endW = this.findNearestWaterTile(toDock?.x ?? toS.center.x, toDock?.y ?? toS.center.y, 14);
      if (!startW || !endW || !this.hasWaterPath(startW.x, startW.y, endW.x, endW.y, 1400)) {
        route.transportMode = 'land';
        continue;
      }

      // Pick tradable commodity (safe against going negative)
      const cargoLoad = this._loadBargeCargo(fromS, toS);
      const id = this.nextVesselId++;
      this.vessels.push({
        id,
        kind: 'barge',
        name: `${fromS.name} River Barge`,
        settlementId: fromS.id,
        targetSettlementId: toS.id,
        factionId: fromS.factionId ?? null,
        homeDockId: fromDock?.id ?? null,
        homeWaterX: startW.x,
        homeWaterY: startW.y,
        x: startW.x,
        y: startW.y,
        targetX: endW.x,
        targetY: endW.y,
        state: 'sailing_outbound',
        cargo: cargoLoad,
        harvestTicks: 0,
        hp: 75,
        maxHp: 75,
        routeId: route.id,
        warbandId: null,
        bannerColor: fromS.bannerColor || '#f59e0b',
        facing: 1,
        ageTicks: 0
      });
    }
  }

  _settlementIsAtWar(settlementId) {
    if (settlementId == null) return false;
    const dip = this.sim?.diplomacySystem;
    if (!dip) return false;
    if (Array.isArray(dip.activeWars)) {
      for (let i = 0; i < dip.activeWars.length; i++) {
        const w = dip.activeWars[i];
        if (w && w.active && (w.attackerId === settlementId || w.defenderId === settlementId)) {
          return true;
        }
      }
    }
    return false;
  }

  _areHostileSettlements(idA, idB) {
    if (idA == null || idB == null || idA === idB) return false;
    const dip = this.sim?.diplomacySystem;
    if (!dip) return false;
    const rel = dip.getRelation?.(idA, idB);
    if (rel && rel.status === 'war') return true;
    if (Array.isArray(dip.activeWars)) {
      for (let i = 0; i < dip.activeWars.length; i++) {
        const w = dip.activeWars[i];
        if (!w || !w.active) continue;
        if (
          (w.attackerId === idA && w.defenderId === idB) ||
          (w.attackerId === idB && w.defenderId === idA)
        ) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Commission era-scaled warships at completed harbor docks for settlements at war
   * (or affluent Epoch 6+ naval powers keeping a flagship patrol).
   */
  ensureWarshipVessels(tick = 0) {
    const buildings = this.sim.buildings || [];
    const settlements = this.sim.settlementSystem?.settlements;
    if (!settlements) return;

    for (let i = 0; i < buildings.length; i++) {
      const dock = buildings[i];
      if (!dock || !dock.complete || dock.isRuined || dock.buildingType !== BUILDING_TYPES.DOCK) continue;
      if (dock.settlementId == null) continue;

      const settlement = settlements.get(dock.settlementId);
      if (!settlement || settlement.ruined) continue;
      const pop = settlement.population || settlement.agentIds?.size || 0;
      if (pop < 5) continue;

      const eraId = this.sim.civilizationAgeSystem?.getSettlementAge?.(settlement.id)?.ageId || 1;
      const atWar = this._settlementIsAtWar(settlement.id);
      const stock = settlement.stockpile || {};
      const canPatrolPeacetime = eraId >= 6 && pop >= 14 && (stock.wood || 0) >= 35;
      if (!atWar && !canPatrolPeacetime) continue;

      const maxFleet = atWar ? (eraId >= 8 ? 3 : eraId >= 5 ? 2 : 1) : 1;
      let currentFleet = 0;
      for (let vIdx = 0; vIdx < this.vessels.length; vIdx++) {
        const v = this.vessels[vIdx];
        if (v && !v._sunk && v.kind === 'warship' && v.settlementId === settlement.id) {
          currentFleet++;
        }
      }
      if (currentFleet >= maxFleet) continue;

      const bp = getWarshipBlueprint(eraId);
      const woodReq = atWar ? Math.min(10, bp.woodCost) : bp.woodCost;
      if ((stock.wood || 0) < woodReq) continue;
      if (!atWar && bp.oreCost > 0 && (stock.ore || 0) < Math.min(8, bp.oreCost)) continue;

      const waterAnchor = this.findNearestWaterTile(dock.x, dock.y, 4);
      if (!waterAnchor) continue;

      stock.wood = Math.max(0, (stock.wood || 0) - woodReq);
      if (bp.oreCost > 0 && (stock.ore || 0) > 0) {
        stock.ore = Math.max(0, stock.ore - Math.min(stock.ore, Math.ceil(bp.oreCost * 0.5)));
      }

      const spot = this.findFishingSpot(waterAnchor.x, waterAnchor.y, dock.id + currentFleet * 3 + Math.floor(tick / 30));
      const id = this.nextVesselId++;
      const vessel = {
        id,
        kind: 'warship',
        warshipTier: bp.tier,
        vesselClass: bp.label,
        eraId,
        name: `${settlement.name} ${bp.label} #${id}`,
        settlementId: settlement.id,
        factionId: settlement.factionId ?? null,
        homeDockId: dock.id,
        homeWaterX: waterAnchor.x,
        homeWaterY: waterAnchor.y,
        x: waterAnchor.x,
        y: waterAnchor.y,
        targetX: spot.x,
        targetY: spot.y,
        state: 'patrolling',
        hp: bp.maxHp,
        maxHp: bp.maxHp,
        damage: bp.damage,
        range: bp.range,
        speed: bp.speed,
        cooldown: bp.cooldown,
        fireCooldown: 0,
        projectile: bp.projectile,
        kills: 0,
        cargo: { resource: 'ordnance', amount: 0, capacity: 0 },
        harvestTicks: 0,
        routeId: null,
        targetSettlementId: null,
        targetVesselId: null,
        warbandId: null,
        bannerColor: settlement.factionColor || settlement.bannerColor || '#38bdf8',
        facing: 1,
        ageTicks: 0
      };
      this.vessels.push(vessel);
      this.stats.warshipsCommissioned++;
      this.sim.eventBus?.emit('WARSHIP_COMMISSIONED', {
        vesselId: vessel.id,
        name: vessel.name,
        vesselClass: bp.label,
        warshipTier: bp.tier,
        eraId,
        settlementId: settlement.id,
        settlementName: settlement.name,
        x: vessel.x,
        y: vessel.y
      });
    }
  }

  _loadBargeCargo(fromS, toS) {
    const tradeSys = this.sim.tradeSystem;
    const candidates = ['plank', 'bread', 'food', 'wood', 'ore'];
    for (let i = 0; i < candidates.length; i++) {
      const res = candidates[i];
      const avail = tradeSys
        ? tradeSys.tradeableAmount(fromS, res)
        : Math.max(0, (fromS.stockpile?.[res] || 0) - 10);
      if (avail >= 4) {
        const amount = Math.min(30, Math.floor(avail));
        fromS.stockpile[res] = Math.max(0, (fromS.stockpile[res] || 0) - amount);
        return { resource: res, amount, capacity: 30 };
      }
    }
    return { resource: 'food', amount: 0, capacity: 30 };
  }

  moveVesselToward(v, destX, destY, speed = 0.3) {
    const dx = destX - v.x;
    const dy = destY - v.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= 0.05) return true;

    const screenDx = dx - dy;
    if (Math.abs(screenDx) > 0.01) {
      v.facing = screenDx < 0 ? -1 : 1;
    }

    const step = Math.min(speed, dist);
    const nx = v.x + (dx / dist) * step;
    const ny = v.y + (dy / dist) * step;

    if (this.isWaterTile(Math.floor(nx), Math.floor(ny))) {
      v.x = nx;
      v.y = ny;
      v._stuckCount = 0;
      return Math.hypot(destX - v.x, destY - v.y) <= 0.6;
    }

    // Blocked by riverbank/coast: steer smoothly via bounded water BFS
    const waypoint = this.findNextWaterStep(v.x, v.y, destX, destY);
    if (waypoint) {
      const wdx = waypoint.x - v.x;
      const wdy = waypoint.y - v.y;
      const wd = Math.hypot(wdx, wdy);
      if (wd > 0.01) {
        const wStep = Math.min(speed, wd);
        v.x += (wdx / wd) * wStep;
        v.y += (wdy / wd) * wStep;
        v._stuckCount = 0;
        return Math.hypot(destX - v.x, destY - v.y) <= 0.8;
      }
    }

    v._stuckCount = (v._stuckCount || 0) + 1;
    return false;
  }

  updateFishingVessel(v) {
    if (v.state === 'outbound') {
      const arrived = this.moveVesselToward(v, v.targetX, v.targetY, 0.28);
      if (arrived || (v._stuckCount || 0) > 12) {
        v._stuckCount = 0;
        v.state = 'fishing';
        v.harvestTicks = 12;
      }
    } else if (v.state === 'fishing') {
      v.harvestTicks = Math.max(0, (v.harvestTicks || 0) - 1);
      if (v.harvestTicks === 0) {
        v.cargo = { resource: 'food', amount: 5, capacity: 5 };
        v.state = 'returning';
      }
    } else if (v.state === 'returning') {
      const arrived = this.moveVesselToward(v, v.homeWaterX, v.homeWaterY, 0.28);
      if (arrived || Math.hypot(v.x - v.homeWaterX, v.y - v.homeWaterY) <= 1.2 || (v._stuckCount || 0) > 18) {
        v._stuckCount = 0;
        if (v.cargo?.amount > 0 && v.settlementId != null) {
          this.sim.settlementSystem?.depositToStockpile(v.settlementId, 'food', v.cargo.amount);
          this.stats.fishingTrips++;
          this.stats.fishCaught += v.cargo.amount;
          this.sim.eventBus?.emit('FISHING_CATCH_LANDED', {
            vesselId: v.id,
            settlementId: v.settlementId,
            amount: v.cargo.amount
          });
        }
        v.cargo = { resource: 'food', amount: 0, capacity: 5 };
        const nextSpot = this.findFishingSpot(v.homeWaterX, v.homeWaterY, (v.id || 1) + Math.floor((v.ageTicks || 0) / 10));
        v.targetX = nextSpot.x;
        v.targetY = nextSpot.y;
        v.state = 'outbound';
      }
    }
  }

  updateBargeVessel(v) {
    const settlements = this.sim.settlementSystem?.settlements;
    const fromS = settlements?.get(v.settlementId);
    const toS = settlements?.get(v.targetSettlementId);
    if (!fromS || !toS || fromS.ruined || toS.ruined) return false;

    if ((v._stuckCount || 0) >= 24) {
      const route = (this.sim.tradeSystem?.tradeRoutes || []).find(r => r.id === v.routeId);
      if (route) route.transportMode = 'land';
      if (v.cargo?.amount > 0) {
        const refundTarget = v.state === 'sailing_return' ? toS : fromS;
        this.sim.settlementSystem?.depositToStockpile(refundTarget.id, v.cargo.resource, v.cargo.amount);
        v.cargo.amount = 0;
      }
      return false;
    }

    if (v.state === 'sailing_outbound') {
      const arrived = this.moveVesselToward(v, v.targetX, v.targetY, 0.34);
      if (arrived || Math.hypot(v.x - v.targetX, v.y - v.targetY) <= 1.2) {
        if (v.cargo?.amount > 0) {
          const bankPower = Math.max(
            this.sim.getSettlementBuildingBonus?.(fromS.id, 'bank')?.power || 0,
            this.sim.getSettlementBuildingBonus?.(toS.id, 'bank')?.power || 0
          );
          const delivered = bankPower > 0
            ? Math.max(v.cargo.amount, Math.round(v.cargo.amount * (1 + Math.min(0.75, bankPower * 0.25))))
            : v.cargo.amount;
          this.sim.settlementSystem?.depositToStockpile(toS.id, v.cargo.resource, delivered);
          this.stats.bargeDeliveries++;
          this.stats.bargeCargoMoved += delivered;
          const outRoute = (this.sim.tradeSystem?.tradeRoutes || []).find(r => r.id === v.routeId) || null;
          this.sim.tradeSystem?._recordLedgerTrade?.(fromS.id, toS.id, v.cargo.resource, delivered, outRoute);
          this.sim.eventBus?.emit('BARGE_TRADE_COMPLETED', {
            from: fromS.name,
            to: toS.name,
            resource: v.cargo.resource,
            amount: delivered
          });
          v.cargo.amount = 0;
        }
        // Load return cargo if target has surplus
        v.cargo = this._loadBargeCargo(toS, fromS);
        v.state = 'sailing_return';
      }
    } else if (v.state === 'sailing_return') {
      const arrived = this.moveVesselToward(v, v.homeWaterX, v.homeWaterY, 0.34);
      if (arrived || Math.hypot(v.x - v.homeWaterX, v.y - v.homeWaterY) <= 1.2) {
        if (v.cargo?.amount > 0) {
          const bankPower = Math.max(
            this.sim.getSettlementBuildingBonus?.(fromS.id, 'bank')?.power || 0,
            this.sim.getSettlementBuildingBonus?.(toS.id, 'bank')?.power || 0
          );
          const delivered = bankPower > 0
            ? Math.max(v.cargo.amount, Math.round(v.cargo.amount * (1 + Math.min(0.75, bankPower * 0.25))))
            : v.cargo.amount;
          this.sim.settlementSystem?.depositToStockpile(fromS.id, v.cargo.resource, delivered);
          this.stats.bargeDeliveries++;
          this.stats.bargeCargoMoved += delivered;
          const retRoute = (this.sim.tradeSystem?.tradeRoutes || []).find(r => r.id === v.routeId) || null;
          this.sim.tradeSystem?._recordLedgerTrade?.(toS.id, fromS.id, v.cargo.resource, delivered, retRoute);
          this.sim.eventBus?.emit('BARGE_TRADE_COMPLETED', {
            from: toS.name,
            to: fromS.name,
            resource: v.cargo.resource,
            amount: delivered
          });
          v.cargo.amount = 0;
        }
        // Reload outbound cargo and repeat if route stays active
        const route = (this.sim.tradeSystem?.tradeRoutes || []).find(r => r.id === v.routeId);
        if (!route || !route.active) return false;
        v.cargo = this._loadBargeCargo(fromS, toS);
        v.state = 'sailing_outbound';
      }
    }
    return true;
  }

  /**
   * Checks if a warband advancing from commander toward destPos hits water/river
   * and embarks the squad on an amphibious raid longboat.
   */
  tryEmbarkWarband(warband, commander, destPos) {
    if (!warband || !commander || !destPos || warband.embarked) return false;
    if (commander.combatRole === 'plane' || commander.combat?.isFlying) return false;
    const dx = destPos.x - commander.x;
    const dy = destPos.y - commander.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1.5) return false;

    // Look ahead 1-4 tiles along heading OR see if commander is stuck at shore
    let needsWaterCrossing = false;
    for (let step = 1; step <= Math.min(4, Math.ceil(dist)); step++) {
      const sx = Math.floor(commander.x + (dx / dist) * step);
      const sy = Math.floor(commander.y + (dy / dist) * step);
      if (this.isWaterTile(sx, sy) && !this.sim.world.isBridge(sx, sy)) {
        needsWaterCrossing = true;
        break;
      }
    }
    if (!needsWaterCrossing && (commander.stuckTicks || 0) < 2) return false;

    const launchWater = this.findNearestWaterTile(commander.x, commander.y, 4);
    if (!launchWater) return false;

    const targetWater = this.findNearestWaterTile(destPos.x, destPos.y, 10) || launchWater;
    const id = this.nextVesselId++;
    const raidHp = 60 + warband.soldiers.length * 8;
    const vessel = {
      id,
      kind: 'raid',
      name: `${warband.settlementName || 'Raiders'} Longboat #${id}`,
      settlementId: warband.settlementId,
      targetSettlementId: warband.targetSettlementId ?? null,
      factionId: null,
      homeDockId: null,
      homeWaterX: launchWater.x,
      homeWaterY: launchWater.y,
      x: launchWater.x,
      y: launchWater.y,
      targetX: targetWater.x,
      targetY: targetWater.y,
      state: 'embarked',
      hp: raidHp,
      maxHp: raidHp,
      cargo: { resource: 'troops', amount: warband.soldiers.length, capacity: 12 },
      harvestTicks: 0,
      routeId: null,
      warbandId: warband.id,
      bannerColor: warband.bannerColor || '#ef4444',
      facing: 1,
      ageTicks: 0
    };
    this.vessels.push(vessel);

    warband.embarked = true;
    warband.isAmphibious = true;
    warband.vesselId = vessel.id;

    for (let i = 0; i < warband.soldiers.length; i++) {
      const s = this.sim._agentById(warband.soldiers[i]);
      if (!s || !s.alive) continue;
      if (s.combatRole === 'plane' || s.combat?.isFlying) continue; // Strike aircraft fly air escort over water
      const oldTx = Math.floor(s.x), oldTy = Math.floor(s.y);
      const newTx = Math.floor(vessel.x), newTy = Math.floor(vessel.y);
      if (oldTx !== newTx || oldTy !== newTy) {
        this.sim.world.removeFromSpatialIndex(oldTx, oldTy, s);
        this.sim.world.addToSpatialIndex(newTx, newTy, s);
      }
      s.x = vessel.x;
      s.y = vessel.y;
      s.embarked = true;
      s.vesselId = vessel.id;
      s.stuckTicks = 0;
      s.path = null;
    }

    this.stats.amphibiousRaids++;
    const targetS = warband.targetSettlementId ? this.sim.settlementSystem?.settlements.get(warband.targetSettlementId) : null;
    this.sim.eventBus?.emit('AMPHIBIOUS_RAID_LAUNCHED', {
      warbandId: warband.id,
      vesselId: vessel.id,
      settlementName: warband.settlementName,
      targetSettlementName: targetS?.name || 'enemy shore',
      size: warband.soldiers.length,
      x: vessel.x,
      y: vessel.y
    });

    return true;
  }

  updateRaidVessel(v) {
    const warband = this.sim.warfareSystem?.warbands.get(v.warbandId);
    if (!warband || !warband.active || !warband.embarked) return false;

    const settlements = this.sim.settlementSystem?.settlements;
    const destSettlement = warband.state === 'retreating'
      ? settlements?.get(warband.settlementId)
      : settlements?.get(warband.targetSettlementId);
    const destCenter = destSettlement?.center || { x: v.targetX, y: v.targetY };

    const targetWater = this.findNearestWaterTile(destCenter.x, destCenter.y, 10);
    if (targetWater) {
      v.targetX = targetWater.x;
      v.targetY = targetWater.y;
    }

    const arrivedWater = this.moveVesselToward(v, v.targetX, v.targetY, 0.44);

    // Sync embarked soldiers onto vessel deck
    for (let i = 0; i < warband.soldiers.length; i++) {
      const s = this.sim._agentById(warband.soldiers[i]);
      if (!s || !s.alive) continue;
      const oldTx = Math.floor(s.x), oldTy = Math.floor(s.y);
      const newTx = Math.floor(v.x), newTy = Math.floor(v.y);
      if (oldTx !== newTx || oldTy !== newTy) {
        this.sim.world.removeFromSpatialIndex(oldTx, oldTy, s);
        this.sim.world.addToSpatialIndex(newTx, newTy, s);
      }
      s.x = v.x;
      s.y = v.y;
      s.embarked = true;
      s.vesselId = v.id;
    }

    const distToWaterTarget = Math.hypot(v.x - v.targetX, v.y - v.targetY);
    const distToDest = Math.hypot(v.x - destCenter.x, v.y - destCenter.y);

    // Ready to beach & disembark onto walkable ground near destination
    if (arrivedWater || distToWaterTarget <= 1.8 || distToDest <= 6.0 || (v._stuckCount || 0) >= 6) {
      const landing = this._findLandingTile(v.x, v.y, destCenter);
      if (landing) {
        this._disembarkWarband(warband, landing.x, landing.y);
        return false; // remove temporary raid longboat after beaching
      }
    }
    return true;
  }

  _findLandingTile(vx, vy, destCenter) {
    const world = this.sim.world;
    let best = null;
    let bestScore = Infinity;

    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = Math.floor(vx) + dx;
        const ty = Math.floor(vy) + dy;
        if (tx < 1 || ty < 1 || tx >= world.width - 1 || ty >= world.height - 1) continue;
        if (!world.isWalkable(tx, ty) || this.isWaterTile(tx, ty)) continue;
        const score = Math.hypot(tx + 0.5 - destCenter.x, ty + 0.5 - destCenter.y);
        if (score < bestScore) {
          bestScore = score;
          best = { x: tx + 0.5, y: ty + 0.5 };
        }
      }
    }
    return best;
  }

  _disembarkWarband(warband, lx, ly) {
    warband.embarked = false;
    warband.vesselId = null;

    for (let i = 0; i < warband.soldiers.length; i++) {
      const s = this.sim._agentById(warband.soldiers[i]);
      if (!s || !s.alive) continue;
      const ox = lx + ((i % 3) - 1) * 0.2;
      const oy = ly + (Math.floor(i / 3) - 1) * 0.2;
      const tx = this.sim.world.isWalkable(Math.floor(ox), Math.floor(oy)) ? ox : lx;
      const ty = this.sim.world.isWalkable(Math.floor(ox), Math.floor(oy)) ? oy : ly;

      const oldTx = Math.floor(s.x), oldTy = Math.floor(s.y);
      const newTx = Math.floor(tx), newTy = Math.floor(ty);
      if (oldTx !== newTx || oldTy !== newTy) {
        this.sim.world.removeFromSpatialIndex(oldTx, oldTy, s);
        this.sim.world.addToSpatialIndex(newTx, newTy, s);
      }
      s.x = tx;
      s.y = ty;
      s.embarked = false;
      s.vesselId = null;
      s.stuckTicks = 0;
      s.path = null;
    }

    this.stats.amphibiousLandings++;
    this.sim.eventBus?.emit('AMPHIBIOUS_LANDING', {
      warbandId: warband.id,
      settlementName: warband.settlementName,
      x: lx,
      y: ly
    });
  }

  _pushNavalCombatEffect(eff) {
    const effects = this.sim?.warfareSystem?.combatEffects;
    if (!Array.isArray(effects) || effects.length >= 44) return;
    effects.push(eff);
  }

  _emitThrottledNavalBattle(attacker, defender, tick) {
    const a = attacker.settlementId ?? attacker.id;
    const b = defender.settlementId ?? defender.id;
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    const last = this._battleLogCooldown.get(key) ?? -999;
    if (tick - last < 180) return;
    this._battleLogCooldown.set(key, tick);

    const settlements = this.sim.settlementSystem?.settlements;
    const sA = attacker.settlementId != null ? settlements?.get(attacker.settlementId) : null;
    const sB = defender.settlementId != null ? settlements?.get(defender.settlementId) : null;
    this.sim.eventBus?.emit('NAVAL_BATTLE', {
      attackerVesselId: attacker.id,
      attackerName: attacker.name,
      defenderVesselId: defender.id,
      defenderName: defender.name,
      settlementAId: attacker.settlementId ?? null,
      settlementAName: sA?.name || 'Corsair',
      settlementBId: defender.settlementId ?? null,
      settlementBName: sB?.name || 'Rival',
      x: (attacker.x + defender.x) * 0.5,
      y: (attacker.y + defender.y) * 0.5
    });
  }

  _handleVesselSunk(victim, attacker) {
    victim._sunk = true;
    victim.hp = 0;
    attacker.kills = (attacker.kills || 0) + 1;
    this.stats.vesselsSunk++;

    const settlements = this.sim.settlementSystem?.settlements;
    const attS = attacker.settlementId != null ? settlements?.get(attacker.settlementId) : null;
    const vicS = victim.settlementId != null ? settlements?.get(victim.settlementId) : null;

    let cargoLost = 0;
    if (victim.kind === 'barge') {
      this.stats.bargesIntercepted++;
      cargoLost = victim.cargo?.amount || 0;
      if (cargoLost > 0 && attacker.settlementId != null) {
        const plundered = Math.max(1, Math.floor(cargoLost * 0.5));
        this.sim.settlementSystem?.depositToStockpile(attacker.settlementId, victim.cargo.resource || 'food', plundered);
      }
    } else if (victim.kind === 'raid') {
      this.stats.raidsIntercepted++;
      const wb = this.sim.warfareSystem?.warbands?.get(victim.warbandId);
      if (wb) {
        for (let i = 0; i < wb.soldiers.length; i++) {
          const s = this.sim._agentById(wb.soldiers[i]);
          if (s && s.alive && s.needs) {
            s.needs.health = Math.max(5, (s.needs.health ?? 100) * 0.65);
            s.wounded = true;
          }
        }
        const shore = this._findLandingTile(victim.x, victim.y, { x: victim.homeWaterX, y: victim.homeWaterY })
          || this._findLandingTile(victim.x, victim.y, { x: victim.x, y: victim.y });
        if (shore) {
          this._disembarkWarband(wb, shore.x, shore.y);
        } else {
          wb.embarked = false;
          wb.vesselId = null;
          for (let i = 0; i < wb.soldiers.length; i++) {
            const s = this.sim._agentById(wb.soldiers[i]);
            if (s) {
              s.embarked = false;
              s.vesselId = null;
            }
          }
        }
      }
    }

    this._pushNavalCombatEffect({
      x: victim.x,
      y: victim.y,
      type: 'explosion',
      duration: 18
    });

    this.sim.eventBus?.emit('VESSEL_SUNK', {
      victimId: victim.id,
      victimName: victim.name,
      victimKind: victim.kind,
      victimSettlementId: victim.settlementId ?? null,
      victimSettlementName: vicS?.name || 'Rival',
      killerId: attacker.id,
      killerName: attacker.name,
      killerSettlementId: attacker.settlementId ?? null,
      killerSettlementName: attS?.name || 'Fleet',
      cargoLost,
      x: victim.x,
      y: victim.y
    });
  }

  updateWarshipVessel(v, tick = 0) {
    const settlements = this.sim.settlementSystem?.settlements;
    const homeS = v.settlementId != null ? settlements?.get(v.settlementId) : null;
    if (!homeS || homeS.ruined) return false;

    if ((v.fireCooldown || 0) > 0) v.fireCooldown--;

    // 1. Scan for nearest hostile vessel (priority: warship > raid > barge)
    let bestTarget = null;
    let bestScore = Infinity;
    for (let i = 0; i < this.vessels.length; i++) {
      const other = this.vessels[i];
      if (!other || other._sunk || other.id === v.id) continue;
      if (other.kind === 'fishing') continue;
      if (!this._areHostileSettlements(v.settlementId, other.settlementId)) continue;

      const d = Math.hypot(other.x - v.x, other.y - v.y);
      if (d > 20) continue;
      const priorityBias = other.kind === 'warship' ? 0 : other.kind === 'raid' ? 2.5 : 5.0;
      const score = d + priorityBias;
      if (score < bestScore) {
        bestScore = score;
        bestTarget = other;
      }
    }

    if (bestTarget) {
      v.state = 'engaging';
      v.targetVesselId = bestTarget.id;
      v.targetX = bestTarget.x;
      v.targetY = bestTarget.y;

      const dist = Math.hypot(bestTarget.x - v.x, bestTarget.y - v.y);
      const standOff = (v.range || 4.0) * 0.78;
      if (dist > standOff) {
        this.moveVesselToward(v, bestTarget.x, bestTarget.y, v.speed || 0.38);
      } else {
        const sdx = bestTarget.x - v.x - (bestTarget.y - v.y);
        if (Math.abs(sdx) > 0.01) v.facing = sdx < 0 ? -1 : 1;
      }

      if (dist <= (v.range || 4.0) && (v.fireCooldown || 0) <= 0) {
        v.fireCooldown = v.cooldown || 10;
        const dmg = v.damage || 20;
        if (bestTarget.hp == null) {
          bestTarget.hp = bestTarget.maxHp || (bestTarget.kind === 'barge' ? 75 : 80);
          bestTarget.maxHp = bestTarget.hp;
        }
        bestTarget.hp -= dmg;
        this.stats.navalBattles++;

        this._pushNavalCombatEffect({
          x: bestTarget.x,
          y: bestTarget.y,
          fromX: v.x,
          fromY: v.y,
          toX: bestTarget.x,
          toY: bestTarget.y,
          type: v.projectile || 'catapult_boulder',
          duration: v.projectile === 'catapult_boulder' ? 18 : 14
        });

        this._emitThrottledNavalBattle(v, bestTarget, tick);

        if (bestTarget.hp <= 0) {
          this._handleVesselSunk(bestTarget, v);
          v.targetVesselId = null;
        }
      }
      return true;
    }

    v.targetVesselId = null;

    // 2. Opportunistic shore bombardment against hostile troops near coast (Era 3+ warships)
    const range = v.range || 4.0;
    if ((v.eraId || 1) >= 3 && (v.fireCooldown || 0) <= 0 && this.sim.warfareSystem?.warbands) {
      let shoreTarget = null;
      let shoreDist = range + 0.5;
      for (const wb of this.sim.warfareSystem.warbands.values()) {
        if (!wb || !wb.active || wb.embarked) continue;
        if (!this._areHostileSettlements(v.settlementId, wb.settlementId)) continue;
        const d = Math.hypot((wb.x ?? wb.centroidX ?? 0) - v.x, (wb.y ?? wb.centroidY ?? 0) - v.y);
        if (d < shoreDist) {
          shoreDist = d;
          shoreTarget = wb;
        }
      }
      if (shoreTarget) {
        const tx = shoreTarget.x ?? shoreTarget.centroidX;
        const ty = shoreTarget.y ?? shoreTarget.centroidY;
        v.state = 'bombarding';
        v.fireCooldown = (v.cooldown || 10) + 4;
        this._pushNavalCombatEffect({
          x: tx,
          y: ty,
          fromX: v.x,
          fromY: v.y,
          toX: tx,
          toY: ty,
          type: v.projectile || 'catapult_boulder',
          duration: 16
        });
        for (let i = 0; i < Math.min(2, shoreTarget.soldiers.length); i++) {
          const s = this.sim._agentById(shoreTarget.soldiers[i]);
          if (s && s.alive && s.needs) {
            const nextHp = Math.max(0, (s.needs.health ?? s.health ?? 100) - Math.round((v.damage || 22) * 0.45));
            s.needs.health = nextHp;
            if (s.health != null) s.health = nextHp;
            if (nextHp <= 0) {
              s.alive = false;
              s.deathCause = 'naval bombardment';
            }
          }
        }
        return true;
      }
    }

    // 3. War patrol toward enemy coastal waters, or peacetime coastal orbit
    v.state = 'patrolling';
    const distToHome = Math.hypot(v.x - v.homeWaterX, v.y - v.homeWaterY);
    if (distToHome <= 2.6 && tick % 12 === 0 && v.hp < v.maxHp) {
      v.hp = Math.min(v.maxHp, v.hp + 4);
    }

    const arrived = this.moveVesselToward(v, v.targetX, v.targetY, (v.speed || 0.36) * 0.8);
    if (arrived || (v._stuckCount || 0) > 10 || tick % 120 === (v.id % 120)) {
      v._stuckCount = 0;
      let nextSpot = null;
      const dip = this.sim.diplomacySystem;
      if (dip && Array.isArray(dip.activeWars)) {
        for (let wIdx = 0; wIdx < dip.activeWars.length; wIdx++) {
          const w = dip.activeWars[wIdx];
          if (!w || !w.active) continue;
          const enemyId = w.attackerId === v.settlementId ? w.defenderId : (w.defenderId === v.settlementId ? w.attackerId : null);
          if (enemyId == null) continue;
          const enemyS = settlements?.get(enemyId);
          if (enemyS?.center) {
            const enemyW = this.findNearestWaterTile(enemyS.center.x, enemyS.center.y, 12);
            if (enemyW && Math.hypot(enemyW.x - v.x, enemyW.y - v.y) <= 28) {
              nextSpot = enemyW;
              break;
            }
          }
        }
      }
      if (!nextSpot) {
        nextSpot = this.findFishingSpot(v.homeWaterX, v.homeWaterY, (v.id || 1) + Math.floor(tick / 40));
      }
      v.targetX = nextSpot.x;
      v.targetY = nextSpot.y;
    }

    return true;
  }

  serialize() {
    return {
      nextVesselId: this.nextVesselId,
      stats: { ...this.stats },
      battleLogCooldown: Array.from(this._battleLogCooldown.entries()),
      vessels: this.vessels.map(v => ({
        ...v,
        cargo: v.cargo ? { ...v.cargo } : { resource: 'food', amount: 0, capacity: 5 }
      }))
    };
  }

  static deserialize(data, sim) {
    const sys = new NavalSystem(sim);
    if (data) {
      sys.nextVesselId = data.nextVesselId || 1;
      if (data.stats) sys.stats = { ...sys.stats, ...data.stats };
      if (Array.isArray(data.battleLogCooldown)) {
        sys._battleLogCooldown = new Map(data.battleLogCooldown);
      }
      if (Array.isArray(data.vessels)) {
        sys.vessels = data.vessels.map(v => ({
          ...v,
          cargo: v.cargo ? { ...v.cargo } : { resource: 'food', amount: 0, capacity: 5 }
        }));
      }
    }
    return sys;
  }
}
