/**
 * Combat System
 * Handles health, damage, targeting, battles, and siege mechanics.
 * Decoupled from FactionSystem for better modularity.
 */

import { ENTITY_TYPES } from '../core/constants.js';
import { distance } from '../utils/math.js';
import { applyCombatKnockback, encodeStrikeDir, triggerAgentQuip } from '../core/combatQuips.js';

export class CombatSystem {
    constructor(worldState) {
        this.worldState = worldState;
        this.combatants = new Set(); // Entities currently in combat
        this.battleLog = [];
    }

    /**
     * Initialize combat capabilities for an entity
     */
    initCombatEntity(entity) {
        if (!entity.combat) {
            entity.combat = {
                health: entity.type === ENTITY_TYPES.AGENT ? 100 : 50,
                maxHealth: entity.type === ENTITY_TYPES.AGENT ? 100 : 50,
                damage: entity.type === ENTITY_TYPES.AGENT ? 15 : 6,
                range: 1.6, // Melee range
                attackCooldown: 0,
                attackSpeed: 36, // Responsive combat cadence
                targetId: null,
                isAttacking: false,
                attackFlashTicks: 0,
                recoilTicks: 0,
                strikeDir: 0
            };
        }
    }

    /**
     * Deal damage to a target entity
     */
    dealDamage(attacker, target, amount) {
        if (!target.combat) return false;

        const actualDamage = Math.max(2, Math.floor(amount * (1 - (target.defense || 0))));
        target.combat.health -= actualDamage;

        // Keep target.health and target.needs.health in sync for agents
        if (target.health !== undefined) {
            target.health = Math.max(0, target.combat.health);
            if (target.needs) target.needs.health = target.health;
        }

        const tick = this.worldState?.simulation?.clock?.tick ?? 0;
        target._lastCombatTick = tick;

        // Memory: a victim of agent-on-agent violence remembers their
        // attacker. This seeds the gossip pipeline with negative claims and
        // colors future social decisions via _feltAbout(). No-op for
        // non-agent targets (buildings/animals) or non-agent attackers.
        if (attacker && target !== attacker &&
            typeof target.remember === 'function' &&
            attacker.type === 'agent') {
            target.remember('ATTACKED_BY', tick, { subjectId: attacker.id, rep: -2 });
        }

        // Visual feedback hook (called by renderer)
        if (!target.visuals) target.visuals = { flashRed: 0 };
        target.visuals.flashRed = 6;
        target.combat.recoilTicks = 8;

        const effects = this.worldState?.simulation?.warfareSystem?.combatEffects;
        const isHeavyHit = actualDamage >= 16;
        if (attacker && attacker.combat) {
            attacker.combat.attackFlashTicks = 9;
            attacker.combat.isAttacking = true;
            attacker.combat.strikeDir = encodeStrikeDir((target.x ?? 0) - (attacker.x ?? 0), (target.y ?? 0) - (attacker.y ?? 0));
        }

        if (Array.isArray(effects) && effects.length < 96) {
            const ax = attacker?.x ?? target.x;
            const ay = attacker?.y ?? target.y;
            effects.push({
                x: target.x,
                y: target.y,
                fromX: ax,
                fromY: ay,
                toX: target.x,
                toY: target.y,
                type: isHeavyHit ? 'crit_slash' : 'blood_hit',
                duration: isHeavyHit ? 16 : 14
            });
            if (isHeavyHit && effects.length < 96) {
                effects.push({
                    x: target.x,
                    y: target.y,
                    fromX: ax,
                    fromY: ay,
                    toX: target.x,
                    toY: target.y,
                    type: 'blood_hit',
                    duration: 15
                });
            }
        }

        const fatal = target.combat.health <= 0;
        const knockDist = fatal ? 0.8 : (isHeavyHit ? 0.55 : 0);
        if (knockDist > 0 && attacker && target.type === 'agent') {
            const moved = applyCombatKnockback(this.worldState?.simulation, attacker, target, knockDist);
            if (moved > 0.14 && Array.isArray(effects) && effects.length < 96) {
                effects.push({
                    x: target.x,
                    y: target.y,
                    fromX: attacker.x,
                    fromY: attacker.y,
                    toX: target.x,
                    toY: target.y,
                    type: 'knockback_dust',
                    duration: 12
                });
            }
        }

        if (attacker && attacker.type === 'agent' && !fatal) {
            triggerAgentQuip(attacker, isHeavyHit ? 'crit' : 'charge', tick, actualDamage);
        }
        if (!fatal && target.type === 'agent' && target.combat.health < 35) {
            triggerAgentQuip(target, 'panic', tick, actualDamage);
        }

        this.worldState.events?.trigger?.('entity_damaged', {
            target: target,
            attacker: attacker,
            damage: actualDamage
        });

        if (fatal) {
            this.handleDeath(target, attacker);
            return true; // Target died
        }
        return false; // Target survived
    }

    /**
     * Handle entity death
     */
    handleDeath(entity, killer) {
        entity.dead = true;
        entity.alive = false; // Lethal: agent is no longer alive in simulation
        entity.state = 'dead';
        entity.deathCause = 'combat';

        const tick = this.worldState?.simulation?.clock?.tick ?? 0;
        const effects = this.worldState?.simulation?.warfareSystem?.combatEffects;
        if (Array.isArray(effects) && effects.length < 96) {
            effects.push({
                x: entity.x,
                y: entity.y,
                fromX: killer?.x ?? entity.x,
                fromY: killer?.y ?? entity.y,
                toX: entity.x,
                toY: entity.y,
                type: 'casualty_splatter',
                duration: 24
            });
        }
        if (typeof entity.addLifeEvent === 'function') {
            entity.addLifeEvent('DEATH', `Fell in combat against ${killer?.name || 'an enemy'}`, tick, '💀', true);
        }

        // Credit killer and assign heroic slayer epithet
        if (killer && (killer.type === 'agent' || killer.role || killer.alive !== undefined)) {
            killer.kills = (killer.kills || 0) + 1;
            killer.battlesFought = (killer.battlesFought || 0) + 1;
            entity.battlesFought = (entity.battlesFought || 0) + 1;
            triggerAgentQuip(killer, 'victory', tick, entity.id || 0);

            if (!killer.epithet) {
                if (killer.kills >= 4) {
                    killer.epithet = 'the Undefeated';
                } else if (killer.kills >= 2) {
                    killer.epithet = 'the Slayer';
                } else {
                    killer.epithet = 'the Blooded';
                }
            }
            const hadWeapon = !!killer.legendaryWeapon;
            if (killer.kills >= 3 && !killer.legendaryWeapon) {
                const relicNames = ['Oathkeeper', 'Dawnbreaker', 'Bloodthorn', 'Ashfang', 'Kingsbane', 'Ironcrown', 'Stormbrand', 'Grimfang'];
                killer.legendaryWeapon = relicNames[(Number(killer.id) || 0) % relicNames.length];
            }

            if (typeof killer.addLifeEvent === 'function') {
                killer.addLifeEvent('KILL', `Slew ${entity.name || 'a foe'} in combat`, tick, '⚔️', killer.kills <= 2);
                if (!hadWeapon && killer.legendaryWeapon) {
                    killer.addLifeEvent('RELIC', `Forged famed weapon ${killer.legendaryWeapon}`, tick, '🗡️', true);
                }
            }

            if (typeof killer.remember === 'function') {
                killer.remember('KILLED_ENEMY', tick, {
                    victimId: entity.id,
                    victimName: entity.name || 'Enemy'
                });
            }

            // Emit death to simulation eventBus
            const bus = this.worldState?.simulation?.eventBus;
            if (bus) {
                bus.emit('COMBAT_KILL', {
                    killerId: killer.id,
                    killerName: killer.name,
                    killerEpithet: killer.epithet,
                    killerWeapon: killer.legendaryWeapon || null,
                    victimId: entity.id,
                    victimName: entity.name,
                    x: entity.x,
                    y: entity.y
                });
            }
        }
        
        // Drop loot (simplified)
        if (entity.inventory && this.worldState?.simulation?.dropInventoryOnGround) {
            this.worldState.simulation.dropInventoryOnGround(entity);
        }

        this.worldState.events?.trigger?.('entity_death', {
            entity: entity,
            killer: killer,
            faction: entity.factionId
        });

        // Remove from combatants set
        this.combatants.delete(entity.id);
    }

    /**
     * Find nearest enemy for an entity based on faction relations
     */
    findNearestEnemy(entity) {
        if (!entity.factionId || !this.worldState?.factions || this.worldState.factions.size <= 1) return null;

        const myFaction = this.worldState.factions.get(entity.factionId);
        if (!myFaction) return null;

        let nearest = null;
        let minDist = Infinity;
        const searchRadius = 20; // Aggro radius
        const candidates = typeof this.worldState.getNearbyAgents === 'function'
            ? this.worldState.getNearbyAgents(entity.x, entity.y, searchRadius)
            : this.worldState.agents;

        // Check nearby agents
        for (let i = 0; i < candidates.length; i++) {
            const agent = candidates[i];
            if (!agent || agent.dead || !agent.alive || agent.id === entity.id) continue;
            if (!agent.factionId) continue;

            const relation = myFaction.getRelation(agent.factionId);
            if (relation <= 0) { // Hostile or neutral-aggressive
                const d = distance(entity.x, entity.y, agent.x, agent.y);
                if (d < searchRadius && (d < minDist || (d === minDist && nearest && agent.id < nearest.id))) {
                    minDist = d;
                    nearest = agent;
                }
            }
        }

        // Check animals (if implemented)
        // Check buildings (for siege)

        return nearest;
    }

    /**
     * Update combat state for all entities
     */
    update() {
        const agents = this.worldState.agents || [];
        
        for (const agent of agents) {
            if (!agent.alive) continue;
            
            // Ensure combat stats exist
            if (!agent.combat) this.initCombatEntity(agent);

            const combat = agent.combat;

            // Reduce cooldowns
            if (combat.attackCooldown > 0) combat.attackCooldown--;
            if (combat.recoilTicks > 0) combat.recoilTicks--;
            if (combat.attackFlashTicks > 0) {
                combat.attackFlashTicks--;
                if (combat.attackFlashTicks === 0) combat.isAttacking = false;
            }

            // If has target, validate it
            if (combat.targetId) {
                const target = this.worldState.getEntityById(combat.targetId);
                if (!target || target.dead) {
                    combat.targetId = null;
                    combat.isAttacking = false;
                } else {
                    const dist = distance(agent.x, agent.y, target.x, target.y);
                    
                    // In range? Attack
                    if (dist <= combat.range) {
                        if (combat.attackCooldown <= 0) {
                            this.dealDamage(agent, target, combat.damage);
                            combat.attackCooldown = combat.attackSpeed;
                            combat.isAttacking = true;
                            combat.attackFlashTicks = 12; // cleared after ~12 sim ticks (was wall-clock setTimeout)
                        }
                    } else {
                        // Move towards target
                        agent.state = 'combat_move';
                        agent.targetX = target.x;
                        agent.targetY = target.y;
                        combat.isAttacking = false;
                    }
                }
            } else {
                // No target: Look for enemies if idle or wandering
                if (agent.state === 'idle' || agent.state === 'wandering') {
                    const enemy = this.findNearestEnemy(agent);
                    if (enemy) {
                        combat.targetId = enemy.id;
                        this.combatants.add(agent.id);
                        this.worldState.events.trigger('combat_started', {
                            attacker: agent,
                            defender: enemy
                        });
                    }
                }
            }
        }

        // Cleanup dead combatants
        for (const id of this.combatants) {
            const entity = this.worldState.getEntityById(id);
            if (!entity || entity.dead) {
                this.combatants.delete(id);
            }
        }
    }

    /**
     * Force two entities to fight (God Tool / Events)
     */
    forceAttack(attacker, target) {
        if (!attacker.combat) this.initCombatEntity(attacker);
        attacker.combat.targetId = target.id;
        this.combatants.add(attacker.id);
    }

    /**
     * Siege Logic: Attack a building
     */
    siegeBuilding(agent, building) {
        if (!building.combat) {
            building.combat = {
                health: building.maxHealth || 500,
                maxHealth: building.maxHealth || 500,
                damage: 0, // Buildings don't attack back usually
                armor: 5
            };
        }

        const dist = distance(agent.x, agent.y, building.x, building.y);
        if (dist <= 2.0) { // Melee range for buildings
            if (agent.combat.attackCooldown <= 0) {
                const dmg = agent.combat.damage * 0.5; // Reduced damage vs buildings
                building.combat.health -= dmg;
                agent.combat.attackCooldown = agent.combat.attackSpeed;
                
                this.worldState.events.trigger('building_damaged', {
                    building: building,
                    attacker: agent,
                    damage: dmg
                });

                if (building.combat.health <= 0) {
                    this.worldState.events.trigger('building_destroyed', {
                        building: building,
                        destroyer: agent
                    });
                    building.destroyed = true;
                }
            }
            return true; // Engaged
        }
        return false; // Out of range
    }
}
