// Phase 28 Verification: Smooth Keyboard Camera Navigation & Inspectable/Followable Fleets, Warbands & Wildlife
import { createServer } from 'vite';
import { Simulation } from '../src/simulation/simulation.js';

const vite = await createServer({
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  logLevel: 'silent',
});

const {
  buildVesselInspectPayload,
  buildWarbandInspectPayload,
  buildAnimalInspectPayload,
  buildInspectedEntityPayload,
} = await vite.ssrLoadModule('/src/simulation/worldSnapshot.ts');
const { Interaction } = await vite.ssrLoadModule('/src/interaction/godPowers.js');
const { subscribeEntityInspect } = await vite.ssrLoadModule('/src/state/worldUiStore.ts');

let failures = 0;
function check(name, cond) {
  if (!cond) {
    console.error(`FAIL: ${name}`);
    failures++;
  } else {
    console.log(`PASS: ${name}`);
  }
}

console.log('--- Testing Phase 28: Inspectable/Followable Fleets, Warbands & Wildlife ---');

try {
  const sim = new Simulation(2801, 128, 128, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 2 },
  });
  const settlements = Array.from(sim.settlementSystem.settlements.values());
  const home = settlements[0];
  const rival = settlements[1] || home;

  // 1. Inspect Vessel payload & live refresh + sunk cleanup
  const testVessel = {
    id: 'v_test_28',
    kind: 'warship',
    vesselClass: 'Broadside Frigate',
    warshipTier: 3,
    eraId: 6,
    name: 'HMS Vanguard',
    settlementId: home.id,
    targetSettlementId: rival.id,
    hp: 140,
    maxHp: 180,
    damage: 24,
    range: 7,
    kills: 2,
    state: 'patrolling',
    x: 42,
    y: 44,
    _sunk: false,
  };
  sim.navalSystem.vessels.push(testVessel);

  const vesselPayload = buildVesselInspectPayload(sim, testVessel);
  check('buildVesselInspectPayload builds vessel metadata', Boolean(
    vesselPayload &&
    vesselPayload.kind === 'vessel' &&
    vesselPayload.entity.name === 'HMS Vanguard' &&
    vesselPayload.entity.settlementName === home.name &&
    vesselPayload.entity.alive === true
  ));

  testVessel.hp = 95;
  const refreshedVessel = buildInspectedEntityPayload(sim, vesselPayload);
  check('buildInspectedEntityPayload refreshes live vessel HP', refreshedVessel?.entity?.hp === 95);

  testVessel._sunk = true;
  const sunkRefresh = buildInspectedEntityPayload(sim, vesselPayload);
  check('buildInspectedEntityPayload clears sunk vessels', sunkRefresh === null);
  testVessel._sunk = false;

  // 2. Inspect Warband payload & live centroid + soldier roster + disband cleanup
  const warbandSoldiers = sim.agents.filter((a) => a.alive && a.settlementId === home.id).slice(0, 3);
  if (warbandSoldiers.length > 0) {
    warbandSoldiers[0].x = 50;
    warbandSoldiers[0].y = 60;
  }
  const testWarband = {
    id: 928,
    settlementId: home.id,
    settlementName: home.name,
    bannerColor: home.factionColor || '#ef4444',
    commanderId: warbandSoldiers[0]?.id ?? null,
    soldiers: warbandSoldiers.map((a) => a.id),
    role: 'assault',
    formation: 'wedge',
    eraId: 2,
    doctrine: 'offensive',
    state: 'marching',
    targetSettlementId: rival.id,
    morale: 88,
    initialSize: warbandSoldiers.length,
    startedAtTick: sim.clock.tick,
    active: true,
    plunderCargo: { food: 4, wood: 2, ore: 1 },
  };
  sim.warfareSystem.warbands.set(testWarband.id, testWarband);

  const wbPayload = buildWarbandInspectPayload(sim, testWarband);
  check('buildWarbandInspectPayload builds centroid, roster, and plunder cargo', Boolean(
    wbPayload &&
    wbPayload.kind === 'warband' &&
    wbPayload.entity.soldierCount === warbandSoldiers.length &&
    wbPayload.entity.soldiersList.length === warbandSoldiers.length &&
    wbPayload.entity.plunderCargo.food === 4 &&
    wbPayload.entity.alive === true
  ));

  testWarband.morale = 64;
  const refreshedWb = buildInspectedEntityPayload(sim, wbPayload);
  check('buildInspectedEntityPayload refreshes live warband morale', refreshedWb?.entity?.morale === 64);

  testWarband.active = false;
  const disbandedWb = buildInspectedEntityPayload(sim, wbPayload);
  check('buildInspectedEntityPayload clears disbanded warbands', disbandedWb === null);
  testWarband.active = true;

  // 3. Inspect Wildlife Animal payload & death cleanup
  const testAnimal = {
    id: 'a_test_28',
    type: 'animal',
    species: 'wolf',
    x: 82,
    y: 84,
    alive: true,
    health: 46,
    age: 5,
    maxAge: 28,
    fleeingTicks: 0,
    attackCooldown: 3,
    migrateTicks: 0,
  };
  sim.animalSystem.animals.push(testAnimal);

  const animalPayload = buildAnimalInspectPayload(sim, testAnimal);
  check('buildAnimalInspectPayload enriches species label, hostility & herd telemetry', Boolean(
    animalPayload &&
    animalPayload.kind === 'animal' &&
    animalPayload.entity.name === 'Timber Wolf' &&
    animalPayload.entity.hostile === true &&
    animalPayload.entity.stateLabel === 'Stalking Prey'
  ));

  testAnimal.alive = false;
  const deadAnimal = buildInspectedEntityPayload(sim, animalPayload);
  check('buildInspectedEntityPayload clears dead wildlife animals', deadAnimal === null);
  testAnimal.alive = true;

  // 4. Interaction hit-testing selects vessels, warbands, and animals cleanly
  const emitted = [];
  const unsub = subscribeEntityInspect((payload) => emitted.push(payload));
  const fakeRenderer = { selectedEntity: null };
  const interaction = new Interaction(sim, fakeRenderer);
  interaction.setTool('inspect');

  // Clear other entities strictly near our test targets to ensure deterministic hits
  testVessel.x = 18;
  testVessel.y = 18;
  for (const ag of sim.agents) {
    if (Math.hypot(ag.x - 18, ag.y - 18) < 3) {
      ag.x = 4;
      ag.y = 4;
    }
  }
  interaction.useTool(18.2, 18.1);
  check('Interaction.useTool("inspect") hits naval vessel', fakeRenderer.selectedEntity?.kind === 'vessel' && fakeRenderer.selectedEntity?.entity?.id === 'v_test_28');

  testAnimal.x = 104;
  testAnimal.y = 104;
  for (const ag of sim.agents) {
    if (Math.hypot(ag.x - 104, ag.y - 104) < 3) {
      ag.x = 4;
      ag.y = 4;
    }
  }
  interaction.useTool(104.1, 104.2);
  check('Interaction.useTool("inspect") hits wildlife animal', fakeRenderer.selectedEntity?.kind === 'animal' && fakeRenderer.selectedEntity?.entity?.id === 'a_test_28');

  if (warbandSoldiers.length > 0) {
    for (const ag of sim.agents) {
      if (Math.hypot(ag.x - 115, ag.y - 115) < 4) {
        ag.x = 4;
        ag.y = 4;
      }
    }
    for (const s of warbandSoldiers) {
      s.x = 115;
      s.y = 115;
    }
    testWarband.centroidX = 115;
    testWarband.centroidY = 115;
    // Click slightly offset (> 2.6 from soldiers if spread, or test warband priority via centroid offset)
    for (const s of warbandSoldiers) {
      s.x = 118;
      s.y = 118;
    }
    testWarband.centroidX = 115;
    testWarband.centroidY = 115;
    interaction.useTool(115.1, 115.1);
    check('Interaction.useTool("inspect") hits warband', fakeRenderer.selectedEntity?.kind === 'warband' && fakeRenderer.selectedEntity?.entity?.id === 928);
  }

  check('worldUiStore received inspect emissions', emitted.length >= 2);
  unsub();
} finally {
  await vite.close();
}

if (failures > 0) {
  console.error(`\nFAILED: ${failures} Phase 28 check(s) failed.`);
  process.exit(1);
}
console.log('\nALL PHASE 28 CHECKS PASSED.');
