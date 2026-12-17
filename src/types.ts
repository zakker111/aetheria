export type ToolType =
  | 'inspect'
  | 'spawn_agent'
  | 'create_food'
  | 'create_water'
  | 'create_wood'
  | 'create_ore'
  | 'create_iron_mountain'
  | 'create_uranium_mountain'
  | 'create_bounty'
  | 'build_house'
  | 'build_workshop'
  | 'build_farm'
  | 'build_temple'
  | 'build_shrine'
  | 'build_church'
  | 'build_cemetery'
  | 'build_dock'
  | 'build_bridge'
  | 'build_wall'
  | 'build_tower'
  | 'rain'
  | 'lightning'
  | 'douse'
  | 'blizzard'
  | 'flood'
  | 'quake'
  | 'declare_war'
  | 'rally_army'
  | 'enforce_peace'
  | 'bless'
  | 'inspire_faith'
  | 'inspire_wonder'
  | 'raise_terrain'
  | 'lower_terrain'
  | 'nuke'
  | 'smite'
  | 'remove';

export type TerrainProfile = 'continents' | 'archipelago' | 'highlands';
export type ResourceRichness = 'sparse' | 'balanced' | 'abundant';
export type MapOverlayMode =
  | 'standard'
  | 'diplomacy'
  | 'epochs'
  | 'trade_naval'
  | 'density'
  | 'prosperity'
  | 'creed';

export interface LensSummaryTelemetry {
  mode: MapOverlayMode;
  tick: number;
  paused: boolean;
  totalPop: number;
  activeRealms: number;
  activeWars: number;
  alliances: number;
  topEpochName: string;
  topEpochIcon: string;
  tradeRoutes: number;
  vesselsCount: number;
  denseClusters: number;
  prosperousCount: number;
  strainedCount: number;
  famineCount: number;
  goldenAgeCount: number;
  creedCount: number;
  schismCount: number;
  dominantCreedName: string;
  dominantCreedIcon: string;
  dominantCreedColor: string;
  badgeCount: number;
}

export type ScenarioPresetId =
  | 'warring'
  | 'island_armada'
  | 'atomic_cold_war'
  | 'golden_builders'
  | 'shattered_tribes';

export interface WorldConfig {
  seedInput: string;
  width: number;
  height: number;
  terrainProfile: TerrainProfile;
  resourceRichness: ResourceRichness;
  startingSettlements: number;
  startingEpoch?: number;
  maxAgents?: number;
  disastersEnabled: boolean;
  scenarioPreset?: ScenarioPresetId;
}

export interface SeasonSummary {
  id: 'spring' | 'summer' | 'autumn' | 'winter';
  name: string;
  icon: string;
  year: number;
}

export interface TimeState {
  days: number;
  hours: number;
  tick: number;
}

export interface ResourceSummary {
  food: number;
  wood: number;
  ore: number;
  water: number;
  total: number;
}

export interface NuclearInfraSummary {
  hasFactory: boolean;
  hasResearchLab: boolean;
  hasNuclearPlant: boolean;
  hasMissileSilo: boolean;
  hasRadar?: boolean;
  deterrenceDisrupted?: boolean;
  deterrenceDisruptedUntil?: number;
  deterrenceDisruptedReason?: string | null;
  factoryCount?: number;
  labCount?: number;
  plantCount?: number;
  siloCount?: number;
  radarCount?: number;
  fusionCount?: number;
  dataHubCount?: number;
  canEnrich: boolean;
  canLaunch: boolean;
}

export interface NuclearProgramSummary {
  unlocked: boolean;
  progress: number;
  warheads: number;
  totalStrikes: number;
  doctrine?: string;
  deterrenceDisruptedUntil?: number;
  deterrenceDisruptedReason?: string | null;
  infra?: NuclearInfraSummary;
}

export interface WonderSummary {
  key: string;
  name: string;
  icon: string;
  eraId: number;
  buffKey: string;
  buffLabel: string;
  stage: number;
  maxStage: number;
  progress: number;
  complete: boolean;
}

export interface GuildSummary {
  unlocked: { merchant: boolean; masons: boolean; shadows: boolean };
  influence: { merchant: number; masons: number; shadows: number };
  counterIntelUntil: number;
  opsSuccess: number;
  opsDetected: number;
}

export interface EspionageOpEntry {
  id: number;
  tick: number;
  opType: string;
  fromId: number;
  fromName: string;
  targetId: number;
  targetName: string;
  success: boolean;
  detected: boolean;
  title: string;
  what: string;
  why: string;
  drivers: string[];
  x?: number | null;
  y?: number | null;
}

export interface ChronicleEntrySummary {
  id: number;
  tick: number;
  date: string;
  kind: string;
  eraId?: number;
  eraName?: string;
  text: string;
  icon?: string;
  x?: number;
  y?: number;
  agentId?: number;
  killerId?: number;
  victimId?: number;
  builderId?: number;
  buildingId?: number;
  settlementId?: number;
  settlementName?: string;
}

export type DramaHeadlineTone = 'crimson' | 'amber' | 'sky' | 'emerald';

export interface DramaHeadlineItem {
  id: number;
  tick: number;
  year: number;
  icon: string;
  categoryLabel: string;
  title: string;
  tone: DramaHeadlineTone;
  x?: number | null;
  y?: number | null;
  settlementId?: number | null;
  settlementName?: string | null;
  agentId?: number | null;
}

export interface FortificationSummary {
  hasWalls: boolean;
  tierKey: string;
  tierName: string;
  totalSegments: number;
  intactWalls: number;
  gates: number;
  intactGates: number;
  breaches: number;
  towers: number;
  defenseMultiplier: number;
}

export interface SettlementHistoryEntry {
  id: number;
  tick: number;
  date: string;
  category: string;
  icon: string;
  title: string;
  detail: string;
  eraId?: number;
  eraName?: string;
  x?: number;
  y?: number;
}

export interface SettlementSummary {
  id: number;
  name: string;
  tier: string;
  tierIcon: string;
  population: number;
  center: { x: number; y: number };
  stockpile: { food: number; wood: number; ore: number; stone?: number };
  leadership?: string;
  leadershipTitle?: string;
  buildingsCount: number;
  history?: SettlementHistoryEntry[];
  age?: {
    id: number;
    key?: string;
    name: string;
    eraBand?: string;
    icon: string;
    color: string;
    doctrine?: string;
    description: string;
    monumentName?: string;
    monumentProgress?: number;
    hasMonument?: boolean;
    wonder?: WonderSummary | null;
    wonderBuffs?: { completedKeys: string[] };
    knowledgePoints?: number;
    knowledgePerDay?: number;
    scholarCount?: number;
    scholarFocus?: boolean;
    knowledgeSources?: { base: number; scholars: number; buildings: number; multiplier: number };
    nextRequirements?: {
      nextAge?: { id: number; name: string; icon: string; color: string } | null;
      isMaxEpoch?: boolean;
      popCurrent?: number;
      popTarget?: number;
      foodCurrent?: number;
      foodTarget?: number;
      woodCurrent?: number;
      woodTarget?: number;
      oreCurrent?: number;
      oreTarget?: number;
      buildingsCurrent?: number;
      buildingsTarget?: number;
      workshopsCurrent?: number;
      workshopsTarget?: number;
      knowledgeCurrent?: number;
      knowledgeTarget?: number;
      knowledgePerDay?: number;
      civicReady?: boolean;
      knowledgeReady?: boolean;
    };
  };
  governance?: GovernanceSummary;
  politics?: PoliticsSummary | null;
  nuclearProgram?: NuclearProgramSummary;
  guilds?: GuildSummary;
  fortifications?: FortificationSummary;
  culture?: {
    symbol?: string;
    ethos?: string;
    festivalsHeld?: number;
    culturalRenown?: number;
    prestigeTier?: string;
    goldenAgeUntil?: number;
    goldenAgeCount?: number;
    values?: {
      industriousness?: number;
      cooperation?: number;
      spirituality?: number;
      belligerence?: number;
      traditionalism?: number;
    };
    traditions?: string[];
  };
  growthTrend?: string;
}

export interface AgentAmbitionSummary {
  id: string;
  label: string;
  icon: string;
  summary: string;
  progress: number;
  loyalty?: number;
}

export interface CourtLordSummary {
  agentId: number;
  agentName: string;
  officeKey: string;
  officeTitle: string;
  policyOffice?: string;
  lawId?: string | null;
  lawName?: string | null;
  pillar?: string;
  lastVote?: 'Aye' | 'Nay' | string | null;
  ambitionId: string;
  ambitionLabel: string;
  ambitionIcon: string;
  loyalty: number;
  progress: number;
}

export interface CouncilDecreeSummary {
  id: string;
  title: string;
  icon: string;
  kind: string;
  passed: boolean;
  ayes: number;
  nays: number;
  issuedTick: number;
  expiresAtTick: number;
  ticksRemaining?: number;
  summary: string;
  modifiers?: Record<string, number> | null;
}

export interface CouncilSessionSummary {
  tick: number;
  councilName: string;
  councilIcon: string;
  decreeId: string;
  decreeTitle: string;
  icon: string;
  kind: string;
  passed: boolean;
  ayes: number;
  nays: number;
  reason?: string;
  summary: string;
  votes?: Array<{
    agentId: number;
    agentName: string;
    officeTitle: string;
    policyOffice?: string;
    vote: string;
  }>;
}

export interface VassalSummary {
  settlementId: number;
  settlementName: string;
  vassalLordId?: number | null;
  vassalLordName?: string | null;
  vassalTitle?: string;
  fealty: number;
  ambitionLabel?: string | null;
  ambitionIcon?: string | null;
  rebellious: boolean;
}

export interface PoliticsSummary {
  settlementId: number;
  regimeKind: 'tribal' | 'monarchy' | 'republic' | 'democracy' | 'dictatorship' | string;
  regimeLabel: string;
  councilName?: string;
  councilIcon?: string;
  councilStyle?: string;
  tribuneTitle?: string;
  councilUnity?: number;
  activeDecree?: CouncilDecreeSummary | null;
  lastCouncilSession?: CouncilSessionSummary | null;
  sovereignId: number | null;
  sovereignName: string;
  sovereignTitle: string;
  sovereignAmbition?: AgentAmbitionSummary | null;
  rulingParty: string;
  termCount: number;
  electionInterval: number;
  nextElectionTick: number;
  ticksUntilElection: number;
  lastElection?: {
    termNumber: number;
    tick: number;
    regimeKind: string;
    winnerId: number;
    winnerName: string;
    winnerParty: string;
    voteShare: number;
    runnerUpId?: number | null;
    runnerUpName?: string | null;
    runnerUpShare?: number;
    isUpset?: boolean;
    reason?: string;
  } | null;
  regimeGrip: number;
  undergroundOpposition: number;
  courtLords: CourtLordSummary[];
  overlord?: {
    overlordId: number;
    overlordName: string;
    vassalTitle: string;
    fealty: number;
    vassalLordId?: number | null;
    vassalLordName?: string | null;
    vassalAmbition?: AgentAmbitionSummary | null;
  } | null;
  vassals: VassalSummary[];
}

export interface GovernanceSummary {
  governmentId: string;
  governmentName: string;
  governmentIcon: string;
  governmentDescription: string;
  regimeKind?: string;
  regimeLabel?: string;
  councilName?: string;
  councilIcon?: string;
  councilStyle?: string;
  tribuneTitle?: string;
  regimeSinceTick?: number;
  regimeChangeReason?: string | null;
  epochId: number;
  unrest: number;
  playerLocked: boolean;
  laws: Record<string, { id: string; slot: string; slotLabel: string; name: string; officeTitle?: string; icon: string; minEra: number; description: string }>;
  modifiers: {
    knowledgeMult: number;
    foodMult: number;
    craftMult: number;
    tradeMult: number;
    combatDamageMult: number;
    wonderMult: number;
    unrestDelta: number;
    squadBonus: number;
    airDefenseBonus: number;
  };
  availableGovernments?: Array<{
    id: string;
    name: string;
    icon: string;
    minEra: number;
    regimeKind?: string;
    regimeLabel?: string;
    councilName?: string;
    councilIcon?: string;
    unlocked: boolean;
    description: string;
  }>;
  availableLawSlots?: Array<{
    key: string;
    label: string;
    icon: string;
    seatKey?: string;
    selectedId: string;
    options: Array<{ id: string; name: string; officeTitle?: string; minEra: number; unlocked: boolean; description: string }>;
  }>;
}

export interface CrisisSummary {
  instanceId: number;
  crisisId: string;
  name: string;
  icon: string;
  minEra: number;
  description: string;
  targetSettlementId: number | null;
  targetSettlementName: string;
  startedAtTick: number;
  endsAtTick: number;
  mitigation: number;
  counterplayCost: Record<string, number>;
  counterplayLabel: string;
  countermeasured: boolean;
  resolved: boolean;
}

export type ScenarioMode = 'modern_nuclear' | 'warring' | ScenarioPresetId;

export interface WarSummary {
  attackerId: number;
  attackerName: string;
  defenderId: number;
  defenderName: string;
  casusBelli: string;
  whySummary?: string;
  drivers?: string[];
  warScore?: number;
  totalWar?: boolean;
  frontLine?: { x: number; y: number } | null;
  casualties: { [settlementId: number]: number };
  plundered: { food: number; wood: number; ore: number };
}

export interface TreatySummary {
  title: string;
  settlements: [number, number];
  coalitionReason?: string;
  commonEnemyName?: string;
}

export interface RelationSummary {
  s1Id: number;
  s1Name: string;
  s2Id: number;
  s2Name: string;
  status: 'alliance' | 'war' | 'tension' | 'peace';
  score: number;
  sanctioned?: boolean;
  commonEnemyName?: string;
  s1Warheads?: number;
  s2Warheads?: number;
}

export interface DiplomaticLogEntry {
  id: number;
  tick: number;
  type: string;
  outcome: string;
  title: string;
  what: string;
  why: string;
  drivers: string[];
  actors: number[];
  actorNames: string[];
  x?: number | null;
  y?: number | null;
}

export interface AgentLifeEvent {
  tick: number;
  year: number;
  kind: string;
  icon?: string;
  text: string;
  milestone?: boolean;
  eraId?: number;
  eraName?: string;
  eraIcon?: string;
}

export interface AgentHeirloom {
  name: string;
  kind: string;
  originName?: string;
  originYear?: number;
  inheritedFrom?: string;
  generationsHeld?: number;
}

export interface AgentRelativeRef {
  id: number;
  name: string;
  alive: boolean;
  score?: number;
  label?: string;
}

export interface BuildingUpgradeRecord {
  level: number;
  byAgentId?: number | null;
  byName: string;
  year: number;
  eraId: number;
  eraName: string;
}

export interface BuiltStructureRef {
  id: number;
  buildingType: string;
  name: string;
  customName?: string | null;
  level: number;
  maxLevel: number;
  settlementName?: string | null;
  builtYear?: number | null;
  builtInEra?: number | null;
  builtEraName?: string | null;
  isHeritage: boolean;
  isRuined: boolean;
  role: 'lead' | 'renovator' | 'contributor';
  x: number;
  y: number;
}

export interface AgentDossier {
  id: number;
  name: string;
  surname?: string | null;
  fullName?: string;
  epithet?: string | null;
  age: number;
  maxAge: number;
  lifeStage: string;
  gender: string;
  alive: boolean;
  deathCause?: string | null;
  deathDetail?: string | null;
  deathTick?: number | null;
  job: string;
  jobTitle: string;
  settlementId?: number | null;
  settlementName: string;
  generation: number;
  buildingsBuilt?: number;
  builtStructures?: BuiltStructureRef[];
  heirloom?: AgentHeirloom | null;
  biography?: string;
  x?: number;
  y?: number;
  traits: Record<string, number>;
  skills: Record<string, number>;
  kills: number;
  battlesFought: number;
  veteranCampaigns: number;
  legendaryWeapon?: string | null;
  isMonarch: boolean;
  isRebel: boolean;
  captive: boolean;
  combatRole?: string | null;
  politicalRole?: string | null;
  ambition?: AgentAmbitionSummary | null;
  faith: number;
  beliefId?: string | null;
  reputation: number;
  parents: AgentRelativeRef[];
  spouse?: AgentRelativeRef | null;
  children: AgentRelativeRef[];
  siblings: AgentRelativeRef[];
  friends: AgentRelativeRef[];
  rivals: AgentRelativeRef[];
  lifeHistory: AgentLifeEvent[];
}

export interface HistoricalPersonSummary {
  id: number;
  name: string;
  surname?: string | null;
  fullName: string;
  epithet?: string | null;
  age: number;
  job?: string;
  jobTitle: string;
  settlementId?: number | null;
  settlementName: string;
  generation: number;
  isMonarch: boolean;
  politicalRole?: string | null;
  ambition?: AgentAmbitionSummary | null;
  kills: number;
  battlesFought: number;
  buildingsBuilt: number;
  legendaryWeapon?: string | null;
  heirloom?: AgentHeirloom | null;
  biography: string;
  x?: number | null;
  y?: number | null;
  deathCause?: string | null;
  deathDetail?: string | null;
  deathTick?: number | null;
  lifeHistoryCount?: number;
}

export interface HouseHeirloomRef extends AgentHeirloom {
  holderId: number;
  holderName: string;
  holderAlive: boolean;
}

export interface FamilyBloodlineSummary {
  surname: string;
  livingCount: number;
  fallenCount: number;
  maxGeneration: number;
  totalKills?: number;
  totalBuildingsBuilt?: number;
  originSettlement?: string | null;
  totalMembersCount?: number;
  activeSettlements: string[];
  heirloomNames: string[];
  heirlooms?: HouseHeirloomRef[];
  members: Array<{
    id: number;
    fullName: string;
    alive: boolean;
    age: number;
    generation: number;
    isMonarch: boolean;
    jobTitle: string;
    settlementName?: string;
    epithet?: string | null;
    kills: number;
    buildingsBuilt: number;
    heirloomName?: string | null;
    heirloom?: AgentHeirloom | null;
  }>;
}

export interface HistoricalPeopleRoster {
  livingLegends: HistoricalPersonSummary[];
  familyLines: FamilyBloodlineSummary[];
  fallenArchives: HistoricalPersonSummary[];
}

export interface InspectedEntityData {
  kind: 'agent' | 'settlement' | 'building' | 'resource' | 'vessel' | 'warband' | 'animal' | 'train';
  entity: any;
  dossier?: AgentDossier | null;
  upgradeReq?: any;
}

export interface HistoryKingdomPoint {
  id: number;
  name: string;
  color: string;
  pop: number;
  wealth: number;
  food: number;
  tradeCount: number;
  atWar: boolean;
}

export interface HistoryChartSample {
  tick: number;
  year: number;
  seasonIndex?: number;
  population: number;
  births: number;
  deaths: number;
  combatDeaths?: number;
  settlements: number;
  food: number;
  wood: number;
  ore: number;
  stone?: number;
  craftedGoods?: number;
  wealth?: number;
  tradeVolume?: number;
  tradeRoutes?: number;
  buildings: number;
  blueprints: number;
  soldiers: number;
  activeWars: number;
  warbands: number;
  avgFaith: number;
  kingdoms?: HistoryKingdomPoint[];
}

export interface HistoryEventPin {
  id: string | number;
  tick: number;
  year: number;
  kind: string;
  label: string;
  settlementId?: number | null;
  settlementName?: string | null;
  warId?: string | number | null;
  x?: number | null;
  y?: number | null;
}

export interface TradeRouteTelemetry {
  id: string;
  fromId: number;
  fromName: string;
  fromColor: string;
  toId: number;
  toName: string;
  toColor: string;
  transportMode: 'land' | 'barge';
  distance: number;
  tripsCompleted: number;
  cargoMoved: number;
  lastResource: string | null;
  status: 'Active' | 'Paused' | 'Disrupted' | 'Sanctioned';
  sanctioned: boolean;
  atWar: boolean;
}

export interface EconomicTelemetrySnapshot {
  flows: {
    foodProducedPerYear: number;
    foodConsumedPerYear: number;
    netFoodPerYear: number;
    woodProducedPerYear: number;
    woodConsumedPerYear: number;
    netWoodPerYear: number;
    oreProducedPerYear: number;
    oreConsumedPerYear: number;
    netOrePerYear: number;
    craftedPerYear: number;
  };
  stockpileBreakdown: {
    raw: { food: number; wood: number; ore: number; stone: number };
    crafted: { bread: number; plank: number; ingots: number; gear: number; luxury: number; other: number };
  };
  workshops: {
    totalWorkshops: number;
    activeWorkshops: number;
    assignedWorkers: number;
    queuedTasks: number;
    storedItems: number;
    totalCrafted: number;
    totalBatchesCompleted: number;
    bySubtype: Record<string, number>;
    byItem: Record<string, number>;
  };
  trade: {
    totalRoutes: number;
    landRoutes: number;
    bargeRoutes: number;
    activeCaravans: number;
    activeBarges: number;
    totalTrades: number;
    totalCargoMoved: number;
    fairExchanges: number;
    fishCaught: number;
    bargeDeliveries: number;
    goodsTraded: Array<{ resource: string; amount: number }>;
    routes: TradeRouteTelemetry[];
  };
}

export type CivilizationModalTab =
  | 'timeline'
  | 'dynasties'
  | 'cities'
  | 'epochs'
  | 'governance'
  | 'diplomacy'
  | 'warroom'
  | 'wonders'
  | 'heroes'
  | 'statistics';

export interface CivilizationFocusTarget {
  tab: CivilizationModalTab;
  warId?: string | number | null;
  warPair?: [number, number] | null;
  settlementId?: number | null;
  dynastyId?: number | null;
}

