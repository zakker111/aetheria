/**
 * CraftingSystem - Handles resource transformation and production chains
 * Manages recipes, workshops, and agent crafting tasks
 */

class CraftingSystem {
    constructor(simulation) {
        this.simulation = simulation;
        this.recipes = new Map();
        this.workshops = new Map(); // Map<id, Workshop>
        this._wantedInputTypes = new Set();
        this.craftedStats = {
            totalItemsCrafted: 0,
            totalBatchesCompleted: 0,
            byItem: {},
            bySettlement: {}
        };
        this._lastReconTick = -99;
        this._lastReconAgents = -1;
        this._lastReconWorkshops = -1;
        this.initRecipes();
    }

    _rebuildRecipeCaches() {
        const wanted = this._wantedInputTypes;
        wanted.clear();
        for (const r of this.recipes.values()) {
            const inputs = Array.isArray(r.input) ? r.input : [r.input];
            for (let i = 0; i < inputs.length; i++) {
                wanted.add(inputs[i].type);
            }
        }
    }

    initRecipes() {
        // Tier 1: Basic Processing
        this.addRecipe('log_to_plank', {
            id: 'log_to_plank',
            name: 'Saw Log',
            input: { type: 'wood_log', amount: 1 },
            // Output key must match what the distribution loop and trade
            // system look for ('plank'); previously 'wood_plank' meant planks
            // were crafted but could never be collected or exported.
            output: { type: 'plank', amount: 4 },
            time: 50, // ticks
            skill: 'carpentry',
            tool: 'saw'
        });

        this.addRecipe('ore_to_ingot', {
            id: 'ore_to_ingot',
            name: 'Smelt Ore',
            input: { type: 'ore_iron', amount: 2 },
            output: { type: 'iron_ingot', amount: 1 },
            time: 80,
            skill: 'smithing',
            tool: 'hammer',
            requires: 'fire' // Needs a forge
        });

        this.addRecipe('wheat_to_flour', {
            id: 'wheat_to_flour',
            name: 'Grind Wheat',
            input: { type: 'wheat', amount: 3 },
            output: { type: 'flour', amount: 2 },
            time: 40,
            skill: 'milling',
            tool: 'millstone'
        });

        // Tier 2: Advanced Crafting
        this.addRecipe('plank_to_tool_handle', {
            id: 'plank_to_tool_handle',
            name: 'Carve Handle',
            input: { type: 'plank', amount: 1 },
            output: { type: 'tool_handle', amount: 2 },
            time: 30,
            skill: 'carpentry',
            tool: 'knife'
        });

        this.addRecipe('ingot_plus_handle_to_pickaxe', {
            id: 'ingot_plus_handle_to_pickaxe',
            name: 'Forge Pickaxe',
            input: [
                { type: 'iron_ingot', amount: 2 },
                { type: 'tool_handle', amount: 1 }
            ],
            output: { type: 'pickaxe', amount: 1 },
            time: 100,
            skill: 'smithing',
            tool: 'anvil',
            // Phase 2 (skill-gated unlocks): advanced tier-2 recipes only
            // become available once the workshop's crafter pool has reached
            // the required skill level. Checked against max worker skill in
            // canCraft via simulation; default 0 keeps tier-1 open.
            requiresSkill: { smithing: 2 }
        });

        this.addRecipe('flour_plus_water_to_bread', {
            id: 'flour_plus_water_to_bread',
            name: 'Bake Bread',
            input: { type: 'flour', amount: 1 }, // Water is ambient at any
            // settlement bakery — requiring a 'water' item in workshop storage
            // meant bread could never be crafted (nothing hauls water).
            output: { type: 'bread', amount: 4 },
            time: 60,
            skill: 'cooking',
            tool: 'oven'
            // No 'fire' requirement: general village workshops bake fine.
            // Smeltery-style recipes still demand a specialized subtype.
        });

        // Military gear: forged spears, broadswords, shields, and warbows.
        // Weapon quality feeds directly into battle damage (Step 3), so a
        // settlement that invests in smithing fights visibly better — and
        // dead soldiers drop their gear as scavengable loot.
        this.addRecipe('ingot_plus_handle_to_spear', {
            id: 'ingot_plus_handle_to_spear',
            name: 'Forge Spear',
            input: [
                { type: 'iron_ingot', amount: 1 },
                { type: 'tool_handle', amount: 1 }
            ],
            output: { type: 'weapon_spear', amount: 1 },
            time: 70,
            skill: 'smithing',
            tool: 'anvil'
        });

        this.addRecipe('ingot_plus_handle_to_sword', {
            id: 'ingot_plus_handle_to_sword',
            name: 'Forge Broadsword',
            input: [
                { type: 'iron_ingot', amount: 2 },
                { type: 'tool_handle', amount: 1 }
            ],
            output: { type: 'weapon_sword', amount: 1 },
            time: 90,
            skill: 'smithing',
            tool: 'anvil',
            requiresSkill: { smithing: 2 }
        });

        this.addRecipe('ingot_plus_handle_to_pike', {
            id: 'ingot_plus_handle_to_pike',
            name: 'Forge Heavy Pike',
            input: [
                { type: 'iron_ingot', amount: 1 },
                { type: 'tool_handle', amount: 2 }
            ],
            output: { type: 'weapon_pike', amount: 1 },
            time: 75,
            skill: 'smithing',
            tool: 'anvil'
        });

        this.addRecipe('plank_plus_ingot_to_shield', {
            id: 'plank_plus_ingot_to_shield',
            name: 'Craft Iron Shield',
            input: [
                { type: 'plank', amount: 2 },
                { type: 'iron_ingot', amount: 1 }
            ],
            output: { type: 'armor_shield', amount: 1 },
            time: 60,
            skill: 'carpentry',
            tool: 'hammer'
        });

        this.addRecipe('plank_to_bow', {
            id: 'plank_to_bow',
            name: 'Fletch Warbow',
            input: { type: 'plank', amount: 2 },
            output: { type: 'weapon_bow', amount: 1 },
            time: 55,
            skill: 'carpentry',
            tool: 'knife'
        });

        // Rare-goods lapidary: cut raw gems into polished jewels. Gems only
        // come from scarce crystal veins (miners), and finished jewels are a
        // luxury trade good + civic prestige item for grand buildings.
        this.addRecipe('gem_to_jewel', {
            id: 'gem_to_jewel',
            name: 'Cut Jewel',
            input: { type: 'gem_raw', amount: 2 },
            output: { type: 'jewel', amount: 1 },
            time: 90,
            skill: 'crafting',
            tool: 'lapidary'
        });

        // Tier 3-6: Era-Gated Supply Chains (Neolithic -> Space Age)
        this.addRecipe('clay_pottery', {
            id: 'clay_pottery',
            name: 'Fire Pottery & Linen',
            minEra: 2,
            input: [
                { type: 'wood_log', amount: 1 },
                { type: 'wheat', amount: 1 }
            ],
            output: { type: 'pottery', amount: 2 },
            time: 55,
            skill: 'crafting',
            tool: 'kiln'
        });

        this.addRecipe('smelt_bronze', {
            id: 'smelt_bronze',
            name: 'Alloy Bronze Ingot',
            minEra: 3,
            input: [
                { type: 'ore_iron', amount: 1 },
                { type: 'wood_log', amount: 1 }
            ],
            output: { type: 'bronze_ingot', amount: 2 },
            time: 70,
            skill: 'smithing',
            tool: 'furnace'
        });

        this.addRecipe('forge_steel', {
            id: 'forge_steel',
            name: 'Refine High Steel',
            minEra: 5,
            input: [
                { type: 'iron_ingot', amount: 1 },
                { type: 'wood_log', amount: 1 }
            ],
            output: { type: 'steel_ingot', amount: 2 },
            time: 75,
            skill: 'smithing',
            tool: 'bellows'
        });

        this.addRecipe('mill_gunpowder', {
            id: 'mill_gunpowder',
            name: 'Mill Black Powder',
            minEra: 6,
            input: [
                { type: 'ore_iron', amount: 1 },
                { type: 'wood_log', amount: 1 }
            ],
            output: { type: 'gunpowder', amount: 2 },
            time: 65,
            skill: 'crafting',
            tool: 'powder_mill'
        });

        this.addRecipe('industrial_parts', {
            id: 'industrial_parts',
            name: 'Machine Rail & Engine Parts',
            minEra: 7,
            input: [
                { type: 'steel_ingot', amount: 1 },
                { type: 'plank', amount: 2 }
            ],
            output: { type: 'rail_parts', amount: 2 },
            time: 80,
            skill: 'smithing',
            tool: 'lathe'
        });

        this.addRecipe('refine_fuel', {
            id: 'refine_fuel',
            name: 'Refine Synthetic Fuel',
            minEra: 8,
            input: [
                { type: 'ore_iron', amount: 1 },
                { type: 'wood_log', amount: 1 }
            ],
            output: { type: 'refined_fuel', amount: 2 },
            time: 75,
            skill: 'crafting',
            tool: 'refinery'
        });

        this.addRecipe('fab_microchips', {
            id: 'fab_microchips',
            name: 'Fabricate Microchips',
            minEra: 9,
            input: [
                { type: 'iron_ingot', amount: 1 },
                { type: 'gem_raw', amount: 1 }
            ],
            output: { type: 'microchips', amount: 2 },
            time: 85,
            skill: 'crafting',
            tool: 'cleanroom'
        });

        this.addRecipe('forge_fusion_core', {
            id: 'forge_fusion_core',
            name: 'Assemble Fusion Core',
            minEra: 10,
            input: [
                { type: 'refined_fuel', amount: 1 },
                { type: 'microchips', amount: 1 }
            ],
            output: { type: 'fusion_core', amount: 1 },
            time: 95,
            skill: 'crafting',
            tool: 'tokamak'
        });
    }

    addRecipe(id, recipe) {
        this.recipes.set(id, recipe);
        const inputs = Array.isArray(recipe.input) ? recipe.input : [recipe.input];
        for (let i = 0; i < inputs.length; i++) {
            this._wantedInputTypes.add(inputs[i].type);
        }
    }

    getRecipe(id) {
        return this.recipes.get(id);
    }

    getAllRecipes() {
        return Array.from(this.recipes.values());
    }

    // Deterministic monotonic key for workshops tied to a completed
    // Building. Reused on load so activeTask references stay valid and
    // no RNG/id-stream is consumed.
    static buildingKey(building) {
        return `b${building.id}`;
    }

    /**
     * Create a workshop entity in the world
     */
    createWorkshop(x, y, type, name) {
        const id = `workshop_${this.simulation?.clock?.tick ?? 0}_${(this.workshopSeq = (this.workshopSeq || 0) + 1)}`;
        const workshop = {
            id,
            type: 'workshop',
            subtype: type, // 'lumber_mill', 'smeltery', 'bakery', etc.
            name: name || `${type} ${this.simulation.settlements.size + 1}`,
            x,
            y,
            queue: [], // Array of crafting tasks
            activeTask: null,
            progress: 0,
            storage: new Map(), // Input/Output storage
            maxStorage: 50,
            assignedWorkers: [] // Agent IDs working here
        };

        this.workshops.set(id, workshop);
        
        // Add to simulation entities if needed for rendering
        if (this.simulation.entities) {
            this.simulation.entities.push({
                id,
                type: 'building',
                subtype: type,
                x,
                y,
                width: 2,
                height: 2,
                color: '#8B4513',
                data: workshop
            });
        }

        return workshop;
    }

    /**
     * Assign an agent to work at a workshop
     */
    assignWorker(workshopId, agentId) {
        const workshop = this.workshops.get(workshopId);
        if (!workshop) return false;

        if (!workshop.assignedWorkers.includes(agentId)) {
            workshop.assignedWorkers.push(agentId);
            
            // Update agent state - perf: O(1) id lookup via shared index
            const agent = typeof this.simulation._agentById === 'function'
                ? this.simulation._agentById(agentId)
                : this.simulation.agents.find(a => a.id === agentId);
            if (agent) {
                agent.job = 'craftsman';
                agent.workplace = workshopId;
            }
            return true;
        }
        return false;
    }

    /**
     * Remove worker from workshop
     */
    removeWorker(workshopId, agentId, releaseOnly = false) {
        const workshop = this.workshops.get(workshopId);
        if (!workshop) return false;

        workshop.assignedWorkers = workshop.assignedWorkers.filter(id => id !== agentId);
        if (releaseOnly) return true; // roster bookkeeping only, no demotion
        
        const agent = typeof this.simulation._agentById === 'function'
            ? this.simulation._agentById(agentId)
            : this.simulation.agents.find(a => a.id === agentId);
        if (agent) {
            agent.job = 'unemployed';
            agent.workplace = null;
        }
        return true;
    }

    /**
     * Add a crafting task to a workshop queue
     */
    queueRecipe(workshopId, recipeId, amount = 1) {
        const workshop = this.workshops.get(workshopId);
        const recipe = this.recipes.get(recipeId);
        
        if (!workshop || !recipe) return false;

        // Check storage space for output
        const outputType = Array.isArray(recipe.output) ? recipe.output[0].type : recipe.output.type;
        const currentOutput = workshop.storage.get(outputType) || 0;
        if (currentOutput + amount > workshop.maxStorage) {
            return false; // Not enough storage
        }

        // Check if we have inputs (optional check, can be done during execution)
        // For now, we just queue it
        
        for (let i = 0; i < amount; i++) {
            workshop.queue.push({
                recipeId,
                status: 'pending',
                startedAt: null,
                workerId: null
            });
        }
        
        return true;
    }

    // Auto-discovery: when a settlement completes a workshop Building, the
    // CraftingSystem registers a matching workshop so craftsmen can be
    // assigned and supply chains can run. Deterministic (no RNG).
    syncFromBuildings(sim, options = null) {
        if (!sim || !Array.isArray(sim.buildings)) return;
        const bSeq = sim._bldgDirtySeq;
        const bLen = sim.buildings.length;
        if (bSeq != null && this._syncedBldgSeq === bSeq && this._syncedBldgLen === bLen) {
            if (!options?.skipReconcile && (this.workshops.size > 0 || this._everHadWorkshop)) {
                this.reconcileCraftsmen(sim);
            }
            return;
        }
        this._syncedBldgSeq = bSeq;
        this._syncedBldgLen = bLen;

        const prevWorkshopCount = this.workshops.size;
        const seen = new Set();
        const wsCountBySid = new Map();
        for (let i = 0; i < bLen; i++) {
            const b = sim.buildings[i];
            if (b.buildingType !== 'workshop' || !b.complete || b.isRuined) continue;
            const key = CraftingSystem.buildingKey(b);
            seen.add(key);
            const lvl = b.level || 1;
            const scaledMaxStorage = 50 + (lvl - 1) * 35;
            const sid = b.settlementId ?? null;
            const idx = sid != null ? (wsCountBySid.get(sid) || 0) : 0;
            if (sid != null) wsCountBySid.set(sid, idx + 1);
            const eraId = sid != null ? (sim.civilizationAgeSystem?.getSettlementAge?.(sid)?.ageId || 1) : 1;

            // Diversify settlement workshops deterministically:
            // 1st workshop starts general (upgrading to smithy once Era >= 2 or lvl >= 2),
            // 2nd is always a smithy (has forge fire), 3rd is a bakery, etc.
            let targetSubtype = 'general';
            if (idx % 3 === 1 || (idx === 0 && (eraId >= 2 || lvl >= 2))) {
                targetSubtype = 'smithy';
            } else if (idx % 3 === 2) {
                targetSubtype = 'bakery';
            }

            if (this.workshops.has(key)) {
                const existing = this.workshops.get(key);
                existing.level = lvl;
                existing.settlementId = sid ?? existing.settlementId ?? null;
                existing.maxStorage = scaledMaxStorage;
                if (existing.subtype === 'general' && targetSubtype !== 'general') {
                    existing.subtype = targetSubtype;
                    existing.name = `${targetSubtype === 'smithy' ? 'Smithy' : 'Bakery'} #${b.id}`;
                }
                continue;
            }
            const label = targetSubtype === 'smithy' ? 'Smithy' : targetSubtype === 'bakery' ? 'Bakery' : 'Workshop';
            const ws = {
                id: key,
                type: 'workshop',
                subtype: targetSubtype,
                name: `${label} #${b.id}`,
                buildingId: b.id,
                settlementId: sid,
                level: lvl,
                x: b.x,
                y: b.y,
                queue: [],
                activeTask: null,
                progress: 0,
                storage: new Map(),
                maxStorage: scaledMaxStorage,
                assignedWorkers: []
            };
            this.workshops.set(key, ws);
            this._everHadWorkshop = true;
            sim.eventBus?.emit('WORKSHOP_OPENED', { id: key, subtype: targetSubtype, x: b.x, y: b.y });
        }
        // Buildings burned/removed -> drop their orphaned workshops.
        for (const [id, ws] of this.workshops) {
            if (ws.buildingId != null && !seen.has(id)) {
                for (const aid of [...ws.assignedWorkers]) this.removeWorker(id, aid);
                this.workshops.delete(id);
            }
        }
        const rosterChanged = this.workshops.size !== prevWorkshopCount;
        if ((!options?.skipReconcile || rosterChanged) && (this.workshops.size > 0 || this._everHadWorkshop)) {
            this.reconcileCraftsmen(sim);
        }
    }

    // Deterministic roster reconciliation: every living craftsman gets a
    // workplace (their nearest workshop), and every workshop worker entry
    // points at a living craftsman. Zero RNG draws.
    reconcileCraftsmen(sim) {
        if (!sim || !Array.isArray(sim.agents)) return;
        if (this.workshops.size === 0 && !this._everHadWorkshop) return;
        const eco = sim.economySystem;
        const agents = sim.agents;
        for (let i = 0, len = agents.length; i < len; i++) {
            const agent = agents[i];
            if (!agent || !agent.alive) continue;
            const rec = eco ? eco.agentJobs.get(agent.id) : null;
            const isCraftsman = agent.job === 'craftsman' || (rec && rec.job === 'craftsman');
            if (!isCraftsman) {
                if (agent.workplace && !this.workshops.has(agent.workplace)) {
                    agent.workplace = null;
                }
                continue;
            }
            if (agent.lifeStage === 'child') {
                if (agent.workplace && this.workshops.has(agent.workplace)) {
                    this.removeWorker(agent.workplace, agent.id);
                }
                continue;
            }
            if (agent.workplace && !this.workshops.has(agent.workplace)) {
                agent.workplace = null;
            }
            if (!agent.workplace) {
                const ws = this.findNearestWorkshop(agent.x, agent.y, 32);
                if (ws) {
                    this.assignWorker(ws.id, agent.id);
                    if (eco?.agentJobs) {
                        eco.agentJobs.set(agent.id, {
                            job: 'craftsman', skillLevel: 1, experience: 0,
                            assignedAt: sim.clock?.tick ?? 0
                        });
                    }
                }
            } else {
                const ws = this.workshops.get(agent.workplace);
                if (ws && !ws.assignedWorkers.includes(agent.id)) {
                    ws.assignedWorkers.push(agent.id);
                }
            }
        }
        if (this.workshops.size === 0) return;
        const removals = [];
        for (const [wsId, ws] of this.workshops) {
            if (ws.assignedWorkers.length === 0) continue;
            for (const aid of ws.assignedWorkers) {
                const a = typeof sim._agentById === 'function'
                    ? sim._agentById(aid)
                    : sim.agents.find(x => x && x.id === aid);
                const rec = eco?.agentJobs?.get(aid);
                const stillCraftsman = rec && rec.job === 'craftsman';
                if (!a || !a.alive) {
                    removals.push([wsId, aid, true]);
                } else if (stillCraftsman && a.workplace !== wsId) {
                    removals.push([wsId, aid, false]);
                } else if (a.workplace !== wsId) {
                    removals.push([wsId, aid, true]);
                }
            }
        }
        for (const [wsId, aid, fullRelease] of removals) {
            const a = typeof sim._agentById === 'function' ? sim._agentById(aid) : sim.agents.find(x => x && x.id === aid);
            const rec = eco?.agentJobs?.get(aid);
            this.removeWorker(wsId, aid, !fullRelease);
            if (!fullRelease && a && a.alive && rec && rec.job === 'craftsman') {
                a.workplace = wsId;
                sim._jobChangeCount?.delete?.(aid);
                if (a._lastJobAssignedTick === Infinity) a._lastJobAssignedTick = sim.clock?.tick ?? 0;
            }
        }
    }

    // Workshop within `radius` tiles of (x,y), or null. Deterministic scan.
    findNearestWorkshop(x, y, radius = 24) {
        let best = null, bestD2 = radius * radius;
        for (const ws of this.workshops.values()) {
            const dx = ws.x - x;
            const dy = ws.y - y;
            const d2 = dx * dx + dy * dy;
            if (d2 <= bestD2) { bestD2 = d2; best = ws; }
        }
        return best;
    }

    // Queue an automatic recipe from a small priority list, given what the
    // workshop storage already holds. Zero RNG draws. Returns true if queued.
    autoQueue(workshop) {
        if (workshop.queue.length > 0 || workshop.activeTask) return false;
        // Smithies smelt ore/steel/bronze first when ore is available; general &
        // bakery workshops prioritize planks and bread while still smelting surplus ore.
        const order = workshop.subtype === 'smithy'
            ? ['ore_to_ingot', 'forge_steel', 'smelt_bronze', 'log_to_plank', 'wheat_to_flour', 'flour_plus_water_to_bread', 'gem_to_jewel']
            : workshop.subtype === 'bakery'
                ? ['wheat_to_flour', 'flour_plus_water_to_bread', 'log_to_plank', 'ore_to_ingot', 'gem_to_jewel']
                : ['log_to_plank', 'wheat_to_flour', 'flour_plus_water_to_bread', 'ore_to_ingot', 'gem_to_jewel'];
        for (const rid of order) {
            const r = this.recipes.get(rid);
            if (r && this.canCraft(workshop, r)) {
                this.queueRecipe(workshop.id, rid, 1);
                return true;
            }
        }
        // Carve handles & gear only from genuine surplus planks/ingots so primary plank distribution (batches of 5) is never starved
        const planks = workshop.storage.get('plank') || 0;
        const ingots = workshop.storage.get('iron_ingot') || 0;
        const handles = workshop.storage.get('tool_handle') || 0;
        if (planks >= 12 && ingots >= 1 && handles < 2) {
            const r = this.recipes.get('plank_to_tool_handle');
            if (r && this.canCraft(workshop, r)) {
                this.queueRecipe(workshop.id, 'plank_to_tool_handle', 1);
                return true;
            }
        }
        const gearOrder = [
            'forge_fusion_core', 'fab_microchips', 'refine_fuel', 'industrial_parts',
            'mill_gunpowder', 'forge_steel', 'smelt_bronze', 'clay_pottery',
            'ingot_plus_handle_to_sword', 'ingot_plus_handle_to_pike', 'ingot_plus_handle_to_spear',
            'ingot_plus_handle_to_pickaxe', 'plank_plus_ingot_to_shield', 'plank_to_bow'
        ];
        for (const rid of gearOrder) {
            if ((rid === 'plank_plus_ingot_to_shield' || rid === 'plank_to_bow') && planks < 14) continue;
            const r = this.recipes.get(rid);
            if (r && this.canCraft(workshop, r)) {
                this.queueRecipe(workshop.id, rid, 1);
                return true;
            }
        }
        return false;
    }

    /**
     * Process crafting logic for all workshops
     */
    update() {
        const tickNow = this.simulation?.clock?.tick ?? 0;
        const needReconcile = (tickNow % 5) === 0;
        this.syncFromBuildings(this.simulation, { skipReconcile: !needReconcile });

        const curSeason = this.simulation?.clock?.getSeason?.() || 'spring';

        this.workshops.forEach((workshop, id) => {
            // If no active task, try to start one
            if (!workshop.activeTask && workshop.queue.length > 0) {
                const nextTask = workshop.queue.shift();
                const recipe = this.recipes.get(nextTask.recipeId);
                
                if (recipe && this.canCraft(workshop, recipe)) {
                    workshop.activeTask = nextTask;
                    workshop.progress = 0;
                    
                    // Consume inputs immediately
                    this.consumeInputs(workshop, recipe);
                } else {
                    // Put back in queue if can't craft yet
                    workshop.queue.unshift(nextTask);
                }
            }

            // Process active task
            if (workshop.activeTask) {
                const recipe = this.recipes.get(workshop.activeTask.recipeId);
                
                // Check if workers are present
                if (workshop.assignedWorkers.length === 0) {
                    return; // No workers, pause progress
                }

                // Calculate speed based on worker skills
                let totalSkill = 0;
                workshop.assignedWorkers.forEach(agentId => {
                    const agent = typeof this.simulation._agentById === 'function'
                        ? this.simulation._agentById(agentId)
                        : this.simulation.agents.find(a => a.id === agentId);
                    if (agent && agent.skills) {
                        totalSkill += (agent.skills[recipe.skill] || 0);
                    }
                });
                
                const baseSpeed = 1;
                const skillBonus = totalSkill > 0 ? (totalSkill / workshop.assignedWorkers.length) * 0.5 : 0;
                const wsLevelMult = 1 + Math.max(0, (workshop.level || 1) - 1) * 0.35;
                const factoryPower = (workshop.settlementId != null && typeof this.simulation?.getSettlementBuildingBonus === 'function')
                    ? (this.simulation.getSettlementBuildingBonus(workshop.settlementId, 'factory')?.power || 0)
                    : 0;
                const factoryMult = 1 + Math.min(1.0, factoryPower * 0.25);
                const ownerSettlement = workshop.settlementId != null
                    ? this.simulation?.settlementSystem?.settlements?.get(workshop.settlementId)
                    : null;
                const winterHearthMult = (curSeason === 'winter' && (ownerSettlement?.winterHeatedUntil || 0) >= tickNow) ? 1.2 : 1.0;
                const craftGuildMult = ownerSettlement?.culture?.traditions?.includes?.('craft_guilds') ? 1.15 : 1.0;
                const goldenAgeMult = (ownerSettlement?.culture?.goldenAgeUntil || 0) >= tickNow ? 1.15 : 1.0;
                const govCraftMult = (workshop.settlementId != null && this.simulation?.governanceSystem?.getSettlementModifiers)
                    ? (this.simulation.governanceSystem.getSettlementModifiers(workshop.settlementId)?.craftMult || 1.0)
                    : 1.0;
                const wonderForgeMult = (workshop.settlementId != null && this.simulation?.civilizationAgeSystem?.getWonderBuffs)
                    ? (this.simulation.civilizationAgeSystem.getWonderBuffs(workshop.settlementId)?.forgeMultiplier || 1.0)
                    : 1.0;
                const progressRate = (baseSpeed + skillBonus) * wsLevelMult * factoryMult * winterHearthMult * craftGuildMult * goldenAgeMult * govCraftMult * wonderForgeMult;

                workshop.progress += progressRate;

                if (workshop.progress >= recipe.time) {
                    this.completeTask(workshop, recipe);
                }
            }

            // Keep the queue fed: craft whatever raw materials are in stock.
            if (workshop.storage.size > 0) {
                this.autoQueue(workshop);
            }
        });
    }

    // ---- Supply-chain helpers (deterministic, zero RNG draws) ----

    // Raw inputs of a recipe as list of types.
    static recipeInputTypes(recipe) {
        const inputs = Array.isArray(recipe.input) ? recipe.input : [recipe.input];
        return inputs.map(i => i.type);
    }

    // Total units of any recipe input currently held by an inventory.
    haulUnits(inventory) {
        if (!inventory) return 0;
        const wanted = this._wantedInputTypes;
        let n = 0;
        for (const k in inventory) {
            if (wanted.has(k)) {
                const v = inventory[k];
                if (typeof v === 'number' && v > 0) n += v;
            }
        }
        return n;
    }

    // Move all matching raw-material units from an agent inventory into a
    // workshop storage (respecting maxStorage). Returns units delivered.
    deliverHaul(workshopId, agent) {
        const workshop = this.workshops.get(workshopId);
        if (!workshop || !agent || !agent.inventory) return 0;
        const wanted = this._wantedInputTypes;
        let delivered = 0;
        for (const key of Object.keys(agent.inventory)) {
            if (!wanted.has(key)) continue;
            while (agent.inventory[key] > 0) {
                const cur = workshop.storage.get(key) || 0;
                if (cur >= workshop.maxStorage) return delivered;
                workshop.storage.set(key, cur + 1);
                agent.inventory[key] -= 1;
                delivered++;
            }
            delete agent.inventory[key];
        }
        return delivered;
    }

    // Take up to `amount` units of `type` from workshop storage into an
    // agent inventory (capacity-aware). Returns units actually taken.
    takeFromWorkshop(workshopId, agent, type, amount = 999) {
        const workshop = this.workshops.get(workshopId);
        if (!workshop || !agent || !agent.inventory) return 0;
        const avail = workshop.storage.get(type) || 0;
        if (avail <= 0) return 0;
        // Phase 3c Step B fix: exclude the non-item `capacity` bookkeeping key
        // from the used-space sum. Previously capacity:15 was counted as an
        // item, making `free` always 0 so takeFromWorkshop never returned any
        // goods — craftsmen could not distribute, stockpiles stayed empty,
        // and trade routes/caravans never formed.
        let used = 0;
        for (const key of Object.keys(agent.inventory)) {
            if (key === 'capacity') continue;
            const v = agent.inventory[key];
            if (typeof v === 'number' && v > 0) used += v;
        }
        const free = Math.max(0, (agent.inventory.capacity || 15) - used);
        const take = Math.min(avail, amount, free);
        if (take <= 0) return 0;
        workshop.storage.set(type, avail - take);
        if (workshop.storage.get(type) <= 0) workshop.storage.delete(type);
        agent.inventory[type] = (agent.inventory[type] || 0) + take;
        return take;
    }

    canCraft(workshop, recipe) {
        if (recipe.minEra && workshop.settlementId != null) {
            const settlementEra = this.simulation?.civilizationAgeSystem?.getSettlementAge?.(workshop.settlementId)?.ageId || 1;
            if (settlementEra < recipe.minEra) {
                return false;
            }
        }

        // Check inputs available in storage
        const inputs = Array.isArray(recipe.input) ? recipe.input : [recipe.input];
        
        for (const input of inputs) {
            const available = workshop.storage.get(input.type) || 0;
            if (available < input.amount) {
                return false;
            }
        }
        
        // Check requirements (e.g., fire)
        if (recipe.requires === 'fire') {
            // Smithies, smelteries, bakeries, forges, and upgraded workshops have hearths/furnaces
            if (!['smeltery', 'smithy', 'bakery', 'forge'].includes(workshop.subtype) && (workshop.level || 1) < 2) {
                return false;
            }
        }

        // Phase 2 (skill-gated recipe unlocks): advanced recipes require the
        // workshop's crafter pool to contain at least one worker who has
        // reached the required skill level. Deterministic scan of assigned
        // workers — no RNG draws.
        if (recipe.requiresSkill) {
            const sim = this.simulation;
            const agents = sim?.agents || [];
            let best = null;
            for (const wid of workshop.assignedWorkers) {
                const a = (sim && typeof sim._agentById === 'function')
                    ? sim._agentById(wid)
                    : (typeof agents.find === 'function' ? agents.find(ag => ag && ag.id === wid) : null);
                if (!a || !a.skills) continue;
                if (!best || a.id < best.id) best = a; // deterministic pick
            }
            const skills = best ? best.skills : {};
            for (const [skillName, minLevel] of Object.entries(recipe.requiresSkill)) {
                if ((skills[skillName] || 0) < minLevel) {
                    return false;
                }
            }
        }

        return true;
    }

    consumeInputs(workshop, recipe) {
        const inputs = Array.isArray(recipe.input) ? recipe.input : [recipe.input];
        
        inputs.forEach(input => {
            const current = workshop.storage.get(input.type) || 0;
            workshop.storage.set(input.type, current - input.amount);
            if (workshop.storage.get(input.type) <= 0) {
                workshop.storage.delete(input.type);
            }
        });
    }

    completeTask(workshop, recipe) {
        // Produce outputs
        const outputs = Array.isArray(recipe.output) ? recipe.output : [recipe.output];
        
        if (!this.craftedStats) {
            this.craftedStats = { totalItemsCrafted: 0, totalBatchesCompleted: 0, byItem: {}, bySettlement: {} };
        }
        this.craftedStats.totalBatchesCompleted = (this.craftedStats.totalBatchesCompleted || 0) + 1;

        outputs.forEach(output => {
            const current = workshop.storage.get(output.type) || 0;
            workshop.storage.set(output.type, current + output.amount);
            this.craftedStats.totalItemsCrafted = (this.craftedStats.totalItemsCrafted || 0) + output.amount;
            this.craftedStats.byItem[output.type] = (this.craftedStats.byItem[output.type] || 0) + output.amount;
            if (workshop.settlementId != null) {
                const sid = String(workshop.settlementId);
                this.craftedStats.bySettlement[sid] = (this.craftedStats.bySettlement[sid] || 0) + output.amount;
            }
        });

        // Reset task
        workshop.activeTask = null;
        workshop.progress = 0;
        
        // Notify simulation
        if (this.simulation.eventBus) {
            this.simulation.eventBus.emit('crafting_complete', {
                workshopId: workshop.id,
                recipeId: recipe.id,
                outputs: outputs
            });
        }
    }

    getWorkshopSummary(settlementFilterId = null) {
        const filterSid = settlementFilterId != null ? Number(settlementFilterId) : null;
        let totalWorkshops = 0;
        let activeWorkshops = 0;
        let assignedWorkers = 0;
        let queuedTasks = 0;
        let storedItems = 0;
        const bySubtype = {};
        for (const w of this.workshops.values()) {
            if (!w) continue;
            if (filterSid != null && (w.settlementId ?? null) !== filterSid) continue;
            totalWorkshops++;
            if (w.activeTask) activeWorkshops++;
            assignedWorkers += Array.isArray(w.assignedWorkers) ? w.assignedWorkers.length : 0;
            queuedTasks += Array.isArray(w.queue) ? w.queue.length : 0;
            const stKey = w.subtype || 'workshop';
            bySubtype[stKey] = (bySubtype[stKey] || 0) + 1;
            if (w.storage) {
                for (const qty of w.storage.values()) storedItems += (qty || 0);
            }
        }
        const totalCrafted = filterSid != null
            ? (this.craftedStats?.bySettlement?.[String(filterSid)] || 0)
            : (this.craftedStats?.totalItemsCrafted || 0);
        return {
            totalWorkshops,
            activeWorkshops,
            assignedWorkers,
            queuedTasks,
            storedItems: Math.round(storedItems),
            totalCrafted: Math.round(totalCrafted),
            totalBatchesCompleted: this.craftedStats?.totalBatchesCompleted || 0,
            bySubtype,
            byItem: { ...(this.craftedStats?.byItem || {}) }
        };
    }

    /**
     * Transfer resources from world to workshop storage
     */
    depositToWorkshop(workshopId, resourceType, amount) {
        const workshop = this.workshops.get(workshopId);
        if (!workshop) return false;

        const current = workshop.storage.get(resourceType) || 0;
        if (current + amount > workshop.maxStorage) {
            return false;
        }

        workshop.storage.set(resourceType, current + amount);
        return true;
    }

    /**
     * Withdraw resources from workshop
     */
    withdrawFromWorkshop(workshopId, resourceType, amount) {
        const workshop = this.workshops.get(workshopId);
        if (!workshop) return null;

        const current = workshop.storage.get(resourceType) || 0;
        if (current < amount) {
            return null;
        }

        workshop.storage.set(resourceType, current - amount);
        if (workshop.storage.get(resourceType) <= 0) {
            workshop.storage.delete(resourceType);
        }

        return { type: resourceType, amount };
    }

    getWorkshopStats(workshopId) {
        const workshop = this.workshops.get(workshopId);
        if (!workshop) return null;

        return {
            id: workshop.id,
            name: workshop.name,
            type: workshop.subtype,
            workers: workshop.assignedWorkers.length,
            queueLength: workshop.queue.length,
            progress: workshop.activeTask ? workshop.progress : 0,
            activeRecipe: workshop.activeTask ? workshop.activeTask.recipeId : null,
            storage: Object.fromEntries(workshop.storage)
        };
    }
    
    serialize() {
        const workshopsData = [];
        this.workshops.forEach((workshop, id) => {
            workshopsData.push({
                id: workshop.id,
                subtype: workshop.subtype,
                name: workshop.name,
                x: workshop.x,
                y: workshop.y,
                queue: workshop.queue,
                activeTask: workshop.activeTask,
                progress: workshop.progress,
                storage: Array.from(workshop.storage.entries()),
                maxStorage: workshop.maxStorage,
                buildingId: workshop.buildingId ?? null,
                settlementId: workshop.settlementId ?? null,
                level: workshop.level ?? 1,
                assignedWorkers: workshop.assignedWorkers
            });
        });
        
        return {
            recipes: Array.from(this.recipes.entries()),
            workshops: workshopsData,
            craftedStats: {
                totalItemsCrafted: this.craftedStats?.totalItemsCrafted || 0,
                totalBatchesCompleted: this.craftedStats?.totalBatchesCompleted || 0,
                byItem: { ...(this.craftedStats?.byItem || {}) },
                bySettlement: { ...(this.craftedStats?.bySettlement || {}) }
            }
        };
    }
    
    static deserialize(data, simulation) {
        const craftingSystem = new CraftingSystem(simulation);
        craftingSystem.recipes = new Map(data.recipes);
        craftingSystem._rebuildRecipeCaches();
        craftingSystem.workshops = new Map();
        if (data.craftedStats) {
            craftingSystem.craftedStats = {
                totalItemsCrafted: data.craftedStats.totalItemsCrafted || 0,
                totalBatchesCompleted: data.craftedStats.totalBatchesCompleted || 0,
                byItem: { ...(data.craftedStats.byItem || {}) },
                bySettlement: { ...(data.craftedStats.bySettlement || {}) }
            };
        }
        
        data.workshops.forEach(workshopData => {
            const workshop = {
                id: workshopData.id,
                type: 'workshop',
                subtype: workshopData.subtype,
                name: workshopData.name,
                x: workshopData.x,
                y: workshopData.y,
                queue: workshopData.queue,
                activeTask: workshopData.activeTask,
                progress: workshopData.progress,
                storage: new Map(workshopData.storage),
                maxStorage: workshopData.maxStorage ?? 50,
                buildingId: workshopData.buildingId ?? null,
                settlementId: workshopData.settlementId ?? null,
                level: workshopData.level ?? 1,
                assignedWorkers: workshopData.assignedWorkers
            };
            craftingSystem.workshops.set(workshop.id, workshop);
            
            // Re-add to simulation entities
            if (simulation.entities) {
                simulation.entities.push({
                    id: workshop.id,
                    type: 'building',
                    subtype: workshop.subtype,
                    x: workshop.x,
                    y: workshop.y,
                    width: 2,
                    height: 2,
                    color: '#8B4513',
                    data: workshop
                });
            }
        });
        
        return craftingSystem;
    }
}

export { CraftingSystem };
