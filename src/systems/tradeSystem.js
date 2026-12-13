/**
 * Trade System (Phase 1 Completion)
 * Handles automated trade caravans between settlements to balance resources.
 */

import { EventBus } from '../core/eventBus.js';
import { RNG } from '../core/rng.js';

export class TradeSystem {
    constructor(simulation) {
        this.sim = simulation;
        this.caravans = []; // Active trade caravans
        this.tradeRoutes = []; // Established routes
        this.eventBus = simulation?.eventBus || EventBus.getInstance();
        
        // Configuration
        this.CARAVAN_SIZE = 3; // Agents per caravan
        this.TRADE_CHECK_INTERVAL = 300; // Ticks between market analysis & caravan dispatch
        this.MIN_SURPLUS = 12; // Minimum surplus to trigger trade (finished
        // craft goods accumulate slowly — one caravan load is 20 units, so a
        // threshold of 50 meant routes/caravans essentially never spawned)
        this.MIN_DEFICIT = 10; // Minimum deficit to request trade
        
        this.lastCheckTick = 0;
        this.stats = {
            totalTrades: 0,
            totalCargoMoved: 0,
            fairExchanges: 0,
            goodsTraded: {}
        };
        this.settlementLedger = new Map();
    }

    _recordLedgerTrade(fromId, toId, resource, amount, route = null) {
        if (!amount || amount <= 0) return;
        this.stats.totalTrades = (this.stats.totalTrades || 0) + 1;
        this.stats.totalCargoMoved = (this.stats.totalCargoMoved || 0) + amount;
        if (resource) {
            if (!this.stats.goodsTraded) this.stats.goodsTraded = {};
            this.stats.goodsTraded[resource] = (this.stats.goodsTraded[resource] || 0) + amount;
        }
        if (route) {
            route.tripsCompleted = (route.tripsCompleted || 0) + 1;
            route.cargoMoved = (route.cargoMoved || 0) + amount;
            if (resource) route.lastResource = resource;
            route.lastTradeTick = this.sim?.clock?.tick ?? 0;
        }
        if (fromId != null) {
            const cur = this.settlementLedger.get(fromId) || { exports: 0, imports: 0, tradeTrips: 0 };
            cur.exports += amount;
            cur.tradeTrips += 1;
            this.settlementLedger.set(fromId, cur);
        }
        if (toId != null) {
            const cur = this.settlementLedger.get(toId) || { exports: 0, imports: 0, tradeTrips: 0 };
            cur.imports += amount;
            cur.tradeTrips += 1;
            this.settlementLedger.set(toId, cur);
        }
    }

    getAgent(agentId) {
        // Perf: O(1) id lookup via the simulation's shared index.
        if (typeof this.sim._agentById === 'function') {
            return this.sim._agentById(agentId);
        }
        if (this.sim.agents) {
            return this.sim.agents.find(a => a.id === agentId);
        }
        if (this.sim.entities?.agents?.get) {
            return this.sim.entities.agents.get(agentId);
        }
        return null;
    }

    update() {
        const currentTick = this.sim.clock.tick;

        if (currentTick % 10 === 0) {
            this.updateCaravans();
        }

        if (currentTick - this.lastCheckTick >= this.TRADE_CHECK_INTERVAL) {
            this.lastCheckTick = currentTick;
            this.analyzeMarket();
        }
    }

    /**
     * Analyze settlement stockpiles to find trade opportunities
     */
    analyzeMarket() {
        const settlements = Array.from(this.sim.settlementSystem.settlements.values());
        if (settlements.length < 2) return;

        // Calculate surplus/deficit for each settlement
        settlements.forEach(settlement => {
            settlement.tradeProfile = {
                surplus: [],
                deficit: []
            };

            const stockpile = settlement.stockpile || {};
            // Check key resources. Finished craft goods (bread, planks) are
            // tradable too: workshops produce them and craftsmen deposit
            // surplus into the town stockpile, so caravans can export them
            // to settlements that lack production but have food demand.
            ['food', 'wood', 'stone', 'ore', 'bread', 'plank'].forEach(res => {
                const amount = stockpile[res] || 0;
                const consumption = this.sim.settlementSystem.getConsumptionRate(settlement.id, res);
                
                // Raw staples and finished craft goods are SEPARATE commodity
                // lines: bread must never count against the food surplus, or
                // every town reports a food deficit and no pair ever matches
                // (routes/caravans could never spawn). Finished goods have no
                // raw stock by default, so they only appear as deficits until
                // craftsmen distribute them — exactly the demand signal the
                // export loop needs.
                if (res === 'bread' || res === 'plank') {
                    if (amount >= this.MIN_SURPLUS) {
                        settlement.tradeProfile.surplus.push({ resource: res, amount });
                    } else {
                        settlement.tradeProfile.deficit.push({ resource: res, needed: this.MIN_SURPLUS - amount + 6 });
                    }
                    return;
                }

                if (amount > this.MIN_SURPLUS && (!consumption || amount > consumption * 5)) {
                    settlement.tradeProfile.surplus.push({ resource: res, amount });
                } else if (amount < this.MIN_DEFICIT) {
                    settlement.tradeProfile.deficit.push({ resource: res, needed: this.MIN_DEFICIT - amount });
                }
            });
        });

        // Establish routes between complementary settlements
        this.establishRoutes(settlements);
        // Ensure active land routes without an active caravan dispatch one when surplus exists
        this.dispatchIdleCaravans();
    }

    dispatchIdleCaravans() {
        const settlements = this.sim?.settlementSystem?.settlements;
        if (!settlements) return;
        const diplomacy = this.sim?.diplomacySystem;
        for (let i = 0; i < this.tradeRoutes.length; i++) {
            const route = this.tradeRoutes[i];
            if (!route || !route.active) continue;
            const s1 = settlements.get(route.from);
            const s2 = settlements.get(route.to);
            if (!s1 || !s2 || s1.ruined || s2.ruined) continue;

            if (diplomacy) {
                try {
                    const rel = diplomacy.getRelation(s1.id, s2.id);
                    if (!rel || rel.status === 'war' || rel.score < 40) continue;
                } catch { continue; }
            }

            if (route.transportMode === 'barge' && this.sim?.navalSystem) {
                if (!this.sim.navalSystem.routeUsesWater(s1, s2)) {
                    route.transportMode = 'land';
                }
            }

            if (route.transportMode === 'barge') continue;
            const hasCaravan = this.caravans.some(c => c.routeId === route.id);
            if (!hasCaravan) {
                this.spawnCaravan(route);
            }
        }
    }

    establishRoutes(settlements) {
        for (let i = 0; i < settlements.length; i++) {
            for (let j = i + 1; j < settlements.length; j++) {
                const s1 = settlements[i];
                const s2 = settlements[j];

                // Diplomatic gate: trade only flows in friendly relations.
                // At-war pairs never route; hostile (low-score) pairs are blocked too.
                const diplomacy = this.sim.diplomacySystem;
                if (diplomacy) {
                    try {
                        const rel = diplomacy.getRelation(s1.id, s2.id);
                        if (!rel || rel.status === 'war') continue;
                        if (rel.score < 40) continue; // not friendly enough for commerce
                    } catch { continue; }
                }

                // Check if s1 has what s2 needs and vice versa
                const s1HasForS2 = s1.tradeProfile.surplus.find(item => 
                    s2.tradeProfile.deficit.some(d => d.resource === item.resource)
                );
                const s2HasForS1 = s2.tradeProfile.surplus.find(item => 
                    s1.tradeProfile.deficit.some(d => d.resource === item.resource)
                );

                if ((s1HasForS2 || s2HasForS1) && !this.routeExists(s1.id, s2.id)) {
                    this.createTradeRoute(s1, s2);
                }
            }
        }
    }

    routeExists(id1, id2) {
        return this.tradeRoutes.some(r => 
            (r.from === id1 && r.to === id2) || (r.from === id2 && r.to === id1)
        );
    }

    onFestivalHosted(hostSettlement, tick = 0) {
        if (!hostSettlement || hostSettlement.ruined || !hostSettlement.center || !this.sim?.settlementSystem?.settlements) {
            return 0;
        }
        const diplomacy = this.sim.diplomacySystem;
        const partners = Array.from(this.sim.settlementSystem.settlements.values())
            .filter((other) => {
                if (!other || other.id === hostSettlement.id || other.ruined || !other.center) return false;
                const dist = Math.hypot(other.center.x - hostSettlement.center.x, other.center.y - hostSettlement.center.y);
                if (dist > 95) return false;
                if (diplomacy) {
                    const rel = diplomacy.getRelation?.(hostSettlement.id, other.id);
                    if (!rel || (rel.status !== 'peace' && rel.status !== 'alliance')) return false;
                }
                return true;
            })
            .sort((a, b) => {
                const da = Math.hypot(a.center.x - hostSettlement.center.x, a.center.y - hostSettlement.center.y);
                const db = Math.hypot(b.center.x - hostSettlement.center.x, b.center.y - hostSettlement.center.y);
                return da - db || a.id - b.id;
            })
            .slice(0, 2);

        if (partners.length === 0) return 0;

        if (!hostSettlement.stats) {
            hostSettlement.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: hostSettlement.population || 0 };
        }
        hostSettlement.stats.tradeFairsHosted = (hostSettlement.stats.tradeFairsHosted || 0) + 1;

        let exchanges = 0;
        const commodities = ['food', 'wood', 'ore', 'bread', 'plank'];
        for (const partner of partners) {
            let tradedItem = null;
            let tradedAmount = 0;
            if (hostSettlement.stockpile && partner.stockpile) {
                for (const key of commodities) {
                    const hAmt = hostSettlement.stockpile[key] || 0;
                    const pAmt = partner.stockpile[key] || 0;
                    if (hAmt >= 18 && pAmt < 14) {
                        const qty = Math.min(3, hAmt - 14);
                        hostSettlement.stockpile[key] -= qty;
                        partner.stockpile[key] = pAmt + qty;
                        tradedItem = key;
                        tradedAmount = qty;
                        this._recordLedgerTrade(hostSettlement.id, partner.id, key, qty);
                        break;
                    }
                    if (pAmt >= 18 && hAmt < 14) {
                        const qty = Math.min(3, pAmt - 14);
                        partner.stockpile[key] -= qty;
                        hostSettlement.stockpile[key] = hAmt + qty;
                        tradedItem = key;
                        tradedAmount = qty;
                        this._recordLedgerTrade(partner.id, hostSettlement.id, key, qty);
                        break;
                    }
                }
            }
            if (tradedAmount > 0) {
                this.stats.fairExchanges = (this.stats.fairExchanges || 0) + 1;
            }
            if (diplomacy) {
                const rel = diplomacy.getRelation?.(hostSettlement.id, partner.id);
                if (rel) rel.score = Math.min(100, (rel.score || 50) + 1);
            }
            exchanges++;
            this.eventBus?.emit?.('FESTIVAL_TRADE_FAIR', {
                hostId: hostSettlement.id,
                hostName: hostSettlement.name,
                partnerId: partner.id,
                partnerName: partner.name,
                commodity: tradedItem,
                amount: tradedAmount,
                tick
            });
        }
        return exchanges;
    }

    createTradeRoute(s1, s2) {
        const isWaterRoute = Boolean(this.sim?.navalSystem?.routeUsesWater(s1, s2));
        const route = {
            id: `route_${s1.id}_${s2.id}`,
            from: s1.id,
            to: s2.id,
            distance: this.calculateDistance(s1, s2),
            transportMode: isWaterRoute ? 'barge' : 'land',
            active: true,
            tripsCompleted: 0,
            cargoMoved: 0,
            lastResource: null,
            lastTradeTick: this.sim?.clock?.tick ?? 0
        };
        this.tradeRoutes.push(route);
        
        this.eventBus.emit('trade:route_established', { 
            from: s1.name, 
            to: s2.name, 
            distance: route.distance,
            transportMode: route.transportMode
        });

        // Spawn initial caravan if resources allow
        this.spawnCaravan(route);
    }

    spawnCaravan(route) {
        const fromSettlement = this.sim.settlementSystem.settlements.get(route.from);
        if (!fromSettlement) return;

        // Verify a genuinely tradeable surplus exists (raw resources must
        // keep the town's own reserves intact; finished goods can export fully).
        const candidates = (fromSettlement.tradeProfile?.surplus || [])
            .filter(item => this.tradeableAmount(fromSettlement, item.resource) > 0);
        const itemToTrade = candidates[0];
        if (!itemToTrade) {
            return; // Not enough to trade yet
        }

        // Spawn agents as merchants/guards
        const caravanAgents = [];
        for (let i = 0; i < this.CARAVAN_SIZE; i++) {
            const agent = this.sim.spawnAgent(
                fromSettlement.center.x + (this.sim._rng().next() - 0.5) * 10,
                fromSettlement.center.y + (this.sim._rng().next() - 0.5) * 10,
                fromSettlement.factionId
            );
            if (agent) {
                agent.role = 'merchant';
                agent.cargo = { resource: itemToTrade.resource, amount: 0 };
                agent.targetRoute = route.id;
                caravanAgents.push(agent.id);
            }
        }

        if (caravanAgents.length > 0) {
            this.caravans.push({
                id: `caravan_${this.caravanSeq = (this.caravanSeq || 0) + 1}`,
                routeId: route.id,
                isBarge: route.transportMode === 'barge',
                agents: caravanAgents,
                progress: 0,
                tradeTicksLeft: 0,
                state: 'traveling_to_market' // traveling_to_market, trading, returning
            });
            
            this.eventBus.emit('trade:caravan_spawned', { route: route.id, size: caravanAgents.length, transportMode: route.transportMode || 'land' });
        }
    }

    updateCaravans() {
        for (let i = this.caravans.length - 1; i >= 0; i--) {
            const caravan = this.caravans[i];
            const route = this.tradeRoutes.find(r => r.id === caravan.routeId);
            
            if (!route) {
                this.dissolveCaravan(caravan);
                continue;
            }

            const fromSettlement = this.sim.settlementSystem.settlements.get(route.from);
            const toSettlement = this.sim.settlementSystem.settlements.get(route.to);

            if (!fromSettlement || !toSettlement) {
                this.dissolveCaravan(caravan);
                continue;
            }

            // Move caravan logic (stepped every 10 ticks)
            const speed = 1.6;
            const dx = toSettlement.center.x - fromSettlement.center.x;
            const dy = toSettlement.center.y - fromSettlement.center.y;
            const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
            
            // Update progress (0 to 1)
            if (caravan.state === 'traveling_to_market') {
                caravan.progress += speed / dist;
                if (caravan.progress >= 1) {
                    caravan.progress = 1;
                    this.executeTrade(caravan, fromSettlement, toSettlement);
                }
            } else if (caravan.state === 'trading') {
                caravan.tradeTicksLeft -= 10;
                if (caravan.tradeTicksLeft <= 0) {
                    caravan.state = 'returning';
                    caravan.progress = 1;
                    const trader = this.getAgent(caravan.agents[0]);
                    if (trader && trader.cargo && trader.cargo.amount > 0) {
                        const cargoResource = trader.cargo.resource;
                        const guildMult = this.sim?.espionageSystem?.getTradeYieldMultiplier?.(fromSettlement.id) || 1.0;
                        const wonderMult = this.sim?.civilizationAgeSystem?.getWonderBuffs?.(fromSettlement.id)?.tradeMultiplier || 1.0;
                        const bankPower = this.sim?.getSettlementBuildingBonus?.(fromSettlement.id, 'bank')?.power || 0;
                        const marketPower = this.sim?.getSettlementBuildingBonus?.(fromSettlement.id, 'market')?.power || 0;
                        const civicTradeMult = 1 + Math.min(0.85, bankPower * 0.25 + Math.max(0, marketPower - 1) * 0.15);
                        const cargoAmount = Math.max(
                            trader.cargo.amount,
                            Math.round(trader.cargo.amount * Math.max(guildMult, wonderMult) * civicTradeMult)
                        );
                        toSettlement.stockpile[cargoResource] = (toSettlement.stockpile[cargoResource] || 0) + cargoAmount;
                        trader.cargo.amount = 0;
                        this._recordLedgerTrade(fromSettlement.id, toSettlement.id, cargoResource, cargoAmount, route);
                        this.eventBus.emit('trade:completed', {
                            from: fromSettlement.name,
                            to: toSettlement.name,
                            resource: cargoResource,
                            amount: cargoAmount
                        });
                    }
                }
            } else if (caravan.state === 'returning') {
                caravan.progress -= speed / dist;
                if (caravan.progress <= 0) {
                    caravan.progress = 0;
                    this.completeTrade(caravan, fromSettlement, toSettlement);
                    this.caravans.splice(i, 1); // Remove completed caravan
                    continue;
                }
            }

            // Update agent positions visually (keep spatial index consistent)
            caravan.agents.forEach(agentId => {
                const agent = this.getAgent(agentId);
                if (agent) {
                    const curX = fromSettlement.center.x + (dx * caravan.progress);
                    const curY = fromSettlement.center.y + (dy * caravan.progress);
                    const oldTx = Math.floor(agent.x), oldTy = Math.floor(agent.y);
                    const newTx = Math.floor(curX), newTy = Math.floor(curY);
                    if (oldTx !== newTx || oldTy !== newTy) {
                        this.sim.world.removeFromSpatialIndex(oldTx, oldTy, agent);
                        this.sim.world.addToSpatialIndex(newTx, newTy, agent);
                    }
                    agent.x = curX;
                    agent.y = curY;
                    agent.state = 'trading'; // Override state temporarily
                }
            });
        }
    }

    // Largest surplus the origin can actually part with. Raw resources must
    // leave a settlement's own reserves intact (deficit threshold), but
    // finished craft goods (bread/plank) are pure production surplus, so they
    // may export down to zero.
    tradeableAmount(settlement, resource) {
        const held = settlement.stockpile?.[resource] || 0;
        if (resource === 'bread' || resource === 'plank') return held;
        return Math.max(0, held - this.MIN_DEFICIT);
    }

    executeTrade(caravan, from, to) {
        caravan.state = 'trading';

        // Identify goods: prefer what the destination actually needs
        // (matching deficit), fall back to any real surplus. Deterministic.
        const agent = this.getAgent(caravan.agents[0]);
        if (agent && (!agent.cargo || !agent.cargo.amount)) {
            const deficits = new Set((to.tradeProfile?.deficit || []).map(d => d.resource));
            const candidates = (from.tradeProfile?.surplus || [])
                .filter(item => this.tradeableAmount(from, item.resource) > 0);
            const item =
                candidates.find(c => deficits.has(c.resource)) ||
                candidates[0];
            if (item) {
                const amount = Math.min(20, Math.floor(this.tradeableAmount(from, item.resource)));
                if (amount > 0) {
                    from.stockpile[item.resource] -= amount;
                    agent.cargo = { resource: item.resource, amount };
                }
            }
        }

        // Trade pause modeled in sim ticks (deterministic; survives save/load)
        caravan.tradeTicksLeft = 60;
    }

    completeTrade(caravan, from, to) {
        // Caravan returns, agents revert to normal settlers
        caravan.agents.forEach(agentId => {
            const agent = this.getAgent(agentId);
            if (agent) {
                agent.state = 'idle';
                agent.role = 'settler'; // Revert role
                agent.targetRoute = null;
                agent.cargo = null;
            }
        });
        
        this.eventBus.emit('trade:caravan_returned', { route: caravan.routeId });
    }

    dissolveCaravan(caravan) {
        caravan.agents.forEach(agentId => {
            const agent = this.getAgent(agentId);
            if (agent) {
                agent.state = 'idle';
                agent.role = 'settler';
                agent.targetRoute = null;
                agent.cargo = null;
            }
        });
    }

    calculateDistance(s1, s2) {
        const dx = s1.center.x - s2.center.x;
        const dy = s1.center.y - s2.center.y;
        return Math.sqrt(dx*dx + dy*dy);
    }

    serialize() {
        return {
            caravans: this.caravans,
            tradeRoutes: this.tradeRoutes,
            caravanSeq: this.caravanSeq || 0,
            // Determinism: the 2000-tick scheduler phase must survive save/load.
            // Reset to 0 made a resumed world fire analyzeMarket() on a tick an
            // uninterrupted run skips — extra RNG draws -> divergence.
            lastCheckTick: this.lastCheckTick,
            stats: {
                totalTrades: this.stats?.totalTrades || 0,
                totalCargoMoved: this.stats?.totalCargoMoved || 0,
                fairExchanges: this.stats?.fairExchanges || 0,
                goodsTraded: { ...(this.stats?.goodsTraded || {}) }
            },
            settlementLedger: Array.from(this.settlementLedger.entries())
        };
    }

    deserialize(data) {
        if (data.caravans) this.caravans = data.caravans;
        if (data.tradeRoutes) this.tradeRoutes = data.tradeRoutes;
        if (Number.isFinite(data.caravanSeq)) this.caravanSeq = data.caravanSeq;
        if (Number.isFinite(data.lastCheckTick)) this.lastCheckTick = data.lastCheckTick;
        if (data.stats) {
            this.stats = {
                totalTrades: data.stats.totalTrades || 0,
                totalCargoMoved: data.stats.totalCargoMoved || 0,
                fairExchanges: data.stats.fairExchanges || 0,
                goodsTraded: { ...(data.stats.goodsTraded || {}) }
            };
        }
        if (Array.isArray(data.settlementLedger)) {
            this.settlementLedger = new Map(data.settlementLedger.map(([k, v]) => [k, { ...v }]));
        }
    }

    static deserialize(data, sim) {
        const sys = new TradeSystem(sim);
        sys.deserialize(data);
        return sys;
    }
}
