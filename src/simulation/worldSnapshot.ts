import {
  ChronicleEntrySummary,
  CrisisSummary,
  DiplomaticLogEntry,
  InspectedEntityData,
  RelationSummary,
  ResourceSummary,
  SeasonSummary,
  SettlementSummary,
  TimeState,
  TreatySummary,
  WarSummary,
} from '../types';

const SEASON_DISPLAY: Record<string, { name: string; icon: string }> = {
  spring: { name: 'Spring', icon: '🌸' },
  summer: { name: 'Summer', icon: '☀️' },
  autumn: { name: 'Autumn', icon: '🍂' },
  winter: { name: 'Winter', icon: '❄️' },
};

export interface WorldHudSnapshot {
  time: TimeState;
  season: SeasonSummary;
  worldSeed: string;
  agentCount: number;
  births: number;
  deaths: number;
  avgDeathAge: number;
  speed: number;
  isPaused: boolean;
  lodStats: { tier0: number; tier1: number; tier2: number; avgTickMs: number } | null;
  weather: { name: string; icon: string; description: string } | null;
  dominantAge: { name: string; icon: string; color: string } | null;
  resources: ResourceSummary;
  societiesCount: number;
  societies: SettlementSummary[] | null;
  wars: WarSummary[];
  treaties: TreatySummary[];
  relations: RelationSummary[];
  diplomaticHistory: DiplomaticLogEntry[];
  chronicleEntries: ChronicleEntrySummary[];
  activeCrises: CrisisSummary[];
}

export function buildSettlementSummary(sim: any, s: any): SettlementSummary {
  return {
    id: s.id,
    name: s.name,
    tier: s.tier || 'Village',
    tierIcon: s.tierIcon || '🏡',
    population: s.population || (s.agentIds ? s.agentIds.size : 0),
    center: { x: s.center?.x || 0, y: s.center?.y || 0 },
    stockpile: {
      food: s.stockpile?.food || 0,
      wood: s.stockpile?.wood || 0,
      ore: s.stockpile?.ore || 0,
      stone: s.stockpile?.stone || 0,
    },
    leadership: s.leadership,
    leadershipTitle: s.leadershipTitle,
    buildingsCount: s.buildings ? s.buildings.length : 0,
    age: sim.civilizationAgeSystem?.getSettlementAgeSummary(s.id),
    governance: sim.governanceSystem?.getSettlementGovernance?.(s.id),
    nuclearProgram: sim.civilizationAgeSystem?.getNuclearProgram?.(s.id),
    guilds: sim.espionageSystem?.getSettlementGuilds?.(s.id),
    fortifications: sim.fortificationSystem?.getSettlementFortificationSummary?.(s.id),
    culture: s.culture,
    growthTrend: s.growthTrend,
    history: Array.isArray(s.history) ? s.history.slice(-90) : [],
  };
}

export function buildSettlementInspectPayload(
  sim: any,
  settlement: any,
  fortSummaryOverride?: any
): InspectedEntityData {
  const sId = settlement.id;
  const ageSummary = sim.civilizationAgeSystem?.getSettlementAgeSummary?.(sId);
  const nuclearProgram = sim.civilizationAgeSystem?.getNuclearProgram?.(sId);
  const guilds = sim.espionageSystem?.getSettlementGuilds?.(sId);
  const fortifications =
    fortSummaryOverride ?? sim.fortificationSystem?.getSettlementFortificationSummary?.(sId);
  let docksCount = 0;
  const bList = settlement.buildings || sim.buildings || [];
  for (let i = 0; i < bList.length; i++) {
    const b = bList[i];
    if (b && b.settlementId === sId && (b.buildingType || b.type) === 'dock' && !b.isRuined) {
      docksCount++;
    }
  }
  let vesselsCount = 0;
  const vList = sim.navalSystem?.vessels || [];
  for (let i = 0; i < vList.length; i++) {
    if (vList[i] && vList[i].settlementId === sId) vesselsCount++;
  }

  const tickNow = sim.clock?.tick ?? 0;
  const currentSeason = sim.clock?.getSeason?.() || 'spring';
  const currentWeather = sim.weatherSystem?.currentWeather || 'clear';
  const renown = settlement.culture?.culturalRenown ?? 10;
  const prestigeTier =
    renown >= 55 ? 'Legendary' : renown >= 35 ? 'Illustrious' : renown >= 20 ? 'Flourishing' : 'Nascent';
  const goldenAgeUntil = settlement.culture?.goldenAgeUntil ?? 0;
  const goldenAgeActive = goldenAgeUntil >= tickNow && goldenAgeUntil > 0;
  const goldenAgeRemaining = goldenAgeActive ? Math.max(0, goldenAgeUntil - tickNow) : 0;

  const activeCoalitions: Array<{
    partnerId: number;
    partnerName: string;
    commonEnemyName?: string;
    title?: string;
  }> = [];
  const sMap = sim.settlementSystem?.settlements;
  const seenPartners = new Set<number>();
  for (const t of sim.diplomacySystem?.treaties || []) {
    if (t.type !== 'DEFENSIVE_ALLIANCE' || !Array.isArray(t.settlements) || !t.settlements.includes(sId)) continue;
    const partnerId = t.settlements.find((id: number) => id !== sId);
    if (partnerId == null || seenPartners.has(partnerId)) continue;
    const partner = sMap?.get(partnerId);
    if (!partner || partner.ruined) continue;
    seenPartners.add(partnerId);
    const rel = sim.diplomacySystem?.getRelation?.(sId, partnerId);
    const enemyName =
      t.commonEnemyName || (rel?.commonEnemyId != null ? sMap?.get(rel.commonEnemyId)?.name : undefined);
    activeCoalitions.push({
      partnerId,
      partnerName: partner.name,
      commonEnemyName: enemyName,
      title: t.title,
    });
  }

  const recentDisaster =
    settlement.lastDisasterStruckTick != null && tickNow - settlement.lastDisasterStruckTick <= 180
      ? {
          kind: settlement.lastDisasterKind || 'disaster',
          tick: settlement.lastDisasterStruckTick,
          ticksAgo: Math.max(0, tickNow - settlement.lastDisasterStruckTick),
        }
      : null;

  return {
    kind: 'settlement',
    entity: {
      ...settlement,
      currentTick: tickNow,
      currentSeason,
      currentWeather,
      prestigeTier,
      goldenAgeActive,
      goldenAgeRemaining,
      recentDisaster,
      activeCoalitions,
      age: ageSummary,
      governance: sim.governanceSystem?.getSettlementGovernance?.(sId),
      nuclearProgram,
      guilds,
      fortifications,
      docksCount,
      vesselsCount,
    },
  };
}

export function buildBuildingInspectPayload(sim: any, building: any): InspectedEntityData {
  const sName =
    building.settlementId != null
      ? sim.settlementSystem?.settlements?.get(building.settlementId)?.name ?? null
      : null;
  const upgradeReq =
    typeof sim.getUpgradeRequirements === 'function' ? sim.getUpgradeRequirements(building) : null;
  const tickNow = sim.clock?.tick ?? 0;
  const ruinAgeTicks =
    building.isRuined && building.ruinedAtTick != null
      ? Math.max(0, tickNow - building.ruinedAtTick)
      : 0;

  const bType = building.buildingType || building.type;
  let interredSummaries: any[] | undefined = undefined;
  if (bType === 'cemetery' && Array.isArray(building.interredAgentIds)) {
    interredSummaries = building.interredAgentIds
      .slice()
      .reverse()
      .slice(0, 30)
      .map((aid: number) => {
        const d = typeof sim.getAgentDossier === 'function' ? sim.getAgentDossier(aid) : null;
        if (!d) return null;
        return {
          id: d.id,
          fullName: d.fullName || d.name,
          age: Math.round(d.age ?? 0),
          deathCause: d.deathCause || 'natural causes',
          deathDetail: d.deathDetail || null,
          deathTick: d.deathTick ?? null,
        };
      })
      .filter(Boolean);
  }

  return {
    kind: 'building',
    entity: {
      ...building,
      settlementName: sName,
      currentTick: tickNow,
      ruinAgeTicks,
      ...(interredSummaries ? { interredSummaries } : {}),
    },
    upgradeReq,
  };
}

export function buildAgentInspectPayload(
  sim: any,
  agentOrId: any,
  fallbackEntity?: any
): InspectedEntityData | null {
  const agentId = typeof agentOrId === 'number' ? agentOrId : agentOrId?.id;
  if (agentId == null) return null;

  const live =
    typeof sim._agentById === 'function'
      ? sim._agentById(agentId)
      : sim.agents?.find((a: any) => a.id === agentId);
  const dossier = typeof sim.getAgentDossier === 'function' ? sim.getAgentDossier(agentId) : null;

  if (live && live.alive) {
    return { kind: 'agent', entity: live, dossier };
  }
  if (dossier) {
    return {
      kind: 'agent',
      entity: { ...(fallbackEntity || {}), ...dossier, alive: false },
      dossier,
    };
  }
  if (fallbackEntity) {
    return {
      kind: 'agent',
      entity: { ...fallbackEntity, alive: false },
      dossier: null,
    };
  }
  if (typeof agentOrId === 'object' && agentOrId) {
    return { kind: 'agent', entity: agentOrId, dossier: null };
  }
  return null;
}

export function buildInspectedEntityPayload(
  sim: any,
  currentInspect: InspectedEntityData | null
): InspectedEntityData | null {
  if (!sim || !currentInspect || !currentInspect.entity) return null;

  if (currentInspect.kind === 'agent') {
    return (
      buildAgentInspectPayload(sim, currentInspect.entity.id, currentInspect.entity) || {
        kind: 'agent',
        entity: { ...currentInspect.entity, alive: false },
        dossier: currentInspect.dossier || null,
      }
    );
  }

  if (currentInspect.kind === 'settlement') {
    const updated = sim.settlementSystem?.settlements?.get(currentInspect.entity.id);
    return updated ? buildSettlementInspectPayload(sim, updated) : null;
  }

  if (currentInspect.kind === 'building') {
    const bId = currentInspect.entity.id;
    const stillBuilding = (sim.buildings || []).find((b: any) => b.id === bId);
    return stillBuilding ? buildBuildingInspectPayload(sim, stillBuilding) : null;
  }

  if (currentInspect.kind === 'resource') {
    const rId = currentInspect.entity.id;
    const stillRes = (sim.resources || []).find((r: any) => r.id === rId && !r.destroyed);
    return stillRes ? { kind: 'resource', entity: stillRes } : null;
  }

  return currentInspect;
}

export function buildWorldHudSnapshot(
  sim: any,
  includeSocieties: boolean,
  includeDiplomacy: boolean = true
): WorldHudSnapshot {
  const time: TimeState = sim.clock?.getTime?.() || { days: 0, hours: 0, tick: 0 };

  let food = 0;
  let wood = 0;
  let ore = 0;
  let water = 0;
  const resList = sim.resources;
  const resLen = resList ? resList.length : 0;
  const tickNow = time.tick ?? 0;
  if (
    sim._hudResCache &&
    sim._hudResCacheTick === tickNow &&
    sim._hudResCacheLen === resLen
  ) {
    food = sim._hudResCache.food;
    wood = sim._hudResCache.wood;
    ore = sim._hudResCache.ore;
    water = sim._hudResCache.water;
  } else if (resList) {
    for (let i = 0; i < resLen; i++) {
      const r = resList[i];
      if (r.destroyed) continue;
      if (r.resourceType === 'food') food++;
      else if (r.resourceType === 'wood') wood++;
      else if (r.resourceType === 'ore' || r.resourceType === 'uranium') ore++;
      else if (r.resourceType === 'water') water++;
    }
    sim._hudResCacheTick = tickNow;
    sim._hudResCacheLen = resLen;
    sim._hudResCache = { food, wood, ore, water };
  }
  const total = resLen;

  const settlementMap: Map<number, any> | undefined = sim.settlementSystem?.settlements;
  const societiesCount = settlementMap ? settlementMap.size : 0;
  let societies: SettlementSummary[] | null = null;
  let wars: WarSummary[] = [];
  let treaties: TreatySummary[] = [];
  let relations: RelationSummary[] = [];
  let diplomaticHistory: DiplomaticLogEntry[] = [];

  if (settlementMap) {
    if (includeSocieties) {
      societies = [];
      for (const s of settlementMap.values()) {
        societies.push(buildSettlementSummary(sim, s));
      }
    }

    const diplomacy = sim.diplomacySystem;
    if (diplomacy) {
      const tickNow = sim.clock?.tick ?? 0;
      const activeWars = Array.isArray(diplomacy.activeWars) ? diplomacy.activeWars : [];
      wars = activeWars.map((w: any) => ({
        attackerId: w.attackerId,
        attackerName: w.attackerName,
        defenderId: w.defenderId,
        defenderName: w.defenderName,
        casusBelli: w.casusBelli,
        whySummary: w.whySummary,
        drivers: Array.isArray(w.drivers) ? w.drivers.slice(0, 6) : [],
        warScore: diplomacy.calculateWarScore ? diplomacy.calculateWarScore(w) : 0,
        totalWar: Boolean(w.totalWar),
        frontLine: w.frontLine || null,
        casualties: w.casualties || {},
        plundered: w.plundered || { food: 0, wood: 0, ore: 0 },
      }));

      const rawTreaties = Array.isArray(diplomacy.treaties) ? diplomacy.treaties : [];
      treaties = rawTreaties.map((tr: any) => ({
        title: tr.title || 'Defensive Alliance',
        settlements: Array.isArray(tr.settlements) ? tr.settlements : [],
        coalitionReason: tr.coalitionReason || undefined,
        commonEnemyName: tr.commonEnemyName || undefined,
      }));

      if (includeDiplomacy) {
        const allSettlements = Array.from(settlementMap.values());
        const warheadsArr = new Array<number>(allSettlements.length);
        const ageSys = sim.civilizationAgeSystem;
        for (let i = 0; i < allSettlements.length; i++) {
          warheadsArr[i] = ageSys?.getNuclearProgram?.(allSettlements[i].id)?.warheads || 0;
        }
        const relArr: RelationSummary[] = [];
        for (let i = 0; i < allSettlements.length; i++) {
          for (let j = i + 1; j < allSettlements.length; j++) {
            const s1: any = allSettlements[i];
            const s2: any = allSettlements[j];
            const rel = diplomacy.getRelation(s1.id, s2.id);
            if (rel) {
              const commonEnemyName =
                rel.commonEnemyId != null
                  ? settlementMap.get(rel.commonEnemyId)?.name || undefined
                  : undefined;
              relArr.push({
                s1Id: s1.id,
                s1Name: s1.name,
                s2Id: s2.id,
                s2Name: s2.name,
                status: rel.status,
                score: rel.score,
                sanctioned: (rel.sanctionedUntil || 0) > tickNow,
                commonEnemyName,
                s1Warheads: warheadsArr[i],
                s2Warheads: warheadsArr[j],
              });
            }
          }
        }
        relations = relArr;
        diplomaticHistory = Array.isArray(diplomacy.diplomaticHistory)
          ? diplomacy.diplomaticHistory.slice(0, 40)
          : [];
      }
    }
  }

  const speed = sim.clock?.speed ?? 0;
  const rawChronicle = sim.chronicleSystem?.getHighlights ? sim.chronicleSystem.getHighlights(80) : [];
  const rawSeason = (sim.clock?.getSeason?.() || 'spring') as SeasonSummary['id'];
  const sMeta = SEASON_DISPLAY[rawSeason] || SEASON_DISPLAY.spring;
  const season: SeasonSummary = {
    id: rawSeason,
    name: sMeta.name,
    icon: sMeta.icon,
    year: sim.clock?.getYear?.() || 1,
  };
  const worldSeed = String(sim.worldConfig?.seedInput || sim.seed || '');

  return {
    time,
    season,
    worldSeed,
    agentCount: Array.isArray(sim.agents) ? sim.agents.length : 0,
    births: sim.birthsThisSession || 0,
    deaths: sim.deathsThisSession || 0,
    avgDeathAge: sim.mortalityStats?.averageAgeAtDeath || 0,
    speed,
    isPaused: speed === 0,
    lodStats: sim.lodStats
      ? {
          tier0: sim.lodStats.tier0,
          tier1: sim.lodStats.tier1,
          tier2: sim.lodStats.tier2,
          avgTickMs: sim.lodStats.avgTickMs || 0,
        }
      : null,
    weather: sim.weatherSystem ? sim.weatherSystem.getWeatherInfo() : null,
    dominantAge: sim.civilizationAgeSystem ? sim.civilizationAgeSystem.getDominantAge() : null,
    resources: { food, wood, ore, water, total },
    societiesCount,
    societies,
    wars,
    treaties,
    relations,
    diplomaticHistory,
    chronicleEntries: Array.isArray(rawChronicle) ? rawChronicle : [],
    activeCrises: sim.crisisSystem ? sim.crisisSystem.getActiveCrises() : [],
  };
}
