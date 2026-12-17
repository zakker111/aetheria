// Deterministic witty battle speech bubbles & dry-land combat knockback helpers.
// Pure ES module compatible with both Node tests and Vite/browser workers.

export const BATTLE_QUIPS = Object.freeze([
  null, // 0 = no active speech bubble
  // 1..8: Charge / Melee clash
  { id: 1, tone: 'charge', text: 'For glory and a hot stew!' },
  { id: 2, tone: 'charge', text: 'Hold the line—no blinking!' },
  { id: 3, tone: 'charge', text: 'Have at thee, scoundrel!' },
  { id: 4, tone: 'charge', text: 'My boots cost more than thy sword!' },
  { id: 5, tone: 'charge', text: 'Step closer, I dare ya!' },
  { id: 6, tone: 'charge', text: 'Right in the shins!' },
  { id: 7, tone: 'charge', text: 'I skipped lunch for this?!' },
  { id: 8, tone: 'charge', text: 'Not the face! Not the face!' },

  // 9..16: Critical hit / heavy smash
  { id: 9, tone: 'crit', text: 'BONK! Back to the Stone Age!' },
  { id: 10, tone: 'crit', text: 'Felt that one in my ancestors!' },
  { id: 11, tone: 'crit', text: 'CRACK! Did ya hear that?!' },
  { id: 12, tone: 'crit', text: 'Special delivery—one knuckle!' },
  { id: 13, tone: 'crit', text: 'Timber!! Down he goes!' },
  { id: 14, tone: 'crit', text: 'Parry THIS, you casual!' },
  { id: 15, tone: 'crit', text: 'Straight into next Tuesday!' },
  { id: 16, tone: 'crit', text: 'OOOF! That left a dent!' },

  // 17..22: Shield block / parry
  { id: 17, tone: 'blocked', text: 'CLANG! Nice try, butterfingers!' },
  { id: 18, tone: 'blocked', text: 'Oak board beats rusty steel!' },
  { id: 19, tone: 'blocked', text: 'Missed me! Mostly!' },
  { id: 20, tone: 'blocked', text: 'Thank the smith for this shield!' },
  { id: 21, tone: 'blocked', text: 'Gonna need a bigger stick!' },
  { id: 22, tone: 'blocked', text: 'Blocked! Now hold still!' },

  // 23..30: Low-HP panic / routing
  { id: 23, tone: 'panic', text: 'Mommy! I left the stove on!' },
  { id: 24, tone: 'panic', text: 'Tactical retreat! Very tactical!' },
  { id: 25, tone: 'panic', text: 'Wait—we can talk this out!' },
  { id: 26, tone: 'panic', text: 'Tis but a flesh wound... BYE!' },
  { id: 27, tone: 'panic', text: 'Who signed me up for infantry?!' },
  { id: 28, tone: 'panic', text: 'Legs, don’t fail me now!' },
  { id: 29, tone: 'panic', text: 'I yield! Mostly! Kinda!' },
  { id: 30, tone: 'panic', text: 'Medic! Or a priest! Preferably both!' },

  // 31..36: Modern / gunpowder / armored / air
  { id: 31, tone: 'modern', text: 'Say hello to high caliber!' },
  { id: 32, tone: 'modern', text: 'Bringing a sword to a tank fight?!' },
  { id: 33, tone: 'modern', text: 'Suppressing fire!! Keep heads down!' },
  { id: 34, tone: 'modern', text: 'Danger close—eat shrapnel!' },
  { id: 35, tone: 'modern', text: 'Armor plating laughs at arrows!' },
  { id: 36, tone: 'modern', text: 'Clear the skies, coming hot!' },

  // 37..42: Knockout / victory quip
  { id: 37, tone: 'victory', text: 'Write THAT in the Chronicle!' },
  { id: 38, tone: 'victory', text: 'Another notch on the hilt!' },
  { id: 39, tone: 'victory', text: 'Check his pockets for snacks!' },
  { id: 40, tone: 'victory', text: 'Who’s next?! Line up neatly!' },
  { id: 41, tone: 'victory', text: 'That settles the border dispute!' },
  { id: 42, tone: 'victory', text: 'Long live the winning side!' },
]);

const TONE_BUCKETS = Object.freeze({
  charge: [1, 2, 3, 4, 5, 6, 7, 8],
  crit: [9, 10, 11, 12, 13, 14, 15, 16],
  blocked: [17, 18, 19, 20, 21, 22],
  panic: [23, 24, 25, 26, 27, 28, 29, 30],
  modern: [31, 32, 33, 34, 35, 36],
  victory: [37, 38, 39, 40, 41, 42],
});

/**
 * Deterministically selects a quip ID (1..42) from a tone bucket without consuming RNG.
 */
export function pickBattleQuip(tone, seedInt = 0) {
  const bucket = TONE_BUCKETS[tone] || TONE_BUCKETS.charge;
  const h = ((((seedInt | 0) * 2654435761) >>> 0) ^ 0x9e3779b9) >>> 0;
  return bucket[h % bucket.length];
}

export function getBattleQuipEntry(quipId) {
  if (!quipId || quipId <= 0 || quipId >= BATTLE_QUIPS.length) return null;
  return BATTLE_QUIPS[quipId];
}

/**
 * Assigns a speech bubble quip to an agent with per-agent anti-spam cooldown.
 * Priority tones ('panic', 'crit', 'victory') can override low-priority chatter.
 */
export function triggerAgentQuip(agent, tone, tickNow = 0, extraSeed = 0, durationTicks = 28, cooldownTicks = 44) {
  if (!agent || !agent.alive) return 0;
  const tick = tickNow | 0;
  const isPriority = tone === 'panic' || tone === 'crit' || tone === 'victory' || tone === 'blocked';
  if (!isPriority && (agent._nextQuipTick || 0) > tick) return 0;
  if (isPriority && (agent._quipUntilTick || 0) > tick && (agent._quipPriority || 0) >= 2 && tone !== 'panic') {
    return 0;
  }
  // Keep battlefield speech witty rather than putting bubbles over 100% of strikes
  const mix = (((agent.id || 1) * 73856093) ^ (tick * 19349663) ^ ((extraSeed | 0) * 83492791)) >>> 0;
  if (!isPriority && (mix % 100) >= 34) {
    agent._nextQuipTick = tick + 16;
    return 0;
  }
  if (isPriority && tone === 'crit' && (mix % 100) >= 75) {
    return 0;
  }
  const qId = pickBattleQuip(tone, mix);
  agent._quipId = qId;
  agent._quipUntilTick = tick + durationTicks;
  agent._nextQuipTick = tick + cooldownTicks;
  agent._quipPriority = tone === 'panic' ? 3 : isPriority ? 2 : 1;
  return qId;
}

/**
 * Quantizes an attack angle (radians) to a 4-bit bucket (0..15).
 */
export function encodeStrikeDir(dx, dy) {
  if (!dx && !dy) return 0;
  const angle = Math.atan2(dy, dx);
  const norm = angle < 0 ? angle + Math.PI * 2 : angle;
  return Math.round((norm / (Math.PI * 2)) * 16) & 0xf;
}

export function decodeStrikeDir(bucket) {
  return ((bucket & 0xf) / 16) * Math.PI * 2;
}

function isDryWalkableTile(world, tx, ty) {
  if (!world) return false;
  if (tx < 1 || ty < 1 || tx >= world.width - 1 || ty >= world.height - 1) return false;
  if (typeof world.isWalkable === 'function' && !world.isWalkable(tx, ty)) return false;
  const idx = ty * world.width + tx;
  const hasBridge = Boolean(world.bridgeTiles && world.bridgeTiles[idx]);
  if (!hasBridge) {
    if (world.waterLevel && world.waterLevel[idx] > 0.25) return false;
    if (world.lakeTiles && world.lakeTiles[idx] > 0) return false;
    const b = world.biome && world.biome[idx];
    if (b === 'water' || b === 'ocean' || b === 'deep_water' || b === 'river' || b === 'lake') {
      return false;
    }
  }
  return true;
}

/**
 * Deterministically knocks back `defender` away from `attacker` along dry walkable ground.
 * Strictly guards against lakes, rivers, oceans, mountains, and map edges.
 */
export function applyCombatKnockback(sim, attacker, defender, maxDist = 0.75) {
  const world = sim?.world;
  if (!world || !defender || !defender.alive) return 0;
  if (defender.embarked || defender.combat?.isFlying || defender.combatRole === 'plane') return 0;
  if (defender.combatRole === 'tank' || defender.combat?.weaponType === 'tank') {
    maxDist = Math.min(maxDist, 0.25);
  }
  if (maxDist <= 0.05) return 0;

  let dx = defender.x - (attacker?.x ?? defender.x);
  let dy = defender.y - (attacker?.y ?? defender.y);
  let len = Math.hypot(dx, dy);
  if (len < 0.01) {
    const fallbackAngle = (((defender.id || 1) * 1.73 + (attacker?.id || 2) * 0.91) % (Math.PI * 2));
    dx = Math.cos(fallbackAngle);
    dy = Math.sin(fallbackAngle);
    len = 1;
  }
  const ux = dx / len;
  const uy = dy / len;

  const startX = defender.x;
  const startY = defender.y;
  let bestX = startX;
  let bestY = startY;
  const steps = 3;
  for (let s = 1; s <= steps; s++) {
    const frac = (s / steps) * maxDist;
    const nx = startX + ux * frac;
    const ny = startY + uy * frac;
    const tx = Math.floor(nx);
    const ty = Math.floor(ny);
    if (!isDryWalkableTile(world, tx, ty)) break;
    bestX = nx;
    bestY = ny;
  }

  const moved = Math.hypot(bestX - startX, bestY - startY);
  if (moved <= 0.02) return 0;

  const oldTx = defender._sx !== undefined ? defender._sx : Math.floor(startX);
  const oldTy = defender._sy !== undefined ? defender._sy : Math.floor(startY);
  defender.x = bestX;
  defender.y = bestY;
  const newTx = Math.floor(bestX);
  const newTy = Math.floor(bestY);
  if ((oldTx !== newTx || oldTy !== newTy) && typeof world.removeFromSpatialIndex === 'function' && typeof world.addToSpatialIndex === 'function') {
    world.removeFromSpatialIndex(oldTx, oldTy, defender);
    world.addToSpatialIndex(newTx, newTy, defender);
  }
  return moved;
}
