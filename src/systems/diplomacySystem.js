/**
 * Diplomacy System
 * Manages inter-settlement foreign relations, alliances, treaties, and declarations of war.
 */

export const DIPLOMATIC_STATUS = {
  ALLIANCE: "alliance",
  PEACE: "peace",
  TENSION: "tension",
  WAR: "war"
};

export class DiplomacySystem {
  constructor(simulation) {
    this.sim = simulation;
    // Map of key `${minId}_${maxId}` -> Relation Record
    this.relations = new Map();
    // List of active treaties: { id, type, settlements: [id1, id2], duration, startTick, terms }
    this.treaties = [];
    // War records: { id, attackerId, defenderId, startTick, battles: [], casualties: { [id]: count }, plundered: {} }
    this.activeWars = [];
    this.warHistory = [];
    this.MAX_WAR_HISTORY = 250;
    this.diplomaticHistory = [];
    this.nextDiplomaticEventId = 1;
    this.MAX_DIPLOMATIC_HISTORY = 80;
    this.nextWarId = 1;
    this.nextTreatyId = 1;
    this.lastDiplomacyTick = 0;
    this.lastGlobalNukeTick = -999;
    // Step D: grievance ledger keyed by relation -> Map(targetId -> {weight, reason}).
    // Neighboring settlements accumulate friction toward their closest rival;
    // weights decay over time (see update()) so tension breathes instead of
    // hard-expiring. Purely deterministic bookkeeping — no RNG.
    this.grievances = new Map();
    // Step H: pre-seeded feuds from starter scenarios ("warring kingdoms").
    // Each entry declares war once both settlements exist at tick >= startTick.
    this.seededFeuds = [];
  }

  _romanNumeral(n) {
    if (n <= 1) return "";
    const numerals = ["", "", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
    return numerals[n] || `${n}th`;
  }

  _generateWarTitle({ attackerId, defenderId, attackerName, defenderName, casusBelli = "", eraId = 1, warId = 1, totalWar = false }) {
    const a = String(attackerName || `Realm ${attackerId}`).trim();
    const b = String(defenderName || `Realm ${defenderId}`).trim();
    const pairKey = (id1, id2) => (id1 < id2 ? `${id1}_${id2}` : `${id2}_${id1}`);
    const targetKey = pairKey(attackerId, defenderId);
    let priorCount = 0;
    for (const hw of this.warHistory) {
      if (hw && hw.id !== warId && pairKey(hw.attackerId, hw.defenderId) === targetKey) priorCount++;
    }
    for (const aw of this.activeWars) {
      if (aw && aw.id !== warId && pairKey(aw.attackerId, aw.defenderId) === targetKey) priorCount++;
    }
    const ordinalNum = priorCount + 1;
    let prefix = "";
    if (ordinalNum >= 2 && ordinalNum <= 5) {
      prefix = ["", "Second ", "Third ", "Fourth ", "Fifth "][ordinalNum - 1];
    } else if (ordinalNum > 5) {
      const mod100 = ordinalNum % 100;
      const suffix = (mod100 >= 11 && mod100 <= 13)
        ? "th"
        : (ordinalNum % 10 === 1 ? "st" : ordinalNum % 10 === 2 ? "nd" : ordinalNum % 10 === 3 ? "rd" : "th");
      prefix = `${ordinalNum}${suffix} `;
    }

    const cb = String(casusBelli || "");
    if (/holy war|crusade/i.test(cb)) {
      return `${prefix}Crusade of ${a} & ${b}`;
    }
    if (/nuclear|atomic/i.test(cb) || (totalWar && eraId >= 8)) {
      return `${prefix}Atomic War of ${a}–${b}`;
    }
    if (/defensive pact|allied/i.test(cb)) {
      return `${prefix}Coalition War of ${a}–${b}`;
    }
    if (/resource|trade|greed/i.test(cb)) {
      return `${prefix}Resource War of ${a}–${b}`;
    }
    if (/betrayal|grievance|border/i.test(cb)) {
      return `${prefix}Border War of ${a}–${b}`;
    }
    if (totalWar) {
      return `${prefix}Great War of ${a}–${b}`;
    }
    return `${prefix}War of ${a}–${b}`;
  }

  _finalizeArchivedWar(war, tick, victorId, termsOrReason) {
    if (!war) return;
    const endT = tick ?? (this.sim?.clock?.tick ?? 0);
    const startT = war.startTick ?? endT;
    const liveScore = Math.abs(this.calculateWarScore(war));
    war.active = false;
    war.endTick = endT;
    war.startYear = war.startYear ?? (Math.floor(startT / 400) + 1);
    war.endYear = Math.floor(endT / 400) + 1;
    war.winnerId = victorId ?? null;
    war.terms = termsOrReason || war.terms || "Peace Accord";
    war.nuclearStrikesCount = war.nuclearStrikesCount || 0;
    war.peakWarScore = Math.max(war.peakWarScore || 0, liveScore);
    if (!war.title) {
      war.title = this._generateWarTitle({
        attackerId: war.attackerId,
        defenderId: war.defenderId,
        attackerName: war.attackerName,
        defenderName: war.defenderName,
        casusBelli: war.casusBelli,
        eraId: war.eraId || 1,
        warId: war.id || 1,
        totalWar: Boolean(war.totalWar)
      });
    }
    const battles = Array.isArray(war.battles) ? war.battles : [];
    const totalDead = (war.casualties?.[war.attackerId] || 0) + (war.casualties?.[war.defenderId] || 0);
    const topBattle = battles.length > 0
      ? battles.reduce((best, b) => ((b?.casualties || 0) >= (best?.casualties || 0) ? b : best), battles[0])
      : null;
    war.battlesSummary = {
      totalBattles: battles.length,
      notableBattle: topBattle?.name || null,
      totalCasualties: totalDead
    };
  }

  _pushArchivedWar(war) {
    if (!war) return;
    this.warHistory.unshift(war);
    const cap = this.MAX_WAR_HISTORY || 250;
    if (this.warHistory.length > cap) {
      this.warHistory.length = cap;
    }
  }

  recordDiplomaticEvent({
    tick = null,
    type = "diplomacy",
    outcome = "enacted",
    title = "Diplomatic Shift",
    what = "",
    why = "",
    drivers = [],
    actors = [],
    actorNames = [],
    x = null,
    y = null
  }) {
    const t = tick ?? (this.sim?.clock?.tick ?? 0);
    const entry = {
      id: this.nextDiplomaticEventId++,
      tick: t,
      year: Math.floor(t / 100) + 1,
      season: this.sim?.clock?.getSeason?.() || "spring",
      type,
      outcome,
      title,
      what,
      why,
      drivers: Array.isArray(drivers) ? drivers.filter(Boolean).slice(0, 5) : [],
      actors: Array.isArray(actors) ? actors : [],
      actorNames: Array.isArray(actorNames) ? actorNames : [],
      x: Number.isFinite(x) ? x : null,
      y: Number.isFinite(y) ? y : null
    };
    this.diplomaticHistory.unshift(entry);
    if (this.diplomaticHistory.length > this.MAX_DIPLOMATIC_HISTORY) {
      this.diplomaticHistory.pop();
    }
    this.sim?.eventBus?.emit("DIPLOMATIC_LOGGED", entry);
    return entry;
  }

  cleanupSettlement(settlementId, reason = "Collapsed into ruin", attackerSettlementId = null, tickOverride = null) {
    const tick = tickOverride ?? (this.sim?.clock?.tick ?? 0);
    const settlement = this.sim?.settlementSystem?.settlements?.get(settlementId);
    const sName = settlement?.name || `Realm #${settlementId}`;
    const attName = attackerSettlementId
      ? (this.sim?.settlementSystem?.settlements?.get(attackerSettlementId)?.name || `Realm #${attackerSettlementId}`)
      : null;

    // Close any active wars involving the collapsed settlement
    for (let i = this.activeWars.length - 1; i >= 0; i--) {
      const w = this.activeWars[i];
      if (w.attackerId === settlementId || w.defenderId === settlementId) {
        this.activeWars.splice(i, 1);
        const victor = attackerSettlementId || (w.attackerId === settlementId ? w.defenderId : w.attackerId);
        this._finalizeArchivedWar(w, tick, victor, reason);
        this._pushArchivedWar(w);
        if (this.sim?.warfareSystem) {
          this.sim.warfareSystem.demobilizeSettlement(w.attackerId);
          this.sim.warfareSystem.demobilizeSettlement(w.defenderId);
        }
      }
    }

    // Purge relations, treaties, and grievances referencing this settlement
    for (const key of Array.from(this.relations.keys())) {
      if (String(key).split(/[_-]/).includes(String(settlementId))) {
        this.relations.delete(key);
      }
    }
    this.treaties = this.treaties.filter(t => !t.settlements.includes(settlementId));
    this.grievances.delete(settlementId);
    for (const m of this.grievances.values()) {
      m.delete(settlementId);
    }

    this.recordDiplomaticEvent({
      tick,
      type: "collapse",
      outcome: "destroyed",
      title: `${sName} Collapsed`,
      what: attName
        ? `${sName} was annihilated and collapsed into permanent ruins after devastation by ${attName}.`
        : `${sName} collapsed completely into ruins.`,
      why: reason,
      drivers: [reason, attName ? `Destroyed by ${attName}` : "Zero survivors / crumbled structures"],
      actors: attackerSettlementId ? [settlementId, attackerSettlementId] : [settlementId],
      actorNames: attName ? [sName, attName] : [sName],
      x: settlement?.center?.x ?? null,
      y: settlement?.center?.y ?? null
    });
  }

  /**
   * Immediately terminates all active wars and WAR relations for a settlement
   * that has become abandoned or ruined, returning relations to PEACE and
   * demobilizing warbands cleanly.
   */
  endWarsForAbandonedSettlement(settlementId, reason = "Settlement abandoned", tickOverride = null) {
    const tick = tickOverride ?? (this.sim?.clock?.tick ?? 0);
    const settlements = this.sim?.settlementSystem?.settlements;
    const settlement = settlements?.get(settlementId);
    let closedCount = 0;

    for (let i = this.activeWars.length - 1; i >= 0; i--) {
      const w = this.activeWars[i];
      if (!w) continue;
      if (w.attackerId === settlementId || w.defenderId === settlementId) {
        this.activeWars.splice(i, 1);
        const otherId = w.attackerId === settlementId ? w.defenderId : w.attackerId;
        const otherSet = settlements?.get(otherId);
        const victor = (otherSet && !otherSet.ruined) ? otherId : null;
        this._finalizeArchivedWar(w, tick, victor, reason);
        this._pushArchivedWar(w);

        const rel = this.getRelation(w.attackerId, w.defenderId);
        if (rel) {
          rel.status = DIPLOMATIC_STATUS.PEACE;
          rel.score = Math.max(rel.score || 50, 50);
          rel.truceUntilTick = Math.max(rel.truceUntilTick || 0, tick + 120);
          if (Array.isArray(rel.grievances)) rel.grievances.length = 0;
        }
        this.grievances.get(otherId)?.delete(settlementId);
        this.grievances.get(settlementId)?.delete(otherId);

        if (this.sim?.warfareSystem) {
          this.sim.warfareSystem.demobilizeSettlement(w.attackerId, w.defenderId);
          this.sim.warfareSystem.demobilizeSettlement(w.defenderId, w.attackerId);
        }
        closedCount++;
      }
    }

    // Clear any stray WAR relations pointing to this abandoned/ruined settlement
    for (const rel of this.relations.values()) {
      if (rel.status === DIPLOMATIC_STATUS.WAR &&
          (rel.settlementA === settlementId || rel.settlementB === settlementId)) {
        rel.status = DIPLOMATIC_STATUS.PEACE;
        rel.score = Math.max(rel.score || 50, 50);
        rel.truceUntilTick = Math.max(rel.truceUntilTick || 0, tick + 120);
        if (Array.isArray(rel.grievances)) rel.grievances.length = 0;
        closedCount++;
      }
    }

    if (closedCount > 0 && settlement) {
      this.recordDiplomaticEvent({
        tick,
        type: "peace",
        outcome: "abandoned",
        title: `Conflict Ended: ${settlement.name} Abandoned`,
        what: `Active hostilities with ${settlement.name} ceased automatically after the settlement was abandoned.`,
        why: reason,
        drivers: [reason, "All forces demobilized"],
        actors: [settlementId],
        actorNames: [settlement.name],
        x: settlement?.center?.x ?? null,
        y: settlement?.center?.y ?? null
      });
    }
    return closedCount;
  }

  /**
   * Step H: register a pre-seeded rivalry for scenario starts. Names may be
   * settlement ids (numbers/numeric strings) or exact settlement names; id
   * feuds resolve the moment both towns exist, name feuds also match later-
   * founded towns. Deterministic: pure bookkeeping, no RNG. War declaration
   * is deferred to update() because settlement ids are assigned lazily as
   * towns are founded during world init.
   */
  seedFeud(nameA, nameB, startTick = 100) {
    if (!nameA || !nameB || nameA === nameB) return;
    if (this.seededFeuds.some(f => f.nameA === nameA && f.nameB === nameB)) return;
    this.seededFeuds.push({ nameA, nameB, startTick });
  }

  /** Resolve one feud endpoint (settlement id or exact name) to a live town. */
  _resolveFeudEndpoint(ref, settlements) {
    const byId = settlements.get(Number(ref));
    if (byId && !byId.ruined) return byId;
    let best = null;
    for (const s of settlements.values()) {
      if (!s || s.ruined || s.name !== ref) continue;
      // Deterministic tie-break: lowest id wins among same-named towns.
      if (!best || s.id < best.id) best = s;
    }
    return best;
  }

  /**
   * Step H: resolve seeded feuds once both sides exist — drag their relation
   * into open TENSION and load both grudge ledgers so the normal casus-belli
   * pipeline declares war within a few diplomacy cycles.
   */
  applySeededFeuds(tick) {
    if (!this.seededFeuds.length) return;
    const settlements = this.sim?.settlementSystem?.settlements;
    if (!settlements) return;
    const remaining = [];
    for (const feud of this.seededFeuds) {
      const a = this._resolveFeudEndpoint(feud.nameA, settlements);
      const b = this._resolveFeudEndpoint(feud.nameB, settlements);
      if (!a || !b || a.id === b.id || tick < feud.startTick) { remaining.push(feud); continue; }
      const rel = this.getRelation(a.id, b.id);
      if (rel.status !== DIPLOMATIC_STATUS.WAR) {
        rel.score = Math.min(rel.score, 15);
        rel.status = DIPLOMATIC_STATUS.TENSION;
      }
      this.addGrievance(a.id, b.id, "Old Border Feud", 24);
      this.addGrievance(b.id, a.id, "Old Border Feud", 24);
    }
    this.seededFeuds = remaining;
  }

  /**
   * Accumulate a weighted grievance from `fromId` against `targetId`.
   * The weight grows with the two settlements' belligerence and is capped so
   * no single grudge compounds forever.
   */
  addGrievance(fromId, targetId, reason, amount) {
    if (fromId === targetId || !Number.isFinite(amount)) return;
    if (!this.grievances.has(fromId)) this.grievances.set(fromId, new Map());
    const perTarget = this.grievances.get(fromId);
    const prev = perTarget.get(targetId);
    const sFrom = this.sim?.settlementSystem?.settlements?.get(fromId);
    const belligerence = sFrom?.culture?.values?.belligerence ?? 0.3;
    const inc = Math.min(6, amount * (0.7 + belligerence));
    const weight = Math.min(25, (prev?.weight ?? 0) + inc);
    perTarget.set(targetId, { weight, reason });
  }

  /** Closest OTHER settlement to `settlement` (by squared center distance). */
  nearestRival(settlement) {
    let best = null, bestD = Infinity;
    for (const other of this.sim.settlementSystem.settlements.values()) {
      if (!other || other.id === settlement.id) continue;
      const d = (other.center.x - settlement.center.x) ** 2 +
        (other.center.y - settlement.center.y) ** 2;
      if (d < bestD || (d === bestD && best && other.id < best.id)) { best = other; bestD = d; }
    }
    return best;
  }

  getRelationKey(id1, id2) {
    const min = Math.min(id1, id2);
    const max = Math.max(id1, id2);
    return `${min}_${max}`;
  }

  getRelation(id1, id2) {
    if (id1 === id2) return { score: 100, status: DIPLOMATIC_STATUS.ALLIANCE };
    const key = this.getRelationKey(id1, id2);
    if (!this.relations.has(key)) {
      this.initRelation(id1, id2);
    }
    return this.relations.get(key);
  }

  initRelation(id1, id2) {
    const s1 = this.sim.settlementSystem?.settlements.get(id1);
    const s2 = this.sim.settlementSystem?.settlements.get(id2);
    if (!s1 || !s2) return;

    const key = this.getRelationKey(id1, id2);

    // Initial score based on cultural similarity and distance
    let baseScore = 55;
    if (s1.culture && s2.culture) {
      if (s1.culture.ethos === s2.culture.ethos) baseScore += 20;
      const b1 = s1.culture.values?.belligerence ?? 0.3;
      const b2 = s2.culture.values?.belligerence ?? 0.3;
      baseScore -= (b1 + b2) * 20;
    }

    const dist = Math.hypot(s1.center.x - s2.center.x, s1.center.y - s2.center.y);
    if (dist < 30) baseScore -= 10; // Natural border friction

    const f1 = this.sim.religionSystem?.getDominantFaith?.(s1) || s1.culture?.beliefId || null;
    const f2 = this.sim.religionSystem?.getDominantFaith?.(s2) || s2.culture?.beliefId || null;
    const compat = (f1 && f2 && this.sim.religionSystem?.getCreedCompatibility)
      ? this.sim.religionSystem.getCreedCompatibility(f1, f2)
      : 0;
    baseScore += Math.round(compat * 16);

    baseScore = Math.max(15, Math.min(95, Math.round(baseScore)));

    let status = DIPLOMATIC_STATUS.PEACE;
    if (baseScore >= 80) status = DIPLOMATIC_STATUS.ALLIANCE;
    else if (baseScore <= 25) status = DIPLOMATIC_STATUS.TENSION;

    const record = {
      settlementA: Math.min(id1, id2),
      settlementB: Math.max(id1, id2),
      score: baseScore,
      status,
      grievances: [],
      tradeVisits: 0,
      truceUntilTick: 0
    };

    this.relations.set(key, record);
    return record;
  }

  // Periodic diplomacy evaluation
  update(tick) {
    if (!this.sim || !this.sim.settlementSystem) return;

    // Check relations every 25 ticks (Step D: faster cadence so wars start
    // within a watchable session)
    if (tick - this.lastDiplomacyTick >= 25) {
      this.lastDiplomacyTick = tick;
      // Step H: resolve any pre-seeded scenario feuds first.
      this.applySeededFeuds(tick);
      // Grievance decay: accumulated slights fade over time instead of
      // persisting forever, letting tension breathe before it boils over.
      for (const rel of this.relations.values()) {
        if (rel.grievances?.length && rel.status !== DIPLOMATIC_STATUS.WAR) {
          rel.grievances = rel.grievances
            .map(g => ({ ...g, weight: g.weight * 0.985 }))
            .filter(g => g.weight > 0.25);
        }
      }
      for (const [fromId, perTarget] of this.grievances.entries()) {
        for (const [targetId, entry] of perTarget.entries()) {
          const rel = this.getRelation(fromId, targetId);
          if (rel && rel.status === DIPLOMATIC_STATUS.WAR) continue;
          const nextWeight = (entry?.weight || 0) * 0.96;
          if (nextWeight <= 0.4) {
            perTarget.delete(targetId);
          } else {
            entry.weight = nextWeight;
          }
        }
      }
      this.evaluateDiplomacy(tick);
      this.updateTreaties(tick);
    } else if (this.seededFeuds.length) {
      // Step H: scenario feuds can fire on any tick once both towns exist —
      // don't wait up to 25 ticks for the first diplomacy pass.
      this.applySeededFeuds(tick);
    }
  }

  canDeclareWar(attackerId, defenderId, tick = null) {
    if (attackerId === defenderId) return false;
    const settlements = this.sim?.settlementSystem?.settlements;
    if (!settlements) return false;
    const sAtt = settlements.get(attackerId);
    const sDef = settlements.get(defenderId);
    if (!sAtt || !sDef || sAtt.ruined || sDef.ruined) return false;
    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    if (sAtt.demilitarizedUntil && sAtt.demilitarizedUntil > now) return false;

    const rel = this.getRelation(attackerId, defenderId);
    if (!rel || rel.status === DIPLOMATIC_STATUS.WAR || rel.truceUntilTick > now) return false;

    const activeSettlements = Array.from(settlements.values()).filter(s => s && !s.ruined);
    const numActive = activeSettlements.length;
    if (numActive <= 3) return true;

    // Preserve runaway guard (tests/warvisible.mjs): when numSettlements > 3, no side
    // may simultaneously fight >= numSettlements - 1 opponents.
    const maxWars = Math.max(1, Math.min(2, numActive - 2));
    let attWars = 0;
    let defWars = 0;
    for (const w of this.activeWars) {
      if (!w.active) continue;
      if (w.attackerId === attackerId || w.defenderId === attackerId) attWars++;
      if (w.attackerId === defenderId || w.defenderId === defenderId) defWars++;
    }
    return attWars < maxWars && defWars < maxWars;
  }

  /**
   * Strategic offensive war check: requires diplomatic eligibility AND
   * a viable, formidable assault force (>= 4 fighters and credible odds
   * against defender + allies + fortifications + nuclear deterrence).
   */
  canDeclareViableOffensiveWar(attackerId, defenderId, tick = null, options = {}) {
    if (!this.canDeclareWar(attackerId, defenderId, tick)) {
      return { ok: false, viability: null };
    }
    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    const sAtt = this.sim?.settlementSystem?.settlements?.get(attackerId);
    if (!options.ignoreCooldown && sAtt && sAtt.lastOffensiveWarTick != null && (now - sAtt.lastOffensiveWarTick) < 240) {
      return { ok: false, viability: null };
    }
    const wf = this.sim?.warfareSystem;
    if (!wf?.evaluateWarViability) {
      return { ok: true, viability: null };
    }
    const viability = wf.evaluateWarViability(attackerId, defenderId, options);
    return { ok: Boolean(viability?.viable), viability };
  }

  imposeSanctions(fromId, targetId, reason = "Hostile trade rivalry & border friction", tick = null) {
    const sFrom = this.sim?.settlementSystem?.settlements?.get(fromId);
    const sTarget = this.sim?.settlementSystem?.settlements?.get(targetId);
    if (!sFrom || !sTarget || fromId === targetId || sFrom.ruined || sTarget.ruined) return false;
    const rel = this.getRelation(fromId, targetId);
    if (!rel || rel.status === DIPLOMATIC_STATUS.WAR) return false;

    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    if ((rel.sanctionedUntil || 0) > now) return false;

    rel.sanctionedUntil = now + 220;
    rel.sanctionedBy = fromId;
    rel.score = Math.max(5, Math.round(rel.score - 14));
    if (rel.score < 35 && rel.status === DIPLOMATIC_STATUS.PEACE) {
      rel.status = DIPLOMATIC_STATUS.TENSION;
    }

    this.addGrievance(targetId, fromId, "Punitive Trade Embargo", 12);
    this.addGrievance(fromId, targetId, reason, 8);

    const drivers = [
      reason,
      `Relation Score dropped to ${Math.round(rel.score)}`,
      "Caravans & resource trade suspended for 220 ticks"
    ];

    this.recordDiplomaticEvent({
      tick: now,
      type: "sanction",
      outcome: "enacted",
      title: `Trade Embargo: ${sFrom.name} vs ${sTarget.name}`,
      what: `${sFrom.name} imposed sweeping trade sanctions and froze commerce with ${sTarget.name}.`,
      why: reason,
      drivers,
      actors: [fromId, targetId],
      actorNames: [sFrom.name, sTarget.name],
      x: sTarget.center?.x ?? null,
      y: sTarget.center?.y ?? null
    });

    this.sim?.eventBus?.emit("SANCTIONS_IMPOSED", {
      fromId,
      fromName: sFrom.name,
      targetId,
      targetName: sTarget.name,
      reason,
      tick: now
    });
    this.emitDiplomacyEvent(sFrom, sTarget, "🚫 Trade Embargo Enacted", `${sFrom.name} sanctioned ${sTarget.name} (${reason}).`);
    return true;
  }

  issueUltimatum(fromId, targetId, demand = "tribute", reason = "Geopolitical brinkmanship", tick = null, options = {}) {
    const sFrom = this.sim?.settlementSystem?.settlements?.get(fromId);
    const sTarget = this.sim?.settlementSystem?.settlements?.get(targetId);
    if (!sFrom || !sTarget || fromId === targetId || sFrom.ruined || sTarget.ruined) return null;
    const rel = this.getRelation(fromId, targetId);
    const allowDuringWar = Boolean(options.allowDuringWar || demand === "nuclear_stand_down");
    if (!rel || (rel.status === DIPLOMATIC_STATUS.WAR && !allowDuringWar)) return null;

    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    if (rel.status === DIPLOMATIC_STATUS.WAR) {
      if ((rel.wartimeUltimatumCooldownUntil || 0) > now) return null;
      rel.wartimeUltimatumCooldownUntil = now + 180;
      this.recordDiplomaticEvent({
        tick: now,
        type: "ultimatum",
        outcome: "warned",
        title: `Atomic Ultimatum: ${sFrom.name} Warns ${sTarget.name}`,
        what: `${sFrom.name} issued a wartime nuclear stand-down warning to ${sTarget.name}.`,
        why: reason,
        drivers: [
          reason,
          `Strategic Deterrence Alert`,
          `25-tick window before potential escalation`
        ],
        actors: [fromId, targetId],
        actorNames: [sFrom.name, sTarget.name],
        x: sTarget.center?.x ?? null,
        y: sTarget.center?.y ?? null
      });
      this.sim?.eventBus?.emit("ULTIMATUM_ISSUED", {
        fromId, fromName: sFrom.name, targetId, targetName: sTarget.name, demand, outcome: "warned", reason, tick: now
      });
      this.emitDiplomacyEvent(sFrom, sTarget, "☢️ Atomic Ultimatum", `${sFrom.name} warned ${sTarget.name}: halt offensive or face atomic fire!`);
      return { outcome: "warned" };
    }

    if ((rel.ultimatumCooldownUntil || 0) > now) return null;
    rel.ultimatumCooldownUntil = now + 320;

    const popFrom = sFrom.population || sFrom.agentIds?.size || 1;
    const popTarget = sTarget.population || sTarget.agentIds?.size || 1;
    const progFrom = this.sim?.civilizationAgeSystem?.getNuclearProgram?.(fromId);
    const progTarget = this.sim?.civilizationAgeSystem?.getNuclearProgram?.(targetId);
    const nukesFrom = progFrom?.warheads || 0;
    const nukesTarget = progTarget?.warheads || 0;

    const leverageFrom = popFrom + nukesFrom * 14;
    const leverageTarget = popTarget + nukesTarget * 14;
    const targetBell = sTarget.culture?.values?.belligerence ?? 0.4;

    const targetYields = (leverageFrom >= leverageTarget * 1.45 || (nukesFrom > nukesTarget && popFrom >= popTarget)) && targetBell < 0.72;

    if (targetYields) {
      rel.truceUntilTick = now + 120;
      rel.score = Math.max(10, Math.round(rel.score - 8));
      let outcomeSummary = "conceded diplomatic demands";
      if (demand === "nuclear_stand_down" && progTarget) {
        progTarget.progress = 0;
        outcomeSummary = "halted atomic enrichment under coercion";
      } else if (sTarget.stockpile && sFrom.stockpile) {
        const foodTribute = Math.floor((sTarget.stockpile.food || 0) * 0.2);
        const oreTribute = Math.floor((sTarget.stockpile.ore || 0) * 0.2);
        sTarget.stockpile.food = Math.max(0, (sTarget.stockpile.food || 0) - foodTribute);
        sTarget.stockpile.ore = Math.max(0, (sTarget.stockpile.ore || 0) - oreTribute);
        sFrom.stockpile.food = (sFrom.stockpile.food || 0) + foodTribute;
        sFrom.stockpile.ore = (sFrom.stockpile.ore || 0) + oreTribute;
        outcomeSummary = `paid ${foodTribute} food & ${oreTribute} ore tribute`;
      }

      this.addGrievance(targetId, fromId, "Humiliating Ultimatum", 15);
      this.recordDiplomaticEvent({
        tick: now,
        type: "ultimatum",
        outcome: "accepted",
        title: `${sTarget.name} Bowed to Ultimatum`,
        what: `${sTarget.name} ${outcomeSummary} to avoid war with ${sFrom.name}.`,
        why: reason,
        drivers: [
          reason,
          `Power Disparity (${leverageFrom} vs ${leverageTarget})`,
          nukesFrom > nukesTarget ? `Atomic Leverage (${nukesFrom} warheads)` : "Militia Inferiority"
        ],
        actors: [fromId, targetId],
        actorNames: [sFrom.name, sTarget.name],
        x: sTarget.center?.x ?? null,
        y: sTarget.center?.y ?? null
      });
      this.sim?.eventBus?.emit("ULTIMATUM_ISSUED", {
        fromId, fromName: sFrom.name, targetId, targetName: sTarget.name, demand, outcome: "accepted", reason, tick: now
      });
      this.emitDiplomacyEvent(sFrom, sTarget, "📜 Ultimatum Accepted", `${sTarget.name} yielded to ${sFrom.name} and ${outcomeSummary}.`);
      return { outcome: "accepted" };
    }

    // Rejected -> Immediate war!
    this.recordDiplomaticEvent({
      tick: now,
      type: "ultimatum",
      outcome: "rejected",
      title: `${sTarget.name} Defied Ultimatum`,
      what: `${sTarget.name} rejected the ${demand.replace(/_/g, " ")} ultimatum issued by ${sFrom.name}, triggering immediate war.`,
      why: `${reason} — ${sTarget.name} refused submission (Belligerence ${Math.round(targetBell * 100)}%).`,
      drivers: [
        reason,
        `${sTarget.name} refused tribute/concessions`,
        `Strength Balance ${leverageFrom} vs ${leverageTarget}`
      ],
      actors: [fromId, targetId],
      actorNames: [sFrom.name, sTarget.name],
      x: sTarget.center?.x ?? null,
      y: sTarget.center?.y ?? null
    });
    this.sim?.eventBus?.emit("ULTIMATUM_ISSUED", {
      fromId, fromName: sFrom.name, targetId, targetName: sTarget.name, demand, outcome: "rejected", reason, tick: now
    });
    if (this.canDeclareWar(fromId, targetId, now)) {
      this.declareWar(fromId, targetId, "Diplomatic Rift — Rejected Ultimatum", now, {
        why: `${sTarget.name} defied ${sFrom.name}'s ultimatum (${reason})`,
        drivers: [reason, "Ultimatum Rejected", `Power Balance ${leverageFrom} vs ${leverageTarget}`]
      });
    }
    return { outcome: "rejected" };
  }

  evaluateDiplomacy(tick) {
    const allSettlements = this.sim.settlementSystem.settlements;
    // Sweep any dangling wars involving missing, ruined, or abandoned towns first
    for (let i = this.activeWars.length - 1; i >= 0; i--) {
      const w = this.activeWars[i];
      if (!w) continue;
      const sa = allSettlements.get(w.attackerId);
      const sd = allSettlements.get(w.defenderId);
      const aDead = !sa || sa.ruined || ((sa.abandonedTicks || 0) > 15 && (sa.population || sa.agentIds?.size || 0) === 0);
      const dDead = !sd || sd.ruined || ((sd.abandonedTicks || 0) > 15 && (sd.population || sd.agentIds?.size || 0) === 0);
      if (aDead) this.endWarsForAbandonedSettlement(w.attackerId, "Settlement abandoned", tick);
      else if (dDead) this.endWarsForAbandonedSettlement(w.defenderId, "Settlement abandoned", tick);
    }

    const settlements = Array.from(allSettlements.values())
      .filter(s => s && !s.ruined && (s.population || s.agentIds?.size || 0) > 0)
      .sort((a, b) => a.id - b.id);
    if (settlements.length < 2) return;

    // Neighboring friction feeds a grievance ledger (only close rivals not under truce/alliance).
    for (const s of settlements) {
      const pop = s.population || s.agentIds?.size || 0;
      if (pop < 3) continue;
      const rival = this.nearestRival(s);
      if (!rival || rival.ruined) continue;
      const dist = Math.hypot(s.center.x - rival.center.x, s.center.y - rival.center.y);
      if (dist > 58) continue;
      const r = this.getRelation(s.id, rival.id);
      if (r && (r.status === DIPLOMATIC_STATUS.ALLIANCE || (r.truceUntilTick || 0) > tick)) continue;
      const rivalPop = rival.population || rival.agentIds?.size || 0;
      const scarcity = rivalPop > pop ? 1.35 : 1.0;
      this.addGrievance(s.id, rival.id, "Border Friction", 0.72 * scarcity);
    }

    // Active wars count per settlement (for opportunistic betrayal & multi-front checks)
    const activeWarCount = new Map();
    for (const w of this.activeWars) {
      if (!w.active) continue;
      activeWarCount.set(w.attackerId, (activeWarCount.get(w.attackerId) || 0) + 1);
      activeWarCount.set(w.defenderId, (activeWarCount.get(w.defenderId) || 0) + 1);
    }

    // Modern & Nuclear Era Deterrence & Tactical/Strategic Atomic Escalation
    // Conventional mechanized war (tanks, planes, artillery) & diplomatic ultimatums
    // unfold during opening maneuvers; nuclear-armed cities then aim warheads at
    // approaching enemy warbands or residential houses near the enemy settlement,
    // escalating the war into Total War.
    if (this.sim.civilizationAgeSystem && typeof this.sim.detonateNuclearStrike === "function") {
      let launchedThisCycle = false;
      for (const s of settlements) {
        if (launchedThisCycle) break;
        const prog = this.sim.civilizationAgeSystem.getNuclearProgram?.(s.id);
        if (!prog || !prog.unlocked || prog.warheads <= 0) continue;
        if ((prog.deterrenceDisruptedUntil || 0) > tick) continue;
        const infra = this.sim.civilizationAgeSystem.getNuclearInfrastructureStatus?.(s.id);
        if (infra && !infra.canLaunch) continue;
        const myAge = this.sim.civilizationAgeSystem.getSettlementAge?.(s.id)?.ageId || 1;
        const strikeCooldown = myAge >= 9 ? 360 : 420;
        if (tick - (prog.lastStrikeTick ?? -999) < strikeCooldown) continue;
        if (tick - (this.lastGlobalNukeTick ?? -999) < 420) continue;

        const candidateWars = this.activeWars
          .filter(w => w.active && (w.attackerId === s.id || w.defenderId === s.id))
          .sort((a, b) => ((b.totalWar ? 1 : 0) - (a.totalWar ? 1 : 0)) || ((a.id || 0) - (b.id || 0)));

        for (const warWithEnemy of candidateWars) {
          const enemyId = warWithEnemy.attackerId === s.id ? warWithEnemy.defenderId : warWithEnemy.attackerId;
          const enemy = this.sim.settlementSystem.settlements.get(enemyId);
          if (!enemy || enemy.ruined || !enemy.center) continue;
          const enemyPop = enemy.population || enemy.agentIds?.size || 0;

          const score = this.calculateWarScore(warWithEnemy);
          const myScore = warWithEnemy.attackerId === s.id ? score : -score;
          const myPop = s.population || s.agentIds?.size || 0;
          const myCas = warWithEnemy.casualties?.[s.id] || 0;
          const totalCas = (warWithEnemy.casualties?.[s.id] || 0) + (warWithEnemy.casualties?.[enemyId] || 0);
          const warAge = tick - (warWithEnemy.startTick ?? tick);
          const myWarNukes = warWithEnemy.nukeStrikes?.[s.id] || 0;

          const enemyProg = this.sim.civilizationAgeSystem.getNuclearProgram?.(enemyId);
          const enemyInfra = this.sim.civilizationAgeSystem.getNuclearInfrastructureStatus?.(enemyId);
          const enemyHasDeterrence = Boolean(
            enemyProg && enemyProg.unlocked && enemyProg.warheads > 0 &&
            (enemyProg.deterrenceDisruptedUntil || 0) <= tick &&
            (!enemyInfra || enemyInfra.canLaunch)
          );

          let besieged = false;
          let attackingBand = null;
          if (this.sim.warfareSystem?.warbands && s.center) {
            for (const wb of this.sim.warfareSystem.warbands.values()) {
              if (!wb.active || wb.settlementId !== enemyId || wb.targetSettlementId !== s.id) continue;
              if (wb.state === "sieging" || wb.state === "breaching") besieged = true;
              if (!wb.embarked && wb.state !== "retreating" && (wb.soldiers?.length || 0) >= 3) {
                const cmd = this.sim._agentById?.(wb.commanderId);
                if (cmd && cmd.alive && Math.hypot(cmd.x - s.center.x, cmd.y - s.center.y) <= 44) {
                  attackingBand = wb;
                }
              }
            }
          }

          // Do not waste warheads on tiny remnants or in the opening 180 ticks of conventional war
          if (enemyPop < 6 || myWarNukes >= 1 || warAge < 180) continue;

          // MAD deterrence keeps low-stakes skirmishes conventional unless invasion, siege, or grueling Total War brinkmanship erupts
          const highStakesBrinkmanship = Boolean(warWithEnemy.totalWar) && (
            (warAge >= 190 && totalCas >= 5) ||
            (warAge >= 340 && prog.warheads >= 4)
          );
          const direCrisis = (besieged && myPop <= 10) ||
            (myScore <= -34 && myCas >= 6) ||
            (Boolean(attackingBand) && (Boolean(warWithEnemy.totalWar) || myScore <= -10 || myAge >= 8)) ||
            (prog.doctrine === "first_strike" && totalCas >= 5 && warAge >= 190) ||
            highStakesBrinkmanship;

          if (direCrisis && !warWithEnemy.nuclearUltimatumIssued) {
            warWithEnemy.nuclearUltimatumIssued = true;
            warWithEnemy.nuclearUltimatumTick = tick;
            this.issueUltimatum(
              s.id,
              enemyId,
              "nuclear_stand_down",
              `${s.name} warned ${enemy.name} of atomic retaliation against attacking forces and residential districts unless hostilities cease`,
              tick,
              { allowDuringWar: true }
            );
            break;
          }

          // Step 2: Rare Tactical & Strategic Atomic Escalation (only after conventional arms & ultimatum fail)
          if (warAge < 210) continue;
          const ultimatumAged = warWithEnemy.nuclearUltimatumIssued && (tick - (warWithEnemy.nuclearUltimatumTick ?? tick)) >= 25;
          if (!ultimatumAged) continue;

          const tacticalDefenseStrike = Boolean(attackingBand) && (Boolean(warWithEnemy.totalWar) || myScore <= -10 || myCas >= 4 || myAge >= 8);
          const existentialCollapse = besieged && (myPop <= 8 || (myCas >= 8 && myPop <= 12));
          const catastrophicDefeat = warAge >= 280 && myScore <= -44 && myCas >= 9 && myPop <= 10;
          const bitterTotalWarBrinkmanship = Boolean(warWithEnemy.totalWar) && (
            (totalCas >= (enemyHasDeterrence ? 7 : 5) && (myScore <= -8 || prog.doctrine === "first_strike" || !enemyHasDeterrence)) ||
            (warAge >= 380 && prog.warheads >= 4 && (prog.doctrine === "first_strike" || !enemyHasDeterrence || myScore <= -10 || totalCas >= 1 || warAge >= 460))
          );
          const extremistLastResort = prog.doctrine === "first_strike" &&
            (Boolean(warWithEnemy.totalWar) || myAge >= 8) &&
            warAge >= 230 &&
            totalCas >= 5 &&
            (myScore <= -10 || !enemyHasDeterrence);

          if (tacticalDefenseStrike || existentialCollapse || catastrophicDefeat || bitterTotalWarBrinkmanship || extremistLastResort) {
            const targetPlan = this.selectNuclearStrikeTarget(s, enemy) || {
              x: enemy.center.x,
              y: enemy.center.y,
              targetType: "settlement_center",
              label: enemy.name
            };
            const targetDesc = targetPlan.targetType === "warband"
              ? `an approaching ${enemy.name} warband (${targetPlan.soldierCount} troops)`
              : targetPlan.targetType === "houses"
                ? `houses near ${enemy.name}`
                : enemy.name;

            const strikeWhy = tacticalDefenseStrike && targetPlan.targetType === "warband"
              ? `With ${enemy.name}'s warband marching on the city after warnings went unheeded, ${s.name} launched a tactical nuclear strike on ${targetDesc}, escalating the war.`
              : existentialCollapse
                ? `After its nuclear ultimatum went unheeded under capital siege (${myPop} survivors), ${s.name} struck ${targetDesc} with atomic fire, escalating the war.`
                : catastrophicDefeat
                  ? `With conventional armies shattered after ${warAge} ticks (War Score ${myScore}, ${myCas} dead), ${s.name} launched an atomic strike at ${targetDesc}.`
                  : `After ${totalCas} total casualties across ${warAge} ticks of brinkmanship, ${s.name} escalated the war by targeting ${targetDesc} with a strategic atomic strike.`;

            prog.warheads = Math.max(0, prog.warheads - 1);
            prog.totalStrikes = (prog.totalStrikes || 0) + 1;
            prog.lastStrikeTick = tick;
            this.lastGlobalNukeTick = tick;
            warWithEnemy.nukeStrikes = warWithEnemy.nukeStrikes || {};
            warWithEnemy.nukeStrikes[s.id] = myWarNukes + 1;
            warWithEnemy.totalWar = true;
            warWithEnemy.atomicEscalated = true;
            if (warWithEnemy.casusBelli && !warWithEnemy.casusBelli.includes("Total War")) {
              warWithEnemy.casusBelli = `${warWithEnemy.casusBelli} (Total War)`;
            }

            this.sim.detonateNuclearStrike({
              x: targetPlan.x,
              y: targetPlan.y,
              attackerSettlementId: s.id,
              targetSettlementId: enemy.id,
              targetType: targetPlan.targetType,
              targetLabel: targetPlan.label,
              reason: strikeWhy,
              isGodPower: false
            });
            launchedThisCycle = true;
            break; // Max 1 autonomous initiator per diplomacy cycle (MAD counter-strike may still respond immediately)
          }
        }
      }
    }

    const relSys = this.sim.religionSystem;
    const faiths = new Array(settlements.length);
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      faiths[i] = relSys?.getDominantFaith?.(s) || s.culture?.beliefId || null;
    }

    const ageSys = this.sim.civilizationAgeSystem;
    let infraMap = null;
    if (ageSys?.getNuclearInfrastructureStatus) {
      infraMap = this._evalInfraCache || (this._evalInfraCache = new Map());
      infraMap.clear();
      for (let i = 0; i < settlements.length; i++) {
        const s = settlements[i];
        infraMap.set(s.id, ageSys.getNuclearInfrastructureStatus(s.id));
      }
    }

    for (let i = 0; i < settlements.length; i++) {
      const s1 = settlements[i];
      const faith1 = faiths[i];
      for (let j = i + 1; j < settlements.length; j++) {
        const s2 = settlements[j];
        const rel = this.getRelation(s1.id, s2.id);
        if (!rel) continue;

        // Truce cooldown check
        if (rel.truceUntilTick > tick) {
          if (rel.status === DIPLOMATIC_STATUS.WAR) {
            rel.status = DIPLOMATIC_STATUS.PEACE;
          }
          continue;
        }

        // Natural decay or growth towards cultural baseline
        const belligerence1 = s1.culture?.values?.belligerence ?? 0.3;
        const belligerence2 = s2.culture?.values?.belligerence ?? 0.3;
        const cooperation = ((s1.culture?.values?.cooperation ?? 0.5) + (s2.culture?.values?.cooperation ?? 0.5)) / 2;

        if (cooperation >= 0.55) rel.score += 0.25;
        if (belligerence1 > 0.5 || belligerence2 > 0.5) rel.score -= 0.22;
        if ((rel.sanctionedUntil || 0) > tick) rel.score -= 0.25;

        // Proximity friction across close borders
        const dx = s1.center.x - s2.center.x;
        const dy = s1.center.y - s2.center.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 60 && rel.status !== DIPLOMATIC_STATUS.ALLIANCE) {
          const proximityPressure = Math.max(0.08, (60 - dist) * 0.006);
          rel.score -= proximityPressure;
        }

        // Grievance pressure: accumulated grudges pull the relation score down
        const g12 = this.grievances.get(s1.id)?.get(s2.id)?.weight ?? 0;
        const g21 = this.grievances.get(s2.id)?.get(s1.id)?.weight ?? 0;
        const grudge = Math.max(g12, g21);
        if (grudge > 0) rel.score -= grudge * 0.045;

        const faith2 = faiths[j];
        if (faith1 && faith2 && relSys?.getCreedCompatibility) {
          const compat = relSys.getCreedCompatibility(faith1, faith2);
          if (compat >= 0.4) rel.score += 0.14;
          else if (compat <= -0.45) rel.score -= 0.18;
        }

        rel.score = Math.max(0, Math.min(100, rel.score));

        // State transitions
        if (rel.status === DIPLOMATIC_STATUS.WAR) {
          this.checkWarWeariness(s1, s2, rel, tick);
        } else if (rel.status === DIPLOMATIC_STATUS.ALLIANCE) {
          // Opportunistic alliance betrayal if belligerence is very high and grudges fester
          if (rel.score < 55) {
            rel.status = DIPLOMATIC_STATUS.PEACE;
            this.removeTreatyBetween(s1.id, s2.id);
            this.recordDiplomaticEvent({
              tick,
              type: "alliance",
              outcome: "dissolved",
              title: `Alliance Dissolved: ${s1.name} & ${s2.name}`,
              what: `The defensive pact between ${s1.name} and ${s2.name} dissolved back into uneasy peace.`,
              why: `Diverging ambitions and border friction pulled standing down to ${Math.round(rel.score)}.`,
              drivers: [`Standing fell below 55 (${Math.round(rel.score)})`, `Grievance weight ${Math.round(grudge)}`],
              actors: [s1.id, s2.id],
              actorNames: [s1.name, s2.name]
            });
            this.emitDiplomacyEvent(s1, s2, "Alliance Dissolved", "Friendly ties have cooled back to standard peace.");
          } else if (grudge >= 18 && Math.max(belligerence1, belligerence2) >= 0.78 &&
                     ((s1.id * 31 + s2.id * 17 + Math.floor(tick / 25)) % 6) === 0) {
            const betrayer = belligerence1 >= belligerence2 ? s1 : s2;
            const victim = betrayer.id === s1.id ? s2 : s1;
            if (this.canDeclareViableOffensiveWar(betrayer.id, victim.id, tick).ok) {
              const bReason = `${betrayer.name} tore up its alliance with ${victim.name} in a sudden backstab over ${Math.round(grudge)} accumulated border grievances.`;
              this.recordDiplomaticEvent({
                tick,
                type: "betrayal",
                outcome: "war",
                title: `Alliance Betrayal: ${betrayer.name} Backstabs ${victim.name}`,
                what: `${betrayer.name} shattered its mutual brotherhood pact and launched a surprise attack on ${victim.name}.`,
                why: bReason,
                drivers: [`Broken Pact of Brotherhood`, `High Belligerence (${Math.round(Math.max(belligerence1, belligerence2) * 100)}%)`, `Festering Grudge (${Math.round(grudge)}/25)`],
                actors: [betrayer.id, victim.id],
                actorNames: [betrayer.name, victim.name],
                x: victim.center?.x ?? null,
                y: victim.center?.y ?? null
              });
              this.declareWar(betrayer.id, victim.id, "Diplomatic Rift — Broken Treaty Betrayal", tick, {
                why: bReason,
                drivers: ["Alliance Betrayal", `Grievance ${Math.round(grudge)}/25`]
              });
            }
          }
        } else if (rel.status === DIPLOMATIC_STATUS.PEACE) {
          // Proliferation Diplomacy: rivals constructing atomic reactors or missile silos draw scrutiny
          this.evaluateProliferationConcern(s1, s2, rel, tick);

          if (rel.score >= 82) {
            this.formAlliance(s1.id, s2.id, tick);
          } else if (rel.score < 38) {
            rel.status = DIPLOMATIC_STATUS.TENSION;
            this.recordDiplomaticEvent({
              tick,
              type: "tension",
              outcome: "escalated",
              title: `Border Tensions: ${s1.name} & ${s2.name}`,
              what: `Relations between ${s1.name} and ${s2.name} deteriorated into open geopolitical hostility.`,
              why: `Proximity friction (dist ${Math.round(dist)}) and grievances (${Math.round(grudge)}) drove score down to ${Math.round(rel.score)}.`,
              drivers: [`Relation Score ${Math.round(rel.score)}`, `Distance ${Math.round(dist)} tiles`, `Grudge ${Math.round(grudge)}/25`],
              actors: [s1.id, s2.id],
              actorNames: [s1.name, s2.name]
            });
            this.emitDiplomacyEvent(s1, s2, "Border Tensions", "Rivalry and border disputes spark rising friction.");
          } else {
            // Resource scarcity trade & non-aggression pacts between cooperative or complementary neighbors
            this.evaluateResourcePact(s1, s2, rel, tick);

            // Opportunistic backstab during peace if neighbor is fighting elsewhere
            const s1Distracted = (activeWarCount.get(s1.id) || 0) > 0;
            const s2Distracted = (activeWarCount.get(s2.id) || 0) > 0;
            const opAtt = (belligerence1 >= 0.72 && s2Distracted) ? s1 : ((belligerence2 >= 0.72 && s1Distracted) ? s2 : null);
            const opDef = opAtt ? (opAtt.id === s1.id ? s2 : s1) : null;
            if (opAtt && opDef && grudge >= 14 &&
                ((s1.id * 29 + s2.id * 19 + Math.floor(tick / 25)) % 4) === 0 &&
                this.canDeclareViableOffensiveWar(opAtt.id, opDef.id, tick).ok) {
              const whyText = `${opAtt.name} exploited ${opDef.name}'s distraction on another front to break the peace.`;
              this.recordDiplomaticEvent({
                tick,
                type: "betrayal",
                outcome: "war",
                title: `Opportunistic Strike: ${opAtt.name} vs ${opDef.name}`,
                what: `${opAtt.name} broke peace and struck ${opDef.name} while its armies were committed elsewhere.`,
                why: whyText,
                drivers: [`${opDef.name} distracted on another front`, `Belligerence ${Math.round((opAtt.culture?.values?.belligerence ?? 0.5) * 100)}%`, `Grievance ${Math.round(grudge)}/25`],
                actors: [opAtt.id, opDef.id],
                actorNames: [opAtt.name, opDef.name],
                x: opDef.center?.x ?? null,
                y: opDef.center?.y ?? null
              });
              this.declareWar(opAtt.id, opDef.id, "Diplomatic Rift — Opportunistic Backstab", tick, {
                why: whyText,
                drivers: [`Two-front opportunism`, `Grievance ${Math.round(grudge)}/25`]
              });
            }
          }
        } else if (rel.status === DIPLOMATIC_STATUS.TENSION) {
          this.evaluateProliferationConcern(s1, s2, rel, tick);
          if (rel.score >= 48) {
            rel.status = DIPLOMATIC_STATUS.PEACE;
          } else if (rel.score > 20 && rel.score <= 32 && !(rel.sanctionedUntil > tick) &&
                     ((s1.id * 13 + s2.id * 23 + Math.floor(tick / 25)) % 4) === 0) {
            // Sanctions before outright war when tension simmers
            const sanctioner = belligerence1 >= belligerence2 ? s1 : s2;
            const target = sanctioner.id === s1.id ? s2 : s1;
            this.imposeSanctions(sanctioner.id, target.id, `Border hostility & accumulated grievance (${Math.round(grudge)})`, tick);
          } else if (rel.score <= 20 && rel.score > 16 && (rel.ultimatumCooldownUntil || 0) <= tick &&
                     ((s1.id * 11 + s2.id * 7 + Math.floor(tick / 25)) % 4) === 0) {
            // Escalate via Ultimatum only if the issuer can back it up with a viable army
            const attFirst = belligerence1 >= belligerence2;
            const prefSender = attFirst ? s1 : s2;
            const prefReceiver = attFirst ? s2 : s1;
            const altBell = attFirst ? belligerence2 : belligerence1;
            let sender = null;
            let receiver = null;
            if (this.canDeclareViableOffensiveWar(prefSender.id, prefReceiver.id, tick).ok) {
              sender = prefSender;
              receiver = prefReceiver;
            } else if (altBell >= 0.35 && this.canDeclareViableOffensiveWar(prefReceiver.id, prefSender.id, tick).ok) {
              sender = prefReceiver;
              receiver = prefSender;
            }
            if (sender && receiver) {
              const sNukes = this.sim?.civilizationAgeSystem?.getNuclearProgram?.(sender.id)?.warheads || 0;
              const demand = sNukes > 0 ? "nuclear_stand_down" : "tribute";
              const ultReason = sNukes > 0
                ? `${sender.name} threatened atomic force over border disputes`
                : `${sender.name} demanded tribute under threat of invasion`;
              this.issueUltimatum(sender.id, receiver.id, demand, ultReason, tick);
            }
          } else if (rel.score <= 16 && rel.truceUntilTick <= tick) {
            let grievance = this.evaluateCasusBelli(s1, s2, { requireViable: true, tick });
            let alreadyViable = Boolean(grievance);
            if (!grievance) {
              const attFirst = belligerence1 >= belligerence2;
              const firstAtt = attFirst ? s1 : s2;
              const firstDef = attFirst ? s2 : s1;
              let chosenAtt = null;
              let chosenDef = null;
              if (this.canDeclareViableOffensiveWar(firstAtt.id, firstDef.id, tick).ok) {
                chosenAtt = firstAtt;
                chosenDef = firstDef;
                alreadyViable = true;
              } else {
                const secondBell = attFirst ? belligerence2 : belligerence1;
                if ((secondBell >= 0.35 || rel.score <= 15) &&
                    this.canDeclareViableOffensiveWar(firstDef.id, firstAtt.id, tick).ok) {
                  chosenAtt = firstDef;
                  chosenDef = firstAtt;
                  alreadyViable = true;
                }
              }
              if (chosenAtt && chosenDef) {
                grievance = {
                  attackerId: chosenAtt.id,
                  defenderId: chosenDef.id,
                  reason: "Diplomatic Rift — Border Escalation",
                  score: 25,
                  drivers: [`Relation score collapsed (${Math.round(rel.score)})`, `Border friction (${Math.round(grudge)}/25)`]
                };
              }
            }
            if (grievance && (alreadyViable || this.canDeclareViableOffensiveWar(grievance.attackerId, grievance.defenderId, tick).ok)) {
              this.declareWar(grievance.attackerId, grievance.defenderId, grievance.reason, tick, {
                drivers: grievance.drivers
              });
            }
          }
        }
      }
    }

    // Small-town defensive coalitions against shared wartime enemies or aggressive hegemons
    this.evaluateDefensiveCoalitions(settlements, activeWarCount, tick);

    // Humanitarian relief shipments from peaceful neighbors & allies after disasters
    this.evaluateDisasterRelief(settlements, tick);

    // Third-party peace mediation for grueling stalled wars
    this.evaluatePeaceMediation(settlements, activeWarCount, tick);
  }

  evaluateDisasterRelief(settlements, tick) {
    if (!settlements || settlements.length < 2) return 0;
    let reliefsSent = 0;

    for (const victim of settlements) {
      if (!victim || victim.ruined || !victim.stockpile) continue;
      if (victim.lastDisasterStruckTick == null || (tick - victim.lastDisasterStruckTick) > 140) continue;
      if ((victim.disasterAidCooldownUntil || 0) > tick) continue;

      const helpers = settlements
        .filter((h) => {
          if (!h || h.id === victim.id || h.ruined || !h.stockpile) return false;
          if (h.lastDisasterStruckTick != null && (tick - h.lastDisasterStruckTick) <= 140) return false;
          const rel = this.getRelation(h.id, victim.id);
          if (!rel) return false;
          if ((rel.sanctionedUntil || 0) > tick) return false;
          const friendly = rel.status === DIPLOMATIC_STATUS.ALLIANCE ||
            (rel.status === DIPLOMATIC_STATUS.PEACE && (rel.score ?? 50) >= 58);
          if (!friendly) return false;
          const canSendFood = (victim.stockpile.food || 0) < 16 && (h.stockpile.food || 0) >= 16;
          const canSendWood = (victim.stockpile.wood || 0) < 14 && (h.stockpile.wood || 0) >= 14;
          return canSendFood || canSendWood;
        })
        .sort((a, b) => {
          const ra = this.getRelation(a.id, victim.id);
          const rb = this.getRelation(b.id, victim.id);
          const pa = (ra?.status === DIPLOMATIC_STATUS.ALLIANCE ? 100 : 0) + (ra?.score ?? 50);
          const pb = (rb?.status === DIPLOMATIC_STATUS.ALLIANCE ? 100 : 0) + (rb?.score ?? 50);
          return (pb - pa) || (a.id - b.id);
        });

      if (helpers.length === 0) continue;
      const helper = helpers[0];
      const rel = this.getRelation(helper.id, victim.id);

      const aidFood = ((victim.stockpile.food || 0) < 16 && (helper.stockpile.food || 0) >= 16)
        ? Math.min(4, Math.floor(helper.stockpile.food) - 10)
        : 0;
      const aidWood = ((victim.stockpile.wood || 0) < 14 && (helper.stockpile.wood || 0) >= 14)
        ? Math.min(4, Math.floor(helper.stockpile.wood) - 8)
        : 0;

      if (aidFood <= 0 && aidWood <= 0) continue;

      if (aidFood > 0) {
        helper.stockpile.food -= aidFood;
        victim.stockpile.food = (victim.stockpile.food || 0) + aidFood;
      }
      if (aidWood > 0) {
        helper.stockpile.wood -= aidWood;
        victim.stockpile.wood = (victim.stockpile.wood || 0) + aidWood;
      }

      victim.disasterAidCooldownUntil = tick + 160;
      if (rel) {
        rel.score = Math.min(100, Math.round((rel.score ?? 50) + 4));
      }

      const dKind = victim.lastDisasterKind || "cataclysm";
      const parts = [];
      if (aidFood > 0) parts.push(`${aidFood} food`);
      if (aidWood > 0) parts.push(`${aidWood} wood`);
      const cargoSummary = parts.join(" & ");

      this.recordDiplomaticEvent({
        tick,
        type: "disaster_relief",
        outcome: "delivered",
        title: `Disaster Relief: ${helper.name} → ${victim.name}`,
        what: `${helper.name} rushed ${cargoSummary} relief supplies to disaster-stricken ${victim.name}.`,
        why: `Friendly neighbors rallied after a ${dKind} struck ${victim.name}.`,
        drivers: [`Disaster: ${dKind}`, `Relief Cargo: ${cargoSummary}`, `Standing ${Math.round(rel?.score ?? 60)}/100`],
        actors: [helper.id, victim.id],
        actorNames: [helper.name, victim.name],
        x: victim.center?.x ?? null,
        y: victim.center?.y ?? null,
      });

      this.sim?.chronicleSystem?.add?.(
        "diplomacy",
        `🚚 Disaster Relief: ${helper.name} dispatched ${cargoSummary} to ${victim.name} following the ${dKind}!`,
        { icon: "🚚", x: victim.center?.x ?? null, y: victim.center?.y ?? null }
      );

      this.sim?.eventBus?.emit?.("DISASTER_RELIEF", {
        helperId: helper.id,
        helperName: helper.name,
        victimId: victim.id,
        victimName: victim.name,
        disasterKind: dKind,
        food: aidFood,
        wood: aidWood,
        tick,
      });

      reliefsSent++;
    }

    return reliefsSent;
  }

  evaluateDefensiveCoalitions(settlements, activeWarCount, tick) {
    if (!settlements || settlements.length < 2) return;
    const popOf = (s) => (s.population || s.agentIds?.size || 0);

    // Identify aggressive or hegemonic powers capable of threatening smaller towns
    const hegemons = settlements.filter((t) => {
      if (!t || t.ruined) return false;
      const p = popOf(t);
      const bell = t.culture?.values?.belligerence ?? 0.3;
      const atWar = (activeWarCount.get(t.id) || 0) > 0;
      return p >= 13 && (bell >= 0.55 || atWar);
    });

    for (let i = 0; i < settlements.length; i++) {
      const s1 = settlements[i];
      if (!s1 || s1.ruined || !s1.center) continue;
      const p1 = popOf(s1);

      for (let j = i + 1; j < settlements.length; j++) {
        const s2 = settlements[j];
        if (!s2 || s2.ruined || !s2.center) continue;
        const p2 = popOf(s2);
        const rel = this.getRelation(s1.id, s2.id);
        if (!rel) continue;

        // Existing allies share emergency food/timber aid, resolve defeated threats & send military relief
        if (rel.status === DIPLOMATIC_STATUS.ALLIANCE) {
          if (rel.commonEnemyId != null) {
            const enemyId = rel.commonEnemyId;
            const enemy = this.sim?.settlementSystem?.settlements?.get(enemyId);
            const r1e = enemy && !enemy.ruined ? this.getRelation(s1.id, enemyId) : null;
            const r2e = enemy && !enemy.ruined ? this.getRelation(s2.id, enemyId) : null;
            const enemyNeutralized = !enemy || enemy.ruined;
            const mutualPeaceRestored = Boolean(
              enemy && !enemy.ruined &&
              r1e && r2e &&
              r1e.status !== DIPLOMATIC_STATUS.WAR &&
              r2e.status !== DIPLOMATIC_STATUS.WAR &&
              r1e.status !== DIPLOMATIC_STATUS.TENSION &&
              r2e.status !== DIPLOMATIC_STATUS.TENSION &&
              (r1e.score ?? 50) >= 55 &&
              (r2e.score ?? 50) >= 55
            );
            if (enemyNeutralized || mutualPeaceRestored) {
              const matchingTreaty = this.treaties.find(
                (t) =>
                  t.type === "DEFENSIVE_ALLIANCE" &&
                  t.settlements.includes(s1.id) &&
                  t.settlements.includes(s2.id) &&
                  t.commonEnemyId === enemyId
              );
              const enemyName = matchingTreaty?.commonEnemyName || enemy?.name || "Rival Power";
              rel.commonEnemyId = null;
              rel.coalitionReason = null;
              rel.score = Math.min(92, Math.round((rel.score || 75) + 2));
              if (matchingTreaty) {
                matchingTreaty.title = enemyNeutralized ? "Coalition Victors Pact" : "Enduring Alliance Pact";
                delete matchingTreaty.commonEnemyId;
                delete matchingTreaty.commonEnemyName;
                matchingTreaty.coalitionReason = `Outlasted shared threat from ${enemyName}`;
              }
              this.recordDiplomaticEvent({
                tick,
                type: "alliance",
                outcome: "coalition_resolved",
                title: `Coalition Triumph: ${s1.name} & ${s2.name}`,
                what: `${s1.name} and ${s2.name} preserved their enduring alliance after the threat from ${enemyName} ended.`,
                why: enemyNeutralized
                  ? `${enemyName} collapsed into ruin, fulfilling the mutual defense pact.`
                  : `Peaceful relations were restored with ${enemyName}, turning wartime solidarity into an enduring alliance.`,
                drivers: [`Threat Ended: ${enemyName}`, `Enduring Alliance (${Math.round(rel.score)}/100)`],
                actors: [s1.id, s2.id],
                actorNames: [s1.name, s2.name]
              });
              this.sim?.chronicleSystem?.add?.(
                "diplomacy",
                `🕊️ Coalition Triumph: The threat from ${enemyName} ended; ${s1.name} & ${s2.name} affirmed an Enduring Alliance!`,
                { icon: "🕊️", x: s1.center?.x ?? null, y: s1.center?.y ?? null }
              );
              this.sim?.eventBus?.emit?.("COALITION_RESOLVED", {
                s1Id: s1.id,
                s1Name: s1.name,
                s2Id: s2.id,
                s2Name: s2.name,
                enemyId,
                enemyName,
                enemyRuined: enemyNeutralized,
                tick
              });
            }
          }

          if ((rel.coalitionAidCooldownUntil || 0) <= tick && s1.stockpile && s2.stockpile) {
            const w1 = (activeWarCount.get(s1.id) || 0) > 0;
            const w2 = (activeWarCount.get(s2.id) || 0) > 0;
            const curSeason = this.sim?.clock?.getSeason?.() || "spring";
            const pairs = [[s1, s2, w1], [s2, s1, w2]];
            for (const [needy, helper, needyAtWar] of pairs) {
              const needFood = needyAtWar && (needy.stockpile.food || 0) < 12 && (helper.stockpile.food || 0) >= 28;
              const needWood = (needyAtWar || curSeason === "winter") && (needy.stockpile.wood || 0) < 8 && (helper.stockpile.wood || 0) >= 20;
              if (needFood || needWood) {
                const foodAid = needFood ? Math.min(10, Math.floor((helper.stockpile.food || 0) * 0.2)) : 0;
                const woodAid = needWood ? Math.min(6, Math.floor((helper.stockpile.wood || 0) * 0.2)) : 0;
                if (foodAid > 0 || woodAid > 0) {
                  if (foodAid > 0) {
                    helper.stockpile.food -= foodAid;
                    needy.stockpile.food = (needy.stockpile.food || 0) + foodAid;
                  }
                  if (woodAid > 0) {
                    helper.stockpile.wood -= woodAid;
                    needy.stockpile.wood = (needy.stockpile.wood || 0) + woodAid;
                  }
                  rel.coalitionAidCooldownUntil = tick + 160;
                  const aidParts = [];
                  if (foodAid > 0) aidParts.push(`${foodAid} food`);
                  if (woodAid > 0) aidParts.push(`${woodAid} wood`);
                  this.sim?.chronicleSystem?.add?.(
                    "diplomacy",
                    `🍞 Coalition Aid: ${helper.name} shipped ${aidParts.join(" & ")} to embattled ally ${needy.name}.`,
                    { icon: "🍞", x: needy.center?.x ?? null, y: needy.center?.y ?? null }
                  );
                  break;
                }
              }
            }
          }

          // Coalition military relief: if an ally is defending against a primary invader (or common enemy),
          // partner joins the defense war or dispatches a relief warband (never chain-react off another coalition war).
          if ((rel.coalitionCallCooldownUntil || 0) <= tick) {
            const reliefPairs = [[s1, s2], [s2, s1]];
            for (const [embattled, partner] of reliefPairs) {
              if (popOf(partner) < 4) continue;
              if ((activeWarCount.get(partner.id) || 0) >= 2) continue;
              const partnerWar = this.activeWars.find((w) => {
                if (!w.active) return false;
                if (w.attackerId !== embattled.id && w.defenderId !== embattled.id) return false;
                const cb = String(w.casusBelli || "");
                if (cb.includes("Defensive Coalition") || cb.includes("Defensive Pact")) return false;
                const enemyId = w.attackerId === embattled.id ? w.defenderId : w.attackerId;
                if (enemyId === partner.id) return false;
                let besieged = false;
                const wbs = this.sim?.warfareSystem?.warbands;
                if (wbs) {
                  for (const wb of wbs.values()) {
                    if (wb.active && wb.settlementId === enemyId && wb.targetSettlementId === embattled.id &&
                        (wb.state === "sieging" || wb.state === "breaching")) {
                      besieged = true;
                      break;
                    }
                  }
                }
                return w.defenderId === embattled.id || rel.commonEnemyId === enemyId || besieged;
              });
              if (!partnerWar) continue;

              const enemyId = partnerWar.attackerId === embattled.id ? partnerWar.defenderId : partnerWar.attackerId;
              const enemy = this.sim?.settlementSystem?.settlements?.get(enemyId);
              if (!enemy || enemy.ruined) continue;

              const pRel = this.getRelation(partner.id, enemyId);
              if (pRel && pRel.status !== DIPLOMATIC_STATUS.WAR) {
                if (pRel.status === DIPLOMATIC_STATUS.ALLIANCE && rel.commonEnemyId !== enemyId) continue;
                if (this.canDeclareWar(partner.id, enemyId, tick)) {
                  rel.coalitionCallCooldownUntil = tick + 420;
                  const declared = this.declareWar(
                    partner.id,
                    enemyId,
                    `Defensive Coalition — Relief for ${embattled.name}`,
                    tick,
                    {
                      why: `${partner.name} honored its Mutual Defense Coalition to relieve ${embattled.name} against ${enemy.name}.`,
                      drivers: [`Mutual Defense Coalition`, `Relieving ${embattled.name}`, `Target: ${enemy.name}`],
                      skipAllyCall: true
                    }
                  );
                  if (declared) {
                    this.sim?.chronicleSystem?.add?.(
                      "diplomacy",
                      `🛡️ Coalition Relief: ${partner.name} marched in arms to defend ally ${embattled.name} against ${enemy.name}!`,
                      { icon: "🛡️", x: embattled.center?.x ?? null, y: embattled.center?.y ?? null }
                    );
                    this.sim?.eventBus?.emit?.("COALITION_RELIEF", {
                      helperId: partner.id,
                      helperName: partner.name,
                      allyId: embattled.id,
                      allyName: embattled.name,
                      enemyId,
                      enemyName: enemy.name,
                      tick
                    });
                    break;
                  }
                }
              } else if (pRel && pRel.status === DIPLOMATIC_STATUS.WAR && this.sim?.warfareSystem) {
                let hasReliefBand = false;
                const wbs = this.sim.warfareSystem.warbands;
                if (wbs) {
                  for (const wb of wbs.values()) {
                    if (wb.active && wb.settlementId === partner.id && wb.targetSettlementId === enemyId) {
                      hasReliefBand = true;
                      break;
                    }
                  }
                }
                if (!hasReliefBand && popOf(partner) >= 5) {
                  rel.coalitionCallCooldownUntil = tick + 420;
                  this.sim.warfareSystem.mobilizeWarband?.(partner.id, enemyId, "assault");
                  break;
                }
              }
            }
          }
          continue;
        }

        if (rel.status === DIPLOMATIC_STATUS.WAR) continue;
        if ((rel.sanctionedUntil || 0) > tick) continue;

        const g12 = this.grievances.get(s1.id)?.get(s2.id)?.weight ?? 0;
        const g21 = this.grievances.get(s2.id)?.get(s1.id)?.weight ?? 0;
        const grudge = Math.max(g12, g21);
        if (grudge >= 14) continue;

        // 1. Check direct shared active wartime enemy (even between mid-sized realms)
        let commonThreat = null;
        let threatType = "hegemon";
        for (const candidate of settlements) {
          if (candidate.id === s1.id || candidate.id === s2.id || candidate.ruined) continue;
          const r1 = this.getRelation(s1.id, candidate.id);
          const r2 = this.getRelation(s2.id, candidate.id);
          if (r1?.status === DIPLOMATIC_STATUS.WAR && r2?.status === DIPLOMATIC_STATUS.WAR) {
            commonThreat = candidate;
            threatType = "shared_war";
            break;
          }
        }

        // 2. Small-town defensive solidarity against a shared threatening hegemon
        if (!commonThreat && p1 <= 14 && p2 <= 14) {
          for (const h of hegemons) {
            if (h.id === s1.id || h.id === s2.id || !h.center) continue;
            const hPop = popOf(h);
            if (hPop < 10) continue;
            if (p1 >= hPop * 0.78 || p2 >= hPop * 0.78) continue;
            const d1 = Math.hypot(s1.center.x - h.center.x, s1.center.y - h.center.y);
            const d2 = Math.hypot(s2.center.x - h.center.x, s2.center.y - h.center.y);
            if (d1 > 120 || d2 > 120) continue;
            const r1 = this.getRelation(s1.id, h.id);
            const r2 = this.getRelation(s2.id, h.id);
            const t1 = Boolean(r1 && (r1.status === DIPLOMATIC_STATUS.WAR || r1.status === DIPLOMATIC_STATUS.TENSION || r1.score < 54));
            const t2 = Boolean(r2 && (r2.status === DIPLOMATIC_STATUS.WAR || r2.status === DIPLOMATIC_STATUS.TENSION || r2.score < 54));
            if (t1 && t2) {
              commonThreat = h;
              threatType = "hegemon";
              break;
            }
          }
        }

        if (!commonThreat) continue;

        // Shared threat pulls both settlements out of tension and into defensive solidarity
        rel.score = Math.min(88, (rel.score || 50) + (threatType === "shared_war" ? 4.0 : 2.5));
        if (rel.status === DIPLOMATIC_STATUS.TENSION && rel.score >= 45) {
          rel.status = DIPLOMATIC_STATUS.PEACE;
        }

        if (rel.score >= 52 && (rel.coalitionCooldownUntil || 0) <= tick) {
          rel.coalitionCooldownUntil = tick + 400;
          this.formAlliance(s1.id, s2.id, tick, {
            coalitionReason: threatType === "shared_war"
              ? `Joint War Coalition against ${commonThreat.name}`
              : `Small-Town Mutual Defense Coalition against ${commonThreat.name}`,
            commonEnemyId: commonThreat.id,
            commonEnemyName: commonThreat.name,
            threatType,
          });
        }
      }
    }
  }

  evaluateProliferationConcern(s1, s2, rel, tick) {
    if (!this.sim?.civilizationAgeSystem?.getNuclearInfrastructureStatus) return false;
    if ((rel.prolifAlertCooldownUntil || 0) > tick) return false;
    if (rel.status === DIPLOMATIC_STATUS.WAR || rel.status === DIPLOMATIC_STATUS.ALLIANCE) return false;

    const infra1 = this._evalInfraCache?.get(s1.id) || this.sim.civilizationAgeSystem.getNuclearInfrastructureStatus(s1.id);
    const infra2 = this._evalInfraCache?.get(s2.id) || this.sim.civilizationAgeSystem.getNuclearInfrastructureStatus(s2.id);
    const atomic1 = Boolean(infra1?.hasNuclearPlant || infra1?.hasMissileSilo);
    const atomic2 = Boolean(infra2?.hasNuclearPlant || infra2?.hasMissileSilo);
    if (atomic1 === atomic2) return false; // Either neither has nuclear infra, or both already reached parity

    const builder = atomic1 ? s1 : s2;
    const observer = atomic1 ? s2 : s1;
    if (rel.score >= 58) return false;

    rel.prolifAlertCooldownUntil = tick + 220;
    this.addGrievance(observer.id, builder.id, "Nuclear Proliferation & Silo Buildup", 8);
    rel.score = Math.max(10, Math.round(rel.score - 4));

    if (rel.score < 46 && !((rel.sanctionedUntil || 0) > tick) &&
        ((builder.id + observer.id + Math.floor(tick / 25)) % 2) === 0) {
      return this.imposeSanctions(
        observer.id,
        builder.id,
        `Non-proliferation sanctions over ${builder.name}'s nuclear reactor & missile facilities`,
        tick
      );
    }

    if (rel.score < 32 && (rel.ultimatumCooldownUntil || 0) <= tick &&
        (observer.population || 0) >= (builder.population || 0)) {
      this.issueUltimatum(
        observer.id,
        builder.id,
        "nuclear_stand_down",
        `${observer.name} demanded atomic inspections & enrichment suspension at ${builder.name}`,
        tick
      );
      return true;
    }

    this.recordDiplomaticEvent({
      tick,
      type: "proliferation",
      outcome: "protest",
      title: `Atomic Proliferation Alarm: ${builder.name}`,
      what: `${observer.name} issued a formal diplomatic protest over ${builder.name}'s nuclear infrastructure buildup.`,
      why: `Active reactor/silo construction shifted the regional balance of power (Standing ${Math.round(rel.score)}/100).`,
      drivers: [
        infra1?.hasMissileSilo || infra2?.hasMissileSilo ? "Missile Silo Deployed" : "Nuclear Reactor Operational",
        `Relation Score ${Math.round(rel.score)}/100`
      ],
      actors: [observer.id, builder.id],
      actorNames: [observer.name, builder.name],
      x: builder.center?.x ?? null,
      y: builder.center?.y ?? null
    });
    return true;
  }

  evaluateResourcePact(s1, s2, rel, tick) {
    if (!rel || rel.status !== DIPLOMATIC_STATUS.PEACE) return false;
    if (rel.score < 48 || rel.score >= 82) return false;
    if ((rel.sanctionedUntil || 0) > tick) return false;
    if ((rel.pactCooldownUntil || 0) > tick) return false;

    const alreadyPact = this.treaties.some(
      t => t.type === "RESOURCE_PACT" && t.settlements.includes(s1.id) && t.settlements.includes(s2.id)
    );
    if (alreadyPact) return false;

    const pairs = [[s1, s2], [s2, s1]];
    for (const [supplier, recipient] of pairs) {
      if (!supplier.stockpile || !recipient.stockpile) continue;
      for (const resKey of ["ore", "food", "wood"]) {
        const supAmt = supplier.stockpile[resKey] || 0;
        const recAmt = recipient.stockpile[resKey] || 0;
        const lowThresh = resKey === "ore" ? 10 : resKey === "food" ? 16 : 14;
        const highThresh = resKey === "ore" ? 26 : resKey === "food" ? 36 : 32;
        if (recAmt < lowThresh && supAmt >= highThresh) {
          return this.forgeResourcePact(s1.id, s2.id, supplier, recipient, resKey, tick);
        }
      }
    }
    return false;
  }

  forgeResourcePact(id1, id2, supplier, recipient, resourceKey, tick) {
    const rel = this.getRelation(id1, id2);
    if (!rel) return null;
    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    const labelMap = { ore: "Ore", food: "Grain", wood: "Timber" };
    const resLabel = labelMap[resourceKey] || "Resource";

    const shipment = Math.min(12, Math.max(4, Math.floor((supplier.stockpile[resourceKey] || 0) * 0.18)));
    supplier.stockpile[resourceKey] = Math.max(0, (supplier.stockpile[resourceKey] || 0) - shipment);
    recipient.stockpile[resourceKey] = (recipient.stockpile[resourceKey] || 0) + shipment;

    rel.score = Math.min(90, Math.round(rel.score + 7));
    rel.truceUntilTick = Math.max(rel.truceUntilTick || 0, now + 120);
    rel.pactCooldownUntil = now + 260;

    const treaty = {
      id: this.nextTreatyId++,
      type: "RESOURCE_PACT",
      settlements: [id1, id2],
      startTick: now,
      duration: 360,
      title: `${resLabel} Trade & Non-Aggression Pact (${supplier.name} → ${recipient.name})`
    };
    this.treaties.push(treaty);

    this.recordDiplomaticEvent({
      tick: now,
      type: "treaty",
      outcome: "signed",
      title: `${resLabel} Trade Pact: ${supplier.name} ↔ ${recipient.name}`,
      what: `${supplier.name} dispatched ${shipment} ${resLabel.toLowerCase()} under a 360-tick Non-Aggression & Trade Pact with ${recipient.name}.`,
      why: `Complementary scarcity forged mutual stability instead of resource conflict.`,
      drivers: [`${shipment} ${resLabel} delivered`, `120-tick Non-Aggression guarantee`, `Affinity ${Math.round(rel.score)}/100`],
      actors: [supplier.id, recipient.id],
      actorNames: [supplier.name, recipient.name],
      x: recipient.center?.x ?? null,
      y: recipient.center?.y ?? null
    });
    this.emitDiplomacyEvent(supplier, recipient, `⚖️ ${resLabel} Pact Signed`, `${supplier.name} & ${recipient.name} sealed a Trade & Non-Aggression Pact!`);
    return treaty;
  }

  evaluatePeaceMediation(settlements, activeWarCount, tick) {
    if (!settlements || settlements.length < 3 || this.activeWars.length === 0) return;
    for (let i = 0; i < this.activeWars.length; i++) {
      const war = this.activeWars[i];
      if (!war || !war.active || war.mediatedAttempted) continue;
      if (war.nuclearUltimatumIssued && !war.atomicEscalated && (tick - (war.nuclearUltimatumTick ?? tick)) < 60) continue;
      const warAge = tick - (war.startTick ?? tick);
      if (war.totalWar && warAge < 280) continue;
      const totalCas = (war.casualties?.[war.attackerId] || 0) + (war.casualties?.[war.defenderId] || 0);
      const warScore = this.calculateWarScore(war);
      const isLopsided = Math.abs(warScore) >= 24;
      if (!isLopsided && (warAge < 260 || totalCas < 10)) continue;
      if (isLopsided && (warAge < 140 || totalCas < 4)) continue;

      const mediator = settlements.find(m => {
        if (m.id === war.attackerId || m.id === war.defenderId || m.ruined) return false;
        if ((activeWarCount.get(m.id) || 0) > 0) return false;
        if ((m.culture?.values?.cooperation ?? 0.5) < 0.62) return false;
        const rA = this.getRelation(m.id, war.attackerId);
        const rD = this.getRelation(m.id, war.defenderId);
        return Boolean(rA && rD && rA.score >= 52 && rD.score >= 52);
      });

      if (!mediator) continue;
      war.mediatedAttempted = true;
      this.recordDiplomaticEvent({
        tick,
        type: "mediation",
        outcome: "brokered",
        title: `Peace Mediation by ${mediator.name}`,
        what: `${mediator.name} intervened diplomatically to broker a ceasefire between ${war.attackerName} and ${war.defenderName}.`,
        why: `After ${warAge} ticks and ${totalCas} casualties, neutral mediator ${mediator.name} convened peace talks.`,
        drivers: [`Mediator: ${mediator.name}`, `War Duration: ${warAge} ticks`, `Toll: ${totalCas} fallen`],
        actors: [mediator.id, war.attackerId, war.defenderId],
        actorNames: [mediator.name, war.attackerName, war.defenderName],
        x: mediator.center?.x ?? null,
        y: mediator.center?.y ?? null
      });
      this.convenePeaceConference(war.attackerId, war.defenderId, null, `Brokered by ${mediator.name} Mediation`);
      break;
    }
  }

  /**
   * Dominant faith of a settlement: majority beliefId among its living agents.
   * Deterministic — iterates sim.agents Map in insertion order.
   */
  _getReligionStatsBySettlement() {
    const inTick = Boolean(this.sim?._inSimTick);
    const tick = this.sim?.clock?.tick ?? 0;
    const len = this.sim?.agents?.length ?? 0;
    if (inTick && this._relStatsTick === tick && this._relStatsLen === len && this._relStatsBySid) {
      return this._relStatsBySid;
    }
    const map = this._relStatsBySid || (this._relStatsBySid = new Map());
    map.clear();
    const agents = this.sim?.agents;
    if (agents) {
      for (const agent of agents.values()) {
        if (!agent.alive || agent.settlementId == null) continue;
        const b = agent.religion?.beliefId;
        if (!b) continue;
        let rec = map.get(agent.settlementId);
        if (!rec) {
          rec = { counts: new Map(), zealSum: new Map(), zealCount: new Map(), dominant: null, bestN: 0 };
          map.set(agent.settlementId, rec);
        }
        const nc = (rec.counts.get(b) || 0) + 1;
        rec.counts.set(b, nc);
        if (nc > rec.bestN) {
          rec.bestN = nc;
          rec.dominant = b;
        }
        rec.zealSum.set(b, (rec.zealSum.get(b) || 0) + (agent.religion.faith ?? 50));
        rec.zealCount.set(b, (rec.zealCount.get(b) || 0) + 1);
      }
    }
    this._relStatsTick = tick;
    this._relStatsLen = len;
    return map;
  }

  dominantFaith(settlement) {
    return this._getReligionStatsBySettlement().get(settlement.id)?.dominant || null;
  }

  /**
   * Casus belli engine: scores every plausible grievance in BOTH directions and
   * returns the best-justified war ({ attackerId, defenderId, reason, score }) or null.
   * Causes: resource hunger, diplomatic rift, religious difference, cultural militarism drift.
   * Purely deterministic (no RNG) so save/load resumes behave identically.
   */
  evaluateCasusBelli(s1, s2, options = {}) {
    const candidates = [];
    const pairs = [[s1, s2], [s2, s1]]; // [attacker, defender] orientations

    // Precompute dominant faiths once per pair evaluation
    const relStatsMap = this._getReligionStatsBySettlement();
    const faith1 = relStatsMap.get(s1.id)?.dominant || null;
    const faith2 = relStatsMap.get(s2.id)?.dominant || null;

    for (const [att, def] of pairs) {
      const attFood = att.stockpile?.food ?? 20;
      const defFood = def.stockpile?.food ?? 20;
      const attOre = att.stockpile?.ore ?? 10;
      const defOre = def.stockpile?.ore ?? 10;
      const attWood = att.stockpile?.wood ?? 15;
      const defWood = def.stockpile?.wood ?? 15;
      const belligerence = att.culture?.values?.belligerence ?? 0.3;

      // 1) Resource hunger — starving/impoverished attacker eyes richer neighbor's stockpiles
      const foodGap = defFood - attFood;
      if (attFood < 10 && defFood > 18) {
        candidates.push({ attackerId: att.id, defenderId: def.id,
          reason: "Resource Wars — Granary Hunger",
          drivers: [`${att.name} food low (${Math.round(attFood)}) vs ${def.name} (${Math.round(defFood)})`],
          score: 30 + Math.min(40, foodGap * 2) });
      }
      const oreGap = defOre - attOre;
      if (attOre < 6 && defOre > 12) {
        candidates.push({ attackerId: att.id, defenderId: def.id,
          reason: "Resource Wars — Ore Greed",
          drivers: [`${att.name} ore deficit (${Math.round(attOre)} vs ${Math.round(defOre)})`],
          score: 25 + Math.min(30, oreGap * 1.5) });
      }
      const woodGap = defWood - attWood;
      if (attWood < 6 && defWood > 15) {
        candidates.push({ attackerId: att.id, defenderId: def.id,
          reason: "Resource Wars — Timber Raids",
          drivers: [`Timber scarcity (${Math.round(attWood)} vs ${Math.round(defWood)})`],
          score: 22 + Math.min(25, woodGap) });
      }

      // 2) Diplomatic rift — deep mutual distrust / sanctions / proximity friction
      const rel = this.getRelation(s1.id, s2.id);
      if (rel && rel.score <= 25) {
        const grudgeEntry = this.grievances.get(att.id)?.get(def.id);
        candidates.push({ attackerId: att.id, defenderId: def.id,
          reason: (rel.sanctionedUntil || 0) > (this.sim?.clock?.tick ?? 0)
            ? "Diplomatic Rift — Sanctions & Border Skirmish"
            : "Diplomatic Rift — Border Skirmish",
          drivers: [
            `Diplomatic standing collapsed (${Math.round(rel.score)}/100)`,
            grudgeEntry ? `${grudgeEntry.reason} (${Math.round(grudgeEntry.weight)}/25)` : "Cumulative border friction"
          ],
          score: 20 + (25 - rel.score) * 1.5 });
      }

      // 3) Religious difference — zealous attacker vs incompatible heretic neighbor
      const attFaith = att.id === s1.id ? faith1 : faith2;
      const defFaith = att.id === s1.id ? faith2 : faith1;
      if (attFaith && defFaith && attFaith !== defFaith) {
        const compat = this.sim.religionSystem?.getCreedCompatibility?.(attFaith, defFaith) ?? 0;
        if (compat <= 0.15) {
          const attRelStats = relStatsMap.get(att.id);
          const zealSum = attRelStats?.zealSum?.get(attFaith) || 0;
          const zealN = attRelStats?.zealCount?.get(attFaith) || 0;
          const zeal = zealN > 0 ? zealSum / zealN : 0;
          if (zeal >= 55) {
            const clashBoost = compat < 0 ? Math.round(Math.abs(compat) * 18) : 0;
            const c1Name = this.sim.religionSystem?.getCreed?.(attFaith)?.name || attFaith;
            const c2Name = this.sim.religionSystem?.getCreed?.(defFaith)?.name || defFaith;
            candidates.push({ attackerId: att.id, defenderId: def.id,
              reason: "Holy War — Crusade Against Heretics",
              drivers: [`Competing creeds (${c1Name} vs ${c2Name})`, `Zeal ${Math.round(zeal)}%`],
              score: 28 + clashBoost + (zeal - 55) * 1.2 });
          }
        }
      }

      // 4) Cultural militarism drift — belligerent society picking fights
      if (belligerence > 0.40) {
        const attNukes = this.sim?.civilizationAgeSystem?.getNuclearProgram?.(att.id)?.warheads || 0;
        candidates.push({ attackerId: att.id, defenderId: def.id,
          reason: attNukes > 0
            ? "Militarist Aggression — Nuclear Brinkmanship"
            : "Militarist Aggression — Conquest",
          drivers: [
            `Warlike culture (${Math.round(belligerence * 100)}% belligerence)`,
            attNukes > 0 ? `Atomic arsenal (${attNukes} warheads)` : "Expansionist ambition"
          ],
          score: 18 + belligerence * 35 });
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (b.score - a.score) || (a.attackerId - b.attackerId) || (a.defenderId - b.defenderId));
    if (options.requireViable) {
      const tick = options.tick ?? null;
      for (const cand of candidates) {
        if (this.canDeclareViableOffensiveWar(cand.attackerId, cand.defenderId, tick).ok) {
          return cand;
        }
      }
      return null;
    }
    return candidates[0];
  }

  declareWar(attackerId, defenderId, casusBelli = "Militarist Aggression — Territorial Conquest", tick = 0, meta = {}) {
    const rel = this.getRelation(attackerId, defenderId);
    if (!rel || rel.status === DIPLOMATIC_STATUS.WAR) return;

    const sA = this.sim.settlementSystem.settlements.get(attackerId);
    const sD = this.sim.settlementSystem.settlements.get(defenderId);
    if (!sA || !sD || sA.ruined || sD.ruined) return;

    const now = tick || this.sim.clock.tick;
    const grievanceInfo = this.grievances.get(attackerId)?.get(defenderId);
    const drivers = Array.isArray(meta.drivers) && meta.drivers.length > 0
      ? meta.drivers.slice(0, 4)
      : [
          `Casus Belli: ${casusBelli}`,
          grievanceInfo ? `${grievanceInfo.reason} (${Math.round(grievanceInfo.weight)}/25)` : `Standing fell to ${Math.round(rel.score)}`,
          `Belligerence ${Math.round((sA.culture?.values?.belligerence ?? 0.4) * 100)}%`
        ];
    const whySummary = meta.why || drivers.join(" · ");

    rel.status = DIPLOMATIC_STATUS.WAR;
    rel.score = Math.min(rel.score, 5);
    sA.lastOffensiveWarTick = now;
    if (this.grievances.has(attackerId)) this.grievances.get(attackerId).delete(defenderId);

    for (const sObj of [sA, sD]) {
      if (!sObj.stats) {
        sObj.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: sObj.population || 0 };
      }
      sObj.stats.warsFought = (sObj.stats.warsFought || 0) + 1;
    }

    const isHolyWar = casusBelli.includes("Holy War");
    const ageEntryA = this.sim.civilizationAgeSystem?.getSettlementAge?.(attackerId);
    const ageEntryD = this.sim.civilizationAgeSystem?.getSettlementAge?.(defenderId);
    const eraA = ageEntryA?.ageId || 1;
    const eraD = ageEntryD?.ageId || 1;
    const maxEra = Math.max(eraA, eraD);
    const eraName = maxEra === eraA
      ? (ageEntryA?.age?.name || this.sim.civilizationAgeSystem?.getDominantAge?.()?.name || "Stone Age")
      : (ageEntryD?.age?.name || this.sim.civilizationAgeSystem?.getDominantAge?.()?.name || "Stone Age");
    const maxBell = Math.max(sA.culture?.values?.belligerence ?? 0.3, sD.culture?.values?.belligerence ?? 0.3);
    const warId = this.nextWarId++;
    const isTotalWar = Boolean(
      meta.totalWar ||
      (maxEra >= 7 && (
        maxEra >= 8 ||
        maxBell >= 0.55 ||
        casusBelli.includes("Conquest") ||
        casusBelli.includes("Nuclear") ||
        casusBelli.includes("Betrayal") ||
        casusBelli.includes("Total War") ||
        casusBelli.includes("Resource") ||
        (warId % 2 === 1)
      ))
    );
    const warTitle = this._generateWarTitle({
      attackerId,
      defenderId,
      attackerName: sA.name,
      defenderName: sD.name,
      casusBelli,
      eraId: maxEra,
      warId,
      totalWar: isTotalWar
    });

    const war = {
      id: warId,
      title: warTitle,
      attackerId,
      defenderId,
      attackerName: sA.name,
      defenderName: sD.name,
      startTick: now,
      startYear: Math.floor(now / 400) + 1,
      eraId: maxEra,
      eraName,
      casusBelli: isTotalWar && !casusBelli.includes("Total War") ? `${casusBelli} (Total War)` : casusBelli,
      whySummary: isTotalWar ? `${whySummary} · Escalated into devastating Total War` : whySummary,
      drivers: isTotalWar && !drivers.includes("Total War Doctrine") ? [...drivers.slice(0, 3), "Total War Doctrine"] : drivers,
      isHolyWar,
      totalWar: isTotalWar,
      nuclearStrikesCount: 0,
      peakWarScore: 0,
      weariness: { [attackerId]: 0, [defenderId]: 0 },
      battles: [],
      casualties: { [attackerId]: 0, [defenderId]: 0 },
      plundered: { food: 0, wood: 0, ore: 0 },
      plunderedBy: { [attackerId]: 0, [defenderId]: 0 },
      active: true
    };

    this.activeWars.push(war);

    this.removeTreatyBetween(attackerId, defenderId);
    if (!meta.skipAllyCall) {
      this.callAlliesToWar(war);
    }

    if (this.sim.warfareSystem) {
      this.sim.warfareSystem.onWarDeclared(war);
    }

    if (isHolyWar && this.sim.chronicleSystem?.addEntry) {
      this.sim.chronicleSystem.addEntry(
        "HOLY_WAR",
        `⚔️🔥 HOLY CRUSADE: ${sA.name} launched a sacred crusade against ${sD.name} (${casusBelli})!`
      );
    }

    this.recordDiplomaticEvent({
      tick: now,
      type: "war",
      outcome: "war_declared",
      title: `War Declared: ${sA.name} vs ${sD.name}`,
      what: `${sA.name} declared war on ${sD.name} (${casusBelli}).`,
      why: whySummary,
      drivers,
      actors: [attackerId, defenderId],
      actorNames: [sA.name, sD.name],
      x: sD.center?.x ?? null,
      y: sD.center?.y ?? null
    });

    this.emitDiplomacyEvent(sA, sD, `⚔️ War Declared!`, `${sA.name} has declared war on ${sD.name} (${casusBelli}) — ${whySummary}`);
    return war;
  }

  callAlliesToWar(war) {
    const settlements = this.sim?.settlementSystem?.settlements;
    // 1. Check defender allies and bring them into an official tracked war against the aggressor
    const defenderAllies = this.getAllies(war.defenderId);
    for (const allyId of defenderAllies) {
      if (allyId === war.attackerId) continue;
      if (!this.canDeclareWar(allyId, war.attackerId, war.startTick)) continue;
      const a = settlements?.get(allyId);
      const att = settlements?.get(war.attackerId);
      if (a && att && !a.ruined && !att.ruined) {
        this.declareWar(
          allyId,
          war.attackerId,
          `Defensive Pact — Defending ${war.defenderName}`,
          war.startTick,
          {
            why: `${a.name} honored its defensive alliance with ${war.defenderName} against ${att.name}.`,
            drivers: [`Mutual Defense Pact with ${war.defenderName}`, `Allied Intervention`],
            totalWar: Boolean(war.totalWar),
            skipAllyCall: true
          }
        );
      }
    }

    // 2. If a Vassal realm was attacked by an outsider, its Overlord steps in to defend it
    const sDef = settlements?.get(war.defenderId);
    const sAtt = settlements?.get(war.attackerId);
    const defOverlordId = sDef && !sDef.ruined ? (sDef.overlordId ?? sDef.tributeTo ?? null) : null;
    if (defOverlordId != null && defOverlordId !== war.attackerId && this.canDeclareWar(defOverlordId, war.attackerId, war.startTick)) {
      const overlord = settlements?.get(defOverlordId);
      if (overlord && !overlord.ruined && sAtt && !sAtt.ruined) {
        this.declareWar(
          overlord.id,
          war.attackerId,
          `Overlord Defense — Protecting Vassal ${sDef.name}`,
          war.startTick,
          {
            why: `${overlord.name} marched to defend its sworn vassal ${sDef.name} from ${sAtt.name}.`,
            drivers: [`Overlord Protection Pact`, `Vassal ${sDef.name} Under Attack`],
            totalWar: Boolean(war.totalWar),
            skipAllyCall: true
          }
        );
      }
    }

    // 3. Loyal Vassals answer their Overlord's war banner; disloyal vassals refuse & plot
    if (!settlements) return;
    const belligerentPairs = [
      [war.attackerId, war.defenderId],
      [war.defenderId, war.attackerId],
    ];
    for (const [lordId, enemyId] of belligerentPairs) {
      const lord = settlements.get(lordId);
      const enemy = settlements.get(enemyId);
      if (!lord || !enemy || lord.ruined || enemy.ruined) continue;
      const vassals = Array.from(settlements.values())
        .filter((v) => v && !v.ruined && v.id !== enemyId && v.id !== lordId && (v.overlordId === lordId || v.tributeTo === lordId))
        .sort((a, b) => a.id - b.id);
      for (const v of vassals) {
        const vPol = this.sim?.politicsSystem?.settlementPolitics?.get?.(v.id);
        const fealty = vPol?.vassalState?.fealty ?? 58;
        if (fealty >= 55 && this.canDeclareWar(v.id, enemyId, war.startTick)) {
          if (vPol?.vassalState) {
            vPol.vassalState.fealty = Math.min(100, (vPol.vassalState.fealty ?? 58) + 4);
          }
          this.declareWar(
            v.id,
            enemyId,
            `Vassal Levy — Fealty to ${lord.name}`,
            war.startTick,
            {
              why: `${v.name} mustered banners in fealty to Overlord ${lord.name} against ${enemy.name}.`,
              drivers: [`Vassal Oath (${Math.round(fealty)}% Fealty)`, `Overlord ${lord.name}`],
              totalWar: Boolean(war.totalWar),
              skipAllyCall: true
            }
          );
          this.sim?.eventBus?.emit("VASSAL_OATH_SWORN", {
            vassalId: v.id,
            vassalName: v.name,
            overlordId: lord.id,
            overlordName: lord.name,
            lordId: vPol?.vassalState?.lordId ?? v.governorId ?? null,
            lordName: vPol?.vassalState?.lordName ?? v.governorName ?? "Vassal Lord",
            vassalTitle: vPol?.vassalState?.vassalTitle ?? "Vassal Lord",
            fealty: Math.round(vPol?.vassalState?.fealty ?? fealty),
            kind: "war_levy",
            enemyName: enemy.name,
            x: v.center?.x ?? null,
            y: v.center?.y ?? null,
            tick: war.startTick ?? (this.sim?.clock?.tick ?? 0),
          });
        } else if (fealty < 40 && vPol?.vassalState) {
          vPol.vassalState.fealty = Math.max(0, (vPol.vassalState.fealty ?? 35) - 6);
          const lordProf = vPol.vassalState.lordId != null
            ? this.sim?.politicsSystem?.agentProfiles?.get?.(vPol.vassalState.lordId)
            : null;
          if (lordProf) lordProf.progress = Math.min(100, (lordProf.progress || 0) + 15);
          this.sim?.chronicleSystem?.addEntry?.(
            "politics",
            `🗝️ ${v.name} ignored Overlord ${lord.name}'s war summons against ${enemy.name} (Fealty ${Math.round(vPol.vassalState.fealty)}%).`,
            { settlementIds: [v.id, lord.id], x: v.center?.x ?? null, y: v.center?.y ?? null }
          );
        }
      }
    }
  }

  formAlliance(id1, id2, tick, options = {}) {
    const rel = this.getRelation(id1, id2);
    if (!rel || rel.status === DIPLOMATIC_STATUS.ALLIANCE) return;

    rel.status = DIPLOMATIC_STATUS.ALLIANCE;
    rel.score = Math.max(rel.score, options.coalitionReason ? 78 : 85);
    if (options.commonEnemyId != null) rel.commonEnemyId = options.commonEnemyId;
    if (options.coalitionReason) rel.coalitionReason = options.coalitionReason;

    const s1 = this.sim.settlementSystem.settlements.get(id1);
    const s2 = this.sim.settlementSystem.settlements.get(id2);
    if (!s1 || !s2) return;

    const nowTick = tick ?? (this.sim?.clock?.tick ?? 0);
    const pop1 = s1.population || s1.agentIds?.size || 0;
    const pop2 = s2.population || s2.agentIds?.size || 0;
    if (pop1 <= 5 && pop2 >= 12) {
      s1.refugeeCooldownUntil = Math.min(s1.refugeeCooldownUntil ?? nowTick, nowTick);
    }
    if (pop2 <= 5 && pop1 >= 12) {
      s2.refugeeCooldownUntil = Math.min(s2.refugeeCooldownUntil ?? nowTick, nowTick);
    }

    const isCoalition = Boolean(options.coalitionReason && options.commonEnemyName);
    const treatyTitle = isCoalition
      ? `Defense Coalition vs ${options.commonEnemyName}`
      : "Pact of Mutual Brotherhood";

    const treaty = {
      id: this.nextTreatyId++,
      type: "DEFENSIVE_ALLIANCE",
      settlements: [id1, id2],
      startTick: tick,
      duration: 600, // 600 ticks
      title: treatyTitle,
      ...(isCoalition
        ? {
            coalitionReason: options.coalitionReason,
            commonEnemyId: options.commonEnemyId,
            commonEnemyName: options.commonEnemyName,
          }
        : {}),
    };
    this.treaties.push(treaty);

    this.recordDiplomaticEvent({
      tick: tick ?? (this.sim?.clock?.tick ?? 0),
      type: "alliance",
      outcome: "signed",
      title: isCoalition
        ? `Defensive Coalition: ${s1.name} & ${s2.name}`
        : `Alliance Forged: ${s1.name} & ${s2.name}`,
      what: isCoalition
        ? `${s1.name} and ${s2.name} formed a mutual defense coalition against ${options.commonEnemyName}.`
        : `${s1.name} and ${s2.name} signed a Pact of Mutual Brotherhood.`,
      why: isCoalition
        ? `Shared threat from ${options.commonEnemyName} united both smaller realms in mutual defense.`
        : `High diplomatic trust (${Math.round(rel.score)}/100) and shared cooperation brought both realms together.`,
      drivers: isCoalition
        ? [
            `Common Enemy: ${options.commonEnemyName}`,
            options.threatType === "shared_war" ? "Co-belligerents in active war" : "Small-Town Mutual Defense",
            `Standing ${Math.round(rel.score)}/100`,
          ]
        : [`Trust Score ${Math.round(rel.score)}/100`, `600-tick mutual defense commitment`],
      actors: [id1, id2],
      actorNames: [s1.name, s2.name]
    });

    if (isCoalition) {
      this.sim?.chronicleSystem?.add?.(
        "diplomacy",
        `🛡️ Small-Town Coalition: ${s1.name} & ${s2.name} united in defense against ${options.commonEnemyName}!`,
        { icon: "🛡️", x: s1.center?.x ?? null, y: s1.center?.y ?? null }
      );
    }

    this.emitDiplomacyEvent(
      s1,
      s2,
      isCoalition ? "🛡️ Defensive Coalition!" : "🤝 Alliance Forged!",
      isCoalition
        ? `${s1.name} and ${s2.name} formed a Mutual Defense Coalition against ${options.commonEnemyName}!`
        : `${s1.name} and ${s2.name} signed a Grand Defensive Alliance!`
    );
  }

  /**
   * Calculates dynamic War Score (-100 to +100).
   * Positive favors attacker, negative favors defender.
   */
  calculateWarScore(war) {
    if (!war) return 0;
    let score = 0;
    const attCas = war.casualties?.[war.attackerId] || 0;
    const defCas = war.casualties?.[war.defenderId] || 0;
    score += (defCas - attCas) * 8; // casualties inflicted advantage

    // Plunder impact
    if (war.plunderedBy || war.plundered) {
      const attPlunder = war.plunderedBy?.[war.attackerId] ?? (typeof war.plundered?.[war.attackerId] === "number" ? war.plundered[war.attackerId] : 0);
      const defPlunder = war.plunderedBy?.[war.defenderId] ?? (typeof war.plundered?.[war.defenderId] === "number" ? war.plundered[war.defenderId] : 0);
      score += Math.min(30, (attPlunder - defPlunder) * 2);
    }

    // Weariness impact
    const attWear = war.weariness?.[war.attackerId] || 0;
    const defWear = war.weariness?.[war.defenderId] || 0;
    score += Math.min(30, (defWear - attWear) * 0.5);

    return Math.max(-100, Math.min(100, Math.round(score)));
  }

  /**
   * Convenes a formal Peace Conference to negotiate terms.
   */
  convenePeaceConference(id1, id2, victorId = null, reason = "War Weariness") {
    const war = this.activeWars.find(w => 
      (w.attackerId === id1 && w.defenderId === id2) || (w.attackerId === id2 && w.defenderId === id1)
    );
    const score = war ? this.calculateWarScore(war) : 0;

    let determinedVictorId = victorId;
    if (!determinedVictorId && war) {
      if (score >= 15) determinedVictorId = war.attackerId;
      else if (score <= -15) determinedVictorId = war.defenderId;
    }

    let terms = null;

    // Check if a Royal Marriage peace treaty can be arranged between ruling dynasties
    const dynA = this.sim.dynastySystem?.settlementDynastyMap?.get(id1);
    const dynB = this.sim.dynastySystem?.settlementDynastyMap?.get(id2);
    if (dynA && dynB && Math.abs(score) < 35 && (!war?.casusBelli || !war.casusBelli.includes("Conquest"))) {
      const marriage = this.sim.dynastySystem.arrangeRoyalMarriage(dynA, dynB);
      if (marriage) {
        terms = "Dynastic Royal Marriage Concordat";
      }
    }

    if (!terms) {
      const loserId = determinedVictorId === id1 ? id2 : id1;
      const loser = loserId ? this.sim.settlementSystem?.settlements?.get(loserId) : null;
      const loserPop = loser ? (loser.population || loser.agentIds?.size || 0) : 99;
      const decisiveEdge = Math.abs(score) >= 24 || loserPop <= 4;
      if (war?.isHolyWar && determinedVictorId && decisiveEdge) {
        terms = "Religious Conversion Concordat";
      } else if (determinedVictorId && decisiveEdge && (Math.abs(score) >= 58 || (war?.casusBelli?.includes("Conquest") && Math.abs(score) >= 30))) {
        terms = "Conquest & Annexation";
      } else if (determinedVictorId && decisiveEdge && (Math.abs(score) >= 32 || war?.casusBelli?.includes("Resource"))) {
        terms = "Tributary Vassalage";
      } else if (determinedVictorId && Math.abs(score) >= 18) {
        terms = "Forced Demilitarization";
      } else {
        terms = "White Peace Concordat";
      }
    }

    const conferenceReport = {
      settlement1Id: id1,
      settlement2Id: id2,
      victorId: determinedVictorId,
      warScore: score,
      reason,
      terms,
      tick: this.sim.clock.tick
    };

    if (this.sim.eventBus) {
      this.sim.eventBus.emit("PEACE_CONFERENCE_CONCLUDED", conferenceReport);
    }

    this.signPeace(id1, id2, determinedVictorId, this.sim.clock.tick, terms);
    return conferenceReport;
  }

  signPeace(id1, id2, victorId = null, tick = 0, terms = null, reasonOverride = null) {
    const rel = this.getRelation(id1, id2);
    if (!rel) return;

    const now = tick || this.sim.clock.tick;
    rel.status = DIPLOMATIC_STATUS.PEACE;
    rel.score = 54;
    rel.truceUntilTick = now + 280; // Substantive peacetime truce before renewed hostilities
    for (const [a, b] of [[id1, id2], [id2, id1]]) {
      const entry = this.grievances.get(a)?.get(b);
      if (entry) {
        entry.weight *= 0.35;
        if (entry.weight < 2) this.grievances.get(a).delete(b);
      }
    }

    const s1 = this.sim.settlementSystem.settlements.get(id1);
    const s2 = this.sim.settlementSystem.settlements.get(id2);
    if (!s1 || !s2) return;

    // Archive war
    const warIdx = this.activeWars.findIndex(w => 
      (w.attackerId === id1 && w.defenderId === id2) || (w.attackerId === id2 && w.defenderId === id1)
    );

    let war = null;
    if (warIdx !== -1) {
      war = this.activeWars.splice(warIdx, 1)[0];
      war.active = false;
      war.endTick = tick || this.sim.clock.tick;
      war.winnerId = victorId;

      // Determine plausible treaty terms dynamically based on real battlefield score when not specified
      if (!terms) {
        const warScore = this.calculateWarScore(war);
        const absScore = Math.abs(warScore);
        const loserId = victorId ? (victorId === id1 ? id2 : id1) : null;
        const loser = loserId ? this.sim.settlementSystem?.settlements?.get(loserId) : null;
        const loserPop = loser ? (loser.population || loser.agentIds?.size || 0) : 99;
        const decisive = absScore >= 24 || loserPop <= 4;
        if (war.isHolyWar && victorId && decisive) {
          terms = "Religious Conversion Concordat";
        } else if (victorId && decisive && (absScore >= 58 || (war.casusBelli.includes("Conquest") && absScore >= 30))) {
          terms = "Conquest & Annexation";
        } else if (victorId && decisive && (absScore >= 30 || war.casusBelli.includes("Resource"))) {
          terms = "Tributary Vassalage";
        } else if (victorId && absScore >= 18) {
          terms = "Forced Demilitarization";
        } else {
          terms = "White Peace Concordat";
        }
      }

      this._finalizeArchivedWar(war, tick || this.sim.clock.tick, victorId, terms);
      this._pushArchivedWar(war);
    } else if (!terms) {
      terms = "White Peace Concordat";
    }

    // Execute concrete treaty terms
    const victor = victorId ? this.sim.settlementSystem.settlements.get(victorId) : null;
    if (victor) {
      if (!victor.stats) {
        victor.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: victor.population || 0 };
      }
      victor.stats.battlesWon = (victor.stats.battlesWon || 0) + 1;
    }
    const defeatedId = victorId ? (victorId === id1 ? id2 : id1) : null;
    const defeated = defeatedId ? this.sim.settlementSystem.settlements.get(defeatedId) : null;

    if (terms === "Religious Conversion Concordat" && victor && defeated) {
      const victorFaith = this.dominantFaith(victor);
      if (victorFaith) {
        defeated.culture.beliefId = victorFaith;
        if (defeated.agentIds) {
          for (const aid of defeated.agentIds) {
            const a = this.sim._agentById(aid);
            if (a && a.alive) {
              if (!a.religion) this.sim.religionSystem?.initReligionEntity(a);
              if (a.religion) {
                a.religion.beliefId = victorFaith;
                a.religion.faith = 55;
              }
            }
          }
        }
        if (this.sim.chronicleSystem?.addEntry) {
          this.sim.chronicleSystem.addEntry(
            "FAITH_CONCORDAT",
            `📜 Peace of Faith: ${defeated.name} renounced their creed and converted to ${victorFaith}.`
          );
        }
      }
    } else if (terms === "Conquest & Annexation" && victor && defeated) {
      if (defeated.overlordId !== victor.id || defeated.status !== "annexed") {
        this.sim.warfareSystem?.annexSettlement?.(victor.id, defeated.id);
      }
    } else if (terms === "Tributary Vassalage" && victor && defeated && victor.id !== defeated.id && !victor.ruined && !defeated.ruined) {
      if (victor.tributeTo === defeated.id || victor.overlordId === defeated.id) {
        victor.tributeTo = null;
        victor.overlordId = null;
        victor.tributeUntil = 0;
      }
      defeated.tributeTo = victor.id;
      defeated.overlordId = victor.id;
      defeated.tributeRate = 0.15;
      defeated.tributeUntil = now + 500;
      this.sim?.politicsSystem?.syncSettlement?.(defeated.id);
      this.sim?.politicsSystem?.syncSettlement?.(victor.id);
      if (this.sim.chronicleSystem?.addEntry) {
        this.sim.chronicleSystem.addEntry(
          "TRIBUTARY_VASSALAGE",
          `👑 Tributary Pact: ${defeated.name} swore vassalage to ${victor.name} with 15% seasonal tribute.`
        );
      }
    } else if (terms === "Forced Demilitarization" && defeated) {
      defeated.demilitarizedUntil = (tick || this.sim.clock.tick) + 400;
      if (this.sim.chronicleSystem?.addEntry) {
        this.sim.chronicleSystem.addEntry(
          "DEMILITARIZATION",
          `🛡️ Disarmament Pact: ${defeated.name} was disarmed and forbidden from raising warbands for 400 days.`
        );
      }
    }

    // Process Prisoners of War (POWs)
    const captorId = victorId || id1;
    const captiveVictimId = victorId ? (victorId === id1 ? id2 : id1) : id2;
    const sCaptor = this.sim.settlementSystem.settlements.get(captorId);
    const sVictim = this.sim.settlementSystem.settlements.get(captiveVictimId);
    const belligerence = sCaptor?.culture?.values?.belligerence ?? 0.3;

    if (this.sim.agents) {
      for (const a of this.sim.agents) {
        if (!a.alive || !a.captive) continue;
        if (a.prisonerOf === id1 || a.prisonerOf === id2) {
          if (belligerence >= 0.85) {
            a.alive = false;
            this.sim.deathsThisSession++;
            this.addGrievance(a.settlementId, a.prisonerOf, "Execution of War Prisoners", 25);
            if (this.sim.eventBus) {
              this.sim.eventBus.emit("PRISONER_EXECUTED", { agentId: a.id, executorId: a.prisonerOf });
            }
            if (this.sim.chronicleSystem?.addEntry) {
              this.sim.chronicleSystem.addEntry("PRISONER_EXECUTED", `☠️ Prisoners of war were executed in ${sCaptor?.name}, deepening border feuds!`);
            }
          } else {
            a.captive = false;
            a.prisonerOf = null;
            a.health = 70;
            if (sVictim?.stockpile && sCaptor?.stockpile) {
              sVictim.stockpile.food = Math.max(0, (sVictim.stockpile.food || 0) - 10);
              sCaptor.stockpile.food = (sCaptor.stockpile.food || 0) + 10;
            }
            if (this.sim.eventBus) {
              this.sim.eventBus.emit("PRISONERS_RANSOMED", { agentId: a.id, captorId: captorId, homeId: a.settlementId });
            }
          }
        }
      }
    }

    // Demobilize warbands assigned to this concluded front (keeps other active fronts mobilized)
    if (this.sim.warfareSystem) {
      this.sim.warfareSystem.demobilizeSettlement(id1, id2);
      this.sim.warfareSystem.demobilizeSettlement(id2, id1);
    }

    // Clear refugee cooldown on war-battered small realms so friendly neighbors can aid recovery
    for (const sObj of [s1, s2]) {
      const pop = sObj.population || sObj.agentIds?.size || 0;
      if (!sObj.ruined && pop >= 1 && pop <= 5) {
        sObj.refugeeCooldownUntil = Math.min(sObj.refugeeCooldownUntil ?? now, now);
      }
    }

    const victorName = victor ? victor.name : null;
    const details = victorName ? `Victory secured by ${victorName} (${terms}). A binding treaty has been concluded.` : "Both realms laid down arms and signed a peace concordat.";
    const cas1 = war?.casualties?.[id1] || 0;
    const cas2 = war?.casualties?.[id2] || 0;
    const peaceWhy = reasonOverride || (victorName
      ? `${victorName} prevailed after inflicting heavy battlefield losses (${cas1 + cas2} total dead).`
      : `Mutual exhaustion ended fighting after ${war ? (now - (war.startTick || now)) : 0} ticks.`);

    this.recordDiplomaticEvent({
      tick: now,
      type: "peace",
      outcome: "signed",
      title: `Peace Signed: ${s1.name} & ${s2.name}`,
      what: victorName
        ? `${s1.name} and ${s2.name} signed ${terms} with ${victorName} victorious.`
        : `${s1.name} and ${s2.name} agreed to a ${terms}.`,
      why: peaceWhy,
      drivers: [
        `Terms: ${terms}`,
        `Casualties: ${s1.name} ${cas1} · ${s2.name} ${cas2}`,
        `280-tick truce active`
      ],
      actors: [id1, id2],
      actorNames: [s1.name, s2.name]
    });

    this.emitDiplomacyEvent(s1, s2, "🕊️ Peace Treaty Signed", details);
  }

  /**
   * Select smart nuclear ground zero:
   * 1. Enemy warbands actively trying to attack attackerSettlement (outside safe own-city margin).
   * 2. Dense clusters of residential houses near the enemy settlement.
   * 3. Fallback to enemy settlement center.
   */
  selectNuclearStrikeTarget(attackerSettlement, enemySettlement) {
    if (!enemySettlement || !enemySettlement.center) return null;
    const attCenter = attackerSettlement?.center || null;
    const wf = this.sim?.warfareSystem;

    // 1. Enemy warbands marching on, breaching, or besieging attackerSettlement
    if (wf?.warbands && attackerSettlement) {
      let bestBandTarget = null;
      let bestBandScore = -Infinity;
      for (const wb of wf.warbands.values()) {
        if (!wb || !wb.active || wb.settlementId !== enemySettlement.id) continue;
        if (wb.targetSettlementId !== attackerSettlement.id) continue;
        if (wb.embarked || wb.state === "retreating" || !wb.soldiers?.length) continue;

        let sx = 0;
        let sy = 0;
        let aliveCount = 0;
        for (const sid of wb.soldiers) {
          const a = this.sim._agentById?.(sid);
          if (a && a.alive) {
            sx += a.x;
            sy += a.y;
            aliveCount++;
          }
        }
        if (aliveCount === 0) continue;
        let tx = sx / aliveCount;
        let ty = sy / aliveCount;

        if (attCenter) {
          const distHome = Math.hypot(tx - attCenter.x, ty - attCenter.y);
          if (distHome > 52) continue;
          // Keep blast safely clear of own downtown while catching encroaching attackers
          if (distHome < 14.5) {
            const dx = tx - attCenter.x;
            const dy = ty - attCenter.y;
            const norm = Math.hypot(dx, dy);
            if (norm < 1 || distHome < 9.5) continue;
            const shiftedX = attCenter.x + (dx / norm) * 14.5;
            const shiftedY = attCenter.y + (dy / norm) * 14.5;
            if (Math.hypot(shiftedX - tx, shiftedY - ty) > 5.5) continue;
            tx = shiftedX;
            ty = shiftedY;
          }
        }

        const stateBonus = (wb.state === "breaching" || wb.state === "sieging") ? 28
          : (wb.state === "marching" ? 20 : 12);
        const proximityBonus = attCenter ? Math.max(0, 52 - Math.hypot(tx - attCenter.x, ty - attCenter.y)) : 10;
        const score = aliveCount * 10 + stateBonus + proximityBonus;
        if (score > bestBandScore || (score === bestBandScore && bestBandTarget && wb.id < bestBandTarget.warbandId)) {
          bestBandScore = score;
          bestBandTarget = {
            x: tx,
            y: ty,
            targetType: "warband",
            warbandId: wb.id,
            soldierCount: aliveCount,
            label: `${enemySettlement.name} attacking warband`,
          };
        }
      }
      if (bestBandTarget) return bestBandTarget;
    }

    // 2. Houses near the enemy settlement (clustered residential quarters)
    const enemyBuildings = Array.isArray(this.sim?.buildings)
      ? this.sim.buildings.filter(b => b && !b.isRuined && b.complete && b.settlementId === enemySettlement.id)
      : [];
    const enemyHouses = enemyBuildings.filter(b => b.buildingType === "house");
    const candidates = enemyHouses.length > 0
      ? enemyHouses
      : enemyBuildings.filter(b => !b.isHeritage);

    if (candidates.length > 0) {
      let bestHouse = null;
      let bestHouseScore = -Infinity;
      for (const h of candidates) {
        if (attCenter && Math.hypot(h.x - attCenter.x, h.y - attCenter.y) < 13) continue;
        let clusterWeight = 0;
        for (const other of enemyBuildings) {
          const d = Math.hypot(other.x - h.x, other.y - h.y);
          if (d <= 7.5) {
            clusterWeight += (other.buildingType === "house" ? 12 : 6);
          }
        }
        const distEnemyCenter = Math.hypot(h.x - enemySettlement.center.x, h.y - enemySettlement.center.y);
        const nearRingBonus = distEnemyCenter <= 18
          ? (22 - Math.abs(distEnemyCenter - 6) * 0.7)
          : Math.max(0, 12 - distEnemyCenter * 0.3);
        const housePriority = h.buildingType === "house" ? 15 : 0;
        const score = clusterWeight + nearRingBonus + housePriority;
        if (score > bestHouseScore || (score === bestHouseScore && bestHouse && h.id < bestHouse.id)) {
          bestHouseScore = score;
          bestHouse = h;
        }
      }
      if (bestHouse) {
        return {
          x: bestHouse.x,
          y: bestHouse.y,
          targetType: bestHouse.buildingType === "house" ? "houses" : "district",
          buildingId: bestHouse.id,
          buildingType: bestHouse.buildingType,
          label: bestHouse.buildingType === "house"
            ? `houses near ${enemySettlement.name}`
            : `${enemySettlement.name} urban district`,
        };
      }
    }

    return {
      x: enemySettlement.center.x,
      y: enemySettlement.center.y,
      targetType: "settlement_center",
      label: enemySettlement.name,
    };
  }

  /**
   * Detect clearly one-sided wars where the losing side's military is collapsed,
   * heavily outmatched, under hopeless siege, or suffering lopsided routs,
   * so it seeks peace & treaty terms instead of dragging out a long useless war.
   */
  evaluateOneSidedWarOutcome(war, s1, s2, tick) {
    if (!war || !war.active || !s1 || !s2) return null;
    const warAge = tick - (war.startTick ?? tick);
    const era1 = this.sim.civilizationAgeSystem?.getSettlementAge?.(s1.id)?.ageId || 1;
    const era2 = this.sim.civilizationAgeSystem?.getSettlementAge?.(s2.id)?.ageId || 1;
    const isDevastating = Boolean(war.totalWar) || Math.max(era1, era2) >= 8;

    const minAge = isDevastating ? 85 : 55;
    if (warAge < minAge) return null;

    const wf = this.sim.warfareSystem;
    const warScore = this.calculateWarScore(war);

    const inspectSide = (loser, winner) => {
      const loserScore = war.attackerId === loser.id ? warScore : -warScore;
      const loserCas = war.casualties?.[loser.id] || 0;
      const winnerCas = war.casualties?.[winner.id] || 0;
      const loserPop = loser.population || loser.agentIds?.size || 0;
      const winnerPop = winner.population || winner.agentIds?.size || 0;
      const loserStr = wf?.estimateSettlementMilitaryStrength?.(loser.id) || null;
      const winnerStr = wf?.estimateSettlementMilitaryStrength?.(winner.id) || null;

      const loserPower = loserStr ? Math.max(loserStr.offensePower, loserStr.defensePower) : (loserPop * 10);
      const winnerPower = winnerStr ? Math.max(winnerStr.offensePower, winnerStr.defensePower) : (winnerPop * 10);
      const powerRatio = winnerPower / Math.max(1, loserPower);

      const loserFighters = loserStr ? (loserStr.reservePoolCount + loserStr.activeSoldiers) : loserPop;
      const winnerFighters = winnerStr ? (winnerStr.reservePoolCount + winnerStr.activeSoldiers) : winnerPop;
      const loserBell = loser.culture?.values?.belligerence ?? 0.35;

      let underSiege = false;
      if (wf?.warbands) {
        for (const wb of wf.warbands.values()) {
          if (wb.active && wb.settlementId === winner.id && wb.targetSettlementId === loser.id &&
              (wb.state === "sieging" || wb.state === "breaching")) {
            underSiege = true;
            break;
          }
        }
      }

      const routMinCas = isDevastating ? 6 : 4;
      const routMinDeficit = isDevastating ? -34 : -24;
      const battlefieldRout = loserCas >= routMinCas &&
        loserCas >= Math.max(3, Math.ceil(winnerCas * 2.2)) &&
        loserScore <= routMinDeficit;

      const collapseAge = isDevastating ? 240 : 80;
      const armyCollapsed = (loserFighters <= 2 || (loserPop <= 4 && winnerPop >= 10)) &&
        winnerFighters >= 5 &&
        powerRatio >= 2.2 &&
        (loserScore <= -8 || underSiege || warAge >= collapseAge);

      const overwhelmAge = isDevastating ? 280 : 90;
      const overwhelmRatio = loserBell >= 0.78 ? 3.2 : (isDevastating ? 2.8 : 2.4);
      const overwhelmed = powerRatio >= overwhelmRatio &&
        loserScore <= (isDevastating ? -18 : -12) &&
        (loserCas >= 3 || underSiege || warAge >= overwhelmAge);

      const besiegedCollapse = underSiege &&
        loserScore <= -16 &&
        powerRatio >= 1.55 &&
        (loserPop <= 7 || (loserStr ? loserStr.activeDefenseSize === 0 : false));

      const stalledOffense = loser.id === war.attackerId &&
        warAge >= (isDevastating ? 240 : 95) &&
        loserStr && loserStr.projectedAssaultSize < 4 && loserStr.activeAssaultSize === 0 &&
        winnerFighters >= 5 && powerRatio >= 1.75 && loserScore <= 0;

      if (!(battlefieldRout || armyCollapsed || overwhelmed || besiegedCollapse || stalledOffense)) {
        return null;
      }

      const absScore = Math.abs(loserScore);
      let suggestedTerms = null;
      if (absScore < 18) {
        if (war.casusBelli?.includes("Resource") || powerRatio >= 2.6 || loserPop <= 5) {
          suggestedTerms = "Tributary Vassalage";
        } else {
          suggestedTerms = "Forced Demilitarization";
        }
      }

      const reason = battlefieldRout
        ? `${loser.name} sued for peace after suffering lopsided battlefield losses (${loserCas} vs ${winnerCas}, War Score ${warScore > 0 ? `+${warScore}` : warScore}).`
        : armyCollapsed
          ? `With its fighting strength shattered (${loserFighters} fighters left vs ${winnerFighters}), ${loser.name} sought peace terms with ${winner.name}.`
          : besiegedCollapse
            ? `Under siege with broken defenses against ${winner.name}, ${loser.name} capitulated to avoid total ruin.`
            : stalledOffense
              ? `Unable to field a viable offensive force after ${warAge} ticks, ${loser.name} abandoned the campaign and sought a treaty.`
              : `Overmatched ${powerRatio.toFixed(1)}x in military strength, ${loser.name} sought an early treaty with ${winner.name}.`;

      return {
        loser,
        winner,
        victorId: winner.id,
        suggestedTerms,
        reason,
        powerRatio,
        loserCas,
        winnerCas,
      };
    };

    const opt1 = inspectSide(s1, s2);
    const opt2 = inspectSide(s2, s1);
    if (!opt1 && !opt2) return null;
    if (opt1 && !opt2) return opt1;
    if (opt2 && !opt1) return opt2;
    return opt1.powerRatio >= opt2.powerRatio ? opt1 : opt2;
  }

  checkWarWeariness(s1, s2, rel, tick) {
    const war = this.activeWars.find(w =>
      (w.attackerId === s1.id && w.defenderId === s2.id) || (w.attackerId === s2.id && w.defenderId === s1.id)
    );
    if (!war) return;

    if (s1.ruined || (s1.population === 0 && (s1.abandonedTicks || 0) > 15)) {
      this.endWarsForAbandonedSettlement(s1.id, "Settlement abandoned", tick);
      return;
    }
    if (s2.ruined || (s2.population === 0 && (s2.abandonedTicks || 0) > 15)) {
      this.endWarsForAbandonedSettlement(s2.id, "Settlement abandoned", tick);
      return;
    }

    const warAge = tick - war.startTick;

    // One-sided war check: losing side proactively seeks peace & treaty terms
    const oneSided = this.evaluateOneSidedWarOutcome(war, s1, s2, tick);
    if (oneSided) {
      this.recordDiplomaticEvent({
        tick,
        type: "peace_overture",
        outcome: "sought_peace",
        title: `Peace Overture: ${oneSided.loser.name} Sues ${oneSided.winner.name}`,
        what: `${oneSided.loser.name} recognized a clearly one-sided war and sought an immediate treaty with ${oneSided.winner.name}.`,
        why: oneSided.reason,
        drivers: [
          `Military Balance ${oneSided.powerRatio.toFixed(1)}x favoring ${oneSided.winner.name}`,
          `Casualties: ${oneSided.loser.name} ${oneSided.loserCas} · ${oneSided.winner.name} ${oneSided.winnerCas}`,
          `Duration: ${warAge} ticks`
        ],
        actors: [oneSided.loser.id, oneSided.winner.id],
        actorNames: [oneSided.loser.name, oneSided.winner.name],
        x: oneSided.loser.center?.x ?? null,
        y: oneSided.loser.center?.y ?? null
      });
      this.signPeace(s1.id, s2.id, oneSided.victorId, tick, oneSided.suggestedTerms, oneSided.reason);
      return;
    }

    const s1Weariness = war.weariness?.[s1.id] || 0;
    const s2Weariness = war.weariness?.[s2.id] || 0;
    const totalCasualties = (war.casualties[s1.id] || 0) + (war.casualties[s2.id] || 0);
    const pop1 = s1.population || s1.agentIds?.size || 4;
    const pop2 = s2.population || s2.agentIds?.size || 4;
    const era1 = this.sim.civilizationAgeSystem?.getSettlementAge?.(s1.id)?.ageId || 1;
    const era2 = this.sim.civilizationAgeSystem?.getSettlementAge?.(s2.id)?.ageId || 1;
    const isDevastating = Boolean(war.totalWar) || Math.max(era1, era2) >= 8;
    const casualtyThreshold = isDevastating
      ? Math.max(16, Math.floor((pop1 + pop2) * 0.65))
      : Math.max(8, Math.floor((pop1 + pop2) * 0.36));
    const maxWarAge = isDevastating ? 960 : 650;
    const wearinessCap = isDevastating ? 125 : 100;

    const warScore = this.calculateWarScore(war);
    war.peakWarScore = Math.max(war.peakWarScore || 0, Math.abs(warScore));
    const s1Food = (s1.stockpile?.food || 0) + (s1.stockpile?.bread || 0);
    const s2Food = (s2.stockpile?.food || 0) + (s2.stockpile?.bread || 0);
    const s1Score = war.attackerId === s1.id ? warScore : -warScore;
    const s2Score = -s1Score;
    const s1Bankrupt = warAge >= (isDevastating ? 260 : 180) && s1Food <= 0 && s1Weariness >= 70 && s1Score <= -28;
    const s2Bankrupt = warAge >= (isDevastating ? 260 : 180) && s2Food <= 0 && s2Weariness >= 70 && s2Score <= -28;
    const decisiveVictory = warAge >= (isDevastating ? 260 : 180) && totalCasualties >= (isDevastating ? 12 : 8) && Math.abs(warScore) >= 65;

    // Weariness threshold, prolonged duration, economic exhaustion, decisive score, or scaled blood toll
    if (s1Weariness >= wearinessCap || s2Weariness >= wearinessCap || warAge > maxWarAge || totalCasualties >= casualtyThreshold || s1Bankrupt || s2Bankrupt || decisiveVictory) {
      let victorId = null;

      if (s1Bankrupt && !s2Bankrupt) {
        victorId = s2.id;
      } else if (s2Bankrupt && !s1Bankrupt) {
        victorId = s1.id;
      } else if (Math.abs(warScore) >= 18) {
        victorId = warScore >= 0 ? war.attackerId : war.defenderId;
      } else if (s1Weariness > s2Weariness + 15) {
        victorId = s2.id;
      } else if (s2Weariness > s1Weariness + 15) {
        victorId = s1.id;
      } else {
        const s1Losses = war.casualties[s1.id] || 0;
        const s2Losses = war.casualties[s2.id] || 0;
        if (s1Losses < s2Losses) victorId = s1.id;
        else if (s2Losses < s1Losses) victorId = s2.id;
      }

      const peaceReason = decisiveVictory
        ? `Decisive battlefield superiority (War Score ${warScore > 0 ? `+${warScore}` : warScore}) compelled capitulation.`
        : (s1Bankrupt || s2Bankrupt)
          ? `Granary exhaustion and mounting war fatigue forced a negotiated peace.`
          : (s1Weariness >= wearinessCap || s2Weariness >= wearinessCap)
            ? `War weariness broke domestic morale (${Math.round(Math.max(s1Weariness, s2Weariness))}%).`
            : totalCasualties >= casualtyThreshold
              ? `Severe casualties (${totalCasualties} fallen across both sides) forced a truce.`
              : `Stalemate after ${warAge} ticks of continuous warfare.`;

      this.signPeace(s1.id, s2.id, victorId, tick, null, peaceReason);
    }
  }

  getAllies(settlementId) {
    const allies = [];
    for (const rel of this.relations.values()) {
      if (rel.status === DIPLOMATIC_STATUS.ALLIANCE) {
        if (rel.settlementA === settlementId) allies.push(rel.settlementB);
        else if (rel.settlementB === settlementId) allies.push(rel.settlementA);
      }
    }
    return allies;
  }

  getEnemies(settlementId) {
    const settlements = this.sim?.settlementSystem?.settlements;
    const self = settlements?.get(settlementId);
    if (self?.ruined) return [];
    const enemies = [];
    for (const rel of this.relations.values()) {
      if (rel.status === DIPLOMATIC_STATUS.WAR) {
        const otherId = rel.settlementA === settlementId ? rel.settlementB
          : (rel.settlementB === settlementId ? rel.settlementA : null);
        if (otherId == null) continue;
        const other = settlements?.get(otherId);
        if (other && (other.ruined || ((other.abandonedTicks || 0) > 15 && (other.population || other.agentIds?.size || 0) === 0))) {
          continue;
        }
        enemies.push(otherId);
      }
    }
    return enemies;
  }

  removeTreatyBetween(id1, id2) {
    this.treaties = this.treaties.filter(t => 
      !(t.settlements.includes(id1) && t.settlements.includes(id2))
    );
  }

  updateTreaties(tick) {
    this.treaties = this.treaties.filter(t => {
      if (t.duration && (tick - t.startTick) >= t.duration) {
        return false;
      }
      return true;
    });
  }

  emitDiplomacyEvent(s1, s2, title, description) {
    if (this.sim && this.sim.eventBus) {
      this.sim.eventBus.emit("DIPLOMATIC_EVENT", {
        title,
        description,
        settlementA: s1.name,
        settlementB: s2.name,
        // Step E: ids let the chronicle attach front-line coords for
        // click-to-jump camera. Additive payload field — no sim-state impact.
        settlementA_id: s1.id,
        settlementB_id: s2.id,
        time: this.sim?.clock?.tick ?? 0
      });
    }
  }

  // Determinism: diplomacy state drives war declarations and treaty expiry
  // every 40 ticks. It was never persisted, so a resumed world re-initialized
  // relations from scratch (extra RNG draws) and diverged from an
  // uninterrupted run. All values are plain JSON-safe objects/arrays.
  serialize() {
    return {
      relations: Array.from(this.relations.entries()),
      treaties: this.treaties,
      activeWars: this.activeWars,
      warHistory: this.warHistory,
      diplomaticHistory: this.diplomaticHistory,
      nextDiplomaticEventId: this.nextDiplomaticEventId,
      nextWarId: this.nextWarId,
      nextTreatyId: this.nextTreatyId,
      lastDiplomacyTick: this.lastDiplomacyTick,
      lastGlobalNukeTick: this.lastGlobalNukeTick ?? -999,
      // Grievance ledger (Step D): Map<fromId, Map<targetId, {weight, reason}>>
      grievances: Array.from(this.grievances.entries()).map(
        ([k, m]) => [k, Array.from(m.entries())]
      ),
      // Step H: unresolved scenario feuds must survive save/load or a
      // resumed "warring kingdoms" game would silently lose its pending wars.
      seededFeuds: this.seededFeuds
    };
  }

  deserialize(data) {
    // Relations/wars/treaties are plain JSON-safe records (no classed values),
    // so a direct restore preserves field shapes exactly.
    if (data.relations) this.relations = new Map(data.relations);
    if (Array.isArray(data.treaties)) this.treaties = data.treaties;
    if (Array.isArray(data.activeWars)) {
      this.activeWars = data.activeWars.map((w) => {
        if (!w) return w;
        const startT = w.startTick ?? 0;
        return {
          ...w,
          startYear: w.startYear ?? (Math.floor(startT / 400) + 1),
          eraId: w.eraId ?? 1,
          eraName: w.eraName ?? "Stone Age",
          nuclearStrikesCount: w.nuclearStrikesCount ?? 0,
          peakWarScore: w.peakWarScore ?? 0,
          title: w.title || this._generateWarTitle({
            attackerId: w.attackerId,
            defenderId: w.defenderId,
            attackerName: w.attackerName,
            defenderName: w.defenderName,
            casusBelli: w.casusBelli,
            eraId: w.eraId ?? 1,
            warId: w.id ?? 1,
            totalWar: Boolean(w.totalWar)
          })
        };
      });
    }
    if (Array.isArray(data.warHistory)) {
      this.warHistory = data.warHistory.map((w) => {
        if (!w) return w;
        const startT = w.startTick ?? 0;
        const endT = w.endTick ?? startT;
        return {
          ...w,
          startYear: w.startYear ?? (Math.floor(startT / 400) + 1),
          endYear: w.endYear ?? (Math.floor(endT / 400) + 1),
          eraId: w.eraId ?? 1,
          eraName: w.eraName ?? "Stone Age",
          nuclearStrikesCount: w.nuclearStrikesCount ?? 0,
          peakWarScore: w.peakWarScore ?? 0,
          title: w.title || this._generateWarTitle({
            attackerId: w.attackerId,
            defenderId: w.defenderId,
            attackerName: w.attackerName,
            defenderName: w.defenderName,
            casusBelli: w.casusBelli,
            eraId: w.eraId ?? 1,
            warId: w.id ?? 1,
            totalWar: Boolean(w.totalWar)
          })
        };
      });
    }
    if (Array.isArray(data.diplomaticHistory)) this.diplomaticHistory = data.diplomaticHistory;
    if (Number.isFinite(data.nextDiplomaticEventId)) this.nextDiplomaticEventId = data.nextDiplomaticEventId;
    if (Number.isFinite(data.nextWarId)) this.nextWarId = data.nextWarId;
    if (Number.isFinite(data.nextTreatyId)) this.nextTreatyId = data.nextTreatyId;
    if (Number.isFinite(data.lastDiplomacyTick)) this.lastDiplomacyTick = data.lastDiplomacyTick;
    if (Number.isFinite(data.lastGlobalNukeTick)) this.lastGlobalNukeTick = data.lastGlobalNukeTick;
    if (Array.isArray(data.grievances)) {
      this.grievances = new Map(data.grievances.map(([k, entries]) => [k, new Map(entries)]));
    }
    if (Array.isArray(data.seededFeuds)) this.seededFeuds = data.seededFeuds;
  }

  static deserialize(data, sim) {
    const sys = new DiplomacySystem(sim);
    sys.deserialize(data);
    return sys;
  }
}
