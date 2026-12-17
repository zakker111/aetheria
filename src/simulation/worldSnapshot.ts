import {
  ChronicleEntrySummary,
  CrisisSummary,
  DiplomaticLogEntry,
  DramaHeadlineItem,
  DramaHeadlineTone,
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
  dramaHeadlines: DramaHeadlineItem[];
  activeClashCount: number;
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
    governance: sim.governanceSystem?.getSettlementGovernance?.(s.id, { includeCatalog: false }),
    politics: sim.politicsSystem?.getSettlementPolitics?.(s.id) ?? null,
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
    commonEnemyId?: number;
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
    const commonEnemyId = t.commonEnemyId ?? rel?.commonEnemyId ?? undefined;
    const enemyName =
      t.commonEnemyName || (commonEnemyId != null ? sMap?.get(commonEnemyId)?.name : undefined);
    activeCoalitions.push({
      partnerId,
      partnerName: partner.name,
      commonEnemyId,
      commonEnemyName: enemyName,
      title: t.title,
    });
  }

  const dynId = sim.dynastySystem?.settlementDynastyMap?.get?.(sId) ?? null;
  const dyn = dynId != null ? sim.dynastySystem?.dynasties?.get?.(dynId) : null;
  const monarchAgent =
    (dyn?.monarchId != null ? sim._agentById?.(dyn.monarchId) : null) ||
    (settlement.leadership
      ? (sim.agents || []).find(
          (a: any) => a && a.alive && a.settlementId === sId && a.name === settlement.leadership
        )
      : null);

  const overlordRefId = settlement.overlordId ?? settlement.tributeTo;
  const overlordName =
    overlordRefId != null ? sMap?.get?.(overlordRefId)?.name ?? null : null;

  const activeWars = (sim.diplomacySystem?.activeWars || [])
    .filter((w: any) => w && (w.attackerId === sId || w.defenderId === sId))
    .map((w: any) => {
      const isAttacker = w.attackerId === sId;
      const enemyId = isAttacker ? w.defenderId : w.attackerId;
      const enemyName = isAttacker ? w.defenderName : w.attackerName;
      return {
        id: w.id ?? `${w.attackerId}_${w.defenderId}`,
        attackerId: w.attackerId,
        defenderId: w.defenderId,
        title: w.title || `${w.attackerName}–${w.defenderName} War`,
        enemyId,
        enemyName,
        role: isAttacker ? 'Attacker' : 'Defender',
        warScore: sim.diplomacySystem?.calculateWarScore ? sim.diplomacySystem.calculateWarScore(w) : 0,
        frontLine: w.frontLine || null,
      };
    });

  const tradePartners: Array<{
    routeId: string;
    partnerId: number;
    partnerName: string;
    transportMode: 'land' | 'barge';
    tripsCompleted: number;
    cargoMoved: number;
    lastResource: string | null;
    status: string;
  }> = [];
  for (const r of sim.tradeSystem?.tradeRoutes || []) {
    if (!r || (r.from !== sId && r.to !== sId)) continue;
    const partnerId = r.from === sId ? r.to : r.from;
    const partner = sMap?.get?.(partnerId);
    if (!partner || partner.ruined) continue;
    const rel = sim.diplomacySystem?.getRelation?.(sId, partnerId);
    const status = !r.active
      ? 'Paused'
      : rel?.status === 'war'
        ? 'Disrupted'
        : (rel?.sanctionedUntil || 0) > tickNow
          ? 'Sanctioned'
          : 'Active';
    tradePartners.push({
      routeId: r.id,
      partnerId,
      partnerName: partner.name,
      transportMode: r.transportMode === 'barge' ? 'barge' : 'land',
      tripsCompleted: r.tripsCompleted || 0,
      cargoMoved: Math.round(r.cargoMoved || 0),
      lastResource: r.lastResource || null,
      status,
    });
  }

  // Notable living citizens for instant cross-navigation
  const notableAgents: Array<{ id: number; name: string; role: string }> = [];
  const seenNotables = new Set<number>();
  const pushNotable = (ag: any, role: string) => {
    if (!ag || !ag.alive || seenNotables.has(ag.id)) return;
    seenNotables.add(ag.id);
    notableAgents.push({
      id: ag.id,
      name: `${ag.name || 'Citizen'}${ag.surname && !String(ag.name || '').includes(ag.surname) ? ` ${ag.surname}` : ''}`,
      role,
    });
  };
  if (monarchAgent) pushNotable(monarchAgent, dyn?.monarchTitle || settlement.leadershipTitle || 'Ruler');
  if (dyn?.heirId != null) pushNotable(sim._agentById?.(dyn.heirId), 'Royal Heir');
  let bestHero: any = null;
  let bestCrafter: any = null;
  let bestScholar: any = null;
  let farmers = 0;
  let gatherers = 0;
  let hunters = 0;
  let lumberjacks = 0;
  let craftsmen = 0;
  for (const aid of settlement.agentIds || []) {
    const a = sim._agentById?.(aid);
    if (!a || !a.alive) continue;
    if (a.job === 'farmer') farmers++;
    else if (a.job === 'gatherer') gatherers++;
    else if (a.job === 'hunter') hunters++;
    else if (a.job === 'lumberjack') lumberjacks++;
    else if (a.job === 'craftsman') craftsmen++;
    if ((a.kills || 0) > 0 && (!bestHero || (a.kills || 0) > (bestHero.kills || 0))) bestHero = a;
    if (a.job === 'craftsman' && (!bestCrafter || (a.buildingsBuilt || 0) > (bestCrafter.buildingsBuilt || 0))) bestCrafter = a;
    if ((a.job === 'scholar' || a.job === 'priest') && !bestScholar) bestScholar = a;
  }
  if (bestHero) pushNotable(bestHero, `Champion · ${bestHero.kills} kills`);
  if (bestCrafter) pushNotable(bestCrafter, 'Master Artisan');
  if (bestScholar) pushNotable(bestScholar, bestScholar.job === 'priest' ? 'High Priest' : 'Chief Scholar');

  let farms = 0;
  let windmills = 0;
  let granaries = 0;
  for (let i = 0; i < bList.length; i++) {
    const b = bList[i];
    if (!b || b.settlementId !== sId || b.isRuined || !b.complete) continue;
    const bt = b.buildingType || b.type;
    if (bt === 'farm') farms++;
    else if (bt === 'windmill') windmills++;
    else if (bt === 'granary') granaries++;
  }
  let fishingBoats = 0;
  for (let i = 0; i < vList.length; i++) {
    if (vList[i] && vList[i].settlementId === sId && vList[i].kind === 'fishing') fishingBoats++;
  }
  const pop = settlement.population || settlement.agentIds?.size || 0;
  const foodProd = Math.round(farmers * 18 + gatherers * 12 + hunters * 14 + fishingBoats * 16 + farms * 6 + windmills * 8);
  const foodCons = Math.max(1, Math.round(pop * 1.4 + (pop >= 12 ? 4 : 0) - Math.min(pop * 0.35, granaries * 4)));
  const ledger = sim.tradeSystem?.settlementLedger?.get?.(sId) || { exports: 0, imports: 0 };
  const wsSummary = sim.craftingSystem?.getWorkshopSummary?.(sId);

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
      activeWars,
      tradePartners,
      notableAgents: notableAgents.slice(0, 4),
      monarchId: monarchAgent?.id ?? dyn?.monarchId ?? sim.politicsSystem?.getSettlementPolitics?.(sId)?.sovereignId ?? null,
      monarchName: dyn?.monarchName || settlement.leadership || null,
      dynastyId: dyn?.id ?? null,
      dynastyName: dyn?.name ?? null,
      heirId: dyn?.heirId ?? null,
      heirName: dyn?.heirName ?? null,
      overlordName,
      economySummary: {
        foodNetPerYear: foodProd - foodCons,
        foodProducedPerYear: foodProd,
        foodConsumedPerYear: foodCons,
        woodPerYear: lumberjacks * 16 - (pop >= 6 ? 4 + Math.floor(pop / 18) * 4 : 1),
        craftedTotal: wsSummary?.totalCrafted || 0,
        workshopsCount: wsSummary?.totalWorkshops || 0,
        activeWorkshops: wsSummary?.activeWorkshops || 0,
        exports: Math.round(ledger.exports || 0),
        imports: Math.round(ledger.imports || 0),
        craftsmenCount: craftsmen,
      },
      age: ageSummary,
      governance: sim.governanceSystem?.getSettlementGovernance?.(sId, { includeCatalog: false }),
      politics: sim.politicsSystem?.getSettlementPolitics?.(sId) ?? null,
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

export function buildVesselInspectPayload(sim: any, vessel: any): InspectedEntityData | null {
  if (!sim || !vessel) return null;
  const sMap = sim.settlementSystem?.settlements;
  const home = vessel.settlementId != null ? sMap?.get?.(vessel.settlementId) : null;
  const target = vessel.targetSettlementId != null ? sMap?.get?.(vessel.targetSettlementId) : null;
  const ageInfo =
    vessel.eraId != null
      ? sim.civilizationAgeSystem?.getSettlementAgeSummary?.(vessel.settlementId)
      : null;

  return {
    kind: 'vessel',
    entity: {
      ...vessel,
      settlementName: home?.name || null,
      targetSettlementName: target?.name || null,
      factionColor: vessel.bannerColor || home?.factionColor || '#38bdf8',
      eraName: ageInfo?.name || null,
      eraIcon: ageInfo?.icon || null,
      alive: !vessel._sunk,
    },
  };
}

export function buildWarbandInspectPayload(sim: any, warband: any): InspectedEntityData | null {
  if (!sim || !warband) return null;
  const sMap = sim.settlementSystem?.settlements;
  const home = warband.settlementId != null ? sMap?.get?.(warband.settlementId) : null;
  const target = warband.targetSettlementId != null ? sMap?.get?.(warband.targetSettlementId) : null;
  const soldierIds: number[] = Array.isArray(warband.soldiers) ? warband.soldiers : [];
  let sumX = 0;
  let sumY = 0;
  let hpSum = 0;
  let maxHpSum = 0;
  let aliveCount = 0;
  let commanderName: string | null = null;
  const soldiersList: Array<{
    id: number;
    name: string;
    combatRole: string;
    weaponType: string;
    hp: number;
    maxHp: number;
    kills: number;
    isCommander: boolean;
  }> = [];

  for (let i = 0; i < soldierIds.length; i++) {
    const sid = soldierIds[i];
    const ag =
      typeof sim._agentById === 'function'
        ? sim._agentById(sid)
        : sim.agents?.find((a: any) => a && a.id === sid);
    if (!ag || !ag.alive) continue;
    aliveCount++;
    sumX += ag.x || 0;
    sumY += ag.y || 0;
    const hp = Math.round(ag.combat?.health ?? ag.health ?? 100);
    const maxHp = Math.round(ag.combat?.maxHealth ?? ag.maxHealth ?? 100);
    hpSum += hp;
    maxHpSum += maxHp;
    const isCommander = ag.id === warband.commanderId;
    const fullName = ag.fullName || `${ag.name || 'Soldier'}${ag.surname ? ` ${ag.surname}` : ''}`;
    if (isCommander) commanderName = fullName;
    if (soldiersList.length < 18) {
      soldiersList.push({
        id: ag.id,
        name: fullName,
        combatRole: ag.combatRole || 'warrior',
        weaponType: ag.combat?.weaponType || 'unarmed',
        hp,
        maxHp,
        kills: ag.kills || 0,
        isCommander,
      });
    }
  }

  const cx = aliveCount > 0 ? sumX / aliveCount : (warband.centroidX ?? warband.x ?? home?.center?.x ?? 0);
  const cy = aliveCount > 0 ? sumY / aliveCount : (warband.centroidY ?? warband.y ?? home?.center?.y ?? 0);
  const avgHpPct = maxHpSum > 0 ? Math.round((hpSum / maxHpSum) * 100) : 100;

  return {
    kind: 'warband',
    entity: {
      ...warband,
      name: `${warband.settlementName || home?.name || 'Realm'} Warband #${warband.id}`,
      x: cx,
      y: cy,
      centroidX: cx,
      centroidY: cy,
      settlementName: warband.settlementName || home?.name || null,
      targetSettlementName: target?.name || null,
      factionColor: warband.bannerColor || home?.factionColor || '#ef4444',
      commanderName,
      soldierCount: aliveCount || soldierIds.length,
      avgHpPct,
      soldiersList,
      alive: Boolean(warband.active && warband.state !== 'destroyed'),
    },
  };
}

export function buildAnimalInspectPayload(sim: any, animal: any): InspectedEntityData | null {
  if (!sim || !animal) return null;
  const w = sim.world;
  const tx = Math.max(0, Math.min((w?.width || 160) - 1, Math.floor(animal.x || 0)));
  const ty = Math.max(0, Math.min((w?.height || 160) - 1, Math.floor(animal.y || 0)));
  const biome = w?.biome ? w.biome[ty * (w.width || 160) + tx] || 'plains' : 'plains';

  const speciesLabels: Record<string, string> = {
    deer: 'Forest Deer',
    boar: 'Wild Boar',
    wolf: 'Timber Wolf',
  };
  let nearbyHerd = 0;
  const allAnimals = sim.animalSystem?.animals || [];
  for (let i = 0; i < allAnimals.length; i++) {
    const other = allAnimals[i];
    if (!other || !other.alive || other.id === animal.id || other.species !== animal.species) continue;
    if (Math.hypot((other.x || 0) - (animal.x || 0), (other.y || 0) - (animal.y || 0)) <= 12) {
      nearbyHerd++;
    }
  }

  return {
    kind: 'animal',
    entity: {
      ...animal,
      name: speciesLabels[animal.species] || 'Wild Beast',
      hostile: animal.species === 'wolf',
      biome,
      nearbyHerd,
      stateLabel:
        (animal.fleeingTicks || 0) > 0
          ? 'Fleeing Danger'
          : (animal.migrateTicks || 0) > 0
            ? 'Migrating'
            : animal.species === 'wolf' && (animal.attackCooldown || 0) > 0
              ? 'Stalking Prey'
              : 'Foraging Wilds',
    },
  };
}

export function buildTrainInspectPayload(sim: any, train: any): InspectedEntityData | null {
  if (!sim || !train || train.state === 'wrecked') return null;
  const sMap = sim.settlementSystem?.settlements;
  const origin = train.originSettlementId != null ? sMap?.get?.(train.originSettlementId) : null;
  const target = train.targetSettlementId != null ? sMap?.get?.(train.targetSettlementId) : null;
  const ageInfo =
    train.originSettlementId != null
      ? sim.civilizationAgeSystem?.getSettlementAgeSummary?.(train.originSettlementId)
      : null;
  const eraId = train.eraId ?? ageInfo?.id ?? 7;

  return {
    kind: 'train',
    entity: {
      ...train,
      originName: train.originName || origin?.name || 'Origin Depot',
      targetName: train.targetName || target?.name || 'Destination Depot',
      factionColor: train.factionColor || origin?.factionColor || '#f59e0b',
      eraId,
      tierLabel: eraId >= 9 ? 'Electric Maglev' : 'Steam Freight',
      alive: train.state !== 'wrecked',
    },
  };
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

  if (currentInspect.kind === 'vessel') {
    const vId = currentInspect.entity.id;
    const liveVessel = (sim.navalSystem?.vessels || []).find((v: any) => v && v.id === vId && !v._sunk);
    return liveVessel ? buildVesselInspectPayload(sim, liveVessel) : null;
  }

  if (currentInspect.kind === 'warband') {
    const wbId = currentInspect.entity.id;
    const liveWb = sim.warfareSystem?.warbands?.get?.(wbId);
    return liveWb && liveWb.active && liveWb.state !== 'destroyed'
      ? buildWarbandInspectPayload(sim, liveWb)
      : null;
  }

  if (currentInspect.kind === 'animal') {
    const aId = currentInspect.entity.id;
    const liveAnimal = (sim.animalSystem?.animals || []).find((a: any) => a && a.id === aId && a.alive);
    return liveAnimal ? buildAnimalInspectPayload(sim, liveAnimal) : null;
  }

  if (currentInspect.kind === 'train') {
    const tId = currentInspect.entity.id;
    const liveTrain = (sim.infrastructureSystem?.railConvoys || []).find(
      (c: any) => c && c.id === tId && c.state !== 'wrecked'
    );
    return liveTrain ? buildTrainInspectPayload(sim, liveTrain) : null;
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

  let activeClashCount = 0;
  const warbandsMap = sim.warfareSystem?.warbands;
  if (warbandsMap) {
    for (const wb of warbandsMap.values()) {
      if (!wb || !wb.active) continue;
      if (wb.state === 'engaging' || wb.state === 'clashing' || wb.state === 'sieging' || wb.state === 'breaching') {
        activeClashCount++;
      }
    }
  }
  const vessels = sim.navalSystem?.vessels;
  if (Array.isArray(vessels)) {
    for (let i = 0; i < vessels.length; i++) {
      const v = vessels[i];
      if (v && v.kind === 'warship' && (v.state === 'engaging' || v.state === 'bombarding')) {
        activeClashCount++;
      }
    }
  }
  if (activeClashCount === 0 && Array.isArray(sim.warfareSystem?.combatEffects)) {
    const effs = sim.warfareSystem.combatEffects;
    for (let i = 0; i < effs.length; i++) {
      const t = effs[i]?.type;
      if (t === 'crit_slash' || t === 'blood_hit' || t === 'clash' || t === 'explosion' || t === 'bomb_blast' || t === 'nuke') {
        activeClashCount = 1;
        break;
      }
    }
  }

  return {
    time,
    season,
    worldSeed,
    agentCount: sim.agentsFrame?.count ?? (Array.isArray(sim.agents) ? sim.agents.length : 0),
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
    dramaHeadlines: buildDramaHeadlines(sim),
    activeClashCount,
  };
}

export function buildDramaHeadlines(sim: any): DramaHeadlineItem[] {
  const entries = sim?.chronicleSystem?.entries;
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const sMap: Map<number, any> | undefined = sim?.settlementSystem?.settlements;
  const tail = entries.slice(-64);
  const out: DramaHeadlineItem[] = [];

  for (let i = 0; i < tail.length; i++) {
    const e = tail[i];
    if (!e || typeof e.id !== 'number' || !e.text) continue;
    const kind = String(e.kind || '');
    const txt = String(e.text);

    let categoryLabel: string | null = null;
    let tone: DramaHeadlineTone = 'amber';
    let icon = e.icon || '📜';

    if (kind === 'war') {
      if (
        /NUCLEAR|SAM INTERCEPTION|declared war|Succession Crisis|Urban Uprising|VASSAL REBELLION|captured/i.test(txt)
      ) {
        categoryLabel = /Succession Crisis/i.test(txt)
          ? 'Succession Crisis'
          : /Urban Uprising|VASSAL REBELLION/i.test(txt)
            ? 'Rebellion'
            : /SAM INTERCEPTION/i.test(txt)
              ? 'Air Defense'
              : 'War Flashpoint';
        tone = 'crimson';
        icon = e.icon || '⚔️';
      }
    } else if (kind === 'peace') {
      if (/allies|made peace|crushed/i.test(txt)) {
        categoryLabel = /allies/i.test(txt) ? 'Grand Alliance' : 'Peace Treaty';
        tone = 'sky';
        icon = e.icon || '🕊️';
      }
    } else if (kind === 'ruin') {
      if (/NUCLEAR STRIKE|razed|TOTAL COLLAPSE|abandoned/i.test(txt)) {
        categoryLabel = /NUCLEAR STRIKE/i.test(txt) ? 'Atomic Strike' : 'Realm Fallen';
        tone = 'crimson';
        icon = e.icon || '🏚️';
      }
    } else if (kind === 'politics') {
      if (/COUP|REVOLUTION|VASSAL REBELLION|dramatic upset|Ballot/i.test(txt)) {
        categoryLabel = /COUP/i.test(txt)
          ? 'Regime Coup'
          : /REVOLUTION/i.test(txt)
            ? 'Revolution'
            : /VASSAL/i.test(txt)
              ? 'Vassal Revolt'
              : 'Historic Ballot';
        tone = /COUP|REVOLUTION|VASSAL/i.test(txt) ? 'crimson' : 'sky';
        icon = e.icon || '🦅';
      }
    } else if (kind === 'dynasty') {
      if (/Usurpation|Royal Union|ascended the throne/i.test(txt)) {
        categoryLabel = /Usurpation/i.test(txt) ? 'Throne Usurped' : 'Royal Dynasty';
        tone = /Usurpation/i.test(txt) ? 'crimson' : 'amber';
        icon = e.icon || '👑';
      }
    } else if (kind === 'wonder') {
      if (/monument|wonder|circle|library|spire|colossus|observatory|ziggurat|oracle|completed|stage/i.test(txt)) {
        categoryLabel = 'Great Wonder';
        tone = 'amber';
        icon = e.icon || '🏛️';
      }
    } else if (kind === 'plague' || kind === 'famine') {
      categoryLabel = kind === 'plague' ? 'Plague Outbreak' : 'Famine Crisis';
      tone = 'crimson';
      icon = kind === 'plague' ? '☠️' : '🥀';
    } else if (kind === 'founding') {
      if (/founded|broke away|pioneers|resettled/i.test(txt)) {
        categoryLabel = 'New Frontier';
        tone = 'emerald';
        icon = e.icon || '🏕️';
      }
    } else if (kind === 'figure') {
      categoryLabel = 'Great Figure';
      tone = 'amber';
      icon = e.icon || '⭐';
    }

    if (!categoryLabel) continue;

    const resolvedSid =
      e.settlementId ??
      e.attackerId ??
      e.defenderId ??
      (Array.isArray(e.settlementIds) ? e.settlementIds[0] : null) ??
      null;
    const settlement = resolvedSid != null ? sMap?.get?.(resolvedSid) : null;
    const agent = e.agentId != null ? sim._agentById?.(e.agentId) : null;
    const x =
      typeof e.x === 'number'
        ? e.x
        : typeof e.frontLine?.x === 'number'
          ? e.frontLine.x
          : typeof settlement?.center?.x === 'number'
            ? settlement.center.x
            : typeof agent?.x === 'number'
              ? agent.x
              : null;
    const y =
      typeof e.y === 'number'
        ? e.y
        : typeof e.frontLine?.y === 'number'
          ? e.frontLine.y
          : typeof settlement?.center?.y === 'number'
            ? settlement.center.y
            : typeof agent?.y === 'number'
              ? agent.y
              : null;

    if (typeof x !== 'number' || typeof y !== 'number') continue;

    out.push({
      id: e.id,
      tick: e.tick ?? 0,
      year: e.year ?? Math.floor((e.tick ?? 0) / 400) + 1,
      icon,
      categoryLabel,
      title: txt,
      tone,
      x,
      y,
      settlementId: resolvedSid,
      settlementName: e.settlementName || settlement?.name || null,
      agentId: e.agentId ?? null,
    });
  }

  out.sort((a, b) => a.id - b.id);
  return out.slice(-8);
}
