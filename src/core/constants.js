// Core constants for Aetheria simulation

export const ENTITY_TYPES = {
  AGENT: 'agent',
  RESOURCE: 'resource',
  BUILDING: 'building',
  ANIMAL: 'animal'
};

export const JOB_TYPES = {
  IDLE: 'idle',
  GATHERER: 'gatherer',
  BUILDER: 'builder',
  FARMER: 'farmer',
  MERCHANT: 'merchant',
  GUARD: 'guard',
  PRIEST: 'priest',
  CRAFTER: 'crafter',
  HUNTER: 'hunter',
  EXPLORER: 'explorer',
  SCHOLAR: 'scholar'
};

export const BUILDING_TYPES = {
  HOUSE: 'house',
  WORKSHOP: 'workshop',
  TEMPLE: 'temple',
  SHRINE: 'shrine',
  CHURCH: 'church',
  CEMETERY: 'cemetery',
  BARRACKS: 'barracks',
  MARKET: 'market',
  FARM: 'farm',
  TOWER: 'tower',
  CASTLE: 'castle',
  WALL: 'wall',
  WAREHOUSE: 'warehouse',
  GRANARY: 'granary',
  DOCK: 'dock',
  WINDMILL: 'windmill',
  INN: 'inn',
  LIBRARY: 'library',
  APOTHECARY: 'apothecary',
  BANK: 'bank',
  FACTORY: 'factory',
  RESEARCH_LAB: 'research_lab',
  ACADEMY: 'academy',
  RAIL_DEPOT: 'rail_depot',
  DATA_HUB: 'data_hub',
  FUSION_LAB: 'fusion_lab',
  RADAR_STATION: 'radar_station',
  NUCLEAR_PLANT: 'nuclear_plant',
  MISSILE_SILO: 'missile_silo',
  MONUMENT_CAIRN: 'monument_cairn',
  MONUMENT_SUN_MONOLITH: 'monument_sun_monolith',
  MONUMENT_PYRAMID: 'monument_pyramid',
  MONUMENT_COLOSSEUM: 'monument_colosseum',
  MONUMENT_CITADEL: 'monument_citadel',
  MONUMENT_OBSERVATORY: 'monument_observatory',
  MONUMENT_FOUNDRY: 'monument_foundry',
  MONUMENT_MONOLITH: 'monument_monolith',
  MONUMENT_ATOMIC_DOME: 'monument_atomic_dome',
  MONUMENT_QUANTUM_NEXUS: 'monument_quantum_nexus',
  MONUMENT_ORBITAL_RING: 'monument_orbital_ring'
};

export function isMonumentBuildingType(buildingType) {
  return typeof buildingType === 'string' && buildingType.startsWith('monument_');
}

// Storage capacity per building type (units of food/wood/stone/ore/water).
// Settlements need warehouses to stockpile surplus — limited space is the
// survival constraint that drives them to build more.
export const STORAGE_CAPACITY = {
  house: 10,
  farm: 40,
  granary: 140,
  workshop: 30,
  market: 60,
  warehouse: 250,
  dock: 80,
  temple: 20,
  shrine: 10,
  church: 30,
  cemetery: 15,
  barracks: 30,
  castle: 120,
  tower: 20,
  windmill: 50,
  inn: 40,
  library: 40,
  apothecary: 40,
  bank: 120,
  factory: 90,
  research_lab: 40,
  academy: 50,
  rail_depot: 160,
  data_hub: 60,
  fusion_lab: 80,
  radar_station: 30,
  nuclear_plant: 80,
  missile_silo: 30,
  monument_cairn: 30,
  monument_sun_monolith: 45,
  monument_pyramid: 60,
  monument_colosseum: 40,
  monument_citadel: 100,
  monument_observatory: 65,
  monument_foundry: 100,
  monument_monolith: 60,
  monument_atomic_dome: 80,
  monument_quantum_nexus: 90,
  monument_orbital_ring: 120
};

// Building material costs (units of plank / iron_ingot / gem). Construction
// consumes real goods from the town stockpile: a site without materials is
// stalled until craftsmen produce more. Planks come from sawmills (log ->
// plank) and gems only from rare crystal veins — so grand civic projects
// genuinely depend on the mining -> crafting pipeline.
export const BUILD_COSTS = {
  house:         { plank: 2 },
  farm:          { plank: 2 },
  granary:       { plank: 4 },
  dock:          { plank: 4 },
  windmill:      { plank: 4 },
  workshop:      { plank: 4 },
  shrine:        { plank: 2 },
  cemetery:      { plank: 3, iron_ingot: 1 },
  temple:        { plank: 4, iron_ingot: 2 },
  church:        { plank: 5, iron_ingot: 2 },
  tower:         { plank: 4, iron_ingot: 2 },
  barracks:      { plank: 4, iron_ingot: 2 },
  inn:           { plank: 4, iron_ingot: 1 },
  market:        { plank: 4, iron_ingot: 1 },
  library:       { plank: 5, iron_ingot: 2 },
  apothecary:    { plank: 4, iron_ingot: 2 },
  warehouse:     { plank: 6 },
  castle:        { plank: 8, iron_ingot: 4, gem: 2 },
  bank:          { plank: 6, iron_ingot: 4 },
  factory:       { plank: 6, iron_ingot: 4 },
  research_lab:  { plank: 5, iron_ingot: 4 },
  academy:       { plank: 6, iron_ingot: 3 },
  rail_depot:    { plank: 8, iron_ingot: 6 },
  data_hub:      { plank: 6, iron_ingot: 6 },
  fusion_lab:    { plank: 8, iron_ingot: 8 },
  radar_station: { plank: 4, iron_ingot: 5 },
  nuclear_plant: { plank: 6, iron_ingot: 6 },
  missile_silo:  { plank: 4, iron_ingot: 6 },
  monument_cairn:         { plank: 4 },
  monument_sun_monolith:  { plank: 6, iron_ingot: 1 },
  monument_pyramid:       { plank: 8, iron_ingot: 2 },
  monument_colosseum:     { plank: 8, iron_ingot: 4 },
  monument_citadel:       { plank: 10, iron_ingot: 5 },
  monument_observatory:   { plank: 9, iron_ingot: 5 },
  monument_foundry:       { plank: 10, iron_ingot: 6 },
  monument_monolith:      { plank: 8, iron_ingot: 6 },
  monument_atomic_dome:   { plank: 10, iron_ingot: 8 },
  monument_quantum_nexus: { plank: 10, iron_ingot: 8 },
  monument_orbital_ring:  { plank: 12, iron_ingot: 10 }
};

// Era unlock & multi-level upgrade specification for all civic buildings.
// Every building scales real society functions across Levels 1 -> 3.
export const BUILDING_METADATA = {
  house: {
    name: 'Dwelling',
    icon: '🏠',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 2, 3: 4 },
    upgradeCosts: { 2: { wood: 14, ore: 4 }, 3: { wood: 24, ore: 10 } },
    levelNames: ['Timber Cottage', 'Stone Manor', 'Brick Apartment'],
    roleSummary: 'Houses citizens & restores rest/health during town slumber.',
    levelBonuses: [
      'Capacity +10 · Rest +4 · Health +2',
      'Capacity +16 · Rest +6 · Health +3 (+45% durability)',
      'Capacity +22 · Rest +8 · Health +4 (+90% durability)'
    ]
  },
  farm: {
    name: 'Farmstead',
    icon: '🌾',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 2, 3: 4 },
    upgradeCosts: { 2: { wood: 14, ore: 5 }, 3: { wood: 22, ore: 12 } },
    levelNames: ['Tilled Plot', 'Irrigated Estate', 'Mechanized Agribusiness'],
    roleSummary: 'Cultivates seasonal food crops around the settlement.',
    levelBonuses: [
      'Cultivates every 50t (+30 base food)',
      'Faster 40t harvest (+45% crop yield)',
      'Rapid 30t harvest (+90% crop yield)'
    ]
  },
  workshop: {
    name: 'Workshop',
    icon: '🔨',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 2, 3: 4 },
    upgradeCosts: { 2: { wood: 18, ore: 8 }, 3: { wood: 28, ore: 16 } },
    levelNames: ['Artisan Workshop', 'Master Guildhall', 'Precision Forgeworks'],
    roleSummary: 'Transforms logs, wheat & ore into planks, bread, tools & arms.',
    levelBonuses: [
      'Standard craft speed · 50 storage',
      '+35% craft speed · 80 storage',
      '+70% craft speed · 120 storage'
    ]
  },
  granary: {
    name: 'Granary',
    icon: '🍞',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 2, 3: 4 },
    upgradeCosts: { 2: { wood: 16, ore: 6 }, 3: { wood: 26, ore: 14 } },
    levelNames: ['Stone Granary', 'Reinforced Silo', 'Bulk Grain Terminal'],
    roleSummary: 'Buffers harvest reserves & shields against winter famine.',
    levelBonuses: [
      'Storage 140 · Safeguards winter rations',
      'Storage 224 · Preserves +2 food/cycle',
      'Storage 308 · Preserves +4 food/cycle'
    ]
  },
  temple: {
    name: 'Temple',
    icon: '⛩️',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 3, 3: 5 },
    upgradeCosts: { 2: { wood: 18, ore: 10 }, 3: { wood: 28, ore: 18 } },
    levelNames: ['Sacred Shrine', 'High Temple', 'Grand Cathedral'],
    roleSummary: 'Anchors faith, rituals & spiritual cohesion across the realm.',
    levelBonuses: [
      'Supports town rituals & belief spread',
      '+45% sanctuary aura & faith cohesion',
      '+90% sanctuary aura & pilgrimage pull'
    ]
  },
  shrine: {
    name: 'Wayside Shrine',
    icon: '🪔',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 2, 3: 4 },
    upgradeCosts: { 2: { wood: 10, ore: 4 }, 3: { wood: 16, ore: 8 } },
    levelNames: ['Timber Shrine', 'Stone Sanctuary', 'Sacred Lantern Altar'],
    roleSummary: 'Humble neighborhood altar nurturing citizen faith & quiet devotion.',
    levelBonuses: [
      'Restores nearby citizen faith & inspires piety',
      '+45% devotion aura · Deeper sanctuary peace',
      '+90% devotion aura · Radiant neighborhood lantern'
    ]
  },
  church: {
    name: 'Parish Church',
    icon: '⛪',
    minEra: 3,
    maxLevel: 3,
    upgradeEras: { 2: 5, 3: 6 },
    upgradeCosts: { 2: { wood: 20, ore: 12 }, 3: { wood: 30, ore: 20 } },
    levelNames: ['Stone Chapel', 'Bell-Tower Church', 'Grand Abbey'],
    roleSummary: 'Bell-tower parish hall anchoring congregation sermons, charity & priesthood.',
    levelBonuses: [
      'Hosts sermons & accelerates priest ordination',
      '+45% parish aura & charitable morale boost',
      '+90% grand abbey faith & communion pull'
    ]
  },
  cemetery: {
    name: 'Hallowed Cemetery',
    icon: '🪦',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 3, 3: 5 },
    upgradeCosts: { 2: { wood: 12, ore: 8 }, 3: { wood: 20, ore: 14 } },
    levelNames: ['Memorial Yard', 'Walled Necropolis', 'Hallowed Mausoleum'],
    roleSummary: 'Interred resting grounds preserving citizen memorials & ancestral spirit rites.',
    levelBonuses: [
      'Inters fallen citizens & enables spirit conjuring',
      'Preserves expanded memorials & longer spirit vigils',
      'Sanctifies heroic mausoleum tombs & stronger ancestor blessings'
    ]
  },
  market: {
    name: 'Market Square',
    icon: '⚖️',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 3, 3: 5 },
    upgradeCosts: { 2: { wood: 16, ore: 8 }, 3: { wood: 26, ore: 16 } },
    levelNames: ['Bazaar Stalls', 'Merchant Exchange', 'Grand Emporium'],
    roleSummary: 'Coordinates caravans & local surplus distribution.',
    levelBonuses: [
      'Storage 60 · Enables caravan commerce',
      'Storage 96 · +15% market efficiency',
      'Storage 132 · +30% market efficiency'
    ]
  },
  barracks: {
    name: 'Barracks',
    icon: '🛡️',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 3, 3: 6 },
    upgradeCosts: { 2: { wood: 18, ore: 12 }, 3: { wood: 28, ore: 22 } },
    levelNames: ['Militia Barracks', 'Garrison Bastion', 'Military Academy'],
    roleSummary: 'Trains soldiers, stores armaments & bolsters garrison readiness.',
    levelBonuses: [
      'Drills town garrison & militia',
      'Faster soldier combat readiness & HP',
      'Elite combat training (+warband resilience)'
    ]
  },
  warehouse: {
    name: 'Warehouse',
    icon: '📦',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 4, 3: 6 },
    upgradeCosts: { 2: { wood: 22, ore: 10 }, 3: { wood: 34, ore: 18 } },
    levelNames: ['Timber Warehouse', 'Masonry Depot', 'Logistics Hub'],
    roleSummary: 'Expands municipal bulk stockpile capacity for growth & war.',
    levelBonuses: [
      'Storage 250 units',
      'Storage 400 units',
      'Storage 550 units'
    ]
  },
  dock: {
    name: 'Harbor Dock',
    icon: '⚓',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 3, 3: 6 },
    upgradeCosts: { 2: { wood: 20, ore: 8 }, 3: { wood: 32, ore: 16 } },
    levelNames: ['Timber Pier', 'Shipyard Quay', 'Deepwater Port'],
    roleSummary: 'Launches fishing boats, trade barges & amphibious expeditions.',
    levelBonuses: [
      'Storage 80 · Launches coastal boats',
      'Storage 128 · Sturdy hull repairs',
      'Storage 176 · High-capacity sea port'
    ]
  },
  tower: {
    name: 'Watchtower',
    icon: '🗼',
    minEra: 1,
    maxLevel: 3,
    upgradeEras: { 2: 3, 3: 6 },
    upgradeCosts: { 2: { wood: 14, ore: 12 }, 3: { wood: 24, ore: 22 } },
    levelNames: ['Timber Watchtower', 'Stone Bastion Tower', 'Bunker Turret'],
    roleSummary: 'Fires defensive volleys at hostile raiders approaching the town.',
    levelBonuses: [
      'Range 8.5 · Standard garrison fire',
      'Range 10.0 · +35% defensive volley damage',
      'Range 11.5 · +70% heavy defense fire'
    ]
  },
  windmill: {
    name: 'Windmill',
    icon: '🌬️',
    minEra: 2,
    maxLevel: 3,
    upgradeEras: { 2: 4, 3: 7 },
    upgradeCosts: { 2: { wood: 18, ore: 8 }, 3: { wood: 28, ore: 15 } },
    levelNames: ['Timber Windmill', 'Stone Flour Mill', 'Industrial Grain Mill'],
    roleSummary: 'Amplifies nearby farm yields & mills steady grain into food stockpiles.',
    levelBonuses: [
      '+30% nearby farm yield · +3 food / 60t',
      '+50% farm yield · +5 food / 60t',
      '+75% farm yield · +7 food / 60t'
    ]
  },
  inn: {
    name: 'Tavern & Inn',
    icon: '🍺',
    minEra: 2,
    maxLevel: 3,
    upgradeEras: { 2: 4, 3: 7 },
    upgradeCosts: { 2: { wood: 18, ore: 8 }, 3: { wood: 28, ore: 14 } },
    levelNames: ['Wayfarer Tavern', 'Grand Civic Inn', 'Grand Social Hall'],
    roleSummary: 'Restores citizen rest & social morale while dampening urban unrest.',
    levelBonuses: [
      'Rest +6 · Social +10 · -12 Rebellion Unrest',
      'Rest +9 · Social +15 · -18 Rebellion Unrest',
      'Rest +12 · Social +20 · -24 Rebellion Unrest'
    ]
  },
  library: {
    name: 'Library & Scriptorium',
    icon: '📚',
    minEra: 3,
    maxLevel: 3,
    upgradeEras: { 2: 5, 3: 7 },
    upgradeCosts: { 2: { wood: 20, ore: 12 }, 3: { wood: 30, ore: 20 } },
    levelNames: ['Scroll Library', 'Classical Academy', 'National University'],
    roleSummary: 'Generates Scholar Knowledge Points, boosts XP & accelerates Wonders.',
    levelBonuses: [
      '+3.8 Knowledge/cycle · +35% skill XP · +2 Wonder labor',
      '+5.5 Knowledge/cycle · +55% skill XP · +4 Wonder labor',
      '+7.2 Knowledge/cycle · +80% skill XP · +6 Wonder labor'
    ]
  },
  apothecary: {
    name: 'Apothecary & Clinic',
    icon: '⚕️',
    minEra: 3,
    maxLevel: 3,
    upgradeEras: { 2: 6, 3: 8 },
    upgradeCosts: { 2: { wood: 18, ore: 14 }, 3: { wood: 26, ore: 24 } },
    levelNames: ['Herbal Apothecary', 'Field Infirmary', 'Modern Hospital'],
    roleSummary: 'Treats wounded soldiers, heals plague/pollution sickness & stabilizes fallout.',
    levelBonuses: [
      'Heals +7 HP / 30t · Clears combat wounds',
      'Heals +12 HP / 30t · Mitigates plagues',
      'Heals +18 HP / 30t · Intensive triage'
    ]
  },
  castle: {
    name: 'Citadel Keep',
    icon: '🏰',
    minEra: 5,
    maxLevel: 3,
    upgradeEras: { 2: 6, 3: 8 },
    upgradeCosts: { 2: { wood: 28, ore: 22 }, 3: { wood: 40, ore: 34 } },
    levelNames: ['Stone Keep', 'Imperial Fortress', 'Command Citadel'],
    roleSummary: 'Long-range fortress defense & sovereign seat of power.',
    levelBonuses: [
      'Range 11.0 · +20% citadel fire · 240 HP',
      'Range 12.5 · +60% citadel fire · 360 HP',
      'Range 14.0 · +100% citadel fire · 480 HP'
    ]
  },
  bank: {
    name: 'Treasury & Bank',
    icon: '🪙',
    minEra: 5,
    maxLevel: 3,
    upgradeEras: { 2: 6, 3: 8 },
    upgradeCosts: { 2: { wood: 22, ore: 18 }, 3: { wood: 32, ore: 28 } },
    levelNames: ['Royal Mint', 'Merchant Bank', 'Central Reserve Bank'],
    roleSummary: 'Multiplies caravan & barge trade yields and generates civic dividends.',
    levelBonuses: [
      '+25% caravan/barge trade · +2 dividend / 90t',
      '+40% caravan/barge trade · +3 dividend / 90t',
      '+60% caravan/barge trade · +5 dividend / 90t'
    ]
  },
  academy: {
    name: 'Academy & Printing Press',
    icon: '🎓',
    minEra: 6,
    maxLevel: 3,
    upgradeEras: { 2: 7, 3: 9 },
    upgradeCosts: { 2: { wood: 24, ore: 16 }, 3: { wood: 34, ore: 26 } },
    levelNames: ['Printing Guild Academy', 'Royal Polytechnic', 'National Research University'],
    roleSummary: 'Multiplies Scholar Knowledge generation & elevates civic renown.',
    levelBonuses: [
      '+5.6 Knowledge/cycle · +2 cultural renown / 120t',
      '+8.1 Knowledge/cycle · +4 cultural renown / 120t',
      '+10.6 Knowledge/cycle · +6 cultural renown / 120t'
    ]
  },
  factory: {
    name: 'Industrial Factory',
    icon: '🏭',
    minEra: 7,
    maxLevel: 3,
    upgradeEras: { 2: 8, 3: 9 },
    upgradeCosts: { 2: { wood: 24, ore: 22 }, 3: { wood: 36, ore: 34 } },
    levelNames: ['Steam Factory', 'Assembly Plant', 'Automated Mega-Foundry'],
    roleSummary: 'Powers workshop production, mechanized warbands & nuclear fabrication.',
    levelBonuses: [
      '+25% town craft speed · Enables heavy industry',
      '+45% town craft speed · Faster war production',
      '+65% town craft speed · Peak industrial output'
    ]
  },
  rail_depot: {
    name: 'Steam Rail & Logistics Depot',
    icon: '🚂',
    minEra: 7,
    maxLevel: 3,
    upgradeEras: { 2: 8, 3: 10 },
    upgradeCosts: { 2: { wood: 24, ore: 22 }, 3: { wood: 36, ore: 34 } },
    levelNames: ['Coal Rail Terminus', 'Electrified Freight Yard', 'Maglev Logistics Hub'],
    roleSummary: 'Accelerates regional trade & generates steady refined ore/plank logistics.',
    levelBonuses: [
      'Storage 160 · +25% trade efficiency · +2 ore/plank per 80t',
      'Storage 256 · +45% trade efficiency · +4 ore/plank per 80t',
      'Storage 352 · +65% trade efficiency · +6 ore/plank per 80t'
    ]
  },
  research_lab: {
    name: 'Research Lab',
    icon: '🔬',
    minEra: 7,
    maxLevel: 3,
    upgradeEras: { 2: 8, 3: 10 },
    upgradeCosts: { 2: { wood: 20, ore: 22 }, 3: { wood: 30, ore: 34 } },
    levelNames: ['Science Lab', 'Applied Institute', 'Atomic Physics Center'],
    roleSummary: 'Drives high-tier Knowledge breakthroughs & accelerates warhead enrichment.',
    levelBonuses: [
      '+7.8 Knowledge/cycle · +5 enrichment · +3 Wonder labor',
      '+11.3 Knowledge/cycle · +9 enrichment · +5 Wonder labor',
      '+14.8 Knowledge/cycle · +13 enrichment · +7 Wonder labor'
    ]
  },
  radar_station: {
    name: 'Air Defense Radar',
    icon: '📡',
    minEra: 8,
    maxLevel: 3,
    upgradeEras: { 2: 9, 3: 10 },
    upgradeCosts: { 2: { wood: 18, ore: 24 }, 3: { wood: 26, ore: 36 } },
    levelNames: ['Early-Warning Radar', 'SAM Air Defense Grid', 'Strategic Aegis Array'],
    roleSummary: 'Intercepts hostile strike aircraft & drones while extending tower range.',
    levelBonuses: [
      '16t Air Defense flak (42 DMG vs air) · +2t tower range',
      '19t Air Defense flak (60 DMG vs air) · +3t tower range',
      '22t Air Defense flak (82 DMG vs air) · +4t tower range'
    ]
  },
  nuclear_plant: {
    name: 'Nuclear Power Plant',
    icon: '☢️',
    minEra: 8,
    maxLevel: 3,
    upgradeEras: { 2: 9, 3: 10 },
    upgradeCosts: { 2: { wood: 24, ore: 30 }, 3: { wood: 34, ore: 44 } },
    levelNames: ['Fission Reactor', 'Dual-Core Plant', 'Breeder Reactor Complex'],
    roleSummary: 'Supplies fissile power required to enrich atomic warheads.',
    levelBonuses: [
      'Enables uranium enrichment (+8 base)',
      'Boosts enrichment (+12 total) & containment HP',
      'High-yield enrichment (+16 total) & blast shielding'
    ]
  },
  missile_silo: {
    name: 'Missile Silo',
    icon: '🚀',
    minEra: 8,
    maxLevel: 3,
    upgradeEras: { 2: 9, 3: 10 },
    upgradeCosts: { 2: { wood: 20, ore: 28 }, 3: { wood: 30, ore: 42 } },
    levelNames: ['Launch Silo', 'Hardened ICBM Bunker', 'MIRV Strategic Complex'],
    roleSummary: 'Stores nuclear warheads (+2/+3/+4 cap) & enables strategic deterrence.',
    levelBonuses: [
      '+2 Max Warheads · +3 enrichment · 260 HP',
      '+3 Max Warheads · +5 enrichment · 390 HP',
      '+4 Max Warheads · +7 enrichment · 520 HP'
    ]
  },
  data_hub: {
    name: 'Data Hub & Solar Grid',
    icon: '💻',
    minEra: 9,
    maxLevel: 3,
    upgradeEras: { 2: 10, 3: 10 },
    upgradeCosts: { 2: { wood: 24, ore: 32 }, 3: { wood: 34, ore: 46 } },
    levelNames: ['Fiber Data Center', 'Solar Smart-Grid Node', 'Quantum Cloud Hub'],
    roleSummary: 'Powers clean urban grids, accelerates Digital Knowledge & shields against blackouts.',
    levelBonuses: [
      '+11.5 Knowledge/cycle · -45% Blackout/Cyber severity',
      '+16.6 Knowledge/cycle · +20% town output',
      '+21.8 Knowledge/cycle · Autonomous grid resilience'
    ]
  },
  fusion_lab: {
    name: 'Fusion & Orbital Launchpad',
    icon: '🛰️',
    minEra: 10,
    maxLevel: 3,
    upgradeEras: { 2: 10, 3: 10 },
    upgradeCosts: { 2: { wood: 30, ore: 42 }, 3: { wood: 44, ore: 58 } },
    levelNames: ['Tokamak Launch Complex', 'Orbital Tether Bay', 'Planetary Starport Foundry'],
    roleSummary: 'Generates boundless fusion power, Space-Age Knowledge & solar-storm shielding.',
    levelBonuses: [
      '+16.0 Knowledge/cycle · Orbital shield & exo-logistics',
      '+23.2 Knowledge/cycle · +30% fusion production',
      '+30.4 Knowledge/cycle · Peak Planetary Starport'
    ]
  },
  monument_cairn: {
    name: 'Stonehenge Hearth Circle',
    icon: '🪨',
    minEra: 1,
    maxLevel: 3,
    isMonument: true,
    heritageSurvivable: true,
    upgradeEras: { 2: 3, 3: 5 },
    upgradeCosts: { 2: { wood: 16, ore: 10 }, 3: { wood: 24, ore: 18 } },
    levelNames: ['Standing Stones', 'Hallowed Megalith Ring', 'World Heritage Henge'],
    roleSummary: 'Stone Age grand sanctuary enduring across epochs to anchor harvest & civic resilience.',
    levelBonuses: [
      '+15% harvest & civic cohesion · 550 HP Stone Heritage',
      '+25% harvest aura · 795 HP Preserved Sanctuary',
      '+35% harvest aura · 1045 HP Immortal Landmark'
    ]
  },
  monument_sun_monolith: {
    name: 'Megalithic Sun Monolith',
    icon: '☀️',
    minEra: 2,
    maxLevel: 3,
    isMonument: true,
    heritageSurvivable: true,
    upgradeEras: { 2: 4, 3: 6 },
    upgradeCosts: { 2: { wood: 18, ore: 12 }, 3: { wood: 26, ore: 20 } },
    levelNames: ['Solstice Menhir', 'Carved Sun Calendar', 'Ancient Solar Sanctuary'],
    roleSummary: 'Neolithic astronomical monolith aligning planting seasons & strengthening harvest yields.',
    levelBonuses: [
      '+15% seasonal crop yield · 600 HP Megalith',
      '+25% seasonal crop yield · 870 HP Sanctuary',
      '+35% seasonal crop yield · 1140 HP Heritage'
    ]
  },
  monument_pyramid: {
    name: 'Great Pyramidal Shrine',
    icon: '🔺',
    minEra: 3,
    maxLevel: 3,
    isMonument: true,
    heritageSurvivable: true,
    upgradeEras: { 2: 5, 3: 7 },
    upgradeCosts: { 2: { wood: 20, ore: 14 }, 3: { wood: 30, ore: 22 } },
    levelNames: ['Step Pyramid', 'Gilded Sun Pyramid', 'Ancient World Wonder'],
    roleSummary: 'Bronze Age limestone monument built to endure millennia into the space age.',
    levelBonuses: [
      '+30% trade prestige & +10% city prosperity · 650 HP',
      '+45% trade prestige · 940 HP',
      '+60% World Heritage prestige · 1235 HP'
    ]
  },
  monument_colosseum: {
    name: 'Colosseum of Champions',
    icon: '🏟️',
    minEra: 4,
    maxLevel: 3,
    isMonument: true,
    heritageSurvivable: true,
    upgradeEras: { 2: 6, 3: 8 },
    upgradeCosts: { 2: { wood: 22, ore: 18 }, 3: { wood: 32, ore: 28 } },
    levelNames: ['Marble Amphitheater', 'Grand Imperial Arena', 'Preserved Classical Colosseum'],
    roleSummary: 'Classical Antiquity amphitheater inspiring warband morale & civic pride across centuries.',
    levelBonuses: [
      '+15 warband morale & swift recovery · 720 HP',
      '+22 warband morale · 1040 HP',
      '+30 warband morale · 1365 HP Heritage Wonder'
    ]
  },
  monument_citadel: {
    name: 'Grand Gothic Citadel',
    icon: '🏰',
    minEra: 5,
    maxLevel: 3,
    isMonument: true,
    heritageSurvivable: true,
    upgradeEras: { 2: 6, 3: 8 },
    upgradeCosts: { 2: { wood: 26, ore: 22 }, 3: { wood: 38, ore: 34 } },
    levelNames: ['Feudal Stone Donjon', 'Gothic Crown Citadel', 'Historic Fortress Basilica'],
    roleSummary: 'Medieval vaulted fortress reinforcing city walls & sovereign permanence.',
    levelBonuses: [
      '+35% siege wall fortification · 800 HP',
      '+50% siege wall fortification · 1160 HP',
      '+70% siege wall fortification · 1520 HP'
    ]
  },
  monument_observatory: {
    name: 'Grand Observatory & Arsenal',
    icon: '🔭',
    minEra: 6,
    maxLevel: 3,
    isMonument: true,
    heritageSurvivable: true,
    upgradeEras: { 2: 8, 3: 9 },
    upgradeCosts: { 2: { wood: 26, ore: 24 }, 3: { wood: 38, ore: 36 } },
    levelNames: ['Astronomical Dome', 'Royal Maritime Academy', 'Enlightenment Observatory'],
    roleSummary: 'Renaissance brass-lens observatory & maritime hall boosting Scholar Knowledge.',
    levelBonuses: [
      '+30% Scholar Knowledge · 820 HP',
      '+45% Scholar Knowledge · 1190 HP',
      '+60% Scholar Knowledge · 1560 HP'
    ]
  },
  monument_foundry: {
    name: 'Grand Iron Foundry Bastion',
    icon: '⚒️',
    minEra: 7,
    maxLevel: 3,
    isMonument: true,
    heritageSurvivable: true,
    upgradeEras: { 2: 8, 3: 9 },
    upgradeCosts: { 2: { wood: 28, ore: 26 }, 3: { wood: 40, ore: 38 } },
    levelNames: ['Iron Clocktower Hall', 'Grand Steelworks Basilica', 'Industrial Heritage Works'],
    roleSummary: 'Industrial Era ironworks & clocktower super-hall driving armory & heavy engineering.',
    levelBonuses: [
      '+35% armory output & metallurgy · 850 HP',
      '+55% armory output & metallurgy · 1230 HP',
      '+75% armory output & metallurgy · 1615 HP'
    ]
  },
  monument_monolith: {
    name: 'Tactical Sky-Spire Monolith',
    icon: '🗼',
    minEra: 8,
    maxLevel: 3,
    isMonument: true,
    heritageSurvivable: true,
    upgradeEras: { 2: 9, 3: 10 },
    upgradeCosts: { 2: { wood: 28, ore: 30 }, 3: { wood: 40, ore: 44 } },
    levelNames: ['Tactical Command Spire', 'Sky-Piercing Arcology', 'Sovereign Metro Pinnacle'],
    roleSummary: 'Modern command spire anchoring communications, radar & atomic science.',
    levelBonuses: [
      '+60% nuclear enrichment · 900 HP',
      '+85% nuclear enrichment · 1305 HP',
      '+110% nuclear enrichment · 1710 HP'
    ]
  },
  monument_atomic_dome: {
    name: 'Atomic Reactor & Deterrence Dome',
    icon: '⚛️',
    minEra: 8,
    maxLevel: 3,
    isMonument: true,
    heritageSurvivable: true,
    upgradeEras: { 2: 9, 3: 10 },
    upgradeCosts: { 2: { wood: 32, ore: 36 }, 3: { wood: 46, ore: 52 } },
    levelNames: ['Fission Containment Dome', 'Strategic Deterrence Array', 'Apex Atomic Complex'],
    roleSummary: 'Modern & Atomic megastructure housing deterrence telemetry, warhead storage & shielding.',
    levelBonuses: [
      '+2 Max Warheads · +20% flak intercept · 1000 HP',
      '+3 Max Warheads · +30% flak intercept · 1450 HP',
      '+4 Max Warheads · +40% flak intercept · 1900 HP'
    ]
  },
  monument_quantum_nexus: {
    name: 'Global Quantum Nexus',
    icon: '💠',
    minEra: 9,
    maxLevel: 3,
    isMonument: true,
    heritageSurvivable: true,
    upgradeEras: { 2: 10, 3: 10 },
    upgradeCosts: { 2: { wood: 34, ore: 40 }, 3: { wood: 48, ore: 56 } },
    levelNames: ['Quantum Computing Spire', 'Continental Fiber Nexus', 'Global Singularity Core'],
    roleSummary: 'Information Age crystal-glass arcology accelerating digital research and cyber-grid defense.',
    levelBonuses: [
      '+40% Scholar Knowledge · +45% Cyber Defense · 1100 HP',
      '+60% Scholar Knowledge · +65% Cyber Defense · 1595 HP',
      '+80% Scholar Knowledge · +85% Cyber Defense · 2090 HP'
    ]
  },
  monument_orbital_ring: {
    name: 'Orbital Ring & Starport',
    icon: '🛰️',
    minEra: 10,
    maxLevel: 3,
    isMonument: true,
    heritageSurvivable: true,
    upgradeEras: { 2: 10, 3: 10 },
    upgradeCosts: { 2: { wood: 40, ore: 48 }, 3: { wood: 56, ore: 68 } },
    levelNames: ['Spaceport Tether Base', 'Geodesic Orbital Anchor', 'Planetary Starport Citadel'],
    roleSummary: 'Space Age orbital elevator anchor unifying planetary fusion output and solar storm defense.',
    levelBonuses: [
      '+25% production · +30% orbital/air shield · 1250 HP',
      '+40% production · +45% orbital/air shield · 1810 HP',
      '+60% production · +60% orbital/air shield · 2375 HP'
    ]
  }
};

export const RESOURCE_TYPES = {
  FOOD: 'food',
  WOOD: 'wood',
  STONE: 'stone',
  ORE: 'ore',
  WATER: 'water'
};

export const BIOME_TYPES = {
  OCEAN: 'ocean',
  BEACH: 'beach',
  PLAINS: 'plains',
  FOREST: 'forest',
  MOUNTAIN: 'mountain',
  DESERT: 'desert',
  TUNDRA: 'tundra',
  JUNGLE: 'jungle',
  SAVANNA: 'savanna',
  HIGHLAND: 'highland'
};

export const BELIEF_TYPES = {
  NATURE: 'nature',
  WAR: 'war',
  KNOWLEDGE: 'knowledge',
  TRADE: 'trade',
  COMMUNITY: 'community',
  TRADITION: 'tradition',
  PROGRESS: 'progress',
  BALANCE: 'balance'
};

export const SEASON_TYPES = {
  SPRING: 'spring',
  SUMMER: 'summer',
  AUTUMN: 'autumn',
  WINTER: 'winter'
};

export const NEED_TYPES = {
  HUNGER: 'hunger',
  THIRST: 'thirst',
  ENERGY: 'energy',
  SOCIAL: 'social',
  SAFETY: 'safety'
};

export const COMBAT_STATES = {
  IDLE: 'idle',
  ALERT: 'alert',
  COMBAT: 'combat',
  FLEEING: 'fleeing'
};

export const FORMATION_TYPES = {
  LINE: 'line',
  WEDGE: 'wedge',
  SHIELD: 'shield',
  SCATTER: 'scatter'
};
