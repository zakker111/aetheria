// Phase 24 Verification: Living World History, Named Wars, Milestones, Multi-Gen Lineages, Great Figures, World Records & Determinism
import { Simulation } from '../src/simulation/simulation.js';
import { evaluateGreatFigures, getWorldHistoryAndRecords } from '../src/simulation/modules/historicalBiography.js';

function assertTrue(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`PASS: ${msg}`);
}

console.log('--- Testing Phase 24 (Living World History, Named Wars, Milestones, Lineages, Great Figures & Determinism) ---');

// 1. Named Wars Archive (> 20 wars retained), Nuclear strike tally, and Save/Load parity
{
  const sim = new Simulation(2401, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 3 },
  });
  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  const [s1, s2] = settlements;
  assertTrue(Boolean(s1 && s2), 'Initialized at least two settlements for Named Wars test');

  sim.diplomacySystem.activeWars = [];
  sim.diplomacySystem.warHistory = [];

  for (let i = 0; i < 24; i++) {
    sim.clock.tick = 100 + i * 50;
    const w = sim.diplomacySystem.declareWar(s1.id, s2.id, i % 2 === 0 ? 'Border Dispute' : 'Resource Scarcity', false);
    assertTrue(Boolean(w && w.title && w.startYear >= 1 && w.eraName), `Declared named war #${i + 1}: "${w?.title}"`);
    if (i === 0 && w) {
      w.nuclearStrikesCount = (w.nuclearStrikesCount || 0) + 1;
    }
    sim.clock.tick += 20;
    sim.diplomacySystem.signPeace(s1.id, s2.id, 'Negotiated Concordat');
  }

  assertTrue(
    sim.diplomacySystem.warHistory.length === 24,
    `Retained ${sim.diplomacySystem.warHistory.length}/24 concluded wars (> old cap of 20)`
  );

  const latest = sim.diplomacySystem.warHistory[0];
  const oldest = sim.diplomacySystem.warHistory[sim.diplomacySystem.warHistory.length - 1];
  assertTrue(
    Boolean(latest.title && latest.startYear >= 1 && latest.endYear >= latest.startYear && latest.battlesSummary),
    `Archived war carries title ("${latest.title}"), startYear/endYear, and battlesSummary`
  );
  assertTrue(oldest.nuclearStrikesCount === 1, 'Archived war preserves nuclearStrikesCount');

  // Verify ordinance ordinal progression ("Second War...", "Third War...", etc.)
  const secondFromOldest = sim.diplomacySystem.warHistory[sim.diplomacySystem.warHistory.length - 2];
  assertTrue(
    /Second /.test(secondFromOldest.title),
    `Second conflict between same realms received ordinal title: "${secondFromOldest.title}"`
  );

  const rawSave = JSON.parse(JSON.stringify(sim.serialize()));
  const reloaded = Simulation.deserialize(rawSave);
  assertTrue(
    reloaded.diplomacySystem.warHistory.length === 24 &&
      reloaded.diplomacySystem.warHistory[0].title === latest.title,
    'Named wars archive round-trips cleanly across serialize/deserialize'
  );
}

// 2. Milestone Timeline Archive, high-signal filtering & legacy backfill
{
  const sim = new Simulation(2402, 160, 160, { scenario: 'warring' });
  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  const [s1, s2] = settlements;

  // Noisy mobilization entry should NOT become a timeline milestone
  sim.eventBus.emit('WARBAND_MOBILIZED', { settlementId: s1.id, settlementName: s1.name, role: 'raid', size: 6 });
  const beforeCount = sim.chronicleSystem.milestones.length;

  // High-signal events MUST become timeline milestones
  sim.eventBus.emit('WARBAND_MOBILIZED', { settlementId: s1.id, settlementName: s1.name, role: 'assault', size: 8 });
  assertTrue(sim.chronicleSystem.milestones.length === beforeCount, 'Warband mobilization stays out of long-term milestones');

  sim.eventBus.emit('CORONATION', {
    settlementId: s1.id,
    settlementName: s1.name,
    monarchId: 99,
    monarchName: 'Aldric Vane',
    houseName: 'House Vane',
    dynastyId: 1,
  });
  assertTrue(
    sim.chronicleSystem.milestones.length === beforeCount + 1 &&
      sim.chronicleSystem.milestones[sim.chronicleSystem.milestones.length - 1].kind === 'dynasty',
    'CORONATION recorded into persistent ChronicleSystem.milestones'
  );

  sim.diplomacySystem.declareWar(s1.id, s2.id, 'Holy War Heresy', false);
  const warTimeline = sim.chronicleSystem.getTimeline({ category: 'war' });
  assertTrue(warTimeline.length >= 1 && Boolean(warTimeline[0].warTitle), 'getTimeline({ category: "war" }) returns named war milestones');

  // Legacy save backfill when serialized payload lacks `milestones`
  const saveObj = JSON.parse(JSON.stringify(sim.serialize()));
  delete saveObj.chronicle.milestones;
  const legacyLoaded = Simulation.deserialize(saveObj);
  assertTrue(
    legacyLoaded.chronicleSystem.milestones.length >= 1,
    `Legacy save without milestones auto-backfilled ${legacyLoaded.chronicleSystem.milestones.length} timeline milestones`
  );
}

// 3. Multi-Generation Dynasty Lineage Death & Usurper Metadata
{
  const sim = new Simulation(2403, 160, 160, { scenario: 'warring' });
  for (let i = 0; i < 60; i++) sim.tick();

  const dyn = Array.from(sim.dynastySystem.dynasties.values())[0];
  assertTrue(Boolean(dyn && dyn.founderId && dyn.monarchId), 'Found active royal dynasty for lineage check');
  const monarch = sim._agentById(dyn.monarchId) || sim.agents.find((a) => a.id === dyn.monarchId);
  assertTrue(Boolean(monarch && monarch.alive), 'Found living reigning monarch');

  // Ensure a royal heir exists so multi-gen succession advances cleanly
  const sOwner = sim.settlementSystem.settlements.get(dyn.settlementId);
  const child = sim.spawnAgent(sOwner.center.x, sOwner.center.y);
  child.settlementId = dyn.settlementId;
  child.age = 20;
  child.lifeStage = 'adult';
  sim.dynastySystem.onAgentBorn(child, monarch, null);

  sim.clock.tick = 450;
  sim.dynastySystem.handleMonarchDeath(dyn, monarch, 'combat');
  const deadNode = dyn.lineage.find((n) => n.id === monarch.id);
  assertTrue(
    deadNode && deadNode.alive === false && deadNode.deathTick === 450 && deadNode.causeOfDeath === 'combat' && deadNode.reignEnd === 450,
    'Deceased monarch node stamped with alive=false, deathTick, causeOfDeath, and reignEnd'
  );
  assertTrue(
    dyn.lineage.length >= 2 && dyn.lineage.some((n) => (n.generation || 1) >= 2 && Array.isArray(n.parents) && n.parents.includes(monarch.id)),
    'Heir succession recorded next generation lineage node with parent references'
  );
}

// 4. Deterministic Great Figures (5 Disciplines), World Records & Save/Load Parity
{
  const sim = new Simulation(2404, 160, 160, { scenario: 'warring' });
  for (let i = 0; i < 40; i++) sim.tick();

  const s1 = Array.from(sim.settlementSystem.settlements.values())[0];
  const living = sim.agents.filter((a) => a && a.alive && a.settlementId === s1.id);
  assertTrue(living.length >= 4, 'Sufficient settlement citizens for Great Figure multi-discipline evaluation');

  // Craft deterministic candidates across General, Architect, Scholar, Prophet
  const [c1, c2, c3, c4] = living;
  c1.greatFigure = null; c1.isMonarch = false; c1.kills = 7; c1.battlesFought = 5;
  c2.greatFigure = null; c2.isMonarch = false; c2.kills = 0; c2.buildingsBuilt = 4;
  c3.greatFigure = null; c3.isMonarch = false; c3.kills = 0; c3.buildingsBuilt = 0; c3.job = 'scholar'; c3.age = 36; c3.skills.crafting = 2.6;
  c4.greatFigure = null; c4.isMonarch = false; c4.kills = 0; c4.buildingsBuilt = 0; c4.job = 'priest'; c4.age = 34; c4.religion = { ...(c4.religion || {}), faith: 95 };
  if (typeof c4.addLifeEvent === 'function') {
    c4.addLifeEvent('INIT_A', 'Took temple vows', 10);
    c4.addLifeEvent('INIT_B', 'Led seasonal prayer', 20);
  }

  const recognized = evaluateGreatFigures(sim);
  const disciplines = new Set(recognized.map((r) => r.discipline));
  assertTrue(
    disciplines.has('General') && disciplines.has('Architect') && disciplines.has('Scholar') && disciplines.has('Prophet'),
    `Recognized Great Figures across disciplines: ${Array.from(disciplines).join(', ')}`
  );

  // Also trigger World Records read-only aggregator
  const records = getWorldHistoryAndRecords(sim);
  assertTrue(
    Boolean(records?.records?.largestMetropolis && records?.records?.greatestFigure && Array.isArray(records.greatFigures)),
    `World Records computed (Metropolis: ${records?.records?.largestMetropolis?.name}, Greatest Figure: ${records?.records?.greatestFigure?.title})`
  );

  // Verify agent.greatFigure serializes cleanly
  const saved = JSON.parse(JSON.stringify(sim.serialize()));
  const restored = Simulation.deserialize(saved);
  const r1 = restored._agentById(c1.id);
  assertTrue(
    Boolean(r1?.greatFigure && r1.greatFigure.discipline === c1.greatFigure.discipline && r1.greatFigure.title === c1.greatFigure.title),
    'agent.greatFigure persists bit-exactly across save/load'
  );
}

// 5. Strict Bit-Exact Determinism Across 500 Ticks + Mid-Run Save/Load
{
  const fp = (s) => {
    const rec = s.getWorldHistoryAndRecords();
    const parts = [
      s.clock.tick,
      s.agents.length,
      s.chronicleSystem.milestones.length,
      s.diplomacySystem.warHistory.length,
      rec.greatFigures.length,
      rec.records.largestMetropolis?.population || 0,
    ];
    for (const a of s.agents) {
      parts.push(a.id, a.x.toFixed(6), a.y.toFixed(6), a.greatFigure ? a.greatFigure.title : '-');
    }
    return parts.join('|');
  };

  const simA = new Simulation(2499);
  for (let i = 0; i < 400; i++) simA.tick();

  const simB = new Simulation(2499);
  for (let i = 0; i < 200; i++) simB.tick();
  const midSave = JSON.parse(JSON.stringify(simB.serialize()));
  const simBResumed = Simulation.deserialize(midSave);
  for (let i = 0; i < 200; i++) simBResumed.tick();

  assertTrue(
    fp(simA) === fp(simBResumed),
    'Phase 24 World History, Milestones, Great Figures & Lineage preserve 100% bit-exact save/load determinism'
  );
}

console.log('PHASE 24 HISTORY & FEEL SUITE OK');
