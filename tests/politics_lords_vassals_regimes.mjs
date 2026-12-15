// Kings, Court Lords, Vassals, Personal Ambitions & Dynamic Regimes Test Suite
import { Simulation } from '../src/simulation/simulation.js';
import { AMBITIONS_CATALOG } from '../src/systems/politicsSystem.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (!cond) {
    console.error(`FAIL: ${name}${detail ? ` (${detail})` : ''}`);
    failures++;
  } else {
    console.log(`PASS: ${name}`);
  }
}

console.log('--- Testing Kings, Court Lords, Vassals, Ambitions & Dynamic Regimes ---');

// 1. Sovereign, Court Lords & Personal Ambitions
{
  const sim = new Simulation(20261, 128, 128, { scenario: 'warring' });
  sim.updateDynasties();
  sim.updatePolitics();

  const settlements = [...sim.settlementSystem.settlements.values()].filter((s) => s && !s.ruined);
  check('active settlements exist', settlements.length >= 2);

  const s1 = settlements[0];
  const pol1 = sim.politicsSystem.getSettlementPolitics(s1.id);
  check('settlement has politics summary', pol1 != null);
  check('settlement has sovereign ruler', pol1?.sovereignId != null && Boolean(pol1?.sovereignName));
  check(
    'sovereign has personal ambition from AMBITIONS_CATALOG',
    Boolean(pol1?.sovereignAmbition?.id && AMBITIONS_CATALOG[pol1.sovereignAmbition.id])
  );
  check('court lords appointed (2-4)', (pol1?.courtLords?.length || 0) >= 2 && (pol1?.courtLords?.length || 0) <= 4);

  const firstLord = pol1.courtLords[0];
  const lordAgent = sim._agentById(firstLord.agentId);
  check('court lord agent has politicalRole and ambition', Boolean(lordAgent?.politicalRole && lordAgent?.ambition?.label));

  const dossier = sim.getAgentDossier(firstLord.agentId);
  check('agent dossier exposes politicalRole and ambition', Boolean(dossier?.politicalRole && dossier?.ambition?.id));
}

// 2. Vassal Fealty, Tribute Oaths & Vassal War of Independence
{
  const sim = new Simulation(20262, 128, 128, { scenario: 'warring' });
  sim.updateDynasties();
  sim.updatePolitics();

  const settlements = [...sim.settlementSystem.settlements.values()].filter((s) => s && !s.ruined);
  const overlord = settlements[0];
  const vassal = settlements[1];
  const enemy = settlements[2] || settlements[1];

  vassal.overlordId = overlord.id;
  vassal.status = 'annexed';
  overlord.stockpile.food = overlord.stockpile.food || 100;
  vassal.stockpile.food = 180;
  if (enemy.id !== overlord.id && enemy.id !== vassal.id) {
    sim.diplomacySystem.declareWar(overlord.id, enemy.id, 'Border Dispute', 100);
  } else {
    sim.diplomacySystem.activeWars.push({
      id: 'test_war_1',
      attackerId: overlord.id,
      attackerName: overlord.name,
      defenderId: 9999,
      defenderName: 'Rival',
      active: true,
    });
  }

  // Test loyal oath & tribute
  let oathFired = false;
  sim.eventBus.on('VASSAL_OATH_SWORN', (d) => {
    if (d.vassalId === vassal.id && d.overlordId === overlord.id) oathFired = true;
  });

  const vPol = sim.politicsSystem._ensureSettlementState(vassal.id);
  sim.politicsSystem.update(600);
  if (vPol.vassalState) {
    vPol.vassalState.fealty = 86;
    vPol.vassalState.lastLeviedTick = 0;
  }
  sim.politicsSystem.update(660);
  const polOverlord = sim.politicsSystem.getSettlementPolitics(overlord.id);
  check('overlord lists sworn vassal town', polOverlord.vassals.some((v) => v.settlementId === vassal.id));
  check('vassal oath & grain tribute fired when loyal', oathFired);

  // Test low-fealty rebellion
  let rebellionFired = false;
  sim.eventBus.on('VASSAL_REBELLION', (d) => {
    if (d.vassalId === vassal.id && d.overlordId === overlord.id) rebellionFired = true;
  });

  if (vPol.vassalState) {
    vPol.vassalState.fealty = 10;
    const govProf = vPol.vassalState.lordId != null ? sim.politicsSystem.agentProfiles.get(vPol.vassalState.lordId) : null;
    if (govProf) govProf.progress = 95;
  }
  sim.politicsSystem.update(780);
  check('vassal rebellion fired on collapse of fealty', rebellionFired);
  check('vassal cleared overlordId upon rebellion', vassal.overlordId == null);

  const warActive = sim.diplomacySystem.activeWars.some(
    (w) => (w.attackerId === vassal.id && w.defenderId === overlord.id) || (w.attackerId === overlord.id && w.defenderId === vassal.id)
  );
  check('vassal independence war active in diplomacySystem', warActive);
  const hasRebellionChronicle = sim.chronicleSystem.entries.some(
    (e) => e.kind === 'war' && e.text.includes('VASSAL REBELLION')
  );
  check('vassal rebellion recorded in Chronicle', hasRebellionChronicle);
}

// 3. Republic & Democracy Elections + History Logs
{
  const sim = new Simulation(20263, 128, 128, { scenario: 'warring' });
  sim.updateDynasties();
  const s1 = [...sim.settlementSystem.settlements.values()].find((s) => s && !s.ruined);

  // Unlock epoch 4 so civic_republic & citizen_democracy are valid
  const ageState = sim.civilizationAgeSystem.getSettlementAge(s1.id);
  if (ageState) ageState.ageId = 4;
  sim.governanceSystem.setSettlementGovernment(s1.id, 'citizen_democracy', { byPlayer: true, tick: 10 });
  sim.updatePolitics();

  let electionPayload = null;
  sim.eventBus.on('ELECTION_HELD', (d) => {
    if (d.settlementId === s1.id) electionPayload = d;
  });

  const res = sim.holdSettlementElection(s1.id);
  check('manual/snap election succeeded in democracy', res.ok === true);
  check('ELECTION_HELD event emitted with winner & voteShare', electionPayload != null && electionPayload.voteShare > 0);

  const pol = sim.politicsSystem.getSettlementPolitics(s1.id);
  check('election incremented termCount', pol.termCount >= 1);
  check('elected winner is not flagged as hereditary monarch', sim._agentById(pol.sovereignId)?.isMonarch === false);

  // Advance until scheduled ballot runs automatically
  const dueTick = pol.nextElectionTick;
  while (sim.clock.tick < dueTick + 30) {
    sim.tick();
  }
  const polAfter = sim.politicsSystem.getSettlementPolitics(s1.id);
  check('scheduled election ran automatically on term expiration', polAfter.termCount >= 2);
  check(
    'election logged in chronicleSystem as politics entry',
    sim.chronicleSystem.entries.some((e) => e.kind === 'politics' && e.text.includes('Ballot'))
  );
}

// 4. Military Coup -> Dictatorship -> Civic Revolution -> Monarchist Restoration
{
  const sim = new Simulation(20264, 128, 128, { scenario: 'warring' });
  sim.updateDynasties();
  const s1 = [...sim.settlementSystem.settlements.values()].find((s) => s && !s.ruined);
  sim.updatePolitics();

  let coupFired = false;
  let revCount = 0;
  sim.eventBus.on('REGIME_COUP', (d) => {
    if (d.settlementId === s1.id) coupFired = true;
  });
  sim.eventBus.on('REVOLUTION_OCCURRED', (d) => {
    if (d.settlementId === s1.id) revCount++;
  });

  const coupRes = sim.stageSettlementCoup(s1.id, null, 'Wartime Strongman Takeover');
  check('coup succeeded', coupRes.ok === true && coupFired);
  check(
    'government switched to autocratic_dictatorship',
    sim.governanceSystem.getSettlementGovernance(s1.id)?.governmentId === 'autocratic_dictatorship'
  );
  const dictPol = sim.politicsSystem.getSettlementPolitics(s1.id);
  check('dictatorship tracks grip and underground opposition', dictPol.regimeGrip > 0 && dictPol.undergroundOpposition >= 0);

  const revRes = sim.sparkSettlementRevolution(s1.id, 'democracy', null, 'Civic Assembly Revolution');
  check('democratic revolution succeeded', revRes.ok === true && revCount === 1);
  check(
    'democracy regime restored',
    sim.politicsSystem.getSettlementPolitics(s1.id).regimeKind === 'democracy'
  );

  const restRes = sim.sparkSettlementRevolution(s1.id, 'monarchy', null, 'Royal Restoration');
  check('monarchist restoration succeeded', restRes.ok === true && revCount === 2);
  const crownPol = sim.politicsSystem.getSettlementPolitics(s1.id);
  check('monarchy restored with monarch crown flag', crownPol.regimeKind === 'monarchy' && sim._agentById(crownPol.sovereignId)?.isMonarch === true);

  const politicsMilestones = sim.chronicleSystem.getTimeline({ category: 'politics' });
  check('timeline politics filter includes coups & revolutions', politicsMilestones.length >= 3);
}

// 5. Save/Load Determinism with PoliticsSystem
{
  const simA = new Simulation(90909, 96, 96, { scenario: 'warring' });
  for (let t = 0; t < 240; t++) simA.tick();
  const snap = JSON.parse(JSON.stringify(simA.serialize()));
  const simB = Simulation.deserialize(snap);

  for (let t = 0; t < 180; t++) {
    simA.tick();
    simB.tick();
  }

  const sIdsA = [...simA.settlementSystem.settlements.keys()].sort((a, b) => a - b);
  const sIdsB = [...simB.settlementSystem.settlements.keys()].sort((a, b) => a - b);
  check('same settlement keys after save/load resume', JSON.stringify(sIdsA) === JSON.stringify(sIdsB));

  const polA = sIdsA.map((id) => simA.politicsSystem.getSettlementPolitics(id));
  const polB = sIdsB.map((id) => simB.politicsSystem.getSettlementPolitics(id));
  check('politics state parity identical after save/load resume', JSON.stringify(polA) === JSON.stringify(polB));
}

// 6. Overlord Defense of Attacked Vassal + Loyal Vassal War Levy + Fallen Office Retention
{
  const sim = new Simulation(20265, 128, 128, { scenario: 'warring' });
  sim.updateDynasties();
  sim.updatePolitics();

  const active = [...sim.settlementSystem.settlements.values()].filter((s) => s && !s.ruined);
  if (active.length >= 3) {
    const overlord = active[0];
    const vassal = active[1];
    const aggressor = active[2];

    vassal.overlordId = overlord.id;
    vassal.tributeTo = overlord.id;
    sim.politicsSystem.syncSettlement(vassal.id);
    const vPolState = sim.politicsSystem._ensureSettlementState(vassal.id);
    if (vPolState?.vassalState) vPolState.vassalState.fealty = 82;

    // Aggressor attacks vassal -> Overlord must step in to defend vassal
    sim.diplomacySystem.declareWar(aggressor.id, vassal.id, 'Border Expansion', 120);
    const overlordDefending = sim.diplomacySystem.activeWars.some(
      (w) =>
        w.active &&
        ((w.attackerId === overlord.id && w.defenderId === aggressor.id) ||
          (w.attackerId === aggressor.id && w.defenderId === overlord.id))
    );
    check('overlord joins defensive war when vassal is attacked', overlordDefending);
  }

  // Fallen office holder retention in historical roster
  const pol = sim.politicsSystem.getSettlementPolitics(active[0].id);
  const lordId = pol?.courtLords?.[0]?.agentId;
  const lordAgent = lordId != null ? sim._agentById(lordId) : null;
  if (lordAgent) {
    lordAgent.alive = false;
    sim.eventBus.emit('AGENT_DIED', { agentId: lordAgent.id, name: lordAgent.name, age: lordAgent.age, cause: 'battle' });
    const roster = sim.getHistoricalPeopleRoster();
    const mem = roster.fallenArchives.find((f) => f.id === lordAgent.id);
    check('fallen court lord preserves politicalRole & ambition in archive roster', Boolean(mem?.politicalRole && mem?.ambition?.label));
  }
}

// 7. Edge-case Guards: Captive Sovereign, Ambition Coherency, Party Reset & Vassal Loop Prevention
{
  const sim = new Simulation(20266, 128, 128, { scenario: 'warring' });
  sim.updateDynasties();
  sim.updatePolitics();

  const active = [...sim.settlementSystem.settlements.values()].filter((s) => s && !s.ruined);
  const s1 = active[0];
  const pol1 = sim.politicsSystem.getSettlementPolitics(s1.id);
  const origSov = sim._agentById(pol1.sovereignId);
  if (origSov) {
    origSov.captive = true;
    sim.politicsSystem.syncSettlement(s1.id);
    const polAfterCaptive = sim.politicsSystem.getSettlementPolitics(s1.id);
    check('captive sovereign is replaced by non-captive acting ruler', polAfterCaptive.sovereignId !== origSov.id);
    origSov.captive = false;
  }

  // Ambition coherency: former vassal governor promoted to sovereign clears vassal_independence
  const freeCitizen = [...s1.agentIds].map((id) => sim._agentById(id)).find((a) => a && a.alive && !a.captive);
  if (freeCitizen) {
    sim.politicsSystem._ensureAgentProfile(freeCitizen, 'vassal', 'monarchy', s1, 'vassal', 'Vassal Duke');
    const vProf = sim.politicsSystem.agentProfiles.get(freeCitizen.id);
    vProf.ambitionId = 'vassal_independence';
    sim.politicsSystem._ensureAgentProfile(freeCitizen, 'sovereign', 'monarchy', s1, 'sovereign', 'King');
    check('promoted sovereign clears obsolete vassal_independence ambition', vProf.ambitionId !== 'vassal_independence');
  }

  // Ruling party resets cleanly on Monarchy -> Democracy reform
  const ageState = sim.civilizationAgeSystem.getSettlementAge(s1.id);
  if (ageState) ageState.ageId = 4;
  sim.governanceSystem.setSettlementGovernment(s1.id, 'feudal_monarchy', { byPlayer: true, tick: 20 });
  sim.governanceSystem.setSettlementGovernment(s1.id, 'citizen_democracy', { byPlayer: true, tick: 30 });
  const demPol = sim.politicsSystem.getSettlementPolitics(s1.id);
  check('rulingParty updates away from Royal Court upon democracy reform', demPol.rulingParty === 'Civic Reformists');

  // Non-circular vassal transfer when an Overlord realm is annexed by a third realm
  if (active.length >= 3) {
    const conqueror = active[0];
    const midOverlord = active[1];
    const subVassal = active[2];
    subVassal.overlordId = midOverlord.id;
    subVassal.tributeTo = midOverlord.id;
    sim.warfareSystem.annexSettlement(conqueror.id, midOverlord.id);
    check('sub-vassal transfers to conquering overlord without vassal loops', subVassal.overlordId === conqueror.id);
  }
}

// 8. Rulers' Councils, Policy-Linked Ministerial Commissions, Roll-Call Decrees & Determinism
{
  const sim = new Simulation(20268, 128, 128, { scenario: 'warring' });
  sim.updateDynasties();
  sim.updatePolitics();

  const active = [...sim.settlementSystem.settlements.values()].filter((s) => s && !s.ruined);
  const s1 = active[0];
  const ageState = sim.civilizationAgeSystem.getSettlementAge(s1.id);
  if (ageState) ageState.ageId = 7;

  const expectedCouncils = [
    ['feudal_monarchy', 'Royal Privy Council'],
    ['civic_republic', 'The Grand Senate'],
    ['citizen_democracy', "People's Assembly Cabinet"],
    ['autocratic_dictatorship', 'Supreme Military Junta'],
  ];
  for (const [govId, expectedName] of expectedCouncils) {
    sim.setSettlementGovernment(s1.id, govId);
    const pol = sim.politicsSystem.getSettlementPolitics(s1.id);
    check(`councilName resolves for ${govId}`, pol.councilName === expectedName);
    check(`tribuneTitle exists for ${govId}`, Boolean(pol.tribuneTitle));
  }

  // Enacting laws binds policyOffice and lawName onto council seats
  sim.setSettlementLaw(s1.id, 'civic', 'universal_literacy');
  sim.setSettlementLaw(s1.id, 'economic', 'industrial_patents');
  sim.setSettlementLaw(s1.id, 'military', 'standing_regiments');
  const polWithLaws = sim.politicsSystem.getSettlementPolitics(s1.id);
  check('council maintains 2-4 seats', polWithLaws.courtLords.length >= 2 && polWithLaws.courtLords.length <= 4);
  const guildSeat = polWithLaws.courtLords.find((l) => l.pillar === 'economic');
  const warSeat = polWithLaws.courtLords.find((l) => l.pillar === 'military');
  check('economic law binds ministerial office to steward seat', guildSeat?.lawId === 'industrial_patents' && guildSeat?.policyOffice === 'Minister of Industry & Patents');
  check('military law binds ministerial office to marshal seat', warSeat?.lawId === 'standing_regiments' && warSeat?.policyOffice === 'Marshal of Standing Regiments');

  // Convene council session, verify roll-call votes, decree modifiers, and Chronicle log
  for (const seat of sim.politicsSystem._ensureSettlementState(s1.id).courtLords) {
    const prof = sim.politicsSystem.agentProfiles.get(seat.agentId);
    if (prof) prof.loyalty = 82;
  }
  const modsBefore = { ...sim.governanceSystem.getSettlementModifiers(s1.id) };
  const sessionRes = sim.conveneSettlementCouncil(s1.id, 'Unit Test Council Motion');
  const session = sessionRes?.session;
  check('conveneSettlementCouncil returns session with votes', Boolean(sessionRes?.ok && session && Array.isArray(session.votes) && session.votes.length >= 2));
  const polAfterSession = sim.politicsSystem.getSettlementPolitics(s1.id);
  check('lastVote populated on councilors after session', polAfterSession.courtLords.some((l) => l.lastVote === 'Aye' || l.lastVote === 'Nay'));
  check('chronicleSystem logged council session entry', sim.chronicleSystem.entries.some((e) => e.kind === 'politics' && String(e.text).includes(s1.name)));

  if (session?.passed && polAfterSession.activeDecree?.modifiers) {
    const modsDuring = sim.governanceSystem.getSettlementModifiers(s1.id);
    const changed = Object.keys(modsDuring).some((k) => modsDuring[k] !== modsBefore[k]);
    check('passed council activeDecree updates getSettlementModifiers', changed);
  }

  // Overlord exclusion when annexing another settlement
  if (active.length >= 2) {
    const s2 = active[1];
    const sov1 = sim.politicsSystem.getSettlementPolitics(s1.id).sovereignId;
    sim.warfareSystem.annexSettlement(s1.id, s2.id);
    check('annexed vassal governor is distinct from overlord sovereign', s2.governorId !== sov1);
  }

  // Save/load parity with active council state
  const saved = JSON.parse(JSON.stringify(sim.serialize()));
  const simReloaded = Simulation.deserialize(saved);
  for (let t = 0; t < 120; t++) {
    sim.tick();
    simReloaded.tick();
  }
  const polA = sim.politicsSystem.getSettlementPolitics(s1.id);
  const polB = simReloaded.politicsSystem.getSettlementPolitics(s1.id);
  check('council state and decrees match bit-for-bit across save/load', JSON.stringify(polA) === JSON.stringify(polB));
}

if (failures > 0) {
  console.error(`\nTotal politics suite failures: ${failures}`);
  process.exit(1);
}
console.log('\nAll politics, lords, vassals, ambitions, councils & regimes checks passed!');
