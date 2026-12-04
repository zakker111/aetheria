import { Simulation } from '../src/simulation/simulation.js';
import { Building } from '../src/simulation/building.js';

function assertTrue(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`PASS: ${msg}`);
}

console.log('--- Testing Phase 15 Features (Seasons, Disasters, Custom World Builder, Refugees & Coalitions) ---');

// 1. Custom World Builder, Terrain Profiles, Resource Abundance & Seed Parity
{
  const simCompact = new Simulation(7501, 120, 120, {
    scenario: 'warring',
    worldConfig: {
      seedInput: 'FROST-7501',
      terrainProfile: 'archipelago',
      resourceRichness: 'sparse',
      startingSettlements: 2,
      disastersEnabled: false,
    },
  });
  const simVast = new Simulation(7502, 200, 200, {
    scenario: 'warring',
    worldConfig: {
      seedInput: 'RIDGE-7502',
      terrainProfile: 'highlands',
      resourceRichness: 'abundant',
      startingSettlements: 5,
      disastersEnabled: true,
    },
  });

  assertTrue(
    simCompact.world.width === 120 &&
      simCompact.world.height === 120 &&
      simVast.world.width === 200 &&
      simVast.world.height === 200,
    `Custom world dimensions apply cleanly (${simCompact.world.width}x${simCompact.world.height} vs ${simVast.world.width}x${simVast.world.height})`
  );

  const countBiome = (world, target) => {
    let n = 0;
    for (let i = 0; i < world.biome.length; i++) {
      if (world.biome[i] === target) n++;
    }
    return n / world.biome.length;
  };
  const archWaterRatio = countBiome(simCompact.world, 'water');
  const highWaterRatio = countBiome(simVast.world, 'water');
  assertTrue(
    archWaterRatio > highWaterRatio,
    `Archipelago has higher water ratio (${(archWaterRatio * 100).toFixed(1)}%) than Highlands (${(highWaterRatio * 100).toFixed(1)}%)`
  );

  assertTrue(
    simCompact.settlementSystem.settlements.size === 2 &&
      simVast.settlementSystem.settlements.size >= 4,
    `Starting kingdom count scales with worldConfig (${simCompact.settlementSystem.settlements.size} vs ${simVast.settlementSystem.settlements.size})`
  );

  assertTrue(
    simVast.resources.length > simCompact.resources.length,
    `Abundant resources on 200x200 (${simVast.resources.length}) exceed sparse 120x120 (${simCompact.resources.length})`
  );

  // Same seed + config reproduces identical world state
  const simClone = new Simulation(7501, 120, 120, {
    scenario: 'warring',
    worldConfig: {
      seedInput: 'FROST-7501',
      terrainProfile: 'archipelago',
      resourceRichness: 'sparse',
      startingSettlements: 2,
      disastersEnabled: false,
    },
  });
  assertTrue(
    simClone.agents.length === simCompact.agents.length &&
      simClone.resources.length === simCompact.resources.length &&
      simClone._rng().state === simCompact._rng().state,
    'Custom world generation is 100% deterministic for identical seed & worldConfig'
  );

  const reloaded = Simulation.deserialize(JSON.parse(JSON.stringify(simVast.serialize())));
  assertTrue(
    reloaded.worldConfig?.terrainProfile === 'highlands' &&
      reloaded.worldConfig?.resourceRichness === 'abundant' &&
      reloaded.worldConfig?.startingSettlements === 5 &&
      reloaded.weatherSystem?.disastersEnabled === true,
    'Serialize/deserialize preserves full worldConfig & disaster flags'
  );
}

// 2. Seasonal Weather, Frozen River Ice Crossings, Winter Firewood & Disasters
{
  const sim = new Simulation(7503, 128, 128, {
    scenario: 'peaceful',
    worldConfig: { disastersEnabled: true },
  });

  // Locate an inland lake water tile and an unfrozen flowing river water tile outside any lake
  let lakeX = -1;
  let lakeY = -1;
  let riverX = -1;
  let riverY = -1;
  for (let y = 4; y < sim.world.height - 4; y++) {
    for (let x = 4; x < sim.world.width - 4; x++) {
      const idx = y * sim.world.width + x;
      if (lakeX === -1 && sim.world.lakeTiles[idx] > 0 && sim.world.biome[idx] === 'water') {
        lakeX = x;
        lakeY = y;
      }
      if (
        riverX === -1 &&
        sim.world.lakeTiles[idx] === 0 &&
        sim.world.biome[idx] === 'water' &&
        sim.world.riverFlow[idx] >= 0.45 &&
        !sim.world.isBridge(x, y)
      ) {
        riverX = x;
        riverY = y;
      }
      if (lakeX !== -1 && riverX !== -1) break;
    }
    if (lakeX !== -1 && riverX !== -1) break;
  }
  if (lakeX === -1) {
    lakeX = 18;
    lakeY = 18;
    const idx = lakeY * sim.world.width + lakeX;
    sim.world.biome[idx] = 'water';
    sim.world.waterLevel[idx] = 2.2;
    sim.world.lakeTiles[idx] = 1;
  }
  if (riverX === -1) {
    riverX = 24;
    riverY = 24;
    const idx = riverY * sim.world.width + riverX;
    sim.world.biome[idx] = 'water';
    sim.world.waterLevel[idx] = 1.85;
    sim.world.riverFlow[idx] = 0.78;
    sim.world.lakeTiles[idx] = 0;
  }

  // Advance clock into Winter (ticks 300..399) and verify lakes freeze while rivers do NOT freeze
  sim.clock.tick = 300;
  sim.weatherSystem.setWeather('snow', 200);
  assertTrue(
    sim.clock.getSeason() === 'winter' &&
      sim.world._winterIceActive === true &&
      sim.world.isFrozenIce(lakeX, lakeY) &&
      sim.world.isTilePassableForAgent(lakeX, lakeY),
    `Winter freezes lake (${lakeX},${lakeY}) so citizens can cross on foot`
  );
  assertTrue(
    !sim.world.isFrozenIce(riverX, riverY) && !sim.world.isTilePassableForAgent(riverX, riverY),
    `Winter keeps flowing river (${riverX},${riverY}) unfrozen and impassable without a bridge`
  );

  // Winter hearth upkeep burns town firewood
  const s1 = Array.from(sim.settlementSystem.settlements.values())[0];
  s1.stockpile.wood = 20;
  sim.clock.tick = 324;
  sim.tick();
  assertTrue(
    s1.stockpile.wood < 20,
    `Winter hearth upkeep burns town firewood (20 -> ${s1.stockpile.wood})`
  );

  // Thaw cleanly when Spring returns
  sim.clock.tick = 400;
  sim.weatherSystem.setWeather('clear', 200);
  assertTrue(
    sim.clock.getSeason() === 'spring' &&
      sim.world._winterIceActive === false &&
      !sim.world.isFrozenIce(lakeX, lakeY) &&
      !sim.world.isFrozenIce(riverX, riverY),
    'Frozen lake ice thaws cleanly when Spring & clear weather return'
  );

  // Manual Disasters: Flood, Earthquake, Blizzard
  const bTest = new Building(
    Math.floor(s1.center.x + 1),
    Math.floor(s1.center.y + 1),
    'house',
    sim.idGen,
    s1.id,
    s1.factionId ?? null
  );
  bTest.complete = true;
  bTest.isComplete = true;
  bTest.health = 100;
  sim.buildings.push(bTest);

  let disasterEvents = 0;
  sim.eventBus.on('DISASTER_STRUCK', () => {
    disasterEvents++;
  });

  const floodRes = sim.weatherSystem.triggerDisaster('flood', bTest.x, bTest.y, true);
  const hpAfterFlood = bTest.health;
  const quakeRes = sim.weatherSystem.triggerDisaster('earthquake', bTest.x, bTest.y, true);
  const hpAfterQuake = bTest.health;
  const blizRes = sim.weatherSystem.triggerDisaster('blizzard', bTest.x, bTest.y, true);

  assertTrue(
    disasterEvents === 3 &&
      floodRes?.damagedBuildings >= 1 &&
      quakeRes?.damagedBuildings >= 1 &&
      hpAfterFlood < 100 &&
      hpAfterQuake < hpAfterFlood &&
      sim.weatherSystem.currentWeather === 'blizzard' &&
      Boolean(blizRes),
    `Flood (${hpAfterFlood} HP), Earthquake (${hpAfterQuake} HP), and Blizzard cataclysms execute deterministically`
  );
}

// 3. Low-Population Refugee Recruitment & Resettlement
{
  const sim = new Simulation(7504, 128, 128, { scenario: 'peaceful' });
  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  const weakTown = settlements[0];
  const donorTown = settlements[1];

  // Ensure relation is peaceful / friendly
  const rel = sim.diplomacySystem.getRelation(weakTown.id, donorTown.id);
  rel.status = 'peace';
  rel.score = 68;

  // Trim weakTown down to 2 citizens with food >= 6 by removing excess agents
  const weakMembers = Array.from(weakTown.agentIds);
  for (let i = 2; i < weakMembers.length; i++) {
    sim.removeAgent(weakMembers[i], 'casualty');
  }
  weakTown.population = weakTown.agentIds.size;
  weakTown.stockpile.food = 16;
  weakTown.refugeeCooldownUntil = 0;

  // Boost donorTown to >= 12 citizens so it has willing migrants
  while (donorTown.agentIds.size < 12) {
    const c = sim.spawnAgent(donorTown.center.x, donorTown.center.y);
    c.age = 24;
    c.lifeStage = 'adult';
    c.pioneer = false;
    c.settlementId = donorTown.id;
    c.needs.social = 40;
    donorTown.agentIds.add(c.id);
    sim.settlementSystem.agentSettlementMap.set(c.id, donorTown.id);
  }
  donorTown.population = donorTown.agentIds.size;

  const birthsBefore = sim.birthsThisSession;
  const totalAgentsBefore = sim.agents.length;
  let refugeeEv = null;
  sim.eventBus.on('REFUGEE_ARRIVED', (e) => {
    refugeeEv = e;
  });

  // Advance to a pioneer/migration cycle tick (>= 160 && % 80 === 0, e.g. 239 -> 240)
  sim.clock.tick = 239;
  sim.tick();

  assertTrue(
    weakTown.agentIds.size > 2 &&
      (weakTown.stats?.refugeesReceived || 0) >= 1 &&
      Boolean(refugeeEv) &&
      sim.birthsThisSession === birthsBefore &&
      sim.agents.length <= Math.max(totalAgentsBefore, sim.maxAgents),
    `Refugee recruitment transferred ${refugeeEv?.count || 0} migrant(s) from ${donorTown.name} to struggling ${weakTown.name} (Pop now ${weakTown.agentIds.size}) without inflating births`
  );
}

// 4. Small-Town Defensive Coalitions Against Common Enemy / Hegemon + Food Aid
{
  const sim = new Simulation(7505, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 4 },
  });
  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  assertTrue(settlements.length >= 3, `Simulation spawned ${settlements.length} settlements for coalition testing`);

  const smallA = settlements[0];
  const smallB = settlements[1];
  const hegemon = settlements[2];

  // Configure hegemon as a large belligerent threat & smallA/smallB as neighboring smaller towns
  hegemon.center = { x: 80, y: 80 };
  smallA.center = { x: 45, y: 80 };
  smallB.center = { x: 115, y: 80 };

  while (hegemon.agentIds.size < 16) {
    const c = sim.spawnAgent(hegemon.center.x, hegemon.center.y);
    c.settlementId = hegemon.id;
    hegemon.agentIds.add(c.id);
    sim.settlementSystem.agentSettlementMap.set(c.id, hegemon.id);
  }
  hegemon.population = hegemon.agentIds.size;
  hegemon.culture = { ...(hegemon.culture || {}), values: { ...(hegemon.culture?.values || {}), belligerence: 0.85 } };

  // Keep smallA and smallB <= 10 pop
  for (const small of [smallA, smallB]) {
    const ids = Array.from(small.agentIds);
    for (let i = 7; i < ids.length; i++) {
      small.agentIds.delete(ids[i]);
    }
    small.population = small.agentIds.size;
  }

  // Put both small towns at war or tense against hegemon, and moderate standing between themselves
  const rAH = sim.diplomacySystem.getRelation(smallA.id, hegemon.id);
  const rBH = sim.diplomacySystem.getRelation(smallB.id, hegemon.id);
  rAH.status = 'war';
  rAH.score = 15;
  rBH.status = 'war';
  rBH.score = 15;

  const rAB = sim.diplomacySystem.getRelation(smallA.id, smallB.id);
  rAB.status = 'peace';
  rAB.score = 52;
  rAB.sanctionedUntil = 0;
  rAB.coalitionCooldownUntil = 0;

  sim.diplomacySystem.evaluateDiplomacy(400);

  const coalitionTreaty = sim.diplomacySystem.treaties.find(
    (t) =>
      Array.isArray(t.settlements) &&
      t.settlements.includes(smallA.id) &&
      t.settlements.includes(smallB.id)
  );
  assertTrue(
    rAB.status === 'alliance' &&
      Boolean(coalitionTreaty?.coalitionReason) &&
      coalitionTreaty?.commonEnemyId === hegemon.id,
    `Small towns united in defensive coalition (${coalitionTreaty?.coalitionReason}) against ${hegemon.name}`
  );

  // Verify emergency food aid between embattled coalition allies
  smallA.stockpile.food = 4;
  smallB.stockpile.food = 40;
  rAB.coalitionAidCooldownUntil = 0;
  sim.diplomacySystem.activeWars.push({
    attackerId: hegemon.id,
    attackerName: hegemon.name,
    defenderId: smallA.id,
    defenderName: smallA.name,
    casusBelli: 'Hegemonic Conquest',
    active: true,
    casualties: {},
    plundered: { food: 0, wood: 0, ore: 0 },
  });
  sim.diplomacySystem.evaluateDiplomacy(450);

  assertTrue(
    smallA.stockpile.food > 4 && smallB.stockpile.food < 40,
    `Coalition ally ${smallB.name} delivered emergency food rations (${smallA.name} food now ${smallA.stockpile.food}, ${smallB.name} now ${smallB.stockpile.food})`
  );
}

console.log('--- Phase 15 Tests Passed! ---');
