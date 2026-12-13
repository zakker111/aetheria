/**
 * Infrastructure System (Phase 5 Completion)
 * Handles roads, irrigation canals, and bridges for advanced city building.
 */

import { EventBus } from '../core/eventBus.js';

export class InfrastructureSystem {
    constructor(simulation) {
        this.sim = simulation;
        this.eventBus = simulation?.eventBus || EventBus.getInstance();
        
        this.roads = []; // Array of road segments
        this.irrigation = []; // Array of irrigation channels
        this.bridges = []; // Array of bridge structures
        this.railConvoys = []; // Active deterministic steam/electric freight trains
        this.nextRailConvoyId = 1;
        this.railStats = {
            dispatches: 0,
            tripsCompleted: 0,
            cargoDelivered: 0,
            raided: 0,
        };
        
        this.ROAD_BUILD_COST = { wood: 5, stone: 2 };
        this.IRRIGATION_BUILD_COST = { wood: 3, stone: 5 };
        this.BRIDGE_BUILD_COST = { wood: 15, stone: 10 };
        
        this.lastUpdate = 0;
        this.UPDATE_INTERVAL = 100;

        // Autonomous bridge builders: when settlements on opposite banks trade,
        // they pool resources and construct a crossing (rivers block movement).
        this.eventBus.on('trade:route_established', (e) => this.maybeBuildBridge(e));
    }

    /**
     * True if the tile is water-crossable terrain (river, lake, or ocean water).
     */
    isWaterTile(x, y) {
        const world = this.sim?.world;
        if (!world) return false;
        const tx = Math.floor(x);
        const ty = Math.floor(y);
        if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) return false;
        const idx = ty * world.width + tx;
        const biome = world.biome ? world.biome[idx] : null;
        if (biome === 'water' || biome === 'ocean' || biome === 'deep_water') return true;
        if (world.waterLevel && world.waterLevel[idx] > 0.3) return true;
        if (world.riverFlow && world.riverFlow[idx] > 0.28) return true;
        return false;
    }

    _resolveSettlementRef(ref) {
        if (!ref) return null;
        const settlements = this.getSettlements();
        if (typeof ref === 'string') {
            return settlements.find(s => s.name === ref) || null;
        }
        if (typeof ref === 'number') {
            return settlements.find(s => s.id === ref) || null;
        }
        if (ref.center) return ref;
        if (ref.id != null) return settlements.find(s => s.id === ref.id) || ref;
        if (ref.name) return settlements.find(s => s.name === ref.name) || ref;
        return ref;
    }

    /**
     * Called when a trade route forms: if the two endpoints sit across a narrow
     * river/strait within reach (span <= 8), the wealthier side builds a bridge.
     */
    maybeBuildBridge(event) {
        const from = this._resolveSettlementRef(event.from || event.source || event.a);
        const to = this._resolveSettlementRef(event.to || event.target || event.b);
        if (!from || !to) return null;
        return this.tryBridgeBetweenSettlements(from, to, 8, 85);
    }

    tryBridgeBetweenSettlements(from, to, maxSpan = 7, maxDist = 76) {
        const fx = Math.floor(from.center?.x ?? from.x ?? from.cx ?? -1);
        const fy = Math.floor(from.center?.y ?? from.y ?? from.cy ?? -1);
        const tx = Math.floor(to.center?.x ?? to.x ?? to.cx ?? -1);
        const ty = Math.floor(to.center?.y ?? to.y ?? to.cy ?? -1);
        if (fx < 0 || fy < 0 || tx < 0 || ty < 0) return null;
        if (Math.hypot(tx - fx, ty - fy) > maxDist) return null;

        const world = this.sim.world;
        if (!world) return null;

        // Walk the connecting corridor; look for a narrow unbridged river crossing.
        // Skip wide lakes (> maxSpan) rather than aborting on the first lake tile,
        // so corridors that graze a lake and also cross a river still get bridged.
        const steps = Math.max(2, Math.round(Math.hypot(tx - fx, ty - fy)));
        let spanInfo = null;
        let inWaterSpan = false;
        for (let i = 1; i < steps; i++) {
            const px = Math.round(fx + (tx - fx) * (i / steps));
            const py = Math.round(fy + (ty - fy) * (i / steps));
            if (world.isBridge && world.isBridge(px, py)) {
                return null;
            }
            if (this.isWaterTile(px, py)) {
                if (!inWaterSpan) {
                    inWaterSpan = true;
                    const candidate = this.findBestBridgeSpan(px, py, maxSpan);
                    if (candidate && candidate.tiles.every(t => !world.isBridge || !world.isBridge(t.x, t.y))) {
                        spanInfo = candidate;
                        break;
                    }
                }
            } else {
                inWaterSpan = false;
            }
        }
        if (!spanInfo) return null;

        // Paying settlement: prefer wealthier of the two endpoints (supports pre-faction towns)
        const candidates = [from, to]
            .filter(Boolean)
            .sort((a, b) => ((b.stockpile?.wood || 0) + (b.stockpile?.plank || 0) * 2) - ((a.stockpile?.wood || 0) + (a.stockpile?.plank || 0) * 2));

        for (const s of candidates) {
            const res = this.buildBridge(spanInfo.anchorX, spanInfo.anchorY, spanInfo.direction, s.factionId ?? null, { settlement: s, maxSpan });
            if (res.success) return res;
        }
        return null;
    }

    getFaction(factionId) {
        if (this.sim.factionSystem?.factions?.get) {
            return this.sim.factionSystem.factions.get(factionId);
        }
        if (this.sim.factions?.get) {
            return this.sim.factions.get(factionId);
        }
        return null;
    }

    getTile(x, y) {
        if (this.sim.world?.getTile) {
            return this.sim.world.getTile(x, y);
        }
        if (this.sim.worldState?.getTile) {
            return this.sim.worldState.getTile(x, y);
        }
        return null;
    }

    getSettlements() {
        if (this.sim.settlementSystem?.settlements) {
            return Array.from(this.sim.settlementSystem.settlements.values());
        }
        if (this.sim.settlements) {
            return Array.isArray(this.sim.settlements) ? this.sim.settlements : Array.from(this.sim.settlements.values());
        }
        return [];
    }

    update() {
        const currentTick = this.sim.clock.tick;
        this.updateRailConvoys(currentTick);
        
        if (currentTick - this.lastUpdate >= this.UPDATE_INTERVAL) {
            this.lastUpdate = currentTick;
            this.updateInfrastructureEffects();
            this.cleanObsoleteInfrastructure();
            if (currentTick > 0) {
                this.upgradePavedRoads();
            }
            if (currentTick > 0 && currentTick % 200 === 0) {
                this.planAutonomousBridges();
            }
        }
    }

    /**
     * Deterministic Rail Freight Convoys between operational Rail Depots (Epoch 7+).
     * Zero RNG calls; carries real cargo and can be disrupted by enemy warbands.
     */
    updateRailConvoys(tick) {
        const sim = this.sim;
        if (!sim || !Array.isArray(sim.buildings) || !sim.settlementSystem?.settlements) return;
        const settlements = sim.settlementSystem.settlements;

        // 1. Dispatch new rail convoys every 25 ticks from active rail_depot hubs
        if (tick % 25 === 0 && this.railConvoys.length < 10) {
            const depots = [];
            for (let i = 0; i < sim.buildings.length; i++) {
                const b = sim.buildings[i];
                if (!b || b.buildingType !== 'rail_depot' || !b.complete || b.isRuined) continue;
                if ((b.health !== undefined && b.health <= 0) || b.settlementId == null) continue;
                const s = settlements.get(b.settlementId);
                if (!s || s.ruined) continue;
                depots.push({ b, s });
            }
            depots.sort((a, b) => (a.b.id - b.b.id));

            for (let i = 0; i < depots.length; i++) {
                if (this.railConvoys.length >= 10) break;
                const { b: depot, s: origin } = depots[i];
                const activeFromOrigin = this.railConvoys.filter(
                    (c) => c && c.state !== 'wrecked' && c.originSettlementId === origin.id
                ).length;
                const cap = Math.min(2, depot.level || 1);
                if (activeFromOrigin >= cap) continue;

                // Pick deterministic peaceful partner depot or industrial neighbor
                let targetSettlement = null;
                let targetDepot = null;
                let bestScore = -Infinity;
                for (let j = 0; j < depots.length; j++) {
                    if (i === j) continue;
                    const cand = depots[j];
                    const rel = sim.diplomacySystem?.getRelation?.(origin.id, cand.s.id);
                    if (rel?.status === 'war') continue;
                    const dist = Math.hypot(cand.b.x - depot.x, cand.b.y - depot.y);
                    const score = 150 - dist + (cand.b.level || 1) * 10;
                    if (score > bestScore) {
                        bestScore = score;
                        targetSettlement = cand.s;
                        targetDepot = cand.b;
                    }
                }
                if (!targetSettlement) {
                    const others = Array.from(settlements.values())
                        .filter((s) => s && !s.ruined && s.id !== origin.id && s.center)
                        .sort((a, b) => a.id - b.id);
                    for (const s of others) {
                        const rel = sim.diplomacySystem?.getRelation?.(origin.id, s.id);
                        if (rel?.status === 'war') continue;
                        const dist = Math.hypot(s.center.x - depot.x, s.center.y - depot.y);
                        if (dist <= 95) {
                            targetSettlement = s;
                            break;
                        }
                    }
                }

                const destX = targetDepot ? targetDepot.x + 0.5 : (targetSettlement?.center ? Math.floor(targetSettlement.center.x) + 0.5 : Math.min((sim.world?.width || 160) - 4, depot.x + 12));
                const destY = targetDepot ? targetDepot.y + 0.5 : (targetSettlement?.center ? Math.floor(targetSettlement.center.y) + 0.5 : depot.y + 0.5);
                if (Math.hypot(destX - (depot.x + 0.5), destY - (depot.y + 0.5)) < 4) continue;

                const eraId = sim.civilizationAgeSystem?.getSettlementAge?.(origin.id)?.ageId || 7;
                const cargoCycle = ['ore', 'wood', 'food', 'crafted_goods'];
                const convoyId = this.nextRailConvoyId++;
                const cargoType = cargoCycle[(convoyId + origin.id) % cargoCycle.length];
                const cargoAmount = 4 + Math.min(8, eraId - 5) + ((depot.level || 1) * 2);
                const maxHp = 130 + (depot.level || 1) * 35;

                this.railConvoys.push({
                    id: convoyId,
                    name: `${origin.name} Express #${convoyId}`,
                    originSettlementId: origin.id,
                    targetSettlementId: targetSettlement?.id ?? origin.id,
                    originName: origin.name,
                    targetName: targetSettlement?.name || `${origin.name} Foundry Loop`,
                    factionColor: origin.bannerColor || '#f59e0b',
                    eraId,
                    cargoType,
                    cargoAmount,
                    state: 'outbound', // outbound -> returning -> wrecked
                    x: depot.x + 0.5,
                    y: depot.y + 0.5,
                    originX: depot.x + 0.5,
                    originY: depot.y + 0.5,
                    targetX: destX,
                    targetY: destY,
                    vx: 0,
                    vy: 0,
                    hp: maxHp,
                    maxHp,
                    tripsCompleted: 0,
                    dispatchedTick: tick,
                });
                this.railStats.dispatches++;
            }
        }

        // 2. Advance each active rail convoy along its corridor & check wartime interdiction
        const speedBase = 0.42;
        for (let i = this.railConvoys.length - 1; i >= 0; i--) {
            const c = this.railConvoys[i];
            if (!c || c.state === 'wrecked') {
                this.railConvoys.splice(i, 1);
                continue;
            }
            const origin = settlements.get(c.originSettlementId);
            const target = settlements.get(c.targetSettlementId);
            if (!origin || origin.ruined) {
                this.railConvoys.splice(i, 1);
                continue;
            }

            const goalX = c.state === 'returning' ? c.originX : c.targetX;
            const goalY = c.state === 'returning' ? c.originY : c.targetY;
            const dx = goalX - c.x;
            const dy = goalY - c.y;
            const dist = Math.hypot(dx, dy);
            const step = speedBase + Math.max(0, (c.eraId || 7) - 7) * 0.05;

            if (dist <= step) {
                c.x = goalX;
                c.y = goalY;
                if (c.state === 'outbound') {
                    // Deliver freight to destination (or origin treasury on foundry loop)
                    const receiver = (target && !target.ruined) ? target : origin;
                    receiver.stockpile = receiver.stockpile || { food: 0, wood: 0, ore: 0 };
                    if (c.cargoType === 'crafted_goods') {
                        receiver.stockpile.ore = (receiver.stockpile.ore || 0) + Math.ceil(c.cargoAmount * 0.5);
                        receiver.stockpile.wood = (receiver.stockpile.wood || 0) + Math.ceil(c.cargoAmount * 0.5);
                    } else {
                        receiver.stockpile[c.cargoType] = (receiver.stockpile[c.cargoType] || 0) + c.cargoAmount;
                    }
                    this.railStats.cargoDelivered += c.cargoAmount;
                    if (sim.warfareSystem?.combatEffects && sim.warfareSystem.combatEffects.length < 44) {
                        sim.warfareSystem.combatEffects.push({
                            x: c.x,
                            y: c.y,
                            type: 'resource_gain',
                            label: `🚂 +${c.cargoAmount} ${c.cargoType === 'crafted_goods' ? 'goods' : c.cargoType}`,
                            color: '#fde68a',
                            duration: 24,
                        });
                    }
                    c.state = 'returning';
                    c.cargoType = c.cargoType === 'ore' ? 'food' : 'ore';
                } else {
                    origin.stockpile = origin.stockpile || { food: 0, wood: 0, ore: 0 };
                    origin.stockpile[c.cargoType] = (origin.stockpile[c.cargoType] || 0) + Math.ceil(c.cargoAmount * 0.75);
                    this.railStats.tripsCompleted++;
                    this.railStats.cargoDelivered += Math.ceil(c.cargoAmount * 0.75);
                    c.tripsCompleted = (c.tripsCompleted || 0) + 1;
                    // Retire after round trip so depots re-dispatch fresh convoys or rotate partners
                    this.railConvoys.splice(i, 1);
                    continue;
                }
            } else {
                const vx = (dx / dist) * step;
                const vy = (dy / dist) * step;
                c.vx = vx;
                c.vy = vy;
                c.x += vx;
                c.y += vy;
            }

            // Hostile raid check every 4 ticks
            if (tick % 4 === 0 && sim.warfareSystem?.warbands) {
                for (const wb of sim.warfareSystem.warbands.values()) {
                    if (!wb || !wb.active || wb.settlementId === c.originSettlementId) continue;
                    const rel = sim.diplomacySystem?.getRelation?.(wb.settlementId, c.originSettlementId);
                    if (rel?.status !== 'war') continue;
                    let hit = false;
                    for (let sIdx = 0; sIdx < (wb.soldiers?.length || 0); sIdx++) {
                        const ag = sim._agentById(wb.soldiers[sIdx]);
                        if (ag && ag.alive && Math.hypot(ag.x - c.x, ag.y - c.y) <= 3.2) {
                            hit = true;
                            break;
                        }
                    }
                    if (hit) {
                        c.hp = Math.max(0, c.hp - 22);
                        if (sim.warfareSystem.combatEffects && sim.warfareSystem.combatEffects.length < 44) {
                            sim.warfareSystem.combatEffects.push({
                                x: c.x,
                                y: c.y,
                                type: c.hp <= 0 ? 'explosion' : 'tracer_fire',
                                fromX: c.x - 1,
                                fromY: c.y - 1,
                                toX: c.x,
                                toY: c.y,
                                duration: 16,
                            });
                        }
                        if (c.hp <= 0) {
                            c.state = 'wrecked';
                            this.railStats.raided++;
                            sim.eventBus?.emit('RAIL_CONVOY_RAIDED', {
                                convoyId: c.id,
                                name: c.name,
                                originId: c.originSettlementId,
                                originName: c.originName,
                                raiderSettlementId: wb.settlementId,
                                x: c.x,
                                y: c.y,
                                tick,
                            });
                        }
                        break;
                    }
                }
            }
        }
    }

    /**
     * Upgrade heavily trafficked Era 2+ dirt trails inside active unbesieged towns to paved stone roads (tier 2).
     */
    upgradePavedRoads() {
        const world = this.sim?.world;
        if (!world || !world.roadTiles) return;
        const W = world.width;
        const H = world.height;

        const underAttackIds = new Set();
        const warbands = this.sim?.warfareSystem?.warbands;
        if (warbands) {
            for (const wb of warbands.values()) {
                if (wb.active && (wb.state === 'breaching' || wb.state === 'sieging' || wb.state === 'attacking') && wb.targetSettlementId != null) {
                    underAttackIds.add(wb.targetSettlementId);
                }
            }
        }

        const settlements = this.getSettlements().sort((a, b) => (a.id || 0) - (b.id || 0));
        for (const s of settlements) {
            if (!s || s.ruined || !s.center || underAttackIds.has(s.id)) continue;
            const ageId = this.sim.civilizationAgeSystem?.getSettlementAge?.(s.id)?.ageId || 1;
            if (ageId < 2) continue;

            const rad = Math.min(18, Math.max(8, (s.urbanRadius || 12) + 2));
            const minX = Math.max(0, Math.floor(s.center.x - rad));
            const maxX = Math.min(W - 1, Math.ceil(s.center.x + rad));
            const minY = Math.max(0, Math.floor(s.center.y - rad));
            const maxY = Math.min(H - 1, Math.ceil(s.center.y + rad));

            const candidates = [];
            for (let y = minY; y <= maxY; y++) {
                for (let x = minX; x <= maxX; x++) {
                    if (Math.hypot(x - s.center.x, y - s.center.y) > rad) continue;
                    const idx = y * W + x;
                    if (world.roadTiles[idx] !== 1) continue;
                    if (world.bridgeTiles && world.bridgeTiles[idx]) continue;
                    const traffic = world.footTraffic ? world.footTraffic[idx] : 0;
                    if (traffic >= 4) {
                        candidates.push({ idx, traffic });
                    }
                }
            }
            if (candidates.length === 0) continue;

            candidates.sort((a, b) => (b.traffic - a.traffic) || (a.idx - b.idx));
            const limit = Math.min(10, candidates.length);
            for (let i = 0; i < limit; i++) {
                world.roadTiles[candidates[i].idx] = 2;
            }
            if (s.stockpile && (s.stockpile.ore || 0) >= 1) {
                const stoneCost = Math.min(Math.floor(s.stockpile.ore), Math.max(1, Math.floor(limit / 4)));
                s.stockpile.ore = Math.max(0, (s.stockpile.ore || 0) - stoneCost);
            }
        }
    }

    cleanObsoleteInfrastructure() {
        const world = this.sim?.world;
        if (!world || !world.roadTiles) return;
        const W = world.width;
        const H = world.height;
        const fort = this.sim?.fortificationSystem;

        const buildingAtTile = new Set();
        const buildings = this.sim?.buildings || [];
        for (let i = 0; i < buildings.length; i++) {
            const b = buildings[i];
            if (!b || b.isRuined) continue;
            buildingAtTile.add(Math.floor(b.y) * W + Math.floor(b.x));
        }

        const underAttackIds = new Set();
        const warbands = this.sim?.warfareSystem?.warbands;
        if (warbands) {
            for (const wb of warbands.values()) {
                if (wb.active && (wb.state === 'breaching' || wb.state === 'sieging' || wb.state === 'attacking') && wb.targetSettlementId != null) {
                    underAttackIds.add(wb.targetSettlementId);
                }
            }
        }
        const activeCoreCenters = [];
        for (const s of this.getSettlements()) {
            if (!s || s.ruined || !s.center || underAttackIds.has(s.id)) continue;
            if ((s.population || s.agentIds?.size || 0) < 4) continue;
            activeCoreCenters.push({ x: s.center.x, y: s.center.y });
        }

        const bridgeTiles = world.bridgeTiles;
        const roadTiles = world.roadTiles;
        const craterTiles = world.craterTiles;
        const footTraffic = world.footTraffic;
        const fortSegments = fort?.segments || null;
        const coreCount = activeCoreCenters.length;

        for (let y = 0; y < H; y++) {
            const rowOff = y * W;
            for (let x = 0; x < W; x++) {
                const idx = rowOff + x;
                if (!roadTiles[idx]) continue;
                const hasBridgeHere = bridgeTiles && bridgeTiles[idx];
                const blockedWater = !hasBridgeHere && this.isWaterTile(x, y);
                const cratered = craterTiles && craterTiles[idx] > 40;
                const wallSeg = fortSegments ? fortSegments.get(idx) : fort?.getSegmentAt?.(x, y);
                const solidWall = wallSeg && wallSeg.kind !== 'gate' && wallSeg.state !== 'breach' && wallSeg.hp > 0;
                const coveredByBuilding = buildingAtTile.has(idx);

                let deadEndCoreStub = false;
                if (!blockedWater && !cratered && !solidWall && !coveredByBuilding && coreCount > 0) {
                    let inCore = false;
                    for (let cIdx = 0; cIdx < coreCount; cIdx++) {
                        const c = activeCoreCenters[cIdx];
                        const dx = x - c.x;
                        const dy = y - c.y;
                        if (dx >= -9 && dx <= 9 && dy >= -9 && dy <= 9 && Math.hypot(dx, dy) <= 9) {
                            inCore = true;
                            break;
                        }
                    }
                    if (inCore) {
                        let adjBridge = false;
                        if (bridgeTiles) {
                            const y0 = y > 0 ? y - 1 : 0;
                            const y1 = y + 1 < H ? y + 1 : H - 1;
                            const x0 = x > 0 ? x - 1 : 0;
                            const x1 = x + 1 < W ? x + 1 : W - 1;
                            for (let ny = y0; ny <= y1 && !adjBridge; ny++) {
                                const nRow = ny * W;
                                for (let nx = x0; nx <= x1; nx++) {
                                    if ((nx !== x || ny !== y) && bridgeTiles[nRow + nx]) {
                                        adjBridge = true;
                                        break;
                                    }
                                }
                            }
                        }
                        if (!adjBridge) {
                            let nCount = 0;
                            const y0 = y > 0 ? y - 1 : 0;
                            const y1 = y + 1 < H ? y + 1 : H - 1;
                            const x0 = x > 0 ? x - 1 : 0;
                            const x1 = x + 1 < W ? x + 1 : W - 1;
                            for (let ny = y0; ny <= y1; ny++) {
                                const nRow = ny * W;
                                for (let nx = x0; nx <= x1; nx++) {
                                    if (nx === x && ny === y) continue;
                                    const nIdx = nRow + nx;
                                    if (roadTiles[nIdx] > 0 || (bridgeTiles && bridgeTiles[nIdx])) {
                                        nCount++;
                                    }
                                }
                            }
                            const traffic = footTraffic ? footTraffic[idx] : 0;
                            if (nCount === 0 || (nCount === 1 && traffic < 6)) {
                                deadEndCoreStub = true;
                            }
                        }
                    }
                }

                if (blockedWater || cratered || solidWall || coveredByBuilding || deadEndCoreStub) {
                    roadTiles[idx] = 0;
                }
            }
        }
    }

    /**
     * Deterministically construct bridges across narrow rivers separating nearby settlements,
     * while leaving wide lakes/seas to river barges and amphibious vessels.
     */
    planAutonomousBridges() {
        const settlements = this.getSettlements().filter(s => !s.ruined && s.center);
        if (settlements.length < 2) return;

        for (let i = 0; i < settlements.length; i++) {
            for (let j = i + 1; j < settlements.length; j++) {
                this.tryBridgeBetweenSettlements(settlements[i], settlements[j], 7, 76);
            }
        }
    }

    /**
     * Road System
     * Improves movement speed on designated tiles
     */
    buildRoad(startX, startY, endX, endY, factionId) {
        // Validate resources
        const faction = this.getFaction(factionId);
        if (!faction || !this.hasResources(faction, this.ROAD_BUILD_COST)) {
            return { success: false, reason: 'insufficient_resources' };
        }
        
        // Generate road path (simple line algorithm)
        const path = this.generatePath(startX, startY, endX, endY);
        
        // Check if path is valid (no water gaps, reasonable slope)
        if (!this.validateRoadPath(path)) {
            return { success: false, reason: 'invalid_path' };
        }
        
        // Deduct resources
        this.deductResources(faction, this.ROAD_BUILD_COST);
        
        // Create road object
        const road = {
            id: `road_r${this.sim.clock.tick}_${(this.roadSeq = (this.roadSeq || 0) + 1)}`,
            factionId: factionId,
            path: path, // Array of {x, y} coordinates
            length: path.length,
            createdAt: this.sim.clock.tick
        };
        
        this.roads.push(road);
        
        // Mark tiles as road in world state
        path.forEach(tile => {
            const tileData = this.getTile(tile.x, tile.y);
            if (tileData) {
                tileData.road = true;
                tileData.roadFaction = factionId;
            }
        });
        
        this.eventBus.emit('infrastructure:road_built', {
            id: road.id,
            length: road.length,
            faction: faction.name
        });
        
        return { success: true, road: road };
    }

    generatePath(x1, y1, x2, y2) {
        const path = [];
        const dx = Math.abs(x2 - x1);
        const dy = Math.abs(y2 - y1);
        const sx = x1 < x2 ? 1 : -1;
        const sy = y1 < y2 ? 1 : -1;
        let err = Math.floor((dx > dy ? dx : -dy) / 2);
        
        let x = x1;
        let y = y1;
        
        while (true) {
            path.push({ x: Math.floor(x), y: Math.floor(y) });
            
            if (Math.abs(x - x2) < 1 && Math.abs(y - y2) < 1) break;
            
            const e2 = err;
            if (e2 > -dx) {
                err -= dy;
                x += sx;
            }
            if (e2 < dy) {
                err += dx;
                y += sy;
            }
        }
        
        return path;
    }

    validateRoadPath(path) {
        for (const tile of path) {
            const tileData = this.sim.worldState.getTile(tile.x, tile.y);
            if (!tileData) return false;
            
            // Can't build roads on deep water
            if (tileData.biome === 'water' && tileData.elevation < 0.2) {
                return false;
            }
            
            // Can't build on very steep slopes
            if (tileData.slope > 0.8) {
                return false;
            }
        }
        return true;
    }

    /**
     * Irrigation System
     * Brings water to dry farmland, improving crop yields
     */
    buildIrrigation(sourceX, sourceY, targetX, targetY, factionId) {
        const faction = this.getFaction(factionId);
        if (!faction || !this.hasResources(faction, this.IRRIGATION_BUILD_COST)) {
            return { success: false, reason: 'insufficient_resources' };
        }
        
        // Verify water source exists
        const sourceTile = this.getTile(sourceX, sourceY);
        if (!sourceTile || (sourceTile.biome !== 'water' && sourceTile.biome !== 'river')) {
            return { success: false, reason: 'no_water_source' };
        }
        
        const path = this.generatePath(sourceX, sourceY, targetX, targetY);
        
        if (!this.validateIrrigationPath(path, sourceTile)) {
            return { success: false, reason: 'invalid_path' };
        }
        
        this.deductResources(faction, this.IRRIGATION_BUILD_COST);
        
        const channel = {
            id: `irrigation_i${this.sim.clock.tick}_${(this.irrigationSeq = (this.irrigationSeq || 0) + 1)}`,
            factionId: factionId,
            source: { x: sourceX, y: sourceY },
            path: path,
            active: true,
            flowRate: 1.0
        };
        
        this.irrigation.push(channel);
        
        // Mark tiles as irrigated
        path.forEach(tile => {
            const tileData = this.getTile(tile.x, tile.y);
            if (tileData) {
                tileData.irrigated = true;
                tileData.irrigationSource = channel.id;
                // Increase moisture
                tileData.moisture = Math.min(1.0, (tileData.moisture || 0) + 0.5);
            }
        });
        
        this.eventBus.emit('infrastructure:irrigation_built', {
            id: channel.id,
            length: path.length,
            faction: faction.name
        });
        
        return { success: true, channel: channel };
    }

    validateIrrigationPath(path, sourceTile) {
        // Must start at water
        const firstTile = path[0];
        if (firstTile.x !== Math.floor(sourceTile.x) || firstTile.y !== Math.floor(sourceTile.y)) {
            return false;
        }
        
        // Path must be downhill or flat (water flows downhill)
        let prevElevation = sourceTile.elevation;
        for (const tile of path) {
            const tileData = this.getTile(tile.x, tile.y);
            if (!tileData) return false;
            
            // Allow slight uphill with pumps (future feature), for now strict downhill
            if (tileData.elevation > prevElevation + 0.1) {
                return false;
            }
            prevElevation = tileData.elevation;
        }
        
        return true;
    }

    /**
     * Bridge System
     * Measures exact contiguous water crossing bounded by walkable banks on both sides.
     */
    measureBridgeSpan(x, y, direction, maxSpan = 10) {
        const world = this.sim?.world;
        if (!world) return { valid: false, tiles: [], reason: 'no_world' };
        const cx = Math.floor(x);
        const cy = Math.floor(y);
        if (!this.isWaterTile(cx, cy)) return { valid: false, tiles: [], reason: 'not_over_water' };

        const dx = direction === 'horizontal' ? 1 : 0;
        const dy = direction === 'vertical' ? 1 : 0;
        const maxScan = maxSpan + 2;

        // Scan backward to bank
        let minOffset = 0;
        for (let step = 1; step <= maxScan; step++) {
            const nx = cx - dx * step;
            const ny = cy - dy * step;
            if (!this.isWaterTile(nx, ny)) break;
            minOffset = -step;
        }
        // Scan forward to bank
        let maxOffset = 0;
        for (let step = 1; step <= maxScan; step++) {
            const nx = cx + dx * step;
            const ny = cy + dy * step;
            if (!this.isWaterTile(nx, ny)) break;
            maxOffset = step;
        }

        const startBank = { x: cx + dx * (minOffset - 1), y: cy + dy * (minOffset - 1) };
        const endBank = { x: cx + dx * (maxOffset + 1), y: cy + dy * (maxOffset + 1) };

        if (!world.isWalkable(startBank.x, startBank.y) || this.isWaterTile(startBank.x, startBank.y)) {
            return { valid: false, tiles: [], reason: 'missing_start_bank' };
        }
        if (!world.isWalkable(endBank.x, endBank.y) || this.isWaterTile(endBank.x, endBank.y)) {
            return { valid: false, tiles: [], reason: 'missing_end_bank' };
        }

        const tiles = [];
        for (let off = minOffset; off <= maxOffset; off++) {
            tiles.push({ x: cx + dx * off, y: cy + dy * off });
        }

        if (tiles.length === 0 || tiles.length > maxSpan) {
            return { valid: false, tiles, reason: 'water_too_wide' };
        }

        return {
            valid: true,
            direction,
            tiles,
            span: tiles.length,
            startBank,
            endBank,
            anchorX: cx,
            anchorY: cy
        };
    }

    /**
     * Find the shortest valid bridge span passing through (x, y) or adjacent water,
     * plus whether any crossing failed specifically because water was too wide.
     */
    findBestBridgeSpan(x, y, maxSpan = 10) {
        const tx = Math.floor(x);
        const ty = Math.floor(y);
        const candidates = [];

        const probeOffsets = this.isWaterTile(tx, ty)
            ? [[0, 0]]
            : [[1, 0], [-1, 0], [0, 1], [0, -1]];

        for (const [ox, oy] of probeOffsets) {
            const px = tx + ox;
            const py = ty + oy;
            if (!this.isWaterTile(px, py)) continue;
            const hSpan = this.measureBridgeSpan(px, py, 'horizontal', maxSpan);
            if (hSpan.valid) candidates.push(hSpan);
            const vSpan = this.measureBridgeSpan(px, py, 'vertical', maxSpan);
            if (vSpan.valid) candidates.push(vSpan);
        }

        if (candidates.length === 0) return null;
        candidates.sort((a, b) => a.span - b.span);
        return candidates[0];
    }

    /**
     * God Power / Direct helper to span a river or narrow channel at (x, y).
     */
    placeBridgeAt(x, y, maxSpan = 10) {
        const spanInfo = this.findBestBridgeSpan(x, y, maxSpan);
        if (!spanInfo) {
            const tx = Math.floor(x);
            const ty = Math.floor(y);
            const isOverWater = this.isWaterTile(tx, ty);
            if (isOverWater) {
                const h = this.measureBridgeSpan(tx, ty, 'horizontal', maxSpan);
                const v = this.measureBridgeSpan(tx, ty, 'vertical', maxSpan);
                if (h.reason === 'water_too_wide' || v.reason === 'water_too_wide' ||
                    (h.reason === 'missing_start_bank' && h.reason === v.reason)) {
                    return {
                        success: false,
                        reason: 'water_too_wide',
                        message: 'Too wide to bridge (>10 tiles) — build a Dock and sail boats across this lake!'
                    };
                }
            }
            return {
                success: false,
                reason: 'Bridges must span a river or narrow channel (1–10 tiles wide) between walkable banks!'
            };
        }
        // Check if already fully bridged
        const world = this.sim.world;
        if (spanInfo.tiles.every(t => world.isBridge(t.x, t.y))) {
            return { success: false, reason: 'A bridge already spans this crossing!' };
        }

        // Associate with nearest settlement if within 32 tiles
        let nearestS = null;
        let minDist = 32;
        for (const s of this.getSettlements()) {
            if (!s.center || s.ruined) continue;
            const d = Math.hypot(s.center.x - spanInfo.anchorX, s.center.y - spanInfo.anchorY);
            if (d < minDist) {
                minDist = d;
                nearestS = s;
            }
        }

        return this.buildBridge(
            spanInfo.anchorX,
            spanInfo.anchorY,
            spanInfo.direction,
            nearestS?.factionId ?? null,
            { free: true, maxSpan, settlement: nearestS }
        );
    }

    /**
     * Bridge System
     * Constructs a walkable bridge deck across a water channel and links bank approaches.
     */
    buildBridge(x, y, direction, factionId, options = {}) {
        const world = this.sim?.world;
        if (!world) return { success: false, reason: 'no_world' };

        const maxSpan = options.maxSpan || 10;
        const free = Boolean(options.free);
        let costToUse = { wood: 8 };
        const settlement = options.settlement || (factionId != null ? this.getSettlements().find(s => s.factionId === factionId) : null);
        const faction = factionId != null ? this.getFaction(factionId) : null;
        const payer = settlement || faction;

        if (!free) {
            if (!payer) return { success: false, reason: 'insufficient_resources' };
            if (this.hasResources(payer, { wood: 8 })) {
                costToUse = { wood: 8 };
            } else if (this.hasResources(payer, { plank: 4 })) {
                costToUse = { plank: 4 };
            } else {
                return { success: false, reason: 'insufficient_resources' };
            }
        }

        const spanInfo = this.measureBridgeSpan(x, y, direction, maxSpan);
        if (!spanInfo.valid) {
            return { success: false, reason: spanInfo.reason };
        }

        if (!free && payer) {
            this.deductResources(payer, costToUse);
        }

        const bridgeTiles = [];
        for (const t of spanInfo.tiles) {
            bridgeTiles.push({ x: t.x, y: t.y });
            world.setBridge(t.x, t.y, true);
        }
        // Connect bank road approaches deterministically
        if (typeof world.setRoad === 'function') {
            world.setRoad(spanInfo.startBank.x, spanInfo.startBank.y, true);
            world.setRoad(spanInfo.endBank.x, spanInfo.endBank.y, true);
        }
        this.sim._occStamp = -1;

        const bridge = {
            id: `bridge_b${this.sim.clock.tick}_${(this.bridgeSeq = (this.bridgeSeq || 0) + 1)}`,
            factionId: factionId ?? null,
            settlementId: settlement?.id ?? null,
            tiles: bridgeTiles,
            direction: spanInfo.direction,
            span: spanInfo.span,
            health: 100,
            maxHealth: 100
        };

        this.bridges.push(bridge);

        this.eventBus.emit('infrastructure:bridge_built', {
            id: bridge.id,
            span: spanInfo.span,
            x: spanInfo.anchorX,
            y: spanInfo.anchorY,
            faction: settlement?.name || faction?.name || 'Divine Builders'
        });

        return { success: true, bridge, span: spanInfo.span };
    }

    measureWaterWidth(x, y, direction) {
        const span = this.measureBridgeSpan(x, y, direction, 10);
        return span.tiles.length;
    }

    /**
     * Update infrastructure effects on economy and movement
     */
    updateInfrastructureEffects() {
        const world = this.sim?.world;
        // Roads boost movement speed for agents on them (capped, never stacks unbounded)
        if (world?.getNearbyAgents && this.roads.length > 0) {
            for (let r = 0; r < this.roads.length; r++) {
                const path = this.roads[r].path;
                for (let p = 0; p < path.length; p++) {
                    const tile = path[p];
                    const agents = world.getNearbyAgents(tile.x, tile.y, 0.5);
                    for (let i = 0; i < agents.length; i++) {
                        const agent = agents[i];
                        agent.speedMultiplier = Math.max(agent.speedMultiplier || 1, 1.5);
                    }
                }
            }
        }
        
        // Irrigation boosts farm productivity
        if (world?.getNearbyBuildings && this.irrigation.length > 0) {
            for (let c = 0; c < this.irrigation.length; c++) {
                const channel = this.irrigation[c];
                if (!channel.active) continue;
                const path = channel.path;
                for (let p = 0; p < path.length; p++) {
                    const tile = path[p];
                    const nearbyBuildings = world.getNearbyBuildings(tile.x, tile.y, 2);
                    for (let i = 0; i < nearbyBuildings.length; i++) {
                        const building = nearbyBuildings[i];
                        if (building.type === 'farm') {
                            building.productivity = (building.productivity || 1) + 0.5; // 50% more yield
                        }
                    }
                }
            }
        }
        
        // Bridges enable trade route continuity; collapsed bridges lose passability
        // unless a replacement intact bridge now spans those same tiles.
        if (world?.setBridge) {
            const intactTiles = new Set();
            for (const bridge of this.bridges) {
                if (bridge.health === undefined || bridge.health > 0) {
                    for (const tile of bridge.tiles || []) {
                        intactTiles.add(`${tile.x},${tile.y}`);
                    }
                }
            }
            for (const bridge of this.bridges) {
                if (bridge.health <= 0) {
                    for (const tile of bridge.tiles || []) {
                        if (!intactTiles.has(`${tile.x},${tile.y}`)) {
                            world.setBridge(tile.x, tile.y, false);
                        }
                    }
                }
            }
        }
    }

    hasResources(factionOrSettlement, cost) {
        const settlement = factionOrSettlement?.stockpile
            ? factionOrSettlement
            : this.getSettlements().find(s => s.factionId === factionOrSettlement?.id);
        if (!settlement || !settlement.stockpile) return false;

        for (const [resource, amount] of Object.entries(cost)) {
            if ((settlement.stockpile[resource] || 0) < amount) {
                return false;
            }
        }
        return true;
    }

    deductResources(factionOrSettlement, cost) {
        const settlement = factionOrSettlement?.stockpile
            ? factionOrSettlement
            : this.getSettlements().find(s => s.factionId === factionOrSettlement?.id);
        if (!settlement || !settlement.stockpile) return;

        for (const [resource, amount] of Object.entries(cost)) {
            settlement.stockpile[resource] = Math.max(0, (settlement.stockpile[resource] || 0) - amount);
        }
    }

    /**
     * Repair damaged infrastructure
     */
    repairInfrastructure(infraId, type) {
        let infra = null;
        if (type === 'road') {
            infra = this.roads.find(r => r.id === infraId);
        } else if (type === 'bridge') {
            infra = this.bridges.find(b => b.id === infraId);
        } else if (type === 'irrigation') {
            infra = this.irrigation.find(i => i.id === infraId);
        }
        
        if (!infra) return false;
        
        if (type === 'bridge' && infra.health < infra.maxHealth) {
            infra.health = Math.min(infra.maxHealth, infra.health + 20);
            return true;
        }
        
        return false;
    }

    serialize() {
        return {
            roads: this.roads,
            irrigation: this.irrigation,
            bridges: this.bridges,
            railConvoys: Array.isArray(this.railConvoys) ? this.railConvoys.map((c) => ({ ...c })) : [],
            nextRailConvoyId: this.nextRailConvoyId || 1,
            railStats: { ...this.railStats },
            lastUpdate: this.lastUpdate,
            bridgeSeq: this.bridgeSeq || 0,
            roadSeq: this.roadSeq || 0,
            irrigationSeq: this.irrigationSeq || 0
        };
    }

    deserialize(data) {
        if (data.roads) this.roads = data.roads;
        if (data.irrigation) this.irrigation = data.irrigation;
        if (data.bridges) this.bridges = data.bridges;
        this.railConvoys = Array.isArray(data.railConvoys) ? data.railConvoys.map((c) => ({ ...c })) : [];
        this.nextRailConvoyId = data.nextRailConvoyId ?? (this.railConvoys.length + 1);
        if (data.railStats) {
            this.railStats = {
                dispatches: data.railStats.dispatches || 0,
                tripsCompleted: data.railStats.tripsCompleted || 0,
                cargoDelivered: data.railStats.cargoDelivered || 0,
                raided: data.railStats.raided || 0,
            };
        }
        if (data.lastUpdate !== undefined) this.lastUpdate = data.lastUpdate;
        if (data.bridgeSeq !== undefined) this.bridgeSeq = data.bridgeSeq;
        if (data.roadSeq !== undefined) this.roadSeq = data.roadSeq;
        if (data.irrigationSeq !== undefined) this.irrigationSeq = data.irrigationSeq;
        // Re-apply intact bridge decks to the world's passability grid so agents can
        // cross water after a load. Apply collapsed bridges only where no intact
        // replacement bridge spans the tile.
        const world = this.sim && this.sim.world;
        if (world && typeof world.setBridge === 'function') {
            const intactTiles = new Set();
            for (const bridge of this.bridges || []) {
                const intact = bridge.health === undefined || bridge.health > 0;
                if (intact) {
                    for (const t of bridge.tiles || []) {
                        intactTiles.add(`${t.x},${t.y}`);
                        world.setBridge(t.x, t.y, true);
                    }
                }
            }
            for (const bridge of this.bridges || []) {
                if (bridge.health !== undefined && bridge.health <= 0) {
                    for (const t of bridge.tiles || []) {
                        if (!intactTiles.has(`${t.x},${t.y}`)) {
                            world.setBridge(t.x, t.y, false);
                        }
                    }
                }
            }
        }
    }

    static deserialize(data, sim) {
        const sys = new InfrastructureSystem(sim);
        sys.deserialize(data);
        return sys;
    }
}
