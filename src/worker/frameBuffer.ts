// Binary SoA Frame Packing & Zero-GC Unpacking for Worker <-> Main Thread Sync
// Transfers up to 4,000+ agents, animals, naval vessels, rail convoys, warbands,
// combat effects, and spectral spirits in a single transferable ArrayBuffer.

export const HEADER_FLOATS = 16;

export const JOB_ENUM = [
  'citizen',
  'farmer',
  'gatherer',
  'hunter',
  'lumberjack',
  'miner',
  'builder',
  'craftsman',
  'soldier',
  'scholar',
  'priest',
  'trader',
  'fisher',
  'dockworker',
  'engineer',
  'sailor',
] as const;

export const WEAPON_ENUM = [
  'unarmed',
  'club',
  'spear',
  'axe',
  'bow',
  'sling',
  'sword',
  'crossbow',
  'pike',
  'cavalry',
  'knight',
  'musket',
  'rifle',
  'cannon',
  'artillery',
  'tank',
  'plane',
  'drone',
  'exo_trooper',
  'orbital_striker',
  'catapult',
  'trebuchet',
] as const;

export const ACTION_ENUM = [
  'none',
  'reproduce',
  'gather_at_hearth',
  'visit_market',
  'pray_at_temple',
  'conjure_fallen',
  'watch_crafts',
  'train_at_barracks',
  'patrol_settlement',
  'play_in_town',
  'fetch_town_water',
  'tend_town_farm',
  'farm',
  'gather_food',
  'chop_wood',
  'mine_ore',
  'deposit_to_stockpile',
  'eat_from_stockpile',
  'eat_from_inventory',
  'visit_neighbor',
  'wander_to_town',
  'socialize',
  'combat',
  'rest',
  'go_home_and_rest',
  'hunt',
] as const;

export const SPECIES_ENUM = ['deer', 'boar', 'wolf'] as const;
export const VESSEL_KIND_ENUM = ['fishing', 'barge', 'raid', 'warship'] as const;
export const WARSHIP_TIER_ENUM = ['longship', 'galley', 'frigate', 'ironclad', 'destroyer'] as const;
export const VESSEL_STATE_ENUM = [
  'sailing',
  'patrolling',
  'engaging',
  'bombarding',
  'docked',
  'returning',
  'fishing',
  'trading',
] as const;
export const CARGO_ENUM = ['none', 'food', 'wood', 'ore', 'iron', 'uranium', 'mixed'] as const;
export const WARBAND_STATE_ENUM = [
  'marching',
  'engaging',
  'sieging',
  'clashing',
  'breaching',
  'retreating',
  'patrolling',
  'destroyed',
] as const;
export const EFFECT_ENUM = [
  'nuke',
  'spirit',
  'loot',
  'sam_intercept',
  'resource_gain',
  'bomb_blast',
  'casualty',
  'wall_breach',
  'catapult_boulder',
  'tank_shell',
  'air_strafing',
  'orbital_beam',
  'explosion',
  'shield_block',
  'skirmish',
  'clash',
  'arrow',
  'musket_shot',
  'tracer_fire',
  'artillery_shell',
  'wall_hit',
  'blood_hit',
  'crit_slash',
  'knockback_dust',
  'casualty_splatter',
] as const;

const JOB_MAP = new Map<string, number>(JOB_ENUM.map((k, i) => [k, i]));
const WEAPON_MAP = new Map<string, number>(WEAPON_ENUM.map((k, i) => [k, i]));
const ACTION_MAP = new Map<string, number>(ACTION_ENUM.map((k, i) => [k, i]));
const SPECIES_MAP = new Map<string, number>(SPECIES_ENUM.map((k, i) => [k, i]));
const VESSEL_KIND_MAP = new Map<string, number>(VESSEL_KIND_ENUM.map((k, i) => [k, i]));
const WARSHIP_TIER_MAP = new Map<string, number>(WARSHIP_TIER_ENUM.map((k, i) => [k, i]));
const VESSEL_STATE_MAP = new Map<string, number>(VESSEL_STATE_ENUM.map((k, i) => [k, i]));
const CARGO_MAP = new Map<string, number>(CARGO_ENUM.map((k, i) => [k, i]));
const WARBAND_STATE_MAP = new Map<string, number>(WARBAND_STATE_ENUM.map((k, i) => [k, i]));
const EFFECT_MAP = new Map<string, number>(EFFECT_ENUM.map((k, i) => [k, i]));

export interface FrameHeaderTelemetry {
  tick: number;
  speed: number;
  days: number;
  hours: number;
  agentCount: number;
  animalCount: number;
  vesselCount: number;
  trainCount: number;
  warbandCount: number;
  effectCount: number;
  spiritCount: number;
  tier0: number;
  tier1: number;
  tier2: number;
  avgTickMs: number;
  fireActive: boolean;
}

export interface PackedAgentsView {
  count: number;
  x: Float32Array;
  y: Float32Array;
  prevX: Float32Array;
  prevY: Float32Array;
  hp: Float32Array;
  maxHp: Float32Array;
  id: Int32Array;
  settlementId: Int32Array;
  flags0: Uint32Array;
  flags1: Uint32Array;
  idToSlot: Map<number, number>;
}

export interface UnpackedFrameView {
  header: FrameHeaderTelemetry;
  palette: string[];
  agents: PackedAgentsView;
  animals: {
    count: number;
    id: Int32Array;
    x: Float32Array;
    y: Float32Array;
    prevX: Float32Array;
    prevY: Float32Array;
    hp: Float32Array;
    flags: Uint32Array;
  };
  vessels: {
    count: number;
    id: Int32Array;
    settlementId: Int32Array;
    x: Float32Array;
    y: Float32Array;
    prevX: Float32Array;
    prevY: Float32Array;
    hp: Float32Array;
    maxHp: Float32Array;
    flags: Uint32Array;
  };
  trains: {
    count: number;
    id: Int32Array;
    x: Float32Array;
    y: Float32Array;
    prevX: Float32Array;
    prevY: Float32Array;
    vx: Float32Array;
    vy: Float32Array;
    hp: Float32Array;
    maxHp: Float32Array;
    flags: Uint32Array;
  };
  warbands: {
    count: number;
    id: Int32Array;
    settlementId: Int32Array;
    x: Float32Array;
    y: Float32Array;
    prevX: Float32Array;
    prevY: Float32Array;
    flags: Uint32Array;
  };
  effects: {
    count: number;
    x: Float32Array;
    y: Float32Array;
    fromX: Float32Array;
    fromY: Float32Array;
    toX: Float32Array;
    toY: Float32Array;
    flags: Uint32Array;
  };
  spirits: {
    count: number;
    id: Int32Array;
    x: Float32Array;
    y: Float32Array;
  };
}

export class PaletteRegistry {
  colors: string[] = ['#dc2626', '#38bdf8', '#f59e0b', '#10b981', '#a855f7', '#fbbf24'];
  private map = new Map<string, number>();

  constructor() {
    for (let i = 0; i < this.colors.length; i++) {
      this.map.set(this.colors[i], i);
    }
  }

  getIndex(color: string | null | undefined, fallback = '#dc2626'): number {
    const key = color || fallback;
    let idx = this.map.get(key);
    if (idx === undefined) {
      if (this.colors.length >= 255) return 0;
      idx = this.colors.length;
      this.colors.push(key);
      this.map.set(key, idx);
    }
    return idx;
  }
}

function align4(bytes: number): number {
  return (bytes + 3) & ~3;
}

export function computeFrameByteLength(
  agentCount: number,
  animalCount: number,
  vesselCount: number,
  trainCount: number,
  warbandCount: number,
  effectCount: number,
  spiritCount: number
): number {
  let bytes = HEADER_FLOATS * 8; // Float64Array header
  bytes += agentCount * 40; // 6 f32 + 2 i32 + 2 u32 = 40B
  bytes += animalCount * 28; // 5 f32 + 1 i32 + 1 u32 = 28B
  bytes += vesselCount * 36; // 6 f32 + 2 i32 + 1 u32 = 36B
  bytes += trainCount * 44; // 9 f32 + 1 i32 + 1 u32 = 44B
  bytes += warbandCount * 28; // 4 f32 + 2 i32 + 1 u32 = 28B
  bytes += effectCount * 28; // 6 f32 + 1 u32 = 28B
  bytes += spiritCount * 12; // 2 f32 + 1 i32 = 12B
  return align4(bytes);
}

export function packSimulationFrame(sim: any, palette: PaletteRegistry): ArrayBuffer {
  const agents = sim.agents || [];
  const animals = sim.animalSystem?.animals || [];
  const vessels = sim.navalSystem?.vessels || [];
  const trains = sim.infrastructureSystem?.railConvoys || [];
  const warbandsMap = sim.warfareSystem?.warbands;
  const effects = sim.warfareSystem?.combatEffects || [];
  const spirits = sim.spectralSpirits || [];
  const tickNow = sim.clock?.tick ?? 0;

  // Count active warbands
  let warbandCount = 0;
  if (warbandsMap) {
    for (const wb of warbandsMap.values()) {
      if (wb && wb.active && wb.state !== 'destroyed') warbandCount++;
    }
  }

  let livingAgentCount = 0;
  for (let i = 0; i < agents.length; i++) {
    if (agents[i] && agents[i].alive !== false) livingAgentCount++;
  }

  let livingAnimalCount = 0;
  for (let i = 0; i < animals.length; i++) {
    if (animals[i] && animals[i].alive !== false) livingAnimalCount++;
  }

  let livingVesselCount = 0;
  for (let i = 0; i < vessels.length; i++) {
    if (vessels[i] && !vessels[i]._sunk) livingVesselCount++;
  }

  let activeTrainCount = 0;
  for (let i = 0; i < trains.length; i++) {
    if (trains[i] && trains[i].state !== 'wrecked') activeTrainCount++;
  }

  const effectCount = effects.length;
  const spiritCount = spirits.length;

  const byteLen = computeFrameByteLength(
    livingAgentCount,
    livingAnimalCount,
    livingVesselCount,
    activeTrainCount,
    warbandCount,
    effectCount,
    spiritCount
  );
  const buffer = new ArrayBuffer(byteLen);

  const header = new Float64Array(buffer, 0, HEADER_FLOATS);
  const time = sim.clock?.getTime?.() || { tick: sim.clock?.tick ?? 0, days: 0, hours: 0 };
  header[0] = time.tick ?? 0;
  header[1] = sim.clock?.speed ?? 0;
  header[2] = time.days ?? 0;
  header[3] = time.hours ?? 0;
  header[4] = livingAgentCount;
  header[5] = livingAnimalCount;
  header[6] = livingVesselCount;
  header[7] = activeTrainCount;
  header[8] = warbandCount;
  header[9] = effectCount;
  header[10] = spiritCount;
  header[11] = sim.lodStats?.tier0 ?? 0;
  header[12] = sim.lodStats?.tier1 ?? 0;
  header[13] = sim.lodStats?.tier2 ?? 0;
  header[14] = sim.lodStats?.avgTickMs ?? 0;
  header[15] = sim._fireActive ? 1 : 0;

  let offset = HEADER_FLOATS * 8;

  // Agents
  const ax = new Float32Array(buffer, offset, livingAgentCount); offset += livingAgentCount * 4;
  const ay = new Float32Array(buffer, offset, livingAgentCount); offset += livingAgentCount * 4;
  const apx = new Float32Array(buffer, offset, livingAgentCount); offset += livingAgentCount * 4;
  const apy = new Float32Array(buffer, offset, livingAgentCount); offset += livingAgentCount * 4;
  const ahp = new Float32Array(buffer, offset, livingAgentCount); offset += livingAgentCount * 4;
  const amhp = new Float32Array(buffer, offset, livingAgentCount); offset += livingAgentCount * 4;
  const aid = new Int32Array(buffer, offset, livingAgentCount); offset += livingAgentCount * 4;
  const asid = new Int32Array(buffer, offset, livingAgentCount); offset += livingAgentCount * 4;
  const aFlags0 = new Uint32Array(buffer, offset, livingAgentCount); offset += livingAgentCount * 4;
  const aFlags1 = new Uint32Array(buffer, offset, livingAgentCount); offset += livingAgentCount * 4;

  let wi = 0;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a || a.alive === false) continue;
    ax[wi] = a.x || 0;
    ay[wi] = a.y || 0;
    apx[wi] = a._prevTickX !== undefined ? a._prevTickX : (a.x || 0);
    apy[wi] = a._prevTickY !== undefined ? a._prevTickY : (a.y || 0);
    a._prevTickX = a.x || 0;
    a._prevTickY = a.y || 0;

    ahp[wi] = a.combat?.health ?? a.health ?? 100;
    amhp[wi] = a.combat?.maxHealth ?? a.maxHealth ?? 100;
    aid[wi] = a.id | 0;
    asid[wi] = a.settlementId != null ? (a.settlementId | 0) : -1;

    const wt = a.combat?.weaponType || 'unarmed';
    const role = a.combatRole || wt;
    const isFlying = role === 'plane' || wt === 'plane' || wt === 'drone' || wt === 'orbital_striker' || Boolean(a.combat?.isFlying);
    const isTank = role === 'tank' || wt === 'tank';
    const flash = Math.max(0, Math.min(15, a.visuals?.flashRed || 0));
    if (a.visuals && a.visuals.flashRed > 0) a.visuals.flashRed--;

    const jobIdx = JOB_MAP.get(a.role || a.job || 'citizen') ?? JOB_MAP.get(a.job || 'citizen') ?? 0;
    const weaponIdx = WEAPON_MAP.get(wt) ?? 0;
    const actType = typeof a.currentAction === 'string' ? a.currentAction : a.currentAction?.type || 'none';
    const actionIdx = ACTION_MAP.get(actType) ?? 0;

    let f0 = 1; // alive
    if (a.isMonarch) f0 |= 1 << 1;
    if (a.militaryDuty) f0 |= 1 << 2;
    if (a.isExternalRaider) f0 |= 1 << 3;
    if (a.isRebel) f0 |= 1 << 4;
    if (a.wounded) f0 |= 1 << 5;
    if (a.embarked) f0 |= 1 << 6;
    if (a.hasShield) f0 |= 1 << 7;
    if (a.path && a.path.length > 0) f0 |= 1 << 8;
    if (a.combatRole === 'shieldbearer') f0 |= 1 << 9;
    if (isTank) f0 |= 1 << 10;
    if (isFlying) f0 |= 1 << 11;
    f0 |= (flash & 0xf) << 12;
    f0 |= (jobIdx & 0x1f) << 16;
    f0 |= (weaponIdx & 0x1f) << 21;
    f0 |= (actionIdx & 0x1f) << 26;
    if (a._movingHoldUntil || (a.path && a.path.length > 0)) f0 |= (1 << 31) >>> 0;
    aFlags0[wi] = f0 >>> 0;

    let carry = 0;
    const inv = a.inventory;
    if (inv && !a.militaryDuty) {
      if ((inv.uranium || 0) > 0) carry = 4;
      else if ((inv.wood_log || 0) + (inv.plank || 0) > 0) carry = 1;
      else if ((inv.ore_iron || 0) + (inv.iron_ingot || 0) > 0) carry = 2;
      else if ((inv.wheat || 0) + (inv.bread || 0) + (inv.meat || 0) >= 2) carry = 3;
    }
    const colorIdx = palette.getIndex(a.factionColor, '#dc2626');
    const ageVal = Math.max(0, Math.min(511, (a.age || 0) | 0));
    const quipId = (a._quipId > 0 && (a._quipUntilTick || 0) > tickNow) ? (a._quipId & 0x3f) : 0;
    const isAttackingBit = (a.combat?.attackFlashTicks || 0) > 0 ? 1 : 0;
    const isRecoilBit = (a.combat?.recoilTicks || 0) > 0 ? 1 : 0;
    const strikeDir = (a.combat?.strikeDir || 0) & 0xf;
    aFlags1[wi] = (
      (carry & 0x7) |
      ((colorIdx & 0xff) << 3) |
      ((ageVal & 0x1ff) << 11) |
      ((quipId & 0x3f) << 20) |
      (isAttackingBit << 26) |
      (isRecoilBit << 27) |
      ((strikeDir & 0xf) << 28)
    ) >>> 0;
    wi++;
  }

  // Animals
  const anid = new Int32Array(buffer, offset, livingAnimalCount); offset += livingAnimalCount * 4;
  const anx = new Float32Array(buffer, offset, livingAnimalCount); offset += livingAnimalCount * 4;
  const any = new Float32Array(buffer, offset, livingAnimalCount); offset += livingAnimalCount * 4;
  const anpx = new Float32Array(buffer, offset, livingAnimalCount); offset += livingAnimalCount * 4;
  const anpy = new Float32Array(buffer, offset, livingAnimalCount); offset += livingAnimalCount * 4;
  const anhp = new Float32Array(buffer, offset, livingAnimalCount); offset += livingAnimalCount * 4;
  const anFlags = new Uint32Array(buffer, offset, livingAnimalCount); offset += livingAnimalCount * 4;
  wi = 0;
  for (let i = 0; i < animals.length; i++) {
    const an = animals[i];
    if (!an || an.alive === false) continue;
    anid[wi] = typeof an.id === 'number' ? an.id : wi + 1;
    anx[wi] = an.x || 0;
    any[wi] = an.y || 0;
    anpx[wi] = an._prevTickX !== undefined ? an._prevTickX : (an.x || 0);
    anpy[wi] = an._prevTickY !== undefined ? an._prevTickY : (an.y || 0);
    an._prevTickX = an.x || 0;
    an._prevTickY = an.y || 0;
    anhp[wi] = an.health ?? 40;
    const spIdx = SPECIES_MAP.get(an.species) ?? 0;
    anFlags[wi] = ((spIdx & 0x7) | ((an.fleeingTicks || 0) > 0 ? 8 : 0) | (Math.min(511, (an.age || 0) | 0) << 4)) >>> 0;
    wi++;
  }

  // Vessels
  const vid = new Int32Array(buffer, offset, livingVesselCount); offset += livingVesselCount * 4;
  const vsid = new Int32Array(buffer, offset, livingVesselCount); offset += livingVesselCount * 4;
  const vx = new Float32Array(buffer, offset, livingVesselCount); offset += livingVesselCount * 4;
  const vy = new Float32Array(buffer, offset, livingVesselCount); offset += livingVesselCount * 4;
  const vpx = new Float32Array(buffer, offset, livingVesselCount); offset += livingVesselCount * 4;
  const vpy = new Float32Array(buffer, offset, livingVesselCount); offset += livingVesselCount * 4;
  const vhp = new Float32Array(buffer, offset, livingVesselCount); offset += livingVesselCount * 4;
  const vmhp = new Float32Array(buffer, offset, livingVesselCount); offset += livingVesselCount * 4;
  const vFlags = new Uint32Array(buffer, offset, livingVesselCount); offset += livingVesselCount * 4;
  wi = 0;
  for (let i = 0; i < vessels.length; i++) {
    const v = vessels[i];
    if (!v || v._sunk) continue;
    vid[wi] = v.id | 0;
    vsid[wi] = v.settlementId != null ? (v.settlementId | 0) : -1;
    vx[wi] = v.x || 0;
    vy[wi] = v.y || 0;
    vpx[wi] = v._prevTickX !== undefined ? v._prevTickX : (v.x || 0);
    vpy[wi] = v._prevTickY !== undefined ? v._prevTickY : (v.y || 0);
    v._prevTickX = v.x || 0;
    v._prevTickY = v.y || 0;
    vhp[wi] = v.hp ?? 100;
    vmhp[wi] = v.maxHp ?? 100;
    const kIdx = VESSEL_KIND_MAP.get(v.kind) ?? 0;
    const tIdx = WARSHIP_TIER_MAP.get(v.warshipTier) ?? 0;
    const sIdx = VESSEL_STATE_MAP.get(v.state) ?? 0;
    const colIdx = palette.getIndex(v.bannerColor, '#38bdf8');
    const cAmt = Math.max(0, Math.min(1023, (v.cargo?.amount || 0) | 0));
    const facingBit = (v.facing || 1) < 0 ? 1 : 0;
    const eraId = Math.max(1, Math.min(15, (v.eraId || 1) | 0));
    vFlags[wi] =
      ((kIdx & 0x3) |
        ((tIdx & 0x7) << 2) |
        ((sIdx & 0x7) << 5) |
        (facingBit << 8) |
        ((eraId & 0xf) << 9) |
        ((cAmt & 0x3ff) << 13) |
        ((colIdx & 0xff) << 23)) >>>
      0;
    wi++;
  }

  // Trains
  const tid = new Int32Array(buffer, offset, activeTrainCount); offset += activeTrainCount * 4;
  const tx = new Float32Array(buffer, offset, activeTrainCount); offset += activeTrainCount * 4;
  const ty = new Float32Array(buffer, offset, activeTrainCount); offset += activeTrainCount * 4;
  const tpx = new Float32Array(buffer, offset, activeTrainCount); offset += activeTrainCount * 4;
  const tpy = new Float32Array(buffer, offset, activeTrainCount); offset += activeTrainCount * 4;
  const tvx = new Float32Array(buffer, offset, activeTrainCount); offset += activeTrainCount * 4;
  const tvy = new Float32Array(buffer, offset, activeTrainCount); offset += activeTrainCount * 4;
  const thp = new Float32Array(buffer, offset, activeTrainCount); offset += activeTrainCount * 4;
  const tmhp = new Float32Array(buffer, offset, activeTrainCount); offset += activeTrainCount * 4;
  const tFlags = new Uint32Array(buffer, offset, activeTrainCount); offset += activeTrainCount * 4;
  wi = 0;
  for (let i = 0; i < trains.length; i++) {
    const c = trains[i];
    if (!c || c.state === 'wrecked') continue;
    tid[wi] = c.id | 0;
    tx[wi] = c.x || 0;
    ty[wi] = c.y || 0;
    tpx[wi] = c._prevTickX !== undefined ? c._prevTickX : (c.x || 0);
    tpy[wi] = c._prevTickY !== undefined ? c._prevTickY : (c.y || 0);
    c._prevTickX = c.x || 0;
    c._prevTickY = c.y || 0;
    tvx[wi] = c.vx || 0;
    tvy[wi] = c.vy || 0;
    thp[wi] = c.hp ?? 100;
    tmhp[wi] = c.maxHp ?? 100;
    const cargoIdx = CARGO_MAP.get(c.cargoType || 'none') ?? 0;
    const colIdx = palette.getIndex(c.factionColor, '#f59e0b');
    const eraId = Math.max(1, Math.min(15, (c.eraId || 7) | 0));
    tFlags[wi] = ((eraId & 0xf) | ((cargoIdx & 0x7) << 4) | ((colIdx & 0xff) << 7)) >>> 0;
    wi++;
  }

  // Warbands
  const wid = new Int32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wsid = new Int32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wbx = new Float32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wby = new Float32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wbpx = new Float32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wbpy = new Float32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wbFlags = new Uint32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  wi = 0;
  if (warbandsMap) {
    for (const wb of warbandsMap.values()) {
      if (!wb || !wb.active || wb.state === 'destroyed') continue;
      const cx = wb.centroidX ?? wb.x ?? 0;
      const cy = wb.centroidY ?? wb.y ?? 0;
      wid[wi] = wb.id | 0;
      wsid[wi] = wb.settlementId != null ? (wb.settlementId | 0) : -1;
      wbx[wi] = cx;
      wby[wi] = cy;
      wbpx[wi] = wb._prevTickX !== undefined ? wb._prevTickX : cx;
      wbpy[wi] = wb._prevTickY !== undefined ? wb._prevTickY : cy;
      wb._prevTickX = cx;
      wb._prevTickY = cy;
      const sz = Math.max(0, Math.min(255, wb.markerSize || wb.soldiers?.length || 1));
      const morale = Math.max(0, Math.min(100, (wb.markerMorale ?? wb.morale ?? 100) | 0));
      const stIdx = WARBAND_STATE_MAP.get(wb.state) ?? 0;
      const eraId = Math.max(1, Math.min(15, (wb.eraId || 1) | 0));
      const colIdx = palette.getIndex(wb.bannerColor, '#ef4444');
      const raidBit = wb.isExternalRaid ? 1 : 0;
      wbFlags[wi] =
        ((sz & 0xff) |
          ((morale & 0x7f) << 8) |
          ((stIdx & 0xf) << 15) |
          ((eraId & 0xf) << 19) |
          (raidBit << 23) |
          ((colIdx & 0xff) << 24)) >>>
        0;
      wi++;
    }
  }

  // Effects
  const ex = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const ey = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const efx = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const efy = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const etx = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const ety = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const eFlags = new Uint32Array(buffer, offset, effectCount); offset += effectCount * 4;
  for (let i = 0; i < effectCount; i++) {
    const ef = effects[i];
    ex[i] = ef.x || 0;
    ey[i] = ef.y || 0;
    efx[i] = ef.fromX !== undefined ? ef.fromX : (ef.x || 0);
    efy[i] = ef.fromY !== undefined ? ef.fromY : (ef.y || 0);
    etx[i] = ef.toX !== undefined ? ef.toX : (ef.x || 0);
    ety[i] = ef.toY !== undefined ? ef.toY : (ef.y || 0);
    const tIdx = EFFECT_MAP.get(ef.type) ?? 12;
    const dur = Math.max(0, Math.min(4095, (ef.duration || 0) | 0));
    eFlags[i] = ((tIdx & 0x1f) | ((dur & 0xfff) << 5)) >>> 0;
  }

  // Spectral Spirits
  const spid = new Int32Array(buffer, offset, spiritCount); offset += spiritCount * 4;
  const spx = new Float32Array(buffer, offset, spiritCount); offset += spiritCount * 4;
  const spy = new Float32Array(buffer, offset, spiritCount); offset += spiritCount * 4;
  for (let i = 0; i < spiritCount; i++) {
    const sp = spirits[i];
    spid[i] = sp?.id ?? i;
    spx[i] = sp?.x || 0;
    spy[i] = sp?.y || 0;
  }

  return buffer;
}

export function unpackSimulationFrame(buffer: ArrayBuffer, palette: string[]): UnpackedFrameView {
  const headerBuf = new Float64Array(buffer, 0, HEADER_FLOATS);
  const agentCount = headerBuf[4] | 0;
  const animalCount = headerBuf[5] | 0;
  const vesselCount = headerBuf[6] | 0;
  const trainCount = headerBuf[7] | 0;
  const warbandCount = headerBuf[8] | 0;
  const effectCount = headerBuf[9] | 0;
  const spiritCount = headerBuf[10] | 0;

  let offset = HEADER_FLOATS * 8;

  const ax = new Float32Array(buffer, offset, agentCount); offset += agentCount * 4;
  const ay = new Float32Array(buffer, offset, agentCount); offset += agentCount * 4;
  const apx = new Float32Array(buffer, offset, agentCount); offset += agentCount * 4;
  const apy = new Float32Array(buffer, offset, agentCount); offset += agentCount * 4;
  const ahp = new Float32Array(buffer, offset, agentCount); offset += agentCount * 4;
  const amhp = new Float32Array(buffer, offset, agentCount); offset += agentCount * 4;
  const aid = new Int32Array(buffer, offset, agentCount); offset += agentCount * 4;
  const asid = new Int32Array(buffer, offset, agentCount); offset += agentCount * 4;
  const aFlags0 = new Uint32Array(buffer, offset, agentCount); offset += agentCount * 4;
  const aFlags1 = new Uint32Array(buffer, offset, agentCount); offset += agentCount * 4;

  const idToSlot = new Map<number, number>();
  for (let i = 0; i < agentCount; i++) {
    idToSlot.set(aid[i], i);
  }

  const anid = new Int32Array(buffer, offset, animalCount); offset += animalCount * 4;
  const anx = new Float32Array(buffer, offset, animalCount); offset += animalCount * 4;
  const any = new Float32Array(buffer, offset, animalCount); offset += animalCount * 4;
  const anpx = new Float32Array(buffer, offset, animalCount); offset += animalCount * 4;
  const anpy = new Float32Array(buffer, offset, animalCount); offset += animalCount * 4;
  const anhp = new Float32Array(buffer, offset, animalCount); offset += animalCount * 4;
  const anFlags = new Uint32Array(buffer, offset, animalCount); offset += animalCount * 4;

  const vid = new Int32Array(buffer, offset, vesselCount); offset += vesselCount * 4;
  const vsid = new Int32Array(buffer, offset, vesselCount); offset += vesselCount * 4;
  const vx = new Float32Array(buffer, offset, vesselCount); offset += vesselCount * 4;
  const vy = new Float32Array(buffer, offset, vesselCount); offset += vesselCount * 4;
  const vpx = new Float32Array(buffer, offset, vesselCount); offset += vesselCount * 4;
  const vpy = new Float32Array(buffer, offset, vesselCount); offset += vesselCount * 4;
  const vhp = new Float32Array(buffer, offset, vesselCount); offset += vesselCount * 4;
  const vmhp = new Float32Array(buffer, offset, vesselCount); offset += vesselCount * 4;
  const vFlags = new Uint32Array(buffer, offset, vesselCount); offset += vesselCount * 4;

  const tid = new Int32Array(buffer, offset, trainCount); offset += trainCount * 4;
  const tx = new Float32Array(buffer, offset, trainCount); offset += trainCount * 4;
  const ty = new Float32Array(buffer, offset, trainCount); offset += trainCount * 4;
  const tpx = new Float32Array(buffer, offset, trainCount); offset += trainCount * 4;
  const tpy = new Float32Array(buffer, offset, trainCount); offset += trainCount * 4;
  const tvx = new Float32Array(buffer, offset, trainCount); offset += trainCount * 4;
  const tvy = new Float32Array(buffer, offset, trainCount); offset += trainCount * 4;
  const thp = new Float32Array(buffer, offset, trainCount); offset += trainCount * 4;
  const tmhp = new Float32Array(buffer, offset, trainCount); offset += trainCount * 4;
  const tFlags = new Uint32Array(buffer, offset, trainCount); offset += trainCount * 4;

  const wid = new Int32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wsid = new Int32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wbx = new Float32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wby = new Float32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wbpx = new Float32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wbpy = new Float32Array(buffer, offset, warbandCount); offset += warbandCount * 4;
  const wbFlags = new Uint32Array(buffer, offset, warbandCount); offset += warbandCount * 4;

  const ex = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const ey = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const efx = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const efy = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const etx = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const ety = new Float32Array(buffer, offset, effectCount); offset += effectCount * 4;
  const eFlags = new Uint32Array(buffer, offset, effectCount); offset += effectCount * 4;

  const spid = new Int32Array(buffer, offset, spiritCount); offset += spiritCount * 4;
  const spx = new Float32Array(buffer, offset, spiritCount); offset += spiritCount * 4;
  const spy = new Float32Array(buffer, offset, spiritCount); offset += spiritCount * 4;

  return {
    header: {
      tick: headerBuf[0] | 0,
      speed: headerBuf[1],
      days: headerBuf[2] | 0,
      hours: headerBuf[3] | 0,
      agentCount,
      animalCount,
      vesselCount,
      trainCount,
      warbandCount,
      effectCount,
      spiritCount,
      tier0: headerBuf[11] | 0,
      tier1: headerBuf[12] | 0,
      tier2: headerBuf[13] | 0,
      avgTickMs: headerBuf[14],
      fireActive: headerBuf[15] > 0.5,
    },
    palette,
    agents: {
      count: agentCount,
      x: ax,
      y: ay,
      prevX: apx,
      prevY: apy,
      hp: ahp,
      maxHp: amhp,
      id: aid,
      settlementId: asid,
      flags0: aFlags0,
      flags1: aFlags1,
      idToSlot,
    },
    animals: { count: animalCount, id: anid, x: anx, y: any, prevX: anpx, prevY: anpy, hp: anhp, flags: anFlags },
    vessels: { count: vesselCount, id: vid, settlementId: vsid, x: vx, y: vy, prevX: vpx, prevY: vpy, hp: vhp, maxHp: vmhp, flags: vFlags },
    trains: { count: trainCount, id: tid, x: tx, y: ty, prevX: tpx, prevY: tpy, vx: tvx, vy: tvy, hp: thp, maxHp: tmhp, flags: tFlags },
    warbands: { count: warbandCount, id: wid, settlementId: wsid, x: wbx, y: wby, prevX: wbpx, prevY: wbpy, flags: wbFlags },
    effects: { count: effectCount, x: ex, y: ey, fromX: efx, fromY: efy, toX: etx, toY: ety, flags: eFlags },
    spirits: { count: spiritCount, id: spid, x: spx, y: spy },
  };
}

/**
 * Hydrates a reusable scratch Agent-like object from a packed slot so detailed
 * render25DAgent can render heroes, soldiers, tanks, aircraft & hovered agents
 * without retaining 4,000 full JS Agent objects on the main thread.
 */
export function fillScratchAgentFromPacked(
  view: PackedAgentsView,
  slot: number,
  palette: string[],
  out: any,
  prevCoords?: { rx: number; ry: number } | null
): any {
  const f0 = view.flags0[slot];
  const f1 = view.flags1[slot];
  const job = JOB_ENUM[(f0 >>> 16) & 0x1f] || 'citizen';
  const weapon = WEAPON_ENUM[(f0 >>> 21) & 0x1f] || 'unarmed';
  const action = ACTION_ENUM[(f0 >>> 26) & 0x1f] || 'none';
  const carryKind = f1 & 0x7;
  const colIdx = (f1 >>> 3) & 0xff;
  const age = (f1 >>> 11) & 0x1ff;
  const quipId = (f1 >>> 20) & 0x3f;
  const isAttacking = ((f1 >>> 26) & 1) !== 0;
  const isHitRecoil = ((f1 >>> 27) & 1) !== 0;
  const strikeDir = (f1 >>> 28) & 0xf;

  out.id = view.id[slot];
  out.x = view.x[slot];
  out.y = view.y[slot];
  out._fromX = prevCoords ? prevCoords.rx : view.prevX[slot];
  out._fromY = prevCoords ? prevCoords.ry : view.prevY[slot];
  out.settlementId = view.settlementId[slot] >= 0 ? view.settlementId[slot] : null;
  out.alive = (f0 & 1) !== 0;
  out.isMonarch = (f0 & (1 << 1)) !== 0;
  out.militaryDuty = (f0 & (1 << 2)) !== 0;
  out.isExternalRaider = (f0 & (1 << 3)) !== 0;
  out.isRebel = (f0 & (1 << 4)) !== 0;
  out.wounded = (f0 & (1 << 5)) !== 0;
  out.embarked = (f0 & (1 << 6)) !== 0;
  out.hasShield = (f0 & (1 << 7)) !== 0;
  out._hasPath = (f0 & (1 << 8)) !== 0;
  out.combatRole = (f0 & (1 << 11)) !== 0 ? 'plane' : (f0 & (1 << 10)) !== 0 ? 'tank' : (f0 & (1 << 9)) !== 0 ? 'shieldbearer' : weapon;
  out.job = job;
  out.role = job;
  out.age = age;
  out.factionColor = palette[colIdx] || '#dc2626';
  out.currentAction = action === 'none' ? null : action;
  out._quipId = quipId;
  out._quipUntilTick = quipId > 0 ? Number.MAX_SAFE_INTEGER : 0;

  if (!out.combat) out.combat = { health: 100, maxHealth: 100, weaponType: 'unarmed', isFlying: false, isAttacking: false, attackFlashTicks: 0, recoilTicks: 0, strikeDir: 0 };
  out.combat.health = view.hp[slot];
  out.combat.maxHealth = view.maxHp[slot];
  out.combat.weaponType = weapon;
  out.combat.isFlying = (f0 & (1 << 11)) !== 0;
  out.combat.isAttacking = isAttacking;
  out.combat.attackFlashTicks = isAttacking ? 1 : 0;
  out.combat.recoilTicks = isHitRecoil ? 1 : 0;
  out.combat.strikeDir = strikeDir;

  out.health = view.hp[slot];
  out.maxHealth = view.maxHp[slot];

  if (!out.visuals) out.visuals = { flashRed: 0 };
  out.visuals.flashRed = (f0 >>> 12) & 0xf;

  if (!out.inventory) out.inventory = { wood_log: 0, ore_iron: 0, wheat: 0, uranium: 0 };
  out.inventory.wood_log = carryKind === 1 ? 1 : 0;
  out.inventory.ore_iron = carryKind === 2 ? 1 : 0;
  out.inventory.wheat = carryKind === 3 ? 2 : 0;
  out.inventory.uranium = carryKind === 4 ? 1 : 0;

  if (!out.path) out.path = [];
  out.path.length = (f0 & (1 << 8)) !== 0 ? 1 : 0;

  return out;
}
