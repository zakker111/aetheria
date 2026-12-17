// Verification for Combat Spectacle, Dry-Land Knockbacks, Speech Quips,
// Worker Binary Parity & Watch-Action Hotspot Prioritization.
import { createServer } from 'vite';
import { Simulation } from '../src/simulation/simulation.js';
import {
  BATTLE_QUIPS,
  pickBattleQuip,
  triggerAgentQuip,
  applyCombatKnockback,
  encodeStrikeDir,
} from '../src/core/combatQuips.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (!cond) {
    console.error(`FAIL: ${name}${detail ? ` (${detail})` : ''}`);
    failures++;
  } else {
    console.log(`PASS: ${name}${detail ? ` (${detail})` : ''}`);
  }
}

console.log('--- Testing Combat Spectacle, Knockback Guards, Quips & Worker Parity ---');

// 1. Quip catalog sizing & deterministic cooldown / priority selection
check('BATTLE_QUIPS fits in 6-bit packed field (<= 63)', BATTLE_QUIPS.length <= 64, `len=${BATTLE_QUIPS.length}`);
{
  const q1 = pickBattleQuip('crit', 4242);
  const q2 = pickBattleQuip('crit', 4242);
  check('pickBattleQuip is deterministic', q1 === q2 && q1 >= 9 && q1 <= 16, `q=${q1}`);

  const dummy = { id: 77, alive: true, _quipId: 0, _quipUntilTick: 0, _nextQuipTick: 0, _quipPriority: 0 };
  const panicId = triggerAgentQuip(dummy, 'panic', 120, 5);
  check('Panic quip triggers immediately and sets untilTick', panicId > 0 && dummy._quipUntilTick > 120);
  const blockedLow = triggerAgentQuip(dummy, 'charge', 122, 9);
  check('Cooldown blocks low-priority charge quip immediately after panic', blockedLow === 0);
}

// 2. Dry-land knockback physics + strict water-tile guard
{
  const sim = new Simulation(7701, 64, 64, { scenario: 'warring', maxAgents: 60 });
  const w = sim.world;
  // Find a walkable land tile adjacent to a water/lake tile, or paint a clear test strip
  const testY = 30;
  for (let x = 20; x <= 26; x++) {
    const idx = testY * w.width + x;
    w.elevation[idx] = 45;
    w.waterLevel[idx] = 0;
    w.lakeTiles[idx] = 0;
    w.biome[idx] = 'grassland';
    w.bridgeTiles[idx] = 0;
  }
  // Carve a lake at x >= 24
  for (let x = 24; x <= 26; x++) {
    const idx = testY * w.width + x;
    w.waterLevel[idx] = 2.0;
    w.lakeTiles[idx] = 1;
    w.biome[idx] = 'lake';
  }
  const attacker = sim.spawnAgent(21.2, testY + 0.5);
  const defender = sim.spawnAgent(22.2, testY + 0.5);
  const movedDry = applyCombatKnockback(sim, attacker, defender, 0.8);
  check('Dry-land knockback pushes defender away from attacker', movedDry > 0.5 && defender.x > 22.8, `x=${defender.x.toFixed(2)}`);

  // Position defender right on the shoreline next to the lake (23.8) and push east toward 24.x (lake!)
  defender.x = 23.8;
  defender.y = testY + 0.5;
  attacker.x = 22.8;
  attacker.y = testY + 0.5;
  applyCombatKnockback(sim, attacker, defender, 1.0);
  const endTileX = Math.floor(defender.x);
  const endIdx = Math.floor(defender.y) * w.width + endTileX;
  check(
    'Water guard blocks knockback from pushing agent into lake tile',
    defender.x < 24.0 && w.waterLevel[endIdx] <= 0.25 && w.lakeTiles[endIdx] === 0,
    `endX=${defender.x.toFixed(2)}`
  );
}

// 3. Direct melee/crit combat triggers blood_hit, crit_slash, knockback_dust & strike telemetry
{
  const sim = new Simulation(7702, 80, 80, { scenario: 'warring', maxAgents: 80 });
  const a = sim.spawnAgent(35, 35);
  const b = sim.spawnAgent(36, 35);
  sim.combatSystem.initCombatEntity(a);
  sim.combatSystem.initCombatEntity(b);
  a.militaryDuty = true;
  b.militaryDuty = true;
  a.combat.weaponType = 'knight';
  // Force a heavy hit (>= 16 damage)
  sim.combatSystem.dealDamage(a, b, 24);
  const effTypes = new Set(sim.warfareSystem.combatEffects.map((e) => e.type));
  check('Heavy hit emits crit_slash & blood_hit effects', effTypes.has('crit_slash') && effTypes.has('blood_hit'));
  check('Heavy hit triggers attacker strike flash and defender recoil', a.combat.attackFlashTicks > 0 && b.combat.recoilTicks > 0);
  check('Heavy hit sets valid 4-bit strikeDir', a.combat.strikeDir === encodeStrikeDir(b.x - a.x, b.y - a.y));
}

// 4. Worker binary SoA round-trip + HUD activeClashCount + Watch-Action ranking
const vite = await createServer({
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  logLevel: 'silent',
});
try {
  const fb = await vite.ssrLoadModule('/src/worker/frameBuffer.ts');
  const snapMod = await vite.ssrLoadModule('/src/simulation/worldSnapshot.ts');
  const rendererMod = await vite.ssrLoadModule('/src/presentation/renderer.js');

  const sim = new Simulation(7703, 100, 100, { scenario: 'warring', maxAgents: 120 });
  const attacker = sim.spawnAgent(40, 40);
  const defender = sim.spawnAgent(41, 40);
  sim.combatSystem.initCombatEntity(attacker);
  sim.combatSystem.initCombatEntity(defender);
  attacker.militaryDuty = true;
  attacker.combat.attackFlashTicks = 8;
  attacker.combat.strikeDir = 5;
  defender.combat.recoilTicks = 6;
  defender._quipId = 23;
  defender._quipUntilTick = sim.clock.tick + 30;

  // Push every new combat effect type to verify zero fallback-to-explosion regression
  const testedEffects = [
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
  ];
  sim.warfareSystem.combatEffects.length = 0;
  for (let i = 0; i < testedEffects.length; i++) {
    sim.warfareSystem.combatEffects.push({
      x: 40 + i * 0.2,
      y: 40,
      fromX: 39,
      fromY: 40,
      toX: 41,
      toY: 40,
      type: testedEffects[i],
      duration: 14,
    });
  }

  const palette = new fb.PaletteRegistry();
  const buf = fb.packSimulationFrame(sim, palette);
  const view = fb.unpackSimulationFrame(buf, palette.colors);

  const attSlot = view.agents.idToSlot.get(attacker.id);
  const defSlot = view.agents.idToSlot.get(defender.id);
  const scratchAtt = fb.fillScratchAgentFromPacked(view.agents, attSlot, view.palette, {});
  const scratchDef = fb.fillScratchAgentFromPacked(view.agents, defSlot, view.palette, {});

  check(
    'Packed scratch hydrates attacker strike animation & quantized strikeDir',
    scratchAtt.combat.isAttacking === true && scratchAtt.combat.strikeDir === 5,
    `isAttacking=${scratchAtt.combat.isAttacking}, dir=${scratchAtt.combat.strikeDir}`
  );
  check(
    'Packed scratch hydrates defender recoil & active quipId',
    scratchDef.combat.recoilTicks > 0 && scratchDef._quipId === 23,
    `recoil=${scratchDef.combat.recoilTicks}, quipId=${scratchDef._quipId}`
  );

  const unpackedEffTypes = [];
  for (let i = 0; i < view.effects.count; i++) {
    unpackedEffTypes.push(fb.EFFECT_ENUM[view.effects.flags[i] & 0x1f]);
  }
  const allPreserved = testedEffects.every((t) => unpackedEffTypes.includes(t));
  check('Expanded EFFECT_ENUM round-trips all projectiles & blood/spark FX cleanly', allPreserved, unpackedEffTypes.join(','));

  // HUD snapshot activeClashCount + focusNextBattle priority
  sim.warfareSystem.warbands.set(999, {
    id: 999,
    active: true,
    state: 'engaging',
    settlementName: 'Ironvale',
    x: 45,
    y: 45,
    centroidX: 46,
    centroidY: 47,
    soldiers: [attacker.id],
  });
  const hud = snapMod.buildWorldHudSnapshot(sim, false, false);
  check('HUD snapshot reports positive activeClashCount for engaging battles', hud.activeClashCount >= 1, `count=${hud.activeClashCount}`);

  sim.world.addSkullMonument('Old Scar', 10, 10, 3, 'battle', 1);
  let centered = null;
  const mockRenderer = {
    simulation: sim,
    world: sim.world,
    camera: { zoom: 6 },
    _battleCycleIdx: 0,
    centerOn(x, y, z) { centered = { x, y, z }; },
  };
  const focused = rendererMod.CanvasRenderer.prototype.focusNextBattle.call(mockRenderer);
  check(
    'focusNextBattle prioritizes live engaging clash over old skull scar & zooms >= 15.5',
    focused && Math.abs(focused.x - 46) < 0.01 && centered && centered.z >= 15.5,
    focused ? `${focused.label} @ (${focused.x},${focused.y}) z=${centered?.z}` : 'none'
  );

  // 5. Full Canvas2D Render Smoke Check (Direct + Packed Worker, 2.5D + 2D, Zoomed Out Beacons + Close-Up Speech Bubbles)
  let saveDepth = 0;
  const drawnTexts = [];
  const noop = () => {};
  const mockCtx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    shadowColor: 'transparent',
    shadowBlur: 0,
    save() { saveDepth++; },
    restore() { saveDepth--; },
    translate: noop,
    scale: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    setLineDash: noop,
    drawImage: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    measureText: (txt) => ({ width: String(txt || '').length * 6 }),
    fillText(txt) { drawnTexts.push(String(txt || '')); },
    strokeText: noop,
  };
  const mockCanvas = {
    width: 1280,
    height: 800,
    style: {},
    getContext: () => mockCtx,
    addEventListener: noop,
    removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 800 }),
  };

  // Suppress DOM listeners in Node
  globalThis.window = globalThis.window || { addEventListener: noop, removeEventListener: noop };
  const renderer = new rendererMod.CanvasRenderer(mockCanvas, sim);
  renderer.world = sim.world;
  renderer.simulation = sim;

  // Test A: Zoomed out (zoom=7) -> renders Clash Beacons cleanly
  renderer.centerOn(46, 47, 7, true);
  renderer.setFrameTiming(0.5, 16.67, 1);
  renderer.render();
  check('2.5D overview render (zoom=7) balances ctx.save/restore cleanly', saveDepth === 0, `saveDepth=${saveDepth}`);

  // Test B: Close up (zoom=16) direct sim -> renders slash arcs, blood bursts, & comic speech bubbles
  renderer.centerOn(40.5, 40, 16, true);
  renderer.camera.is25D = true;
  drawnTexts.length = 0;
  renderer.render();
  const bubbleDrawnDirect = drawnTexts.some((t) => t.includes('Mommy! I left the stove on!'));
  check('2.5D close-up direct render draws speech bubbles cleanly & balances ctx.save/restore', saveDepth === 0 && bubbleDrawnDirect, `saveDepth=${saveDepth}, bubble=${bubbleDrawnDirect}`);

  // Test C: Close up in Worker packed mode + 2D top-down mode
  sim.agentsFrame = view.agents;
  sim.warfareSystem.combatEffects.push({ x: 40.5, y: 40, fromX: 40, fromY: 40, toX: 41, toY: 40, type: 'crit_slash', duration: 15 });
  drawnTexts.length = 0;
  renderer.camera.is25D = false;
  renderer.render();
  const bubbleDrawnPacked2D = drawnTexts.some((t) => t.includes('Mommy! I left the stove on!'));
  check('2D close-up packed-worker render draws speech bubbles cleanly & balances ctx.save/restore', saveDepth === 0 && bubbleDrawnPacked2D, `saveDepth=${saveDepth}, bubble=${bubbleDrawnPacked2D}`);

  sim.agentsFrame = null;
} finally {
  await vite.close();
}

if (failures > 0) {
  console.error(`\nFAILED: ${failures} checks failed.`);
  process.exit(1);
}
console.log('\nALL COMBAT SPECTACLE & QUIPS CHECKS PASSED.');
