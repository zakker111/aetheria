// Settlement System - Emergent Society, Towns & Civilizations
// Fulfills Phase 2 & Phase 5 City Building & Society Pillars

export class SettlementSystem {
  constructor(sim = null) {
    this.sim = sim;
    // All settlements: settlementId -> settlement data
    this.settlements = new Map();
    
    // Agent to settlement mapping: agentId -> settlementId
    this.agentSettlementMap = new Map();
    
    // Home locations: agentId -> home position
    this.homes = new Map();
    
    // Territory claims: settlementId -> Set of tile coordinates
    this.territories = new Map();
    
    // Settlement naming
    this.settlementNames = [
      'Oakwood', 'Riverside', 'Stonehold', 'Greenfield', 'Hillcrest',
      'Brookhaven', 'Timberland', 'Meadowbrook', 'Fairview', 'Clearwater',
      'Shadowfen', 'Brightdale', 'Ironforge', 'Windmere', 'Thornbury',
      'Sunreach', 'Highpeak', 'Goldshore', 'Eldergrove', 'Stormwatch',
      'Amberfall', 'Cragspire', 'Silverwood', 'Dawnford', 'Frostvale',
      'Ashwick', 'Redcliff', 'Moorgate', 'Starhaven', 'Westmarch',
      'Oakhaven', 'Kingsford'
    ];

    this.settlementBanners = [
      { color: "#38bdf8", symbol: "🌊" },
      { color: "#f59e0b", symbol: "☀️" },
      { color: "#22c55e", symbol: "🌲" },
      { color: "#a855f7", symbol: "🦅" },
      { color: "#ef4444", symbol: "🔥" },
      { color: "#ec4899", symbol: "🌸" }
    ];
    
    this.nextSettlementId = 1;
  }

  // Get settlement tier based on population & urban footprint
  getTierInfo(pop, buildingsCount = 0) {
    if (pop >= 52 || (pop >= 36 && buildingsCount >= 26)) {
      return { tier: "Grand Metropolis", icon: "🏙️", radius: 36, bonus: "Grand Metropolis" };
    }
    if (pop >= 36 || (pop >= 25 && buildingsCount >= 18)) {
      return { tier: "Metropolis", icon: "🌆", radius: 30, bonus: "Metropolis" };
    }
    if (pop >= 22 || (pop >= 16 && buildingsCount >= 13)) {
      return { tier: "City", icon: "🏰", radius: 25, bonus: "High Bastion" };
    }
    if (pop >= 13) return { tier: "Town", icon: "🏛️", radius: 20, bonus: "Civic Order" };
    if (pop >= 7)  return { tier: "Village", icon: "🏡", radius: 16, bonus: "Craft Guilds" };
    if (pop >= 4)  return { tier: "Hamlet", icon: "🛖", radius: 12, bonus: "Cooperative" };
    return { tier: "Camp", icon: "🏕️", radius: 9, bonus: "Pioneers" };
  }

  // Explicitly found a settlement at a given coordinate with founding agents
  foundSettlement(x, y, foundingAgents = [], nameOverride = null) {
    const world = this.sim?.world;
    if (!nameOverride && world && typeof world.isBuildableLand === 'function') {
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      if (!world.isBuildableLand(tx, ty)) {
        const dry = typeof world.findNearestDryLand === 'function'
          ? world.findNearestDryLand(tx, ty, 20, { minDryNeighbors: 3 }) || world.findNearestDryLand(tx, ty, 24)
          : null;
        if (!dry) return null;
        x = dry.x;
        y = dry.y;
      }
    }
    const id = this.nextSettlementId++;
    const name = nameOverride || this.generateSetName(foundingAgents);
    const banner = this.settlementBanners[(id - 1) % this.settlementBanners.length];
    
    const pop = Math.max(1, foundingAgents.length);
    const tierInfo = this.getTierInfo(pop);

    const foundedTick = this.sim?.clock?.tick ?? 0;
    const foundedAge = this.sim?.civilizationAgeSystem?.getSettlementAge?.(id);
    const settlement = {
      id,
      name,
      center: { x, y },
      tier: tierInfo.tier,
      tierIcon: tierInfo.icon,
      previousTier: tierInfo.tier,
      bannerColor: banner.color,
      bannerSymbol: banner.symbol,
      population: pop,
      peakPopulation: pop,
      lastPopulationMilestone: pop >= 15 ? 15 : 0,
      lastCityEventTick: -999,
      agentIds: new Set(foundingAgents.map(a => a.id)),
      foundedAt: this.sim?.clock?.tick ?? Date.now(),
      abandonedTicks: 0,
      ruined: false,
      ruinsTicks: 0,
      collapseReason: null,
      growthTrend: 'stable',
      previousPopulation: pop,
      stats: {
        births: 0,
        deaths: 0,
        buildingsBuilt: 0,
        warsFought: 0,
        battlesWon: 0,
        peakPopulation: pop
      },
      buildings: [],
      resources: {
        food: 30,
        wood: 25,
        ore: 15,
        water: 25
      },
      stockpile: {
        food: 30,
        wood: 25,
        stone: 15,
        ore: 15,
        water: 25
      },
      leadership: null,
      leadershipTitle: "Elder",
      history: [{
        id: 1,
        tick: foundedTick,
        date: this.sim?.chronicleSystem?.formatDate?.(foundedTick) || `Y${Math.floor(foundedTick / 400) + 1}`,
        category: 'civic',
        icon: '🏕️',
        title: `${name} Founded`,
        detail: `${name} was established at (${Math.round(x)}, ${Math.round(y)}) by ${pop} founders.`,
        eraId: foundedAge?.ageId || 1,
        eraName: foundedAge?.ageName || 'Stone Age',
        x: Math.round(x),
        y: Math.round(y),
      }],
      _nextHistoryId: 2,
      culture: {
        ethos: "Founders",
        symbol: banner.symbol,
        bannerColor: banner.color,
        values: {
          industriousness: 0.7,
          belligerence: 0.3,
          spirituality: 0.5,
          cooperation: 0.8,
          traditionalism: 0.6
        },
        traditions: ["communal_hearth"],
        beliefs: []
      }
    };

    // Assign leadership from founding members
    if (foundingAgents.length > 0) {
      const sorted = [...foundingAgents].sort((a, b) => (b.age || 20) - (a.age || 20));
      settlement.leadership = sorted[0].name;
      settlement.leadershipTitle = pop >= 15 ? "Mayor" : pop >= 8 ? "Chieftain" : "Elder";
      for (const agent of foundingAgents) {
        this.agentSettlementMap.set(agent.id, id);
        agent.settlementId = id;
        agent.pioneer = false;
      }
    }

    this.settlements.set(id, settlement);
    this.claimTerritory(id, x, y, tierInfo.radius);
    settlement.territory = this.territories.get(id);
    return settlement;
  }

  recordSettlementHistory(settlementId, entry = {}) {
    const s = this.settlements.get(settlementId);
    if (!s || !entry || !entry.title) return null;
    if (!Array.isArray(s.history)) s.history = [];
    const tick = entry.tick ?? (this.sim?.clock?.tick ?? 0);
    const last = s.history[s.history.length - 1];
    if (last && last.tick === tick && last.title === entry.title) {
      return last;
    }
    const ageObj = this.sim?.civilizationAgeSystem?.getSettlementAge?.(settlementId);
    const eraId = entry.eraId ?? ageObj?.ageId ?? 1;
    const eraName = entry.eraName ?? ageObj?.ageName ?? 'Stone Age';
    const nextId = s._nextHistoryId || (s.history.length + 1);
    s._nextHistoryId = nextId + 1;
    const record = {
      id: nextId,
      tick,
      date: entry.date || this.sim?.chronicleSystem?.formatDate?.(tick) || `Y${Math.floor(tick / 400) + 1}`,
      category: entry.category || 'civic',
      icon: entry.icon || '📜',
      title: entry.title,
      detail: entry.detail || '',
      eraId,
      eraName,
      ...(entry.x != null ? { x: Math.round(entry.x) } : {}),
      ...(entry.y != null ? { y: Math.round(entry.y) } : {}),
    };
    s.history.push(record);
    if (s.history.length > 90) {
      s.history = [s.history[0], ...s.history.slice(-89)];
    }
    return record;
  }
  
  _isSettleableAgent(agent) {
    return Boolean(
      agent &&
      agent.alive &&
      !agent.isExternalRaider &&
      !agent.militaryDuty &&
      agent.warbandId == null &&
      agent.role !== 'merchant' &&
      agent.targetRoute == null &&
      !agent.captive &&
      !agent.isRebel &&
      !agent.embarked
    );
  }

  // Check if unassigned agents form new clusters (optimized with spatial lookup)
  detectSettlements(agents, world) {
    const visited = new Set();
    const clusters = [];
    
    // Only unassigned wandering civilian settlers need to be checked for founding new clusters.
    // Settled agents, external raiders, merchants, and soldiers on duty never spawn settlements.
    for (let i = 0; i < agents.length; i++) {
      const agent = agents[i];
      if (!this._isSettleableAgent(agent) || visited.has(agent.id)) continue;
      if (agent.settlementId != null && this.settlements.has(agent.settlementId)) continue;
      
      const cluster = [agent];
      visited.add(agent.id);
      
      // Use spatial index for fast O(1) neighbor query instead of O(N^2) full roster scan
      const nearby = (world && typeof world.getNearbyAgents === 'function')
        ? world.getNearbyAgents(agent.x, agent.y, 18)
        : null;
      
      if (nearby) {
        for (let j = 0; j < nearby.length; j++) {
          const other = nearby[j];
          if (!this._isSettleableAgent(other) || visited.has(other.id)) continue;
          if (other.settlementId != null && this.settlements.has(other.settlementId)) continue;
          const dx = other.x - agent.x;
          const dy = other.y - agent.y;
          if (dx * dx + dy * dy < 324) { // 18^2 = 324
            cluster.push(other);
            visited.add(other.id);
          }
        }
      } else {
        // Fallback linear scan for headless runs without spatial grid
        for (let j = i + 1; j < agents.length; j++) {
          const other = agents[j];
          if (!this._isSettleableAgent(other) || visited.has(other.id)) continue;
          if (other.settlementId != null && this.settlements.has(other.settlementId)) continue;
          const dx = other.x - agent.x;
          const dy = other.y - agent.y;
          if (dx * dx + dy * dy < 324) {
            cluster.push(other);
            visited.add(other.id);
          }
        }
      }
      
      if (cluster.length >= 3) {
        clusters.push(cluster);
      }
    }
    
    return clusters;
  }
  
  // Update settlements without destroying established societies prematurely
  updateSettlements(clusters, agents) {
    // 1. Process clusters: associate with existing settlement or found new one
    for (const cluster of clusters) {
      let centerX = 0, centerY = 0;
      for (const a of cluster) {
        centerX += a.x;
        centerY += a.y;
      }
      centerX /= cluster.length;
      centerY /= cluster.length;
      
      // Look for existing settlement nearby
      let matchedSettlement = null;
      let minDistance = 24; // Generous settlement radius
      for (const s of this.settlements.values()) {
        const d = Math.hypot(s.center.x - centerX, s.center.y - centerY);
        if (d < minDistance) {
          minDistance = d;
          matchedSettlement = s;
        }
      }
      
      if (matchedSettlement) {
        // Update center slightly via inertia toward population center — only if destination stays on dry land
        const nextCx = matchedSettlement.center.x * 0.9 + centerX * 0.1;
        const nextCy = matchedSettlement.center.y * 0.9 + centerY * 0.1;
        const world = this.sim?.world;
        if (!world || typeof world.isBuildableLand !== 'function' || world.isBuildableLand(Math.floor(nextCx), Math.floor(nextCy))) {
          matchedSettlement.center.x = nextCx;
          matchedSettlement.center.y = nextCy;
        }
        for (const a of cluster) {
          // Home-stay rule: an agent who already belongs to some settlement
          // only re-joins THIS one if it's the nearest existing town to their
          // home center. Prevents builders/soldiers/farmers walking into a
          // neighboring town's cluster and being silently reassigned there.
          const currentSid = this.agentSettlementMap.get(a.id);
          if (currentSid != null && currentSid !== matchedSettlement.id) {
            const curS = this.settlements.get(currentSid);
            if (curS) {
              const dCur = Math.hypot(curS.center.x - centerX, curS.center.y - centerY);
              if (dCur < Math.hypot(matchedSettlement.center.x - centerX, matchedSettlement.center.y - centerY)) {
                continue; // stay loyal to nearer home
              }
            }
          }
          this.agentSettlementMap.set(a.id, matchedSettlement.id);
          a.settlementId = matchedSettlement.id;
          a.pioneer = false;
          matchedSettlement.agentIds.add(a.id);
        }
      } else {
        // New settlement cluster found far from existing towns: guarantee dry land (never inside a lake)
        const world = this.sim?.world;
        let spawnX = centerX;
        let spawnY = centerY;
        if (world && typeof world.isBuildableLand === 'function' && !world.isBuildableLand(Math.floor(spawnX), Math.floor(spawnY))) {
          const dry = typeof world.findNearestDryLand === 'function'
            ? world.findNearestDryLand(spawnX, spawnY, 12, { minDryNeighbors: 3 }) || world.findNearestDryLand(spawnX, spawnY, 16)
            : null;
          if (!dry) continue;
          spawnX = dry.x;
          spawnY = dry.y;
          // Re-check distance to existing settlements after snapping onto dry shoreline
          const tooClose = Array.from(this.settlements.values()).some(
            (s) => s && !s.ruined && s.center && Math.hypot(s.center.x - spawnX, s.center.y - spawnY) < 20
          );
          if (tooClose) continue;
        }
        const created = this.foundSettlement(spawnX, spawnY, cluster);
        if (created && this.sim?.diplomacySystem) {
          for (const other of this.settlements.values()) {
            if (other.id !== created.id && !other.ruined) {
              this.sim.diplomacySystem.initRelation(created.id, other.id);
            }
          }
        }
      }
    }
    
    // 2. Reconcile living populations for all persistent settlements
    const aliveAgentsMap = new Map();
    const unassignedAgents = [];
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a.alive) {
        aliveAgentsMap.set(a.id, a);
        if (!this.agentSettlementMap.has(a.id) && this._isSettleableAgent(a)) {
          unassignedAgents.push(a);
        }
      }
    }

    for (const [id, settlement] of this.settlements) {
      const activeIds = settlement.agentIds instanceof Set ? settlement.agentIds : new Set(settlement.agentIds || []);
      settlement.agentIds = activeIds;

      // Filter out dead members in-place
      for (const agentId of activeIds) {
        if (!aliveAgentsMap.has(agentId)) {
          activeIds.delete(agentId);
          this.agentSettlementMap.delete(agentId);
        }
      }

      // Also adopt any unassigned agents walking inside or near this settlement's territory
      const scx = settlement.center.x;
      const scy = settlement.center.y;
      for (let i = 0; i < unassignedAgents.length; i++) {
        const a = unassignedAgents[i];
        if (!this.agentSettlementMap.has(a.id)) {
          const dx = a.x - scx;
          const dy = a.y - scy;
          if (dx * dx + dy * dy <= 676) {
            this.agentSettlementMap.set(a.id, id);
            a.settlementId = id;
            a.pioneer = false;
            activeIds.add(a.id);
          }
        }
      }

      const currentPop = activeIds.size;

      if (currentPop > settlement.previousPopulation) {
        settlement.growthTrend = 'growing';
      } else if (currentPop < settlement.previousPopulation) {
        settlement.growthTrend = 'declining';
      } else {
        settlement.growthTrend = 'stable';
      }
      settlement.previousPopulation = currentPop;
      settlement.population = currentPop;
      settlement.peakPopulation = Math.max(settlement.peakPopulation || 0, currentPop);
      if (!settlement.stats) {
        let completeCount = 0;
        if (Array.isArray(settlement.buildings)) {
          for (let i = 0; i < settlement.buildings.length; i++) {
            const b = settlement.buildings[i];
            if (b && b.complete) completeCount++;
          }
        }
        settlement.stats = {
          births: 0,
          deaths: 0,
          buildingsBuilt: completeCount,
          warsFought: 0,
          battlesWon: 0,
          peakPopulation: settlement.peakPopulation
        };
      }
      settlement.stats.peakPopulation = Math.max(settlement.stats.peakPopulation || 0, settlement.peakPopulation);

      // Update tier, urban footprint & title
      let buildingsCount = 0;
      if (Array.isArray(settlement.buildings)) {
        for (let i = 0; i < settlement.buildings.length; i++) {
          const b = settlement.buildings[i];
          if (b && !b.isRuined) buildingsCount++;
        }
      }
      const prevTier = settlement.previousTier || settlement.tier;
      const tierInfo = this.getTierInfo(currentPop, buildingsCount);
      settlement.tier = tierInfo.tier;
      settlement.tierIcon = tierInfo.icon;
      settlement.urbanRadius = tierInfo.radius;
      settlement.leadershipTitle = currentPop >= 15 ? "Mayor" : currentPop >= 8 ? "Chieftain" : "Elder";

      const tickNowLoop = this.sim?.clock?.tick ?? 0;
      const tierOrder = ["Camp", "Hamlet", "Village", "Town", "City", "Metropolis", "Grand Metropolis"];
      const prevRank = tierOrder.indexOf(prevTier);
      const nextRank = tierOrder.indexOf(tierInfo.tier);
      if (prevTier && nextRank > prevRank && prevRank >= 0 && tickNowLoop > 0) {
        settlement.previousTier = tierInfo.tier;
        this.sim?.eventBus?.emit('SETTLEMENT_TIER_UP', {
          id,
          settlementId: id,
          name: settlement.name,
          prevTier,
          tier: tierInfo.tier,
          icon: tierInfo.icon,
          population: currentPop,
          x: scx,
          y: scy,
          tick: tickNowLoop,
        });
      } else if (tierInfo.tier !== prevTier) {
        settlement.previousTier = tierInfo.tier;
      }

      const popMilestones = [15, 25, 40, 60];
      for (const milestone of popMilestones) {
        if (currentPop >= milestone && (settlement.lastPopulationMilestone || 0) < milestone && tickNowLoop > 0) {
          settlement.lastPopulationMilestone = milestone;
          this.recordSettlementHistory(id, {
            category: 'civic',
            icon: '👥',
            title: `Population Milestone: ${milestone} Citizens`,
            detail: `${settlement.name} reached ${currentPop} citizens (${tierInfo.tier}).`,
            tick: tickNowLoop,
            x: scx,
            y: scy,
          });
        }
      }

      // Claim dynamic territory
      this.claimTerritory(id, scx, scy, tierInfo.radius);

      // Verify or elect leadership (zero array/sort allocation)
      let currentLeaderAlive = false;
      let hasCitizens = false;
      let oldestCitizen = null;
      let oldestAge = -Infinity;
      const curLeaderName = settlement.leadership;
      for (const aid of activeIds) {
        const c = aliveAgentsMap.get(aid);
        if (!c) continue;
        hasCitizens = true;
        if (c.name === curLeaderName) {
          currentLeaderAlive = true;
          break;
        }
        const cage = c.age || 20;
        if (cage > oldestAge) {
          oldestAge = cage;
          oldestCitizen = c;
        }
      }
      if (hasCitizens) {
        if (!currentLeaderAlive && oldestCitizen) {
          settlement.leadership = oldestCitizen.name;
        }
        settlement.abandonedTicks = 0;
        // Repopulated: society rises from its ruins.
        if (settlement.ruined) {
          settlement.ruined = false;
          settlement.ruinsTicks = 0;
          if (typeof settlement.name === 'string') {
            settlement.name = settlement.name.replace(/^Ruins of\s+/i, '');
          }
          this.sim?.eventBus?.emit('SETTLEMENT_REFUNDED', { id, name: settlement.name });
        }
      } else {
        settlement.abandonedTicks = (settlement.abandonedTicks || 0) + 1;
        if (settlement.abandonedTicks === 15) {
          this.sim?.diplomacySystem?.endWarsForAbandonedSettlement?.(id, 'Settlement abandoned', this.sim?.clock?.tick ?? 0);
        }
        // Gradual decay once no citizens remain.
        if (!settlement.ruined && settlement.abandonedTicks > 80) {
          settlement.ruined = true;
          settlement.ruinsTicks = 0;
          settlement.tier = 'Ruins';
          settlement.tierIcon = '🏚️';
          const s = this.settlements.get(id);
          if (s) s.leadership = null;
          this.sim?.diplomacySystem?.endWarsForAbandonedSettlement?.(id, 'Settlement abandoned into ruins', this.sim?.clock?.tick ?? 0);
          this.sim?.eventBus?.emit('SETTLEMENT_ABANDONED', { id, name: settlement.name });
        }
        if (settlement.ruined) settlement.ruinsTicks = (settlement.ruinsTicks || 0) + 1;
      }

      // Sync stockpile with resources
      if (!settlement.stockpile) {
        settlement.stockpile = { food: 0, wood: 0, stone: 0, ore: 0 };
      }
      settlement.resources = {
        food: settlement.stockpile.food || 0,
        wood: settlement.stockpile.wood || 0,
        ore: settlement.stockpile.ore || 0
      };
    }

    // 3. Ruins decay gradually: buildings crumble one by one, leaving craters,
    // skull cairns, and permanent scars before the settlement collapses.
    const tickNow = this.sim?.clock?.tick ?? 0;
    for (const [id, settlement] of Array.from(this.settlements.entries())) {
      if (!settlement.ruined) continue;
      const bs = settlement.buildings || [];
      // Every ~20 ticks a structure collapses until none remain.
      if (bs.length > 0 && (settlement.ruinsTicks % 20 === 0)) {
        const gone = bs.shift();
        if (gone) {
          gone.isRuined = true;
          gone.health = 0;
          gone.ruinedAtTick = gone.ruinedAtTick ?? tickNow;
          this.sim?._invalidateBuildingCache?.();
          if (this.sim?.world?.scorchTile) {
            this.sim.world.scorchTile(Math.floor(gone.x), Math.floor(gone.y), 200);
          }
          if (this.sim?.world?.addCrater) {
            this.sim.world.addCrater(gone.x, gone.y, 1, 150);
          }
        }
        this.sim?.eventBus?.emit('BUILDING_COLLAPSED', {
          name: settlement.name, buildingType: gone?.type || gone?.buildingType || 'structure'
        });
      }
      // Once fully collapsed, stamp ruins monument & clean up diplomacy/wars cleanly.
      const remainingIntact = bs.filter(b => b && !b.isRuined).length;
      if (remainingIntact === 0 && (settlement.ruinsTicks >= 45 || settlement.abandonedTicks > 240)) {
        this.collapseSettlement(id, settlement.collapseReason || 'Abandoned & crumbled into ash', null, tickNow);
      }
    }
  }

  // Total city collapse: stamps crater + ruin monument, ends dangling diplomacy/wars, emits events.
  collapseSettlement(settlementId, reason = 'Razed to total ruin', attackerSettlementId = null, tickOverride = null) {
    const settlement = this.settlements.get(settlementId);
    if (!settlement) return false;
    const tick = tickOverride ?? (this.sim?.clock?.tick ?? 0);
    const cx = settlement.center?.x ?? 0;
    const cy = settlement.center?.y ?? 0;

    if (this.sim?.world) {
      this.sim.world.addCrater?.(cx, cy, 2, 200);
      this.sim.world.addSkullMonument?.(
        `Ruins of ${settlement.name}`,
        cx,
        cy,
        Math.max(2, settlement.peakPopulation || settlement.population || 4),
        'city_ruin',
        tick
      );
    }

    // Reassign any stray surviving agent references and flee as pioneers if alive
    for (const aid of Array.from(settlement.agentIds || [])) {
      this.agentSettlementMap.delete(aid);
      const a = this.sim?._agentById?.(aid);
      if (a && a.alive) {
        a.settlementId = null;
        a.pioneer = true;
        a.addLifeEvent?.('EXILE', `Fled the total collapse of ${settlement.name}`, tick, '🏚️', true);
      }
    }

    // Mark remaining structures ruined
    if (Array.isArray(settlement.buildings)) {
      for (const b of settlement.buildings) {
        if (b) {
          b.isRuined = true;
          b.health = 0;
          b.ruinedAtTick = b.ruinedAtTick ?? tick;
        }
      }
      this.sim?._invalidateBuildingCache?.();
    }

    // Clean up diplomacy, wars, trade routes, and age/nuclear records
    if (this.sim?.diplomacySystem?.cleanupSettlement) {
      this.sim.diplomacySystem.cleanupSettlement(settlementId, reason, attackerSettlementId, tick);
    } else if (this.sim?.diplomacySystem?.relations) {
      for (const key of Array.from(this.sim.diplomacySystem.relations.keys())) {
        if (String(key).split(/[_-]/).includes(String(settlementId))) {
          this.sim.diplomacySystem.relations.delete(key);
        }
      }
    }
    if (this.sim?.tradeSystem?.tradeRoutes) {
      this.sim.tradeSystem.tradeRoutes = this.sim.tradeSystem.tradeRoutes.filter(
        r => r.from !== settlementId && r.to !== settlementId
      );
    }
    this.sim?.civilizationAgeSystem?.settlementAges?.delete(settlementId);
    this.sim?.civilizationAgeSystem?.nuclearPrograms?.delete(settlementId);
    this.sim?.civilizationAgeSystem?.wonders?.delete(settlementId);
    this.sim?.civilizationAgeSystem?.completedWonders?.delete(settlementId);
    this.sim?.civilizationAgeSystem?.heritageMonuments?.delete(settlementId);
    this.sim?.espionageSystem?.cleanupSettlement?.(settlementId);
    this.sim?.fortificationSystem?.cleanupSettlement?.(settlementId);

    const attackerName = attackerSettlementId
      ? (this.settlements.get(attackerSettlementId)?.name || 'Enemy Forces')
      : null;

    this.recordSettlementHistory(settlementId, {
      category: 'crisis',
      icon: '🏚️',
      title: `Fall of ${settlement.name}`,
      detail: `${reason}${attackerName ? ` (by ${attackerName})` : ''}.`,
      tick,
      x: cx,
      y: cy,
    });

    this._archiveFallenSettlement(settlement, 'collapsed', reason, attackerName, tick);

    this.settlements.delete(settlementId);
    this.territories.delete(settlementId);

    this.sim?.eventBus?.emit('SETTLEMENT_COLLAPSED', {
      id: settlementId,
      name: settlement.name,
      x: cx,
      y: cy,
      reason,
      attackerId: attackerSettlementId,
      attackerName,
      tick
    });
    this.sim?.eventBus?.emit('SETTLEMENT_FORGOTTEN', { id: settlementId, name: settlement.name });
    return true;
  }

  // Merge neighboring large peaceful cities into a Metropolis union
  mergeCloseBigCities(tick = 0) {
    const active = Array.from(this.settlements.values())
      .filter(s => s && !s.ruined && (s.population || s.agentIds?.size || 0) >= 14 && (s.recentlyMergedUntil || 0) <= tick)
      .sort((a, b) => a.id - b.id);

    if (active.length < 2) return null;

    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const s1 = active[i];
        const s2 = active[j];
        const pop1 = s1.population || s1.agentIds?.size || 0;
        const pop2 = s2.population || s2.agentIds?.size || 0;
        if (Math.max(pop1, pop2) < 16) continue;
        if (s1.center == null || s2.center == null) continue;

        const dist = Math.hypot(s1.center.x - s2.center.x, s1.center.y - s2.center.y);
        if (dist > 32) continue;

        // Diplomacy check: do not unite settlements actively at war or hostile
        const rel = this.sim?.diplomacySystem?.getRelation?.(s1.id, s2.id);
        if (rel && (rel.status === 'war' || rel.score < 45)) continue;

        // Deterministic periodic union chance (~1/3 per check interval)
        if (((s1.id * 17 + s2.id * 31 + Math.floor(tick / 100)) % 3) !== 0) continue;

        const primary = pop1 >= pop2 ? s1 : s2;
        const secondary = pop1 >= pop2 ? s2 : s1;
        return this.mergeSettlements(primary.id, secondary.id, 'Grand Civic Union');
      }
    }
    return null;
  }

  mergeSettlements(primaryId, secondaryId, reason = 'Grand Civic Union') {
    const primary = this.settlements.get(primaryId);
    const secondary = this.settlements.get(secondaryId);
    if (!primary || !secondary || primary.id === secondary.id || primary.ruined || secondary.ruined) {
      return null;
    }

    const tick = this.sim?.clock?.tick ?? 0;
    const oldSecondaryName = secondary.name;

    // Identify absorbed leader before transfer for dynastic claim tension
    let absorbedLeaderId = null;
    if (this.sim?.dynastySystem?.settlementDynastyMap?.has(secondary.id)) {
      const secDyn = this.sim.dynastySystem.dynasties.get(this.sim.dynastySystem.settlementDynastyMap.get(secondary.id));
      absorbedLeaderId = secDyn?.monarchId ?? null;
    }
    if (!absorbedLeaderId && secondary.leadership) {
      for (const aid of secondary.agentIds) {
        const a = this.sim?._agentById?.(aid);
        if (a && a.alive && a.name === secondary.leadership) {
          absorbedLeaderId = a.id;
          break;
        }
      }
    }

    // Transfer citizens & home coordinates
    for (const aid of Array.from(secondary.agentIds || [])) {
      primary.agentIds.add(aid);
      this.agentSettlementMap.set(aid, primary.id);
      const agent = this.sim?._agentById?.(aid);
      if (agent) {
        agent.settlementId = primary.id;
        if (agent.isMonarch && primary.leadership !== agent.name) {
          agent.isMonarch = false;
        }
      }
    }

    // Consolidate buildings
    if (!Array.isArray(primary.buildings)) primary.buildings = [];
    if (Array.isArray(secondary.buildings)) {
      for (const b of secondary.buildings) {
        if (!b) continue;
        b.settlementId = primary.id;
        primary.buildings.push(b);
      }
    }
    if (this.sim?.buildings) {
      for (const b of this.sim.buildings) {
        if (b && b.settlementId === secondary.id) {
          b.settlementId = primary.id;
          if (!primary.buildings.includes(b)) primary.buildings.push(b);
        }
      }
    }

    // Consolidate workshops
    if (this.sim?.craftingSystem?.workshops) {
      for (const ws of this.sim.craftingSystem.workshops.values()) {
        if (ws && ws.settlementId === secondary.id) {
          ws.settlementId = primary.id;
        }
      }
    }

    // Consolidate stockpiles
    if (!primary.stockpile) primary.stockpile = { food: 0, wood: 0, stone: 0, ore: 0, water: 0 };
    if (secondary.stockpile) {
      for (const key of Object.keys(secondary.stockpile)) {
        const val = secondary.stockpile[key] || 0;
        if (val > 0) primary.stockpile[key] = (primary.stockpile[key] || 0) + val;
      }
    }
    primary.resources = {
      food: primary.stockpile.food || 0,
      wood: primary.stockpile.wood || 0,
      ore: primary.stockpile.ore || 0,
      water: primary.stockpile.water || 0
    };

    // Merge territories
    const secTerr = this.territories.get(secondary.id);
    if (secTerr) {
      if (!this.territories.has(primary.id)) this.territories.set(primary.id, new Set());
      const priTerr = this.territories.get(primary.id);
      for (const tileKey of secTerr) priTerr.add(tileKey);
      this.territories.delete(secondary.id);
    }

    // Advance civilization age to highest partner epoch & merge heritage landmarks
    const ageSys = this.sim?.civilizationAgeSystem;
    if (ageSys?.settlementAges) {
      const a1 = ageSys.settlementAges.get(primary.id);
      const a2 = ageSys.settlementAges.get(secondary.id);
      if (a1 && a2 && (a2.ageId || 1) > (a1.ageId || 1)) {
        a1.ageId = a2.ageId;
        a1.ageName = a2.ageName;
        a1.icon = a2.icon;
        a1.color = a2.color;
        a1.unlockedAt = a2.unlockedAt;
      }
      if (ageSys.heritageMonuments) {
        const h1 = ageSys.heritageMonuments.get(primary.id) || [];
        const h2 = ageSys.heritageMonuments.get(secondary.id) || [];
        const seen = new Set(h1.map(m => m.buildingId));
        for (const m of h2) {
          if (m && !seen.has(m.buildingId)) {
            h1.push({ ...m });
            seen.add(m.buildingId);
          }
        }
        ageSys.heritageMonuments.set(primary.id, h1);
        ageSys.heritageMonuments.delete(secondary.id);
      }
      if (ageSys.completedWonders) {
        const w1 = ageSys.completedWonders.get(primary.id) || [];
        const w2 = ageSys.completedWonders.get(secondary.id) || [];
        for (const wk of w2) {
          if (!w1.includes(wk)) w1.push(wk);
        }
        ageSys.completedWonders.set(primary.id, w1);
        ageSys.completedWonders.delete(secondary.id);
      }
      ageSys.settlementAges.delete(secondary.id);
      ageSys.nuclearPrograms?.delete(secondary.id);
    }

    // Redirect naval docks/vessels, trade routes, and end dangling secondary diplomacy
    if (this.sim?.navalSystem?.vessels) {
      for (const v of this.sim.navalSystem.vessels) {
        if (!v) continue;
        if (v.settlementId === secondary.id) v.settlementId = primary.id;
        if (v.targetSettlementId === secondary.id) v.targetSettlementId = primary.id;
      }
    }
    if (this.sim?.tradeSystem?.tradeRoutes) {
      this.sim.tradeSystem.tradeRoutes = this.sim.tradeSystem.tradeRoutes.filter(r =>
        !( (r.from === primary.id && r.to === secondary.id) || (r.from === secondary.id && r.to === primary.id) )
      );
      for (const r of this.sim.tradeSystem.tradeRoutes) {
        if (r.from === secondary.id) r.from = primary.id;
        if (r.to === secondary.id) r.to = primary.id;
      }
    }
    if (this.sim?.diplomacySystem?.activeWars) {
      for (const w of this.sim.diplomacySystem.activeWars) {
        if ((w.attackerId === secondary.id && w.defenderId === primary.id) ||
            (w.defenderId === secondary.id && w.attackerId === primary.id)) {
          this.sim.diplomacySystem.signPeace(primary.id, secondary.id, primary.id, tick, reason);
        }
      }
    }
    if (this.sim?.diplomacySystem?.relations) {
      for (const key of Array.from(this.sim.diplomacySystem.relations.keys())) {
        if (String(key).split(/[_-]/).includes(String(secondary.id))) {
          this.sim.diplomacySystem.relations.delete(key);
        }
      }
    }

    // Recompute population, tier (Metropolis if >= 40), and expanded civic radius
    const newPop = primary.agentIds.size;
    primary.population = newPop;
    primary.previousPopulation = newPop;
    const tierInfo = this.getTierInfo(newPop);
    primary.tier = tierInfo.tier;
    primary.tierIcon = tierInfo.icon;
    primary.leadershipTitle = newPop >= 40 ? "Archon" : newPop >= 15 ? "Mayor" : "Chieftain";
    primary.recentlyMergedUntil = tick + 400;
    this.claimTerritory(primary.id, primary.center.x, primary.center.y, tierInfo.radius);

    this.recordSettlementHistory(primary.id, {
      category: 'civic',
      icon: '🌆',
      title: `Grand Civic Union with ${oldSecondaryName}`,
      detail: `${oldSecondaryName} united with ${primary.name} (${reason}), reaching ${newPop} citizens (${primary.tier}).`,
      tick,
      x: primary.center?.x,
      y: primary.center?.y,
    });
    this.recordSettlementHistory(secondary.id, {
      category: 'civic',
      icon: '🤝',
      title: `United into ${primary.name}`,
      detail: `${oldSecondaryName} joined ${primary.name} under ${reason}.`,
      tick,
      x: secondary.center?.x,
      y: secondary.center?.y,
    });

    // Clean up absorbed city walls & covert espionage records before deleting settlement
    this._archiveFallenSettlement(secondary, 'merged', reason, primary.name, tick);
    this.sim?.espionageSystem?.cleanupSettlement?.(secondary.id);
    this.sim?.fortificationSystem?.cleanupSettlement?.(secondary.id);

    // Delete absorbed settlement record
    this.settlements.delete(secondary.id);

    // Escalate dynastic union power struggle / civil war risk if rival dynasties collide
    if (this.sim?.dynastySystem?.onSettlementMerged) {
      this.sim.dynastySystem.onSettlementMerged(primary, { id: secondaryId, name: oldSecondaryName }, absorbedLeaderId);
    }

    if (this.sim?.eventBus) {
      this.sim.eventBus.emit('SETTLEMENTS_MERGED', {
        primaryId: primary.id,
        primaryName: primary.name,
        secondaryId: secondaryId,
        secondaryName: oldSecondaryName,
        population: newPop,
        tier: primary.tier,
        reason
      });
    }

    return primary;
  }

  _archiveFallenSettlement(settlement, outcome = 'collapsed', reason = 'Collapsed', relatedName = null, tick = 0) {
    if (!settlement || !this.sim) return null;
    if (!Array.isArray(this.sim.fallenSettlements)) this.sim.fallenSettlements = [];

    const ageInfo = this.sim.civilizationAgeSystem?.getSettlementAge?.(settlement.id);
    const eraId = ageInfo?.ageId || 1;
    const eraName = ageInfo?.ageName || ageInfo?.name || 'Stone Age';
    const eraIcon = ageInfo?.icon || '🪨';

    const beliefId = settlement.culture?.beliefId || this.sim.religionSystem?.getDominantFaith?.(settlement) || null;
    const creedObj = beliefId ? (this.sim.religionSystem?.getCreed?.(beliefId) || null) : null;
    const faithName = creedObj?.name || (beliefId ? String(beliefId).replace(/_/g, ' ') : 'Folk Customs');
    const faithIcon = creedObj?.icon || '✨';

    const notables = [];
    if (settlement.leadership) notables.push(settlement.leadership);
    if (Array.isArray(this.sim.fallenHeroes)) {
      for (const h of this.sim.fallenHeroes) {
        if (h && h.settlementName === settlement.name && h.fullName && !notables.includes(h.fullName)) {
          notables.push(h.fullName);
          if (notables.length >= 4) break;
        }
      }
    }

    const baseStats = settlement.stats || {};
    const peakPop = Math.max(settlement.peakPopulation || 0, baseStats.peakPopulation || 0, settlement.population || 0, 1);
    const builtTotal = Math.max(
      baseStats.buildingsBuilt || 0,
      Array.isArray(settlement.buildings) ? settlement.buildings.filter(b => b && b.complete).length : 0
    );

    const record = {
      id: settlement.id,
      name: settlement.name,
      outcome,
      reason,
      absorbedByName: outcome === 'merged' ? relatedName : null,
      conqueredByName: outcome === 'collapsed' ? relatedName : null,
      center: settlement.center ? { x: Math.round(settlement.center.x), y: Math.round(settlement.center.y) } : { x: 0, y: 0 },
      foundedAt: settlement.foundedAt ?? 0,
      endedAt: tick,
      endedYear: Math.floor(tick / 400) + 1,
      tier: settlement.tier || 'Settlement',
      tierIcon: settlement.tierIcon || '🏚️',
      eraId,
      eraName,
      eraIcon,
      beliefId,
      faithName,
      faithIcon,
      leadership: settlement.leadership || null,
      notables,
      stats: {
        births: baseStats.births || 0,
        deaths: baseStats.deaths || 0,
        buildingsBuilt: builtTotal,
        warsFought: baseStats.warsFought || 0,
        battlesWon: baseStats.battlesWon || 0,
        peakPopulation: peakPop,
      },
      history: Array.isArray(settlement.history) ? settlement.history.map(h => ({ ...h })) : [],
    };

    const idx = this.sim.fallenSettlements.findIndex((f) => f && f.id === settlement.id);
    if (idx !== -1) {
      this.sim.fallenSettlements[idx] = record;
    } else {
      this.sim.fallenSettlements.unshift(record);
      if (this.sim.fallenSettlements.length > 60) {
        this.sim.fallenSettlements.length = 60;
      }
    }
    return record;
  }
  
  // Generate unique settlement name.
  // Deterministic by default: derives an index from the founder ids (or the
  // settlement counter) so identical worlds produce identical names without
  // perturbing the shared seeded RNG stream. Pass { rng } to opt into random names.
  generateSetName(foundingAgents = [], opts = {}) {
    const usedBases = new Set();
    const usedFull = new Set();
    for (const s of this.settlements.values()) {
      if (!s?.name) continue;
      usedFull.add(s.name);
      usedBases.add(String(s.name).split(' ')[0]);
    }
    if (Array.isArray(this.sim?.fallenSettlements)) {
      for (const f of this.sim.fallenSettlements) {
        if (!f?.name) continue;
        usedFull.add(f.name);
        usedBases.add(String(f.name).split(' ')[0]);
      }
    }

    const availableBases = this.settlementNames.filter((n) => !usedBases.has(n));
    const pool = availableBases.length > 0 ? availableBases : this.settlementNames;

    let idx;
    if (opts.rng) {
      idx = Math.floor(opts.rng.next() * pool.length);
    } else {
      const seedStr = (foundingAgents && foundingAgents.length)
        ? foundingAgents.map(a => a.id ?? a).join('-')
        : `settlement-${this.nextSettlementId}`;
      let h = 0;
      for (let i = 0; i < seedStr.length; i++) {
        h = ((h << 5) - h + seedStr.charCodeAt(i)) | 0; // djb2-ish hash
      }
      idx = Math.abs(h) % pool.length;
    }
    const baseName = pool[idx];
    const suffixes = ['', ' Village', ' Town', ' Hold', ' Keep', ' Landing', ' Valley', ' Haven'];
    const baseSIdx = opts.rng
      ? Math.floor(opts.rng.next() * suffixes.length)
      : (idx + this.nextSettlementId) % suffixes.length;
    for (let step = 0; step < suffixes.length; step++) {
      const candidate = `${baseName}${suffixes[(baseSIdx + step) % suffixes.length]}`;
      if (!usedFull.has(candidate)) return candidate;
    }
    return `${baseName} #${this.nextSettlementId}`;
  }

  // Stockpile operations: communal sharing for societies
  depositToStockpile(settlementId, resourceType, amount) {
    const settlement = this.settlements.get(settlementId);
    if (!settlement) return false;
    if (!settlement.stockpile) {
      settlement.stockpile = { food: 0, wood: 0, stone: 0, ore: 0, water: 0 };
    }
    settlement.stockpile[resourceType] = (settlement.stockpile[resourceType] || 0) + amount;
    if (settlement.resources) {
      settlement.resources[resourceType] = settlement.stockpile[resourceType];
    }
    return true;
  }

  withdrawFromStockpile(settlementId, resourceType, amount) {
    const settlement = this.settlements.get(settlementId);
    if (!settlement || !settlement.stockpile) return 0;
    const available = settlement.stockpile[resourceType] || 0;
    const taken = Math.min(available, Math.max(0, amount));
    if (taken > 0 || settlement.stockpile[resourceType] !== undefined) {
      settlement.stockpile[resourceType] = Math.max(0, available - taken);
      if (settlement.resources) {
        settlement.resources[resourceType] = settlement.stockpile[resourceType];
      }
    }
    return taken;
  }
  
  getHouseCapacity(building) {
    return 2 + Math.max(1, building?.level || 1);
  }

  // Agent claims/builds a home
  claimHome(agentId, x, y, settlementId) {
    let realHouse = null;

    // Link to an existing completed settlement house with open capacity
    if (settlementId && this.settlements.has(settlementId)) {
      const settlement = this.settlements.get(settlementId);
      const candidates = Array.isArray(settlement.buildings) && settlement.buildings.length > 0
        ? settlement.buildings
        : (this.sim?.buildings || []).filter(b => b && b.settlementId === settlementId);
      realHouse = candidates.find((b) => {
        if (!b || b.isRuined) return false;
        if (b.buildingType !== 'house' && b.type !== 'house') return false;
        if (!(b.complete || b.isComplete || (b.constructionProgress || 0) >= 100)) return false;
        const cap = this.getHouseCapacity(b);
        const residents = Array.isArray(b.residentIds)
          ? b.residentIds
          : (b.ownerId != null ? [b.ownerId] : []);
        return residents.includes(agentId) || residents.length < cap;
      }) || null;

      if (realHouse) {
        if (!Array.isArray(realHouse.residentIds)) {
          realHouse.residentIds = realHouse.ownerId != null ? [realHouse.ownerId] : [];
        }
        if (!realHouse.residentIds.includes(agentId)) {
          realHouse.residentIds.push(agentId);
        }
        if (realHouse.ownerId == null) {
          realHouse.ownerId = realHouse.residentIds[0] ?? agentId;
        }
      }
      // Claim surrounding tiles as territory
      this.claimTerritory(settlementId, x, y, 6);
    }

    const existingHome = this.homes.get(agentId);
    const nextHome = {
      x: realHouse ? realHouse.x : x,
      y: realHouse ? realHouse.y : y,
      settledAt: existingHome?.settledAt ?? (this.sim?.clock?.tick ?? Date.now()),
      level: realHouse?.level ?? existingHome?.level ?? 1,
      storage: existingHome?.storage || { food: 0, wood: 0, ore: 0 },
      ...(realHouse ? { buildingId: realHouse.id, isCommunal: false } : {})
    };
    this.homes.set(agentId, nextHome);

    const agent = this.sim?._agentById?.(agentId);
    if (agent) {
      agent.homeId = realHouse ? realHouse.id : (agent.homeId ?? null);
    }
    return Boolean(realHouse);
  }

  // Reconcile house residentIds, ownerId, and agent.homeId across all settlements
  syncHousing(agents = []) {
    const aliveById = new Map();
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a && a.alive) aliveById.set(a.id, a);
    }

    for (const [sid, settlement] of this.settlements) {
      if (!settlement || settlement.ruined) continue;
      const houses = [];
      const validHouseById = new Map();
      const sourceBuildings = Array.isArray(settlement.buildings) && settlement.buildings.length > 0
        ? settlement.buildings
        : (this.sim?.buildings || []).filter(b => b && b.settlementId === sid);

      for (let i = 0; i < sourceBuildings.length; i++) {
        const b = sourceBuildings[i];
        if (!b || b.isRuined) continue;
        if (b.buildingType !== 'house' && b.type !== 'house') continue;
        if (!(b.complete || b.isComplete || (b.constructionProgress || 0) >= 100)) continue;

        let res = Array.isArray(b.residentIds) ? b.residentIds : (b.ownerId != null ? [b.ownerId] : []);
        const cap = this.getHouseCapacity(b);
        const cleaned = [];
        const seen = new Set();
        for (let r = 0; r < res.length; r++) {
          const rid = res[r];
          if (seen.has(rid)) continue;
          const resident = aliveById.get(rid);
          if (resident && (resident.settlementId === sid || settlement.agentIds?.has(rid))) {
            seen.add(rid);
            cleaned.push(rid);
            if (cleaned.length >= cap) break;
          }
        }
        b.residentIds = cleaned;
        b.ownerId = cleaned[0] ?? null;
        houses.push(b);
        validHouseById.set(b.id, b);

        for (let r = 0; r < cleaned.length; r++) {
          const rid = cleaned[r];
          const resident = aliveById.get(rid);
          if (resident) resident.homeId = b.id;
          const prev = this.homes.get(rid);
          this.homes.set(rid, {
            x: b.x,
            y: b.y,
            settledAt: prev?.settledAt ?? (this.sim?.clock?.tick ?? 0),
            level: b.level || 1,
            storage: prev?.storage || { food: 0, wood: 0, ore: 0 },
            buildingId: b.id,
            isCommunal: false,
          });
        }
      }

      let openHouseIdx = 0;
      if (!settlement.agentIds) continue;
      for (const agentId of settlement.agentIds) {
        const agent = aliveById.get(agentId);
        if (!agent) continue;
        const currentValid = agent.homeId != null && validHouseById.has(agent.homeId)
          && Array.isArray(validHouseById.get(agent.homeId).residentIds)
          && validHouseById.get(agent.homeId).residentIds.includes(agentId);
        if (currentValid) continue;

        if (agent.homeId != null && !validHouseById.has(agent.homeId)) {
          agent.homeId = null;
        }
        while (openHouseIdx < houses.length) {
          const oh = houses[openHouseIdx];
          if ((oh.residentIds?.length || 0) < this.getHouseCapacity(oh)) break;
          openHouseIdx++;
        }
        if (openHouseIdx < houses.length) {
          const h = houses[openHouseIdx];
          if (!Array.isArray(h.residentIds)) h.residentIds = h.ownerId != null ? [h.ownerId] : [];
          if (!h.residentIds.includes(agentId)) h.residentIds.push(agentId);
          if (h.ownerId == null) h.ownerId = h.residentIds[0] ?? agentId;
          agent.homeId = h.id;
          const prevHome = this.homes.get(agentId);
          this.homes.set(agentId, {
            x: h.x,
            y: h.y,
            settledAt: prevHome?.settledAt ?? (this.sim?.clock?.tick ?? 0),
            level: h.level || 1,
            storage: prevHome?.storage || { food: 0, wood: 0, ore: 0 },
            buildingId: h.id,
            isCommunal: false,
          });
        }
      }
    }
  }
  
  // Claim territory around a point
  claimTerritory(settlementId, centerX, centerY, radius) {
    let territory = this.territories.get(settlementId);
    if (!territory) {
      territory = new Set();
      this.territories.set(settlementId, territory);
    }

    const cx = Math.floor(centerX);
    const cy = Math.floor(centerY);
    if (!this._claimCache) this._claimCache = new Map();
    const prev = this._claimCache.get(settlementId);
    if (territory.size > 0 && prev) {
      if (prev.cx === cx && prev.cy === cy && prev.r === radius) return;
      // Minor claims (e.g. claimHome r=6) fully inside an already-claimed perimeter need no tile adds or cache churn
      if (radius < prev.r) {
        const dx = cx - prev.cx;
        const dy = cy - prev.cy;
        const margin = prev.r - radius;
        if (margin >= 0 && dx * dx + dy * dy <= margin * margin) return;
      }
    }
    if (!prev || radius >= prev.r) {
      this._claimCache.set(settlementId, { cx, cy, r: radius });
    }

    const r2 = radius * radius;
    for (let dy = -radius; dy <= radius; dy++) {
      const dy2 = dy * dy;
      const ty = cy + dy;
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy2 <= r2) {
          territory.add(`${cx + dx},${ty}`);
        }
      }
    }
  }
  
  // Check if tile is in settlement territory
  isInTerritory(x, y, settlementId) {
    const territory = this.territories.get(settlementId);
    if (!territory) return false;
    
    const tileKey = `${Math.floor(x)},${Math.floor(y)}`;
    return territory.has(tileKey);
  }
  
  // Get settlement for an agent
  getAgentSettlement(agentId) {
    const settlementId = this.agentSettlementMap.get(agentId);
    if (!settlementId) return null;
    return this.settlements.get(settlementId);
  }

  // Drop membership/home records for agents that no longer exist. Dead agents
  // are spliced out of the sim array, so stale map entries would otherwise
  // linger forever (memory growth) and make save/load resume process different
  // key sets than an uninterrupted run (determinism hazard).
  pruneAgents(aliveIds) {
    for (const id of Array.from(this.agentSettlementMap.keys())) {
      if (!aliveIds.has(id)) this.agentSettlementMap.delete(id);
    }
    for (const id of Array.from(this.homes.keys())) {
      if (!aliveIds.has(id)) this.homes.delete(id);
    }
    for (const settlement of this.settlements.values()) {
      if (settlement.agentIds) {
        for (const agentId of Array.from(settlement.agentIds)) {
          if (!aliveIds.has(agentId)) settlement.agentIds.delete(agentId);
        }
      }
    }
  }
  
  // Get home for an agent (with fallback to town house or communal hearth)
  getAgentHome(agentId) {
    const existing = this.homes.get(agentId);
    if (existing && !existing.isCommunal) return existing;

    const sid = this.agentSettlementMap.get(agentId);
    if (!sid) return existing || null;
    const settlement = this.settlements.get(sid);
    if (!settlement) return existing || null;

    // Check if there is an existing completed house with capacity in the settlement
    const candidates = Array.isArray(settlement.buildings) && settlement.buildings.length > 0
      ? settlement.buildings
      : (this.sim?.buildings || []).filter(b => b && b.settlementId === sid);
    for (const b of candidates) {
      if (b && !b.isRuined && (b.buildingType === 'house' || b.type === 'house') && (b.complete || b.isComplete || b.constructionProgress >= 100)) {
        const cap = this.getHouseCapacity(b);
        const residents = Array.isArray(b.residentIds) ? b.residentIds : (b.ownerId != null ? [b.ownerId] : []);
        if (residents.includes(agentId) || residents.length < cap) {
          this.claimHome(agentId, b.x, b.y, sid);
          return this.homes.get(agentId);
        }
      }
    }

    if (existing) return existing;

    // Default to the town center / communal hearth
    if (settlement.center) {
      const h = { x: settlement.center.x, y: settlement.center.y, isCommunal: true };
      this.homes.set(agentId, h);
      return h;
    }

    return null;
  }
  
  // Agent stores resources at home
  storeResourcesAtHome(agentId, resourceType, amount) {
    const home = this.homes.get(agentId);
    if (!home) return false;
    
    if (!home.storage[resourceType]) {
      home.storage[resourceType] = 0;
    }
    home.storage[resourceType] += amount;
    return true;
  }
  
  // Upgrade home level
  upgradeHome(agentId) {
    const home = this.homes.get(agentId);
    if (!home) return false;
    
    home.level++;
    home.storageCapacity = (home.level * 100);
    return true;
  }
  
  // Get settlement statistics
  getSettlementStats(settlementId) {
    const settlement = this.settlements.get(settlementId);
    if (!settlement) return null;
    
    // Calculate total stored resources (stockpile + homes). Bread counts as
    // food for sustenance purposes (separate commodity line in the stockpile,
    // same nutrition at the town level).
    let totalFood = (settlement.stockpile?.food || 0) + (settlement.stockpile?.bread || 0);
    let totalWood = settlement.stockpile?.wood || 0;
    let totalOre = settlement.stockpile?.ore || 0;
    
    for (const agentId of settlement.agentIds) {
      const home = this.homes.get(agentId);
      if (home && home.storage) {
        totalFood += home.storage.food || 0;
        totalWood += home.storage.wood || 0;
        totalOre += home.storage.ore || 0;
      }
    }
    
    return {
      ...settlement,
      totalFood,
      totalWood,
      totalOre,
      buildingCount: settlement.buildings.filter(b => b && !b.isRuined).length,
      homeCount: settlement.buildings.filter(b => b && !b.isRuined && (b.buildingType === 'house' || b.type === 'house')).length
    };
  }
  
  // Estimate resource consumption rate based on population
  getConsumptionRate(settlementId, resourceType) {
    const settlement = this.settlements.get(settlementId);
    if (!settlement) return 0;
    
    const pop = settlement.population || 1;
    
    const baseRates = {
      food: 0.01,
      wood: 0.005,
      stone: 0.002,
      ore: 0.003
    };
    
    return pop * (baseRates[resourceType] || 0);
  }
  
  // Serialize for save/load
  serialize() {
    return {
      settlements: Array.from(this.settlements.entries()).map(([id, s]) => {
        const clean = {
          ...s,
          agentIds: Array.from(s.agentIds),
          previousPopulation: s.previousPopulation || s.population,
          history: Array.isArray(s.history) ? s.history.map(h => ({ ...h })) : []
        };
        delete clean._macroBachelors;
        delete clean._macroBachelorsTick;
        return [id, clean];
      }),
      agentSettlementMap: Array.from(this.agentSettlementMap.entries()),
      homes: Array.from(this.homes.entries()),
      territories: Array.from(this.territories.entries()).map(([id, tiles]) => [id, Array.from(tiles)]),
      nextSettlementId: this.nextSettlementId
    };
  }
  
  static deserialize(data, sim = null) {
    const system = new SettlementSystem(sim);
    if (sim) {
      system.sim = sim;
      system.world = sim.world;
    }
    
    system.settlements = new Map(
      data.settlements.map(([id, s]) => [
        id,
        {
          ...s,
          agentIds: new Set(s.agentIds),
          history: Array.isArray(s.history) ? s.history.map(h => ({ ...h })) : []
        }
      ])
    );
    
    system.agentSettlementMap = new Map(data.agentSettlementMap);
    system.homes = new Map(data.homes);
    system.territories = new Map(
      data.territories.map(([id, tiles]) => [id, new Set(tiles)])
    );
    
    system.nextSettlementId = data.nextSettlementId;
    
    return system;
  }
}
