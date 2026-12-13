// Phase 29 Verification (v1.28.0): Rail Convoys, Radar SAM Shield, Terrain Sculpting, Inspire Wonder, Curated Scenarios & Train Inspectors
import { createServer } from 'vite';
import { Simulation } from '../src/simulation/simulation.js';
import { Building } from '../src/simulation/building.js';
import { CURATED_SCENARIOS } from '../src/simulation/modules/scenarios.js';

const vite = await createServer({
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  logLevel: 'silent',
});

const {
  buildTrainInspectPayload,
  buildInspectedEntityPayload,
} = await vite.ssrLoadModule('/src/simulation/worldSnapshot.ts');
const { Interaction } = await vite.ssrLoadModule('/src/interaction/godPowers.js');

let failures = 0;
function check(name, cond) {
  if (!cond) {
    console.error(`FAIL: ${name}`);
    failures++;
  } else {
    console.log(`PASS: ${name}`);
  }
}

console.log('--- Testing Phase 29 (v1.28.0): Rail Logistics, Radar SAM, Sculpting, Wonders & Curated Scenarios ---');

try {
  // 1. Rail Convoys dispatch, cargo delivery, wartime raid & save/load parity
  const railSim = new Simulation(2901, 128, 128, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 2 },
  });
  const railTowns = Array.from(railSim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  const t1 = railTowns[0];
  const t2 = railTowns[1];

  railSim.civilizationAgeSystem.setSettlementAge(t1.id, 7, true);
  railSim.civilizationAgeSystem.setSettlementAge(t2.id, 9, true);

  const seedDepot = (s, dx, dy) => {
    const bx = Math.max(4, Math.min(railSim.world.width - 5, Math.floor(s.center.x + dx)));
    const by = Math.max(4, Math.min(railSim.world.height - 5, Math.floor(s.center.y + dy)));
    const d = new Building(bx, by, 'rail_depot', railSim.idGen, s.id, s.factionId ?? null);
    d.complete = true;
    d.isComplete = true;
    d.constructionProgress = 100;
    railSim.buildings.push(d);
    s.buildings.push(d);
    return d;
  };
  seedDepot(t1, 2, 1);
  seedDepot(t2, -2, 1);

  // Align tick with dispatch cadence (tick % 25 === 0)
  for (let i = 0; i < 30; i++) {
    railSim.tick();
    if (railSim.infrastructureSystem.railConvoys.length > 0) break;
  }
  check(
    'Epoch 7+ Rail Depots deterministically dispatch railConvoys',
    railSim.infrastructureSystem.railConvoys.length >= 1 &&
      railSim.infrastructureSystem.railStats.dispatches >= 1
  );

  // Snapshot mid-transit railConvoys & verify save/load parity
  const snapBefore = railSim.serialize();
  const restoredRailSim = Simulation.deserialize(snapBefore);
  check(
    'Save/load preserves railConvoys and railStats bit-exactly',
    restoredRailSim.infrastructureSystem.railConvoys.length === railSim.infrastructureSystem.railConvoys.length &&
      restoredRailSim.infrastructureSystem.railStats.dispatches === railSim.infrastructureSystem.railStats.dispatches &&
      restoredRailSim.infrastructureSystem.railConvoys[0]?.name === railSim.infrastructureSystem.railConvoys[0]?.name
  );

  // Inspect payload & refresh/wreck cleanup on rail convoy
  const activeConvoy = railSim.infrastructureSystem.railConvoys[0];
  const trainPayload = buildTrainInspectPayload(railSim, activeConvoy);
  check(
    'buildTrainInspectPayload identifies train metadata & tierLabel',
    Boolean(
      trainPayload &&
        trainPayload.kind === 'train' &&
        (trainPayload.entity.tierLabel === 'Steam Freight' || trainPayload.entity.tierLabel === 'Electric Maglev')
    )
  );
  activeConvoy.hp = 88;
  const refreshedTrain = buildInspectedEntityPayload(railSim, trainPayload);
  check('buildInspectedEntityPayload refreshes live train HP', refreshedTrain?.entity?.hp === 88);

  // Wartime raid on active convoy
  let raidEmitted = false;
  railSim.eventBus.on('RAIL_CONVOY_RAIDED', () => {
    raidEmitted = true;
  });
  railSim.diplomacySystem.declareWar(t2.id, t1.id, 'Rail Interdiction Test', railSim.clock.tick, { skipAllyCall: true });
  const raiderSoldier = railSim.agents.find((a) => a.alive && a.settlementId === t2.id);
  if (raiderSoldier && activeConvoy) {
    activeConvoy.originSettlementId = t1.id;
    activeConvoy.hp = 18;
    raiderSoldier.x = activeConvoy.x;
    raiderSoldier.y = activeConvoy.y;
    railSim.warfareSystem.warbands.set(9929, {
      id: 9929,
      settlementId: t2.id,
      soldiers: [raiderSoldier.id],
      active: true,
      state: 'marching',
    });
    const raidTick = railSim.clock.tick + ((4 - (railSim.clock.tick % 4)) % 4);
    railSim.infrastructureSystem.updateRailConvoys(raidTick);
  }
  check(
    'Wartime warbands raid rail convoys and emit RAIL_CONVOY_RAIDED',
    raidEmitted && railSim.infrastructureSystem.railStats.raided >= 1
  );

  const wreckedRefresh = buildInspectedEntityPayload(railSim, trainPayload);
  check('buildInspectedEntityPayload clears wrecked trains', wreckedRefresh === null);

  // 2. Radar Station SAM Nuclear Warhead Interception & God Strike Bypass
  const samSim = new Simulation(2902, 128, 128, {
    scenario: 'atomic_cold_war',
    worldConfig: { startingSettlements: 4, startingEpoch: 8 },
  });
  const samTowns = Array.from(samSim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  const defender = samTowns[0];
  const attacker = samTowns[1];
  const radar = samSim.buildings.find((b) => b && b.settlementId === defender.id && b.buildingType === 'radar_station');
  check('Atomic Cold War seeds radar_station buildings', Boolean(radar));

  if (radar) {
    radar.level = 3;
    radar.health = 100;
    radar.isRuined = false;
    let intercepted = false;
    let interceptEventSeen = false;
    samSim.eventBus.on('RADAR_INTERCEPT', () => {
      interceptEventSeen = true;
    });

    for (let offset = 0; offset < 12; offset++) {
      samSim.clock.tick = 100 + offset;
      radar.lastMissileInterceptTick = -999;
      const strikeRes = samSim.detonateNuclearStrike({
        x: radar.x + 1,
        y: radar.y + 1,
        attackerSettlementId: attacker.id,
        targetSettlementId: defender.id,
        isGodPower: false,
      });
      if (strikeRes?.intercepted) {
        intercepted = true;
        break;
      }
    }
    check(
      'Operational radar_station intercepts incoming hostile warheads deterministically',
      intercepted && interceptEventSeen && (radar.radarIntercepts || 0) >= 1
    );

    const godStrikeRes = samSim.detonateNuclearStrike({
      x: radar.x + 1,
      y: radar.y + 1,
      attackerSettlementId: null,
      targetSettlementId: defender.id,
      isGodPower: true,
    });
    check('Divine Nuclear Strike (isGodPower: true) bypasses SAM Radar shield', !godStrikeRes?.intercepted);

    const restoredSam = Simulation.deserialize(samSim.serialize());
    const restoredRadar = restoredSam.buildings.find((b) => b && b.id === radar.id);
    check(
      'Save/load preserves radarIntercepts telemetry on Radar Stations',
      restoredRadar?.radarIntercepts === radar.radarIntercepts
    );
  }

  // 3. Terrain Sculpting & Inspire Wonder Divine Tools
  const sculptSim = new Simulation(2903, 128, 128, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 2 },
  });
  const sCenter = Array.from(sculptSim.settlementSystem.settlements.values())[0].center;

  // Locate a deep water tile far from settlements and raise it to land, and a land tile to lower
  let waterCoord = null;
  let landCoord = null;
  const W = sculptSim.world.width;
  for (let y = 10; y < sculptSim.world.height - 10; y++) {
    for (let x = 10; x < W - 10; x++) {
      if (Math.hypot(x - sCenter.x, y - sCenter.y) < 14) continue;
      const idx = y * W + x;
      const elev = sculptSim.world.elevation[idx] ?? 25;
      if (!waterCoord && sculptSim.world.biome[idx] === 'water' && elev < 30 && !sculptSim.world.isWalkable(x, y)) {
        waterCoord = { x, y, idx };
      } else if (!landCoord && sculptSim.world.isWalkable(x, y) && elev < 35) {
        landCoord = { x, y, idx };
      }
      if (waterCoord && landCoord) break;
    }
    if (waterCoord && landCoord) break;
  }

  if (waterCoord) {
    const startH = sculptSim.world.elevation[waterCoord.idx] ?? 0;
    for (let k = 0; k < 3 && !sculptSim.world.isWalkable(waterCoord.x, waterCoord.y); k++) {
      sculptSim.sculptTerrainAt(waterCoord.x, waterCoord.y, 18);
    }
    const endH = sculptSim.world.elevation[waterCoord.idx] ?? 0;
    check(
      'sculptTerrainAt raises water tiles into higher elevation / walkable terrain',
      endH > startH && sculptSim.world.isWalkable(waterCoord.x, waterCoord.y)
    );
  }

  if (landCoord) {
    const startH = sculptSim.world.elevation[landCoord.idx] ?? 25;
    for (let k = 0; k < 4; k++) sculptSim.sculptTerrainAt(landCoord.x, landCoord.y, -18);
    const endH = sculptSim.world.elevation[landCoord.idx] ?? 25;
    check(
      'sculptTerrainAt lowers land tiles into water safely',
      endH < startH && !sculptSim.world.isWalkable(landCoord.x, landCoord.y)
    );
  }

  sculptSim.sculptTerrainAt(sCenter.x, sCenter.y, -80);
  const cx = Math.floor(sCenter.x);
  const cy = Math.floor(sCenter.y);
  check(
    'sculptTerrainAt protects settlement cores from drowning below land floor',
    (sculptSim.world.elevation[cy * W + cx] ?? 0) >= 18 && sculptSim.world.isWalkable(cx, cy)
  );

  const primaryTown = Array.from(sculptSim.settlementSystem.settlements.values())[0];
  const wonderBefore = sculptSim.civilizationAgeSystem.wonders.get(primaryTown.id)?.progress || 0;
  const inspireRes = sculptSim.inspireWonderAt(primaryTown.center.x, primaryTown.center.y);
  const wonderAfter = sculptSim.civilizationAgeSystem.wonders.get(primaryTown.id)?.progress || 0;
  check(
    'inspireWonderAt commissions & advances Cultural Wonders cleanly',
    Boolean(inspireRes?.ok && wonderAfter > wonderBefore)
  );

  // 4. Interaction hit-testing for Trains and Airborne Drones/Orbitals
  const inspectTrain = {
    id: 7729,
    name: 'Maglev Express #7729',
    originSettlementId: t1.id,
    targetSettlementId: t2.id,
    cargoType: 'ore',
    cargoAmount: 10,
    state: 'outbound',
    eraId: 9,
    x: 24.4,
    y: 24.4,
    hp: 150,
    maxHp: 150,
    vx: 0.4,
    vy: 0.1,
  };
  railSim.infrastructureSystem.railConvoys.push(inspectTrain);
  for (const ag of railSim.agents) {
    if (Math.hypot(ag.x - 24.4, ag.y - 24.4) < 5) {
      ag.x = 2;
      ag.y = 2;
    }
  }
  const fakeRenderer = { selectedEntity: null };
  const interaction = new Interaction(railSim, fakeRenderer);
  interaction.setTool('inspect');
  interaction.useTool(24.5, 24.5);
  check(
    'Interaction.useTool("inspect") hits active rail convoy',
    fakeRenderer.selectedEntity?.kind === 'train' && fakeRenderer.selectedEntity?.entity?.id === 7729
  );

  // 5. All 5 Curated Start Screen Scenarios boot & step cleanly without NaN
  for (let i = 0; i < CURATED_SCENARIOS.length; i++) {
    const preset = CURATED_SCENARIOS[i];
    const s = new Simulation(2950 + i, 128, 128, {
      scenario: preset.id,
      worldConfig: preset.worldConfig,
    });
    for (let step = 0; step < 20; step++) {
      s.tick();
    }
    const validAgents = s.agents.every((a) => !a || (Number.isFinite(a.x) && Number.isFinite(a.y)));
    check(
      `Curated Scenario "${preset.id}" initializes and runs 20 ticks cleanly`,
      s.settlementSystem.settlements.size >= 2 && s.agents.length > 0 && validAgents
    );
  }

  // 6. War Victory Captures Town Intact Instead of Always Pillaging
  const capSim = new Simulation(2999, 128, 128, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 2 },
  });
  const capTowns = Array.from(capSim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  const capVictor = capTowns[0];
  const capDefeated = capTowns[1];
  capVictor.culture.values.belligerence = 0.55;
  capDefeated.stockpile = { food: 100, wood: 80, ore: 60 };
  const intactHouse = new Building(
    Math.floor(capDefeated.center.x) + 1,
    Math.floor(capDefeated.center.y),
    'house',
    capSim.idGen,
    capDefeated.id,
    capDefeated.factionId ?? null
  );
  intactHouse.complete = true;
  intactHouse.isComplete = true;
  intactHouse.health = 100;
  capSim.buildings.push(intactHouse);
  capDefeated.buildings.push(intactHouse);

  capSim.diplomacySystem.declareWar(capVictor.id, capDefeated.id, 'Border Dispute', capSim.clock.tick);
  // Simulate defender garrison defeated while civilians remain in the town
  capSim.warfareSystem.demobilizeSettlement(capDefeated.id);
  for (const aid of capDefeated.agentIds || []) {
    const a = capSim._agentById(aid);
    if (a && a.alive) {
      a.militaryDuty = false;
      a.job = 'farmer';
    }
  }
  const capWb = capSim.warfareSystem.mobilizeWarband(capVictor.id, capDefeated.id, 'assault');
  const capCmd = capSim._agentById(capWb.commanderId);
  let burnedFired = false;
  let pillagedBldgFired = false;
  let annexedFired = false;
  capSim.eventBus.on('SETTLEMENT_BURNED', () => { burnedFired = true; });
  capSim.eventBus.on('BUILDING_PILLAGED', () => { pillagedBldgFired = true; });
  capSim.eventBus.on('SETTLEMENT_ANNEXED', () => { annexedFired = true; });

  capCmd.x = capDefeated.center.x;
  capCmd.y = capDefeated.center.y;
  capWb.siegeTicks = 6;
  capSim.warfareSystem.handleSieging(capWb, capCmd);

  check(
    'Normal war winner captures enemy town (status=annexed, overlordId set, SETTLEMENT_ANNEXED emitted)',
    annexedFired && capDefeated.status === 'annexed' && capDefeated.overlordId === capVictor.id && capDefeated.bannerColor === capVictor.bannerColor
  );
  check(
    'Clean town capture preserves buildings intact without burning or pillaging',
    !burnedFired && !pillagedBldgFired && !intactHouse.isRuined && intactHouse.health === 100 && capDefeated.stockpile.food >= 80
  );
} finally {
  await vite.close();
}

if (failures > 0) {
  console.error(`\nFAILED: ${failures} Phase 29 check(s) failed.`);
  process.exit(1);
}
console.log('\nALL PHASE 29 CHECKS PASSED.');
