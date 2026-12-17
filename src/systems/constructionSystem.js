/**
 * Construction System
 * Handles building placement, construction jobs, and progress tracking.
 */

import { ENTITY_TYPES, JOB_TYPES, BUILDING_TYPES } from '../core/constants.js';
import { RNG } from '../core/rng.js';

export class ConstructionSystem {
    constructor(worldState) {
        this.worldState = worldState;
        // Back-reference to the Simulation (set by simulation.js) so construction
        // can consult settlementSystem/diplomacySystem for territorial rules.
        this.simulation = null;
        this.pendingBuildings = []; // Buildings waiting to be constructed
        this.constructionQueue = new Map(); // buildingId -> {progress, requiredResources}
        this._fallbackRng = null;
    }

    // Seeded RNG accessor. Falls back to a lazily-created fixed-seed stream
    // (never Math.random) so standalone usage stays deterministic.
    _rng() {
        if (this.worldState && this.worldState.rng) return this.worldState.rng;
        if (!this._fallbackRng) this._fallbackRng = new RNG(0);
        return this._fallbackRng;
    }

    /**
     * Validate if a building can be placed at location
     * Returns: { valid: boolean, reason?: string }
     */
    validatePlacement(type, x, y, rotation = 0) {
        const footprint = this.getBuildingFootprint(type, rotation);
        
        // Check map bounds
        const mapSize = this.worldState.map.size;
        for (let dx = 0; dx < footprint.width; dx++) {
            for (let dy = 0; dy < footprint.height; dy++) {
                const checkX = Math.floor(x + dx);
                const checkY = Math.floor(y + dy);
                
                if (checkX < 0 || checkX >= mapSize || checkY < 0 || checkY >= mapSize) {
                    return { valid: false, reason: 'Out of bounds' };
                }
                
                const tile = this.worldState.map.getTile(checkX, checkY);
                
                // Check terrain suitability
                if (!this.isTerrainSuitable(type, tile)) {
                    return { valid: false, reason: 'Unsuitable terrain' };
                }
                
                // Check for existing entities
                if (this.worldState.getEntityAt(checkX, checkY)) {
                    return { valid: false, reason: 'Space occupied' };
                }
            }
        }
        
        return { valid: true };
    }

    /**
     * Get building footprint based on type and rotation
     */
    getBuildingFootprint(type, rotation) {
        const baseSizes = {
            [BUILDING_TYPES.HOUSE]: { width: 2, height: 2 },
            [BUILDING_TYPES.WORKSHOP]: { width: 3, height: 2 },
            [BUILDING_TYPES.TEMPLE]: { width: 4, height: 3 },
            [BUILDING_TYPES.WALL]: { width: 1, height: 1 },
            [BUILDING_TYPES.FARM]: { width: 3, height: 3 },
            [BUILDING_TYPES.TOWER]: { width: 2, height: 2 },
            [BUILDING_TYPES.BARRACKS]: { width: 3, height: 3 },
            [BUILDING_TYPES.MARKET]: { width: 3, height: 2 },
            [BUILDING_TYPES.WAREHOUSE]: { width: 3, height: 2 },
            [BUILDING_TYPES.GRANARY]: { width: 2, height: 2 },
            [BUILDING_TYPES.DOCK]: { width: 3, height: 2 },
            [BUILDING_TYPES.WINDMILL]: { width: 2, height: 2 },
            [BUILDING_TYPES.INN]: { width: 3, height: 2 },
            [BUILDING_TYPES.LIBRARY]: { width: 3, height: 2 },
            [BUILDING_TYPES.APOTHECARY]: { width: 2, height: 2 },
            [BUILDING_TYPES.CASTLE]: { width: 3, height: 3 },
            [BUILDING_TYPES.BANK]: { width: 3, height: 2 },
            [BUILDING_TYPES.FACTORY]: { width: 3, height: 3 },
            [BUILDING_TYPES.RESEARCH_LAB]: { width: 3, height: 2 },
            [BUILDING_TYPES.RADAR_STATION]: { width: 2, height: 2 },
            [BUILDING_TYPES.NUCLEAR_PLANT]: { width: 3, height: 3 },
            [BUILDING_TYPES.MISSILE_SILO]: { width: 2, height: 2 }
        };
        
        const base = baseSizes[type] || { width: 2, height: 2 };
        
        // Swap dimensions if rotated 90 degrees
        if (rotation % 2 === 1) {
            return { width: base.height, height: base.width };
        }
        return base;
    }

    /**
     * Check if terrain is suitable for building type
     */
    isTerrainSuitable(type, tile) {
        // Water tiles cannot have buildings (except maybe docks - future feature)
        if (tile.biome === 'water' || tile.biome === 'ocean') {
            return false;
        }
        
        // Steep slopes are difficult (could allow with engineering tech later)
        if (tile.slope > 0.6) {
            return false;
        }
        
        // Walls can be built on more terrain types
        if (type === BUILDING_TYPES.WALL) {
            return tile.biome !== 'water';
        }
        
        return true;
    }

    /**
     * Create a new building blueprint
     */
    createBlueprint(type, x, y, factionId, rotation = 0, settlementId = null) {
        const validation = this.validatePlacement(type, x, y, rotation);
        if (!validation.valid) {
            return { success: false, error: validation.reason };
        }
        
        const buildingData = this.getBuildingStats(type);
        const footprint = this.getBuildingFootprint(type, rotation);
        
        const building = {
            id: `building_${(this.worldState?.simulation?.clock?.tick ?? 0)}_${this._rng().next().toString(36).substr(2, 9)}`,
            type: ENTITY_TYPES.BUILDING,
            buildingType: type,
            x: x,
            y: y,
            rotation: rotation,
            factionId: factionId,
            width: footprint.width,
            height: footprint.height,
            settlementId: settlementId ?? null,
            
            // Construction state
            isComplete: false,
            constructionProgress: 0,
            maxConstructionProgress: buildingData.buildTime || 600,
            requiredResources: { ...buildingData.cost },
            remainingResources: { ...buildingData.cost },
            
            // Functional stats
            maxHealth: buildingData.maxHealth || 500,
            health: buildingData.maxHealth || 500,
            capacity: buildingData.capacity || 0,
            jobType: buildingData.jobType || null,
            bonuses: buildingData.bonuses || {},
            
            visuals: {
                flashRed: 0
            }
        };
        
        this.pendingBuildings.push(building);
        this.constructionQueue.set(building.id, {
            progress: 0,
            resourcesNeeded: buildingData.cost
        });
        
        this.worldState.events.trigger('blueprint_created', {
            building: building,
            factionId: factionId
        });
        
        return { success: true, building: building };
    }

    /**
     * Get building statistics from config
     */
    getBuildingStats(type) {
        const configs = {
            [BUILDING_TYPES.HOUSE]: {
                cost: { wood_log: 20 },
                buildTime: 300,
                maxHealth: 300,
                capacity: 4,
                bonuses: { popCap: 4 }
            },
            [BUILDING_TYPES.WORKSHOP]: {
                cost: { wood_log: 30, stone: 10 },
                buildTime: 450,
                maxHealth: 400,
                jobType: JOB_TYPES.CRAFTER
            },
            [BUILDING_TYPES.TEMPLE]: {
                cost: { wood_log: 40, stone: 30 },
                buildTime: 600,
                maxHealth: 500,
                jobType: JOB_TYPES.PRIEST,
                bonuses: { faith: 0.1 }
            },
            [BUILDING_TYPES.FARM]: {
                cost: { wood_log: 15 },
                buildTime: 200,
                maxHealth: 200,
                jobType: JOB_TYPES.FARMER
            },
            [BUILDING_TYPES.WALL]: {
                cost: { stone: 20 },
                buildTime: 150,
                maxHealth: 800,
                bonuses: { defense: 10 }
            },
            [BUILDING_TYPES.TOWER]: {
                cost: { wood_log: 25, stone: 25 },
                buildTime: 400,
                maxHealth: 600,
                bonuses: { vision: 5 }
            },
            [BUILDING_TYPES.BARRACKS]: {
                cost: { wood_log: 50, stone: 20 },
                buildTime: 500,
                maxHealth: 500,
                jobType: JOB_TYPES.SOLDIER
            },
            [BUILDING_TYPES.MARKET]: {
                cost: { wood_log: 35, stone: 15 },
                buildTime: 400,
                maxHealth: 350,
                jobType: JOB_TYPES.TRADER,
                bonuses: { tradeEfficiency: 0.2 }
            },
            [BUILDING_TYPES.WAREHOUSE]: {
                cost: { wood_log: 45, stone: 20 },
                buildTime: 450,
                maxHealth: 500
            },
            [BUILDING_TYPES.GRANARY]: {
                cost: { wood_log: 35, stone: 15 },
                buildTime: 350,
                maxHealth: 450
            },
            [BUILDING_TYPES.WINDMILL]: {
                cost: { wood_log: 35, stone: 15 },
                buildTime: 360,
                maxHealth: 420,
                bonuses: { agriculture: 0.3 }
            },
            [BUILDING_TYPES.INN]: {
                cost: { wood_log: 40, stone: 15 },
                buildTime: 380,
                maxHealth: 440,
                bonuses: { morale: 0.25 }
            },
            [BUILDING_TYPES.LIBRARY]: {
                cost: { wood_log: 45, stone: 30 },
                buildTime: 480,
                maxHealth: 520,
                bonuses: { science: 0.35 }
            },
            [BUILDING_TYPES.APOTHECARY]: {
                cost: { wood_log: 35, stone: 25 },
                buildTime: 440,
                maxHealth: 460,
                bonuses: { healing: 0.35 }
            },
            [BUILDING_TYPES.CASTLE]: {
                cost: { wood_log: 60, stone: 60 },
                buildTime: 750,
                maxHealth: 950,
                bonuses: { defense: 25 }
            },
            [BUILDING_TYPES.BANK]: {
                cost: { wood_log: 45, stone: 40 },
                buildTime: 520,
                maxHealth: 620,
                bonuses: { tradeEfficiency: 0.35 }
            },
            [BUILDING_TYPES.FACTORY]: {
                cost: { wood_log: 60, ore_iron: 40 },
                buildTime: 650,
                maxHealth: 750,
                jobType: JOB_TYPES.CRAFTER,
                bonuses: { industry: 0.4 }
            },
            [BUILDING_TYPES.RESEARCH_LAB]: {
                cost: { wood_log: 45, ore_iron: 35 },
                buildTime: 600,
                maxHealth: 600,
                bonuses: { science: 0.35 }
            },
            [BUILDING_TYPES.RADAR_STATION]: {
                cost: { wood_log: 30, ore_iron: 45 },
                buildTime: 560,
                maxHealth: 680,
                bonuses: { airDefense: 1 }
            },
            [BUILDING_TYPES.NUCLEAR_PLANT]: {
                cost: { wood_log: 50, ore_iron: 65 },
                buildTime: 850,
                maxHealth: 900,
                bonuses: { nuclearPower: true }
            },
            [BUILDING_TYPES.MISSILE_SILO]: {
                cost: { wood_log: 35, ore_iron: 55 },
                buildTime: 700,
                maxHealth: 950,
                bonuses: { missileLaunch: true }
            }
        };
        
        return configs[type] || configs[BUILDING_TYPES.HOUSE];
    }

    /**
     * Assign builder agents to construction sites
     */
    assignBuilders() {
        const pending = this.pendingBuildings;
        if (!pending || pending.length === 0) return;

        const agents = this.worldState.agents;
        if (!agents || agents.length === 0) return;

        let hasOpenSite = false;
        for (let i = 0; i < pending.length; i++) {
            if (!pending[i].isComplete) { hasOpenSite = true; break; }
        }
        if (!hasOpenSite) return;

        const builders = [];
        const workerCountBySite = new Map();
        for (let i = 0, len = agents.length; i < len; i++) {
            const a = agents[i];
            if (a.dead || a.alive === false) continue;
            if (a.currentJob && a.currentJob.targetId != null) {
                const tid = a.currentJob.targetId;
                workerCountBySite.set(tid, (workerCountBySite.get(tid) || 0) + 1);
            } else if (a.job === JOB_TYPES.BUILDER && !a.currentJob) {
                builders.push(a);
            }
        }
        if (builders.length === 0) return;

        // Resolve an agent's home settlement for territorial assignment rules
        const sim = this.simulation || this.worldState.simulation;
        const settleSys = sim?.settlementSystem;
        const diplomacy = sim?.diplomacySystem;

        for (let p = 0; p < pending.length; p++) {
            const building = pending[p];
            if (building.isComplete) continue;

            const currentWorkers = workerCountBySite.get(building.id) || 0;
            const maxWorkers = Math.min(3, Math.ceil(building.width * building.height / 2));
            if (currentWorkers >= maxWorkers) continue;

            const siteSid = building.settlementId ?? null;
            let assignedIdx = -1;
            for (let i = 0; i < builders.length; i++) {
                const b = builders[i];
                const dx = b.x - building.x;
                const dy = b.y - building.y;
                if (dx * dx + dy * dy >= 225) continue; // Aggro radius < 15
                if (siteSid != null) {
                    const homeSid = b.settlementId != null ? b.settlementId : (settleSys?.agentSettlementMap?.get(b.id) ?? null);
                    if (homeSid == null) continue;
                    if (siteSid !== homeSid && diplomacy) {
                        try {
                            const rel = diplomacy.getRelation(homeSid, siteSid);
                            if (!rel || rel.status === 'war' || rel.score < 40) continue;
                        } catch { continue; }
                    }
                }
                assignedIdx = i;
                break;
            }

            if (assignedIdx !== -1) {
                const nearbyBuilder = builders[assignedIdx];
                this.assignBuilderToSite(nearbyBuilder, building);
                builders.splice(assignedIdx, 1);
                if (builders.length === 0) break;
            }
        }
    }

    /**
     * Assign a specific builder to a construction site
     */
    assignBuilderToSite(agent, building) {
        agent.state = 'moving_to_construction';
        agent.currentJob = {
            type: 'construct',
            targetId: building.id,
            targetX: building.x,
            targetY: building.y
        };
        agent.targetX = building.x;
        agent.targetY = building.y;
    }

    /**
     * Update construction progress
     */
    updateConstruction() {
        const pending = this.pendingBuildings;
        if (!pending || pending.length === 0) return;

        const agents = this.worldState.agents || [];
        const workersBySite = new Map();
        for (let i = 0, len = agents.length; i < len; i++) {
            const a = agents[i];
            if (!a.dead && a.alive !== false && a.currentJob && a.currentJob.targetId != null) {
                const tid = a.currentJob.targetId;
                let arr = workersBySite.get(tid);
                if (!arr) { arr = []; workersBySite.set(tid, arr); }
                arr.push(a);
            }
        }

        let anyCompleted = false;
        for (let p = 0; p < pending.length; p++) {
            const building = pending[p];
            if (building.isComplete) { anyCompleted = true; continue; }

            const workers = workersBySite.get(building.id);
            if (!workers || workers.length === 0) continue;

            let allInRange = true;
            for (let i = 0; i < workers.length; i++) {
                const w = workers[i];
                const dx = w.x - building.x;
                const dy = w.y - building.y;
                if (dx * dx + dy * dy > 9) { allInRange = false; break; }
            }

            if (allInRange) {
                const progressPerWorker = 1 + (workers.length * 0.5);
                building.constructionProgress += progressPerWorker * workers.length;

                if (building.visuals) {
                    building.visuals.dustParticles = 3;
                }

                for (let i = 0; i < workers.length; i++) {
                    workers[i].state = 'building';
                    workers[i].actionTimer = (workers[i].actionTimer || 0) + 1;
                }
            } else {
                for (let i = 0; i < workers.length; i++) {
                    workers[i].state = 'moving_to_construction';
                }
            }

            if (building.constructionProgress >= building.maxConstructionProgress) {
                this.completeConstruction(building);
                anyCompleted = true;
            }
        }

        if (anyCompleted) {
            this.pendingBuildings = pending.filter(b => !b.isComplete);
        }
    }

    /**
     * Complete construction and activate building
     */
    completeConstruction(building) {
        building.isComplete = true;
        building.complete = true;
        building.health = building.maxHealth;
        (this.simulation || this.worldState?.simulation)?._invalidateBuildingCache?.();

        const targetSettlement = building.settlementId != null
            ? (this.simulation || this.worldState?.simulation)?.settlementSystem?.settlements?.get(building.settlementId)
            : null;
        if (targetSettlement) {
            if (!targetSettlement.stats) {
                targetSettlement.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: targetSettlement.population || 0 };
            }
            targetSettlement.stats.buildingsBuilt = (targetSettlement.stats.buildingsBuilt || 0) + 1;
        }
        
        // Apply bonuses immediately
        if (building.bonuses.popCap) {
            const faction = this.worldState.factions.get(building.factionId);
            if (faction) {
                faction.maxPopulation += building.bonuses.popCap;
            }
        }
        
        // Spawn job site if applicable
        if (building.jobType) {
            this.worldState.events.trigger('job_site_created', {
                building: building,
                jobType: building.jobType,
                factionId: building.factionId
            });
        }
        
        this.worldState.events.trigger('construction_complete', {
            building: building,
            factionId: building.factionId
        });
        
        // Clear worker assignments
        (this.worldState.agents || []).forEach(agent => {
            if (agent.currentJob && agent.currentJob.targetId === building.id) {
                agent.currentJob = null;
                agent.state = 'idle';
            }
        });
    }

    /**
     * Cancel construction and refund partial resources
     */
    cancelConstruction(buildingId) {
        const index = this.pendingBuildings.findIndex(b => b.id === buildingId);
        if (index === -1) return false;
        
        const building = this.pendingBuildings[index];
        const refundRatio = 1 - (building.constructionProgress / building.maxConstructionProgress);
        
        // Refund resources (simplified - would need ground item system)
        const refund = {};
        for (const [res, amount] of Object.entries(building.remainingResources)) {
            refund[res] = Math.floor(amount * refundRatio);
        }
        
        this.pendingBuildings.splice(index, 1);
        this.constructionQueue.delete(buildingId);
        
        this.worldState.events.trigger('construction_cancelled', {
            building: building,
            refund: refund
        });
        
        return true;
    }

    /**
     * Main update loop
     */
    update() {
        this.assignBuilders();
        this.updateConstruction();
    }
}
