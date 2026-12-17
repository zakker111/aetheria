// Verification for Economy Quotas, Colony Epoch Inheritance, Unique Naming,
// Chronicle Filtering, AI Autonomous Councils, Tick Smoothness & Drama Headlines.
import { createServer } from 'vite';
import { Simulation } from '../src/simulation/simulation.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (!cond) {
    console.error(`FAIL: ${name}${detail ? ` (${detail})` : ''}`);
    failures++;
  } else {
    console.log(`PASS: ${name}${detail ? ` (${detail})` : ''}`);
  }
}

console.log('--- Testing Economy Quotas, Colony Epoch Inheritance, AI Councils & Drama Headlines ---');

// 1. Workforce Quotas: break 0-miner / 45%-craftsman deadlock
{
  const sim = new Simulation(5101, 120, 120, { scenario: 'warring', maxAgents: 240 });
  for (let i = 0; i < 650; i++) sim.tick();
  const living = sim.agents.filter((a) => a && a.alive);
  const jobCounts = {};
  for (const a of living) {
    jobCounts[a.job] = (jobCounts[a.job] || 0) + 1;
  }
  const miners = jobCounts.miner || 0;
  const craftsmen = jobCounts.craftsman || 0;
  const foodWorkers = (jobCounts.farmer || 0) + (jobCounts.gatherer || 0) + (jobCounts.hunter || 0);
  const craftShare = living.length > 0 ? craftsmen / living.length : 0;
  check('Dynamic quotas sustain active miners', miners >= 1, `miners=${miners}`);
  check('Dynamic quotas sustain active food workers', foodWorkers >= 3, `food=${foodWorkers}`);
  check('Craftsmen stay bounded below 35% of living citizens', craftShare <= 0.35, `craftsmen=${craftsmen}/${living.length}`);
}

// 2. Colony Epoch Inheritance & Unique Settlement Naming
{
  const sim = new Simulation(5102, 160, 160, { scenario: 'atomic_cold_war', maxAgents: 300 });
  const settlements = Array.from(sim.settlementSystem.settlements.values());
  const parent = settlements[0];
  sim.civilizationAgeSystem.setSettlementAge(parent.id, 8);
  const founders = [sim.spawnAgent(40, 40), sim.spawnAgent(41, 40)].filter(Boolean);
  const colony = sim.settlementSystem.foundSettlement(40, 40, founders);
  check('Founded colony created cleanly', Boolean(colony));
  if (colony) {
    sim.civilizationAgeSystem.inheritParentEpoch(colony.id, 8, { fraction: 0.5 });
    const colAge = sim.civilizationAgeSystem.getSettlementAge(colony.id);
    check('Colony inherits half of parent Epoch (Epoch 8 -> Epoch 4)', colAge?.ageId === 4, `ageId=${colAge?.ageId}`);
  }
  const names = new Set();
  for (let i = 0; i < 12; i++) {
    const extra = sim.settlementSystem.foundSettlement(20 + i * 9, 130 - (i % 3) * 10, []);
    if (extra) names.add(extra.name);
  }
  const allNames = Array.from(sim.settlementSystem.settlements.values()).map((s) => s.name);
  const uniqueNames = new Set(allNames);
  check('Settlement generator produces unique town names across 15+ realms', allNames.length === uniqueNames.size, `${uniqueNames.size}/${allNames.length} unique`);
}

// 3. Chronicle Signal-to-Noise Hygiene
{
  const sim = new Simulation(5103, 96, 96, { scenario: 'warring', maxAgents: 120 });
  const eraBefore = sim.chronicleSystem.entries.filter((e) => e.kind === 'era').length;
  sim.eventBus.emit('BARGE_TRADE_COMPLETED', { amount: 25, resource: 'grain', from: 'Port A', to: 'Port B' });
  sim.eventBus.emit('DIPLOMATIC_EVENT', {
    title: 'Defensive Coalition Formed',
    settlementA: 'Alpha',
    settlementB: 'Beta',
    settlementA_id: 1,
    settlementB_id: 2,
  });
  const eraAfter = sim.chronicleSystem.entries.filter((e) => e.kind === 'era').length;
  const tradeLogged = sim.chronicleSystem.entries.some((e) => e.kind === 'trade' && /River barge/i.test(e.text));
  check('River barge logs under trade kind rather than era milestones', tradeLogged && eraAfter === eraBefore);
}

// 4. AI Autonomous Ruling Councils During Crises
{
  const sim = new Simulation(5104, 120, 120, { scenario: 'warring', maxAgents: 160 });
  const target = Array.from(sim.settlementSystem.settlements.values())[0];
  target.stockpile.food = 0; // Trigger emergency shortage crisis
  const gov = sim.governanceSystem._ensurePolicy(target.id);
  gov.unrest = 58;
  for (let i = 0; i < 240; i++) sim.tick();
  const pol = sim.politicsSystem.getSettlementPolitics(target.id);
  check(
    'AI ruler auto-convenes Ruling Council during food/unrest crisis',
    Boolean(pol?.lastCouncilSession),
    pol?.lastCouncilSession ? `decree=${pol.lastCouncilSession.decreeTitle}` : 'no session'
  );
}

// 5. Border Raider Cap Hygiene & Deterministic Disaster Expiry
{
  const sim = new Simulation(5105, 120, 120, { scenario: 'warring', maxAgents: 100 });
  while (sim.agents.length < 100) {
    sim.spawnAgent(60, 60);
  }
  const firstSid = Array.from(sim.settlementSystem.settlements.keys())[0];
  const spawned = sim.warfareSystem.spawnExternalRaid(firstSid);
  check('External border raid respects maxAgents cap', sim.agents.length <= 100 && spawned === null);

  sim.weatherSystem.triggerDisaster('flood', 60, 60, true);
  const rd = sim.weatherSystem.recentDisaster;
  check(
    'Weather recentDisaster uses deterministic expiresTick without Date.now() expires',
    Boolean(rd && typeof rd.expiresTick === 'number' && rd.expires === undefined),
    rd ? `expiresTick=${rd.expiresTick}` : 'missing'
  );
}

// 6. Smooth 4,000-Agent Tick Check & Drama Headlines Snapshot
const vite = await createServer({
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  logLevel: 'silent',
});

try {
  const { buildWorldHudSnapshot } = await vite.ssrLoadModule('/src/simulation/worldSnapshot.ts');

  const sim4k = new Simulation(5106, 160, 160, { scenario: 'warring', maxAgents: 4000 });
  const towns = Array.from(sim4k.settlementSystem.settlements.values());
  let idx = 0;
  while (sim4k.agents.length < 4000) {
    const t = towns[idx % towns.length];
    sim4k.spawnAgent(t.center.x, t.center.y, { settlementId: t.id });
    idx++;
  }
  // Warm up 26 ticks (including diplomacy %25 cadence) then measure tick 98..103 (including %100 boundary)
  sim4k.clock.tick = 72;
  for (let i = 0; i < 25; i++) sim4k.tick();
  let maxSingleTickMs = 0;
  for (let i = 0; i < 7; i++) {
    const t0 = performance.now();
    sim4k.tick();
    const dt = performance.now() - t0;
    if (dt > maxSingleTickMs) maxSingleTickMs = dt;
  }
  check('4,000-agent tick across %100 stays free of massive spatial spikes (< 160ms)', maxSingleTickMs < 160, `maxTickMs=${maxSingleTickMs.toFixed(1)}ms`);

  // Verify Drama Headlines extraction
  const s0 = towns[0];
  sim4k.eventBus.emit('REGIME_COUP', {
    settlementId: s0.id,
    settlementName: s0.name,
    coupLeaderName: 'Marshal Vance',
    deposedName: 'Senate',
    reason: 'Wartime seizure',
    x: s0.center.x,
    y: s0.center.y,
  });
  sim4k.eventBus.emit('NUCLEAR_STRIKE', {
    attackerName: towns[1]?.name || 'Rival',
    targetId: s0.id,
    targetName: s0.name,
    deaths: 18,
    buildingsRuined: 4,
    x: s0.center.x,
    y: s0.center.y,
  });
  const snap = buildWorldHudSnapshot(sim4k, false, false);
  check(
    'buildWorldHudSnapshot extracts structured dramaHeadlines with coordinates',
    Array.isArray(snap.dramaHeadlines) &&
      snap.dramaHeadlines.length >= 2 &&
      snap.dramaHeadlines.every((h) => typeof h.x === 'number' && typeof h.y === 'number' && Boolean(h.categoryLabel)),
    `count=${snap.dramaHeadlines?.length || 0}`
  );
  // 7. Zero Towns or Land Buildings Built Inside Lakes / Water
  const lakeSim = new Simulation(5107, 160, 160, {
    scenario: 'warring',
    maxAgents: 240,
    worldConfig: { terrainProfile: 'continents', startingSettlements: 4 },
  });
  for (let i = 0; i < 400; i++) lakeSim.tick();

  let waterTowns = 0;
  for (const st of lakeSim.settlementSystem.settlements.values()) {
    if (!st || !st.center) continue;
    const tx = Math.floor(st.center.x);
    const ty = Math.floor(st.center.y);
    if (lakeSim.world.isWaterTile(tx, ty) || lakeSim.world.biome[ty * lakeSim.world.width + tx] === 'water') {
      waterTowns++;
    }
  }
  check('All active/founded town centers sit on dry land (never inside lakes/water)', waterTowns === 0, `waterTowns=${waterTowns}`);

  let waterBuildings = 0;
  for (const b of lakeSim.buildings) {
    if (!b || b.isRuined) continue;
    if (b.buildingType === 'dock' || b.buildingType === 'bridge') continue;
    if (lakeSim.world.isWaterTile(b.x, b.y) || lakeSim.world.bridgeTiles[Math.floor(b.y) * lakeSim.world.width + Math.floor(b.x)] === 1) {
      waterBuildings++;
    }
  }
  check('Zero non-dock buildings sit inside water or bridge tiles after 400 ticks', waterBuildings === 0, `waterBuildings=${waterBuildings}`);

  // Find a genuine water/lake tile and test direct placement guards
  let lakeTx = -1;
  let lakeTy = -1;
  for (let y = 12; y < lakeSim.world.height - 12 && lakeTx === -1; y++) {
    for (let x = 12; x < lakeSim.world.width - 12; x++) {
      const idx = y * lakeSim.world.width + x;
      if (lakeSim.world.isWaterTile(x, y) && lakeSim.world.lakeTiles[idx] > 0) {
        lakeTx = x;
        lakeTy = y;
        break;
      }
    }
  }
  if (lakeTx >= 0) {
    const snapped = lakeSim.settlementSystem.foundSettlement(lakeTx + 0.5, lakeTy + 0.5, []);
    const snappedDry = snapped && !lakeSim.world.isWaterTile(snapped.center.x, snapped.center.y);
    check('foundSettlement aimed at a lake snaps onto dry land', Boolean(snappedDry));

    const wallRes = lakeSim.fortificationSystem.placeWallAt(lakeTx, lakeTy);
    const towerRes = lakeSim.fortificationSystem.placeTowerAt(lakeTx, lakeTy);
    check('Fortification wall and watchtower placement reject lake tiles', !wallRes?.ok && !towerRes?.ok);
  }
} finally {
  await vite.close();
}

if (failures > 0) {
  console.error(`${failures} checks failed`);
  process.exit(1);
}
console.log('ALL PACING, WORKFORCE & HEADLINE TESTS PASSED!');
