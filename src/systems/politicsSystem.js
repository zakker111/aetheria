// Politics, Court Lords, Vassals, Personal Ambitions & Dynamic Regime System
// Deterministic simulation of Kings, Lords, Vassals, Republics, Democracies & Dictatorships.
import { GOVERNMENT_CATALOG, getRegimeKindForGovernment } from "./governanceSystem.js";

export const AMBITIONS_CATALOG = {
  seize_throne: {
    id: "seize_throne",
    label: "Usurp the Crown",
    icon: "👑",
    stance: "challenger",
    summary: "Plots to claim sovereign rule through palace intrigue or succession war.",
  },
  emergency_dictatorship: {
    id: "emergency_dictatorship",
    label: "Seize Dictatorial Rule",
    icon: "🦅",
    stance: "authoritarian",
    summary: "Bides time during war or unrest to suspend councils and rule by decree.",
  },
  forge_republic: {
    id: "forge_republic",
    label: "Found a Republic",
    icon: "🏛️",
    stance: "republican",
    summary: "Rallies senators and merchant guilds to replace autocracy with a republic.",
  },
  champion_democracy: {
    id: "champion_democracy",
    label: "Win Democratic Suffrage",
    icon: "🗳️",
    stance: "democratic",
    summary: "Organizes citizen assemblies for open ballots and term-limited governance.",
  },
  restore_monarchy: {
    id: "restore_monarchy",
    label: "Restore the Monarchy",
    icon: "⚜️",
    stance: "monarchist",
    summary: "Works with noble houses to crown a hereditary sovereign over the realm.",
  },
  vassal_independence: {
    id: "vassal_independence",
    label: "Win Sovereignty",
    icon: "🗝️",
    stance: "separatist",
    summary: "Mobilizes local banners to break vassalage and reclaim full independence.",
  },
  conquer_rivals: {
    id: "conquer_rivals",
    label: "Expand the Borders",
    icon: "⚔️",
    stance: "expansionist",
    summary: "Presses border claims, ultimatums, and campaigns to subjugate neighboring realms.",
  },
  steward_prosperity: {
    id: "steward_prosperity",
    label: "Steward Prosperity",
    icon: "⚖️",
    stance: "civic",
    summary: "Focuses on granary reserves, trade charters, and calming civic unrest.",
  },
  patron_wonders: {
    id: "patron_wonders",
    label: "Build Immortal Wonders",
    icon: "✨",
    stance: "visionary",
    summary: "Sponsors monuments and academies to win lasting renown across the ages.",
  },
  defend_realm: {
    id: "defend_realm",
    label: "Loyalist Shield",
    icon: "🛡️",
    stance: "loyalist",
    summary: "Stands watch against conspiracies, defending the sitting realm and overlord.",
  },
};

const PARTY_FACTIONS = {
  republic: ["Civic Senate", "Guild Oligarchs", "Patrician Concord", "Maritime League"],
  democracy: ["Civic Reformists", "People's Assembly", "Progressive Commons", "Sentinel Union"],
};

const COURT_OFFICES = [
  {
    key: "marshal",
    titles: {
      monarchy: "Lord Marshal",
      tribal: "War Chief",
      republic: "Strategos",
      democracy: "Defense Minister",
      dictatorship: "Junta General",
    },
  },
  {
    key: "chancellor",
    titles: {
      monarchy: "Grand Chancellor",
      tribal: "Lorekeeper",
      republic: "Consular Whip",
      democracy: "Parliamentary Speaker",
      dictatorship: "State Commissar",
    },
  },
  {
    key: "steward",
    titles: {
      monarchy: "High Steward",
      tribal: "Hearth Warden",
      republic: "Treasury Senator",
      democracy: "Finance Minister",
      dictatorship: "Quartermaster General",
    },
  },
  {
    key: "tribune",
    titles: {
      monarchy: "Margrave of the Realm",
      tribal: "Clan Tribune",
      republic: "Tribune of Commons",
      democracy: "Opposition Leader",
      dictatorship: "Internal Prefect",
    },
  },
];

function detHash(seed, a = 0, b = 0, c = 0) {
  let h = ((seed | 0) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ ((a | 0) + 0x85ebca6b), 0xc2b2ae35) >>> 0;
  h = Math.imul(h ^ ((b | 0) + 0x27d4eb2f), 0x165667b1) >>> 0;
  h = Math.imul(h ^ ((c | 0) + 0x9e3779b1), 0x27d4eb2f) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

export class PoliticsSystem {
  constructor(sim) {
    this.sim = sim;
    this.settlementPolitics = new Map();
    this.agentProfiles = new Map();
    this.lastUpdateTick = -60;
    this.lastIntrigueTick = -120;
    this._councilDirtySeq = 0;
  }

  _hashRatio(a, b = 0, c = 0) {
    const seed = Number(this.sim?.seed ?? 1) | 0;
    return detHash(seed, a, b, c) / 4294967296;
  }

  _regimeKindFor(settlementId) {
    const govData = this.sim?.governanceSystem?.getSettlementGovernance?.(settlementId, { includeCatalog: false });
    if (govData?.regimeKind) return govData.regimeKind;
    if (govData?.governmentId) return getRegimeKindForGovernment(govData.governmentId);
    return "tribal";
  }

  _sovereignTitleFor(settlement, regimeKind, hasVassals = false) {
    const pop = settlement?.population || settlement?.agentIds?.size || 1;
    const epochId = this.sim?.civilizationAgeSystem?.getSettlementAge?.(settlement?.id)?.ageId || 1;
    if (regimeKind === "dictatorship") {
      if (epochId >= 7) return "Generalissimo";
      if (epochId >= 4) return "Supreme Dictator";
      return "Tyrant-Commander";
    }
    if (regimeKind === "democracy") {
      if (epochId >= 9) return "President";
      if (epochId >= 7) return "Prime Minister";
      return "Arch-Magistrate";
    }
    if (regimeKind === "republic") {
      const govId = this.sim?.governanceSystem?.settlementPolicies?.get(settlement?.id)?.governmentId;
      if (govId === "merchant_commonwealth") return "Grand Doge";
      return "Consul";
    }
    if (regimeKind === "tribal") {
      return pop >= 15 ? "King" : pop >= 8 ? "High Chieftain" : "Lord Elder";
    }
    // Monarchy
    if (hasVassals) return "Overlord King";
    if (pop >= 15 || epochId >= 5) return "King";
    if (pop >= 8) return "High Chieftain";
    return "Lord";
  }

  _vassalTitleFor(settlement, regimeKind) {
    const epochId = this.sim?.civilizationAgeSystem?.getSettlementAge?.(settlement?.id)?.ageId || 1;
    if (regimeKind === "republic") return "Client Consul";
    if (regimeKind === "democracy") return "Provincial Governor";
    if (regimeKind === "dictatorship") return "Military Prefect";
    if (epochId >= 5) return settlement?.tributeTo ? "Vassal Duke" : "Royal Margrave";
    return "Vassal Chieftain";
  }

  _ensureSettlementState(settlementId) {
    if (!this.settlementPolitics.has(settlementId)) {
      const regimeKind = this._regimeKindFor(settlementId);
      const interval = regimeKind === "democracy" ? 360 : 480;
      const offset = detHash(this.sim?.seed ?? 1, settlementId, 17, 3) % 160;
      this.settlementPolitics.set(settlementId, {
        sovereignId: null,
        sovereignTitle: null,
        regimeKind,
        nextElectionTick: interval + offset,
        electionInterval: interval,
        termCount: 0,
        rulingParty: null,
        lastElection: null,
        regimeGrip: regimeKind === "dictatorship" ? 74 : 68,
        undergroundOpposition: 0,
        courtLords: [],
        vassalState: null,
        lastPlotTick: 0,
        councilUnity: 68,
        activeDecree: null,
        lastCouncilSession: null,
        lastCouncilTick: -120,
        councilHistory: [],
      });
    }
    return this.settlementPolitics.get(settlementId);
  }

  _rollAmbition(agent, roleKind, regimeKind, settlement) {
    const p = agent.personality || {};
    const brave = p.brave ?? 0.5;
    const industrious = p.industrious ?? 0.5;
    const curious = p.curious ?? 0.5;
    const social = p.social ?? 0.5;
    const martial = (agent.kills || 0) * 0.15 + (agent.skills?.combat || 1) * 0.08 + (agent.job === "soldier" ? 0.35 : 0);
    const epochId = this.sim?.civilizationAgeSystem?.getSettlementAge?.(settlement?.id)?.ageId || 1;
    const r = this._hashRatio(agent.id, settlement?.id || 0, 91);

    if (roleKind === "vassal") {
      if (brave + martial * 0.35 > 0.85 || r < 0.45) return "vassal_independence";
      if (industrious > 0.72) return "steward_prosperity";
      if (r < 0.72) return "seize_throne";
      return "defend_realm";
    }

    if (roleKind === "sovereign") {
      if (regimeKind === "dictatorship") {
        if (brave + martial * 0.4 > 0.88) return "conquer_rivals";
        if (industrious > 0.78) return "patron_wonders";
        return r < 0.55 ? "conquer_rivals" : "defend_realm";
      }
      if (regimeKind === "democracy" || regimeKind === "republic") {
        if (brave > 0.78 && martial > 0.45 && r < 0.34) return "emergency_dictatorship";
        if (curious > 0.68 || r < 0.38) return "patron_wonders";
        if (brave > 0.68 && r < 0.65) return "conquer_rivals";
        return "steward_prosperity";
      }
      // Monarchy / Tribal
      if (brave + martial * 0.3 > 0.78 && r < 0.55) return "conquer_rivals";
      if (curious > 0.7 && r < 0.78) return "patron_wonders";
      return r < 0.45 ? "conquer_rivals" : "steward_prosperity";
    }

    // Court Lords / Marshals / Tribunes
    if (roleKind === "marshal") {
      if (regimeKind !== "dictatorship" && (brave + martial * 0.4 > 0.82 || r < 0.36)) {
        return "emergency_dictatorship";
      }
      if (regimeKind === "monarchy" && r < 0.58) return "seize_throne";
      if (regimeKind === "dictatorship" && r < 0.38) return "champion_democracy";
      if (r < 0.76) return "conquer_rivals";
      return "defend_realm";
    }

    if (roleKind === "chancellor" || roleKind === "tribune") {
      if (regimeKind === "dictatorship") {
        return r < 0.52 ? "champion_democracy" : (r < 0.8 ? "forge_republic" : "restore_monarchy");
      }
      if (regimeKind === "monarchy" || regimeKind === "tribal") {
        if (curious + social > 1.28 || (epochId >= 4 && r < 0.46)) {
          return epochId >= 6 || r < 0.24 ? "champion_democracy" : "forge_republic";
        }
        if (r < 0.68) return "seize_throne";
        return "steward_prosperity";
      }
      // Republic / Democracy
      if (r < 0.28) return "restore_monarchy";
      if (regimeKind === "republic" && (curious > 0.62 || r < 0.54)) return "champion_democracy";
      if (brave > 0.76 && r < 0.68) return "emergency_dictatorship";
      return r < 0.85 ? "steward_prosperity" : "patron_wonders";
    }

    // High Steward / Guild Magnate
    if (regimeKind === "monarchy" && r < 0.44) return "forge_republic";
    if (regimeKind === "dictatorship" && r < 0.5) return "forge_republic";
    if (curious > 0.72 && r < 0.78) return "patron_wonders";
    return "steward_prosperity";
  }

  _ensureAgentProfile(agent, roleKind, regimeKind, settlement, officeKey = null, officeTitle = null) {
    if (!agent || agent.id == null) return null;
    let profile = this.agentProfiles.get(agent.id);
    const staleAmbition =
      !profile ||
      !AMBITIONS_CATALOG[profile.ambitionId] ||
      (roleKind !== "vassal" && profile.ambitionId === "vassal_independence") ||
      (roleKind === "sovereign" && profile.ambitionId === "seize_throne");
    const desiredAmbition = staleAmbition
      ? this._rollAmbition(agent, roleKind, regimeKind, settlement)
      : profile.ambitionId;

    if (!profile) {
      const baseLoyalty = roleKind === "sovereign"
        ? 100
        : Math.max(32, Math.min(88, Math.round(62 + ((agent.personality?.social ?? 0.5) - 0.5) * 26 - ((agent.personality?.brave ?? 0.5) - 0.5) * 18)));
      profile = {
        agentId: agent.id,
        settlementId: settlement?.id ?? agent.settlementId ?? null,
        roleKind,
        officeKey,
        officeTitle,
        ambitionId: desiredAmbition,
        loyalty: baseLoyalty,
        progress: Math.round(this._hashRatio(agent.id, 13, 7) * 20),
        tenureStartTick: this.sim?.clock?.tick ?? 0,
      };
      this.agentProfiles.set(agent.id, profile);
    } else {
      profile.settlementId = settlement?.id ?? agent.settlementId ?? profile.settlementId;
      profile.roleKind = roleKind;
      profile.ambitionId = desiredAmbition;
      if (officeKey !== undefined) profile.officeKey = officeKey;
      if (officeTitle !== undefined) profile.officeTitle = officeTitle;
    }

    const amb = AMBITIONS_CATALOG[profile.ambitionId] || AMBITIONS_CATALOG.steward_prosperity;
    agent.politicalRole = officeTitle || profile.officeTitle || null;
    agent.ambition = {
      id: amb.id,
      label: amb.label,
      icon: amb.icon,
      stance: amb.stance,
      summary: amb.summary,
      progress: Math.round(profile.progress || 0),
      loyalty: Math.round(profile.loyalty ?? 60),
    };
    return profile;
  }

  _pickLivingCitizens(settlement, excludeIds = new Set()) {
    const out = [];
    if (!settlement?.agentIds) return out;
    for (const aid of settlement.agentIds) {
      if (excludeIds.has(aid)) continue;
      const a = this.sim._agentById(aid);
      if (!a || !a.alive || a.captive || a.isExternalRaider || (a.age || 0) < 16) continue;
      out.push(a);
    }
    return out;
  }

  _syncSovereign(settlement, state) {
    const regimeKind = this._regimeKindFor(settlement.id);
    state.regimeKind = regimeKind;
    const hasVassals = this._getVassalsOf(settlement.id).length > 0;
    const dynId = this.sim?.dynastySystem?.settlementDynastyMap?.get(settlement.id);
    const dyn = dynId != null ? this.sim?.dynastySystem?.dynasties?.get(dynId) : null;

    let sovereign = state.sovereignId != null ? this.sim._agentById(state.sovereignId) : null;
    if (!sovereign || !sovereign.alive || sovereign.captive || sovereign.isExternalRaider || sovereign.settlementId !== settlement.id) {
      sovereign = null;
    }

    if (!sovereign && dyn?.monarchId != null) {
      const m = this.sim._agentById(dyn.monarchId);
      if (m && m.alive && !m.captive && !m.isExternalRaider && m.settlementId === settlement.id) sovereign = m;
    }

    if (!sovereign && settlement?.agentIds) {
      let best = null;
      let bestScore = -Infinity;
      for (const aid of settlement.agentIds) {
        const a = this.sim._agentById(aid);
        if (!a || !a.alive || a.captive || a.isExternalRaider || (a.age || 0) < 16) continue;
        const sa = (a.reputation || 0) + (a.kills || 0) * 8 + (a.buildingsBuilt || 0) * 5 + (a.age || 20) * 0.4;
        if (sa > bestScore || (sa === bestScore && best && a.id < best.id)) {
          bestScore = sa;
          best = a;
        }
      }
      sovereign = best;
    }

    const title = this._sovereignTitleFor(settlement, regimeKind, hasVassals);
    state.sovereignTitle = title;

    if (sovereign) {
      state.sovereignId = sovereign.id;
      settlement.leadership = sovereign.name;
      settlement.leadershipTitle = title;
      if (dyn) {
        dyn.monarchId = sovereign.id;
        dyn.monarchName = sovereign.name;
        dyn.monarchTitle = title;
      }
      if (regimeKind === "monarchy" || regimeKind === "tribal") {
        sovereign.isMonarch = true;
      } else {
        sovereign.isMonarch = false;
      }
      this._ensureAgentProfile(sovereign, "sovereign", regimeKind, settlement, "sovereign", title);
    } else {
      state.sovereignId = null;
      settlement.leadershipTitle = title;
    }
    return sovereign;
  }

  _assignCourtLords(settlement, state, sovereign) {
    const regimeKind = state.regimeKind || this._regimeKindFor(settlement.id);
    const govInfo = this.sim?.governanceSystem?.getSettlementGovernance?.(settlement.id, { includeCatalog: false });
    const exclude = new Set();
    if (sovereign?.id != null) exclude.add(sovereign.id);

    // Determine eligible headcount quickly (capped at 10 since maxSeats saturates at 10)
    let eligibleCount = 0;
    if (settlement?.agentIds) {
      for (const aid of settlement.agentIds) {
        if (exclude.has(aid)) continue;
        const a = this.sim._agentById(aid);
        if (a && a.alive && !a.captive && !a.isExternalRaider && (a.age || 0) >= 16) {
          eligibleCount++;
          if (eligibleCount >= 10) break;
        }
      }
    }
    const tick = this.sim?.clock?.tick ?? 0;

    // Bind each Council seat to its corresponding Social Law pillar
    const seatPillarMap = {
      chancellor: "civic",
      steward: "economic",
      marshal: "military",
    };

    const nextCourt = [];
    const usedIds = new Set(exclude);
    const maxSeats = eligibleCount >= 10 ? 4 : eligibleCount >= 5 ? 3 : Math.min(2, eligibleCount);

    for (let i = 0; i < maxSeats; i++) {
      const slot = COURT_OFFICES[i];
      const officeTitle = slot.titles[regimeKind] || slot.titles.monarchy;
      const existing = (state.courtLords || []).find((c) => c.officeKey === slot.key);
      let holder = existing?.agentId != null && !usedIds.has(existing.agentId)
        ? this.sim._agentById(existing.agentId)
        : null;
      if (!holder || !holder.alive || holder.settlementId !== settlement.id || holder.captive) {
        holder = null;
      }

      if (!holder && settlement?.agentIds) {
        let best = null;
        let bestScore = -Infinity;
        for (const aid of settlement.agentIds) {
          if (usedIds.has(aid)) continue;
          const ag = this.sim._agentById(aid);
          if (!ag || !ag.alive || ag.captive || ag.isExternalRaider || (ag.age || 0) < 16) continue;
          let sc;
          if (slot.key === "marshal") {
            sc = (ag.kills || 0) * 18 + (ag.skills?.combat || 1) * 12 + (ag.job === "soldier" ? 25 : 0) + (ag.personality?.brave ?? 0.5) * 15;
          } else if (slot.key === "chancellor") {
            sc = (ag.skills?.research || 1) * 10 + (ag.job === "scholar" || ag.job === "priest" ? 20 : 0) + (ag.personality?.curious ?? 0.5) * 16 + (ag.personality?.social ?? 0.5) * 12;
          } else if (slot.key === "steward") {
            sc = (ag.buildingsBuilt || 0) * 12 + (ag.skills?.crafting || 1) * 10 + (ag.personality?.industrious ?? 0.5) * 18;
          } else {
            sc = (ag.reputation || 0) + (ag.personality?.brave ?? 0.5) * 14 + (ag.age || 20) * 0.5;
          }
          if (sc > bestScore || (sc === bestScore && best && ag.id < best.id)) {
            bestScore = sc;
            best = ag;
          }
        }
        holder = best;
      }

      if (!holder) break;
      usedIds.add(holder.id);

      const pillar = seatPillarMap[slot.key] || "oversight";
      const lawDef = pillar !== "oversight" ? govInfo?.laws?.[pillar] : null;
      const policyOffice = lawDef?.officeTitle || (slot.key === "tribune" ? (govInfo?.tribuneTitle || officeTitle) : officeTitle);
      const lawId = lawDef?.id || null;
      const lawName = lawDef?.name || (slot.key === "tribune" ? (govInfo?.governmentName || "State Charter") : null);

      const profile = this._ensureAgentProfile(holder, slot.key, regimeKind, settlement, slot.key, officeTitle);
      holder.policyCommission = policyOffice;
      nextCourt.push({
        officeKey: slot.key,
        officeTitle,
        policyOffice,
        lawId,
        lawName,
        pillar,
        agentId: holder.id,
        agentName: holder.name,
        ambitionId: profile.ambitionId,
        ambitionLabel: AMBITIONS_CATALOG[profile.ambitionId]?.label || "Steward Prosperity",
        ambitionIcon: AMBITIONS_CATALOG[profile.ambitionId]?.icon || "⚖️",
        loyalty: Math.round(profile.loyalty),
        progress: Math.round(profile.progress),
        lastVote: existing?.agentId === holder.id ? (existing.lastVote || null) : null,
        sinceTick: existing?.agentId === holder.id ? (existing.sinceTick ?? tick) : tick,
      });
    }

    state.courtLords = nextCourt;
    if (nextCourt.length > 0) {
      let sumLoyalty = 0;
      for (let i = 0; i < nextCourt.length; i++) sumLoyalty += nextCourt[i].loyalty ?? 60;
      state.councilUnity = Math.max(10, Math.min(100, Math.round(sumLoyalty / nextCourt.length)));
    }
    return nextCourt;
  }

  _getVassalsOf(settlementId) {
    const out = [];
    const settlements = this.sim?.settlementSystem?.settlements;
    if (!settlements) return out;
    for (const s of settlements.values()) {
      if (!s || s.ruined || s.id === settlementId) continue;
      if (s.overlordId === settlementId || s.tributeTo === settlementId) {
        out.push(s);
      }
    }
    out.sort((a, b) => a.id - b.id);
    return out;
  }

  _updateVassalState(settlement, state, tick) {
    const overlordId = settlement.overlordId ?? settlement.tributeTo ?? null;
    const overlord = overlordId != null ? this.sim?.settlementSystem?.settlements?.get(overlordId) : null;
    if (!overlord || overlord.ruined) {
      if (settlement.overlordId || settlement.tributeTo) {
        settlement.overlordId = null;
        settlement.tributeTo = null;
        if (settlement.status === "annexed") settlement.status = "independent";
      }
      state.vassalState = null;
      return;
    }

    const regimeKind = state.regimeKind || this._regimeKindFor(settlement.id);
    const vassalTitle = this._vassalTitleFor(settlement, regimeKind);

    const overlordSovId = this.settlementPolitics.get(overlordId)?.sovereignId ?? null;
    const overlordDynId = this.sim?.dynastySystem?.settlementDynastyMap?.get(overlordId);
    const overlordMonarchId = overlordDynId != null ? this.sim?.dynastySystem?.dynasties?.get(overlordDynId)?.monarchId : null;

    let governor = settlement.governorId != null ? this.sim._agentById(settlement.governorId) : null;
    if (
      !governor ||
      !governor.alive ||
      governor.captive ||
      governor.isExternalRaider ||
      (governor.age ?? 20) < 16 ||
      governor.id === overlordSovId ||
      governor.id === overlordMonarchId
    ) {
      const sovereign = state.sovereignId != null ? this.sim._agentById(state.sovereignId) : null;
      const validSov =
        sovereign &&
        sovereign.alive &&
        !sovereign.captive &&
        !sovereign.isExternalRaider &&
        (sovereign.age ?? 20) >= 16 &&
        sovereign.id !== overlordSovId &&
        sovereign.id !== overlordMonarchId
          ? sovereign
          : null;
      governor =
        validSov ||
        this._pickLivingCitizens(settlement, new Set([overlordSovId, overlordMonarchId].filter((id) => id != null)))[0] ||
        null;
      if (governor) {
        settlement.governorId = governor.id;
        settlement.governorName = governor.name;
      } else {
        settlement.governorId = null;
        settlement.governorName = null;
      }
    }

    if (!state.vassalState || state.vassalState.overlordId !== overlordId) {
      const initFealty = settlement.status === "annexed" ? 56 : 64;
      state.vassalState = {
        overlordId,
        overlordName: overlord.name,
        lordId: governor?.id ?? null,
        lordName: governor?.name ?? "Governor",
        vassalTitle,
        fealty: initFealty,
        oathTick: tick,
        lastLeviedTick: tick,
      };
    } else {
      state.vassalState.overlordName = overlord.name;
      state.vassalState.vassalTitle = vassalTitle;
      if (governor) {
        state.vassalState.lordId = governor.id;
        state.vassalState.lordName = governor.name;
      }
    }

    let lordProfile = null;
    if (governor) {
      lordProfile = this._ensureAgentProfile(governor, "vassal", regimeKind, settlement, "vassal", vassalTitle);
      state.vassalState.ambitionId = lordProfile.ambitionId;
      state.vassalState.ambitionLabel = AMBITIONS_CATALOG[lordProfile.ambitionId]?.label || "Win Sovereignty";
    }

    // Fealty drift from overlord power, unrest, and vassal ambition
    const overlordGov = this.sim?.governanceSystem?.getSettlementGovernance?.(overlord.id, { includeCatalog: false });
    const overlordUnrest = overlordGov?.unrest || 0;
    const vassalPop = settlement.population || settlement.agentIds?.size || 1;
    const overlordPop = Math.max(1, overlord.population || overlord.agentIds?.size || 1);
    const overlordAtWar = (this.sim?.diplomacySystem?.activeWars || []).some(
      (w) => w.attackerId === overlord.id || w.defenderId === overlord.id
    );

    let fealtyDelta = 1;
    if (overlordUnrest >= 45) fealtyDelta -= 4;
    if (overlordAtWar) fealtyDelta -= 2;
    if (vassalPop >= overlordPop * 0.75) fealtyDelta -= 3;
    if (lordProfile?.ambitionId === "vassal_independence" || lordProfile?.ambitionId === "seize_throne") {
      fealtyDelta -= 3;
    } else if (lordProfile?.ambitionId === "defend_realm") {
      fealtyDelta += 3;
    }

    state.vassalState.fealty = Math.max(0, Math.min(100, (state.vassalState.fealty ?? 55) + fealtyDelta));

    if (lordProfile) {
      const plotDelta = state.vassalState.fealty < 40 ? 14 : state.vassalState.fealty < 60 ? 5 : -4;
      lordProfile.progress = Math.max(0, Math.min(100, (lordProfile.progress || 0) + plotDelta));
      lordProfile.loyalty = state.vassalState.fealty;
      if (governor?.ambition) {
        governor.ambition.progress = Math.round(lordProfile.progress);
        governor.ambition.loyalty = Math.round(lordProfile.loyalty);
      }
    }

    // Loyal vassal levy aid when Overlord is at war
    if (overlordAtWar && state.vassalState.fealty >= 72 && tick - (state.vassalState.lastLeviedTick || 0) >= 360) {
      state.vassalState.lastLeviedTick = tick;
      const foodGift = Math.min(18, Math.floor((settlement.stockpile?.food || 0) * 0.12));
      if (foodGift > 0 && overlord.stockpile) {
        settlement.stockpile.food = Math.max(0, (settlement.stockpile.food || 0) - foodGift);
        overlord.stockpile.food = (overlord.stockpile.food || 0) + foodGift;
      }
      this.sim?.eventBus?.emit("VASSAL_OATH_SWORN", {
        vassalId: settlement.id,
        vassalName: settlement.name,
        overlordId: overlord.id,
        overlordName: overlord.name,
        lordId: governor?.id ?? null,
        lordName: governor?.name || "Vassal Lord",
        vassalTitle,
        fealty: state.vassalState.fealty,
        foodGift,
        kind: "levy_aid",
        x: settlement.center?.x ?? null,
        y: settlement.center?.y ?? null,
        tick,
      });
    }

    // Disloyal Vassal Rebellion for Independence
    if (state.vassalState.fealty <= 28 && (lordProfile?.progress || 0) >= 85 && vassalPop >= 4) {
      this._triggerVassalRebellion(settlement, overlord, governor, state, tick);
    }
  }

  _triggerVassalRebellion(vassal, overlord, governor, state, tick) {
    const vassalTitle = state.vassalState?.vassalTitle || "Vassal Lord";
    const lordName = governor?.name || vassal.governorName || vassal.leadership || "Defiant Lord";
    vassal.overlordId = null;
    vassal.tributeTo = null;
    vassal.tributeUntil = 0;
    vassal.vassalOf = null;
    vassal.status = "independent";
    state.vassalState = null;

    const rel = this.sim?.diplomacySystem?.getRelation?.(vassal.id, overlord.id);
    if (rel) {
      rel.truceUntilTick = 0;
      rel.score = Math.min(rel.score ?? 50, -45);
    }
    this.sim?.diplomacySystem?.declareWar?.(
      vassal.id,
      overlord.id,
      `Vassal War of Independence led by ${vassalTitle} ${lordName}`,
      tick
    );

    if (governor) {
      governor.addLifeEvent?.("REBELLION", `Led ${vassal.name} in a War of Independence against ${overlord.name}`, tick, "🗝️", true);
      const prof = this.agentProfiles.get(governor.id);
      if (prof) prof.progress = 0;
    }

    this.sim?.eventBus?.emit("VASSAL_REBELLION", {
      vassalId: vassal.id,
      vassalName: vassal.name,
      overlordId: overlord.id,
      overlordName: overlord.name,
      lordId: governor?.id ?? null,
      lordName,
      vassalTitle,
      reason: `${vassalTitle} ${lordName} broke oaths of fealty to win sovereignty`,
      x: vassal.center?.x ?? null,
      y: vassal.center?.y ?? null,
      tick,
    });
  }

  _runElection(settlement, state, tick, { reason = "Scheduled Ballot" } = {}) {
    const regimeKind = state.regimeKind || this._regimeKindFor(settlement.id);
    if (regimeKind !== "republic" && regimeKind !== "democracy") return null;

    const sovereign = state.sovereignId != null ? this.sim._agentById(state.sovereignId) : null;
    const gov = this.sim?.governanceSystem?.getSettlementGovernance?.(settlement.id, { includeCatalog: false });
    const unrest = gov?.unrest || 0;
    const atWar = (this.sim?.diplomacySystem?.activeWars || []).some(
      (w) => w.attackerId === settlement.id || w.defenderId === settlement.id
    );
    const pop = settlement.population || settlement.agentIds?.size || 1;
    const foodPerCap = ((settlement.stockpile?.food || 0) + (settlement.stockpile?.bread || 0)) / Math.max(1, pop);

    // Gather up to 3 candidates: incumbent + court lords + notable citizens
    const candidatePool = [];
    const seen = new Set();
    const pushCand = (ag, roleHint) => {
      if (!ag || !ag.alive || seen.has(ag.id) || ag.captive || ag.isExternalRaider) return;
      seen.add(ag.id);
      candidatePool.push({ agent: ag, roleHint });
    };
    if (sovereign && sovereign.settlementId === settlement.id) pushCand(sovereign, "Incumbent");
    for (const c of state.courtLords || []) {
      const ag = this.sim._agentById(c.agentId);
      if (ag && ag.settlementId === settlement.id) pushCand(ag, c.officeTitle);
    }
    for (const ag of this._pickLivingCitizens(settlement, seen)) {
      if (candidatePool.length >= 4) break;
      pushCand(ag, "Civic Candidate");
    }
    if (candidatePool.length === 0) return null;

    const parties = PARTY_FACTIONS[regimeKind] || PARTY_FACTIONS.republic;
    const scored = candidatePool.map((c, idx) => {
      const ag = c.agent;
      const prof = this.agentProfiles.get(ag.id);
      const isIncumbent = sovereign && ag.id === sovereign.id;
      const party = parties[(ag.id + idx) % parties.length];
      let votes = 18 + (ag.reputation || 0) * 0.6 + (ag.buildingsBuilt || 0) * 4 + (ag.kills || 0) * 3;
      votes += (ag.personality?.social ?? 0.5) * 16 + (ag.personality?.curious ?? 0.5) * 10;
      if (isIncumbent) {
        votes += unrest >= 40 ? -18 : 10;
        votes += foodPerCap >= 1.5 ? 10 : -8;
        if (atWar) votes += (ag.kills || 0) > 0 ? 8 : -6;
      } else if (unrest >= 35) {
        votes += 14; // reform wave
      }
      votes += Math.round(this._hashRatio(ag.id, tick, 53) * 18);
      return {
        agent: ag,
        roleHint: c.roleHint,
        party,
        votes: Math.max(5, Math.round(votes)),
        ambitionId: prof?.ambitionId || null,
      };
    });

    scored.sort((a, b) => (b.votes - a.votes) || (a.agent.id - b.agent.id));
    const totalVotes = scored.reduce((acc, s) => acc + s.votes, 0) || 1;
    const winner = scored[0];
    const runnerUp = scored[1] || null;
    const voteShare = Math.round((winner.votes / totalVotes) * 100);
    const runnerUpShare = runnerUp ? Math.round((runnerUp.votes / totalVotes) * 100) : 0;
    const isUpset = Boolean(sovereign && winner.agent.id !== sovereign.id);

    state.termCount = (state.termCount || 0) + 1;
    state.sovereignId = winner.agent.id;
    state.rulingParty = winner.party;
    state.electionInterval = regimeKind === "democracy" ? 360 : 480;
    state.nextElectionTick = tick + state.electionInterval;

    const title = this._sovereignTitleFor(settlement, regimeKind, this._getVassalsOf(settlement.id).length > 0);
    state.sovereignTitle = title;
    settlement.leadership = winner.agent.name;
    settlement.leadershipTitle = title;
    winner.agent.isMonarch = false;

    const dynId = this.sim?.dynastySystem?.settlementDynastyMap?.get(settlement.id);
    const dyn = dynId != null ? this.sim?.dynastySystem?.dynasties?.get(dynId) : null;
    if (dyn) {
      dyn.monarchId = winner.agent.id;
      dyn.monarchName = winner.agent.name;
      dyn.monarchTitle = title;
      dyn.legitimacy = Math.max(45, Math.min(100, 62 + Math.round((voteShare - 40) * 0.4)));
    }

    this._ensureAgentProfile(winner.agent, "sovereign", regimeKind, settlement, "sovereign", title);
    winner.agent.addLifeEvent?.(
      "ELECTION",
      `Elected ${title} of ${settlement.name} (${winner.party}, ${voteShare}% vote)`,
      tick,
      "🗳️",
      true
    );

    if (runnerUp && runnerUp.agent) {
      runnerUp.agent.addLifeEvent?.(
        "ELECTION",
        `Placed second in ${settlement.name} election (${runnerUpShare}% vote)`,
        tick,
        "📜",
        false
      );
      const rProf = this.agentProfiles.get(runnerUp.agent.id);
      if (rProf && (rProf.ambitionId === "emergency_dictatorship" || rProf.ambitionId === "seize_throne")) {
        rProf.progress = Math.min(100, (rProf.progress || 0) + 28);
        rProf.loyalty = Math.max(10, (rProf.loyalty ?? 55) - 18);
      }
    }

    const summary = {
      termNumber: state.termCount,
      tick,
      regimeKind,
      winnerId: winner.agent.id,
      winnerName: winner.agent.name,
      winnerParty: winner.party,
      voteShare,
      runnerUpId: runnerUp?.agent.id ?? null,
      runnerUpName: runnerUp?.agent.name ?? null,
      runnerUpShare,
      isUpset,
      reason,
    };
    state.lastElection = summary;

    this.sim?.eventBus?.emit("ELECTION_HELD", {
      settlementId: settlement.id,
      settlementName: settlement.name,
      regimeKind,
      winnerId: winner.agent.id,
      winnerName: winner.agent.name,
      winnerTitle: title,
      winnerParty: winner.party,
      runnerUpId: runnerUp?.agent.id ?? null,
      runnerUpName: runnerUp?.agent.name ?? null,
      voteShare,
      runnerUpShare,
      termNumber: state.termCount,
      isUpset,
      firstElection: state.termCount === 1,
      reason,
      x: settlement.center?.x ?? null,
      y: settlement.center?.y ?? null,
      tick,
    });

    return summary;
  }

  _executeCoup(settlement, state, coupLordAgent, coupProfile, tick, reason = "Emergency Strongman Coup") {
    const prevRegime = state.regimeKind || this._regimeKindFor(settlement.id);
    const prevSov = state.sovereignId != null ? this.sim._agentById(state.sovereignId) : null;
    const prevSovName = prevSov?.name || settlement.leadership || "the Ruling Council";

    this.sim?.governanceSystem?.setSettlementGovernment?.(settlement.id, "autocratic_dictatorship", {
      byPlayer: false,
      organicRegime: true,
      lockTicks: 720,
      reason,
      tick,
    });

    state.regimeKind = "dictatorship";
    state.regimeGrip = 76;
    state.undergroundOpposition = 16;
    state.rulingParty = "Military Directorate";
    state.sovereignId = coupLordAgent.id;

    const title = this._sovereignTitleFor(settlement, "dictatorship", this._getVassalsOf(settlement.id).length > 0);
    state.sovereignTitle = title;
    settlement.leadership = coupLordAgent.name;
    settlement.leadershipTitle = title;
    coupLordAgent.isMonarch = false;
    coupLordAgent.isRebel = false;

    const dynId = this.sim?.dynastySystem?.settlementDynastyMap?.get(settlement.id);
    const dyn = dynId != null ? this.sim?.dynastySystem?.dynasties?.get(dynId) : null;
    if (dyn) {
      dyn.monarchId = coupLordAgent.id;
      dyn.monarchName = coupLordAgent.name;
      dyn.monarchTitle = title;
      dyn.legitimacy = 52;
      dyn.crisisTension = 0;
    }

    if (coupProfile) {
      coupProfile.progress = 0;
      coupProfile.loyalty = 100;
      coupProfile.ambitionId = "conquer_rivals";
    }
    this._ensureAgentProfile(coupLordAgent, "sovereign", "dictatorship", settlement, "sovereign", title);
    coupLordAgent.addLifeEvent?.("COUP", `Seized absolute power as ${title} in ${settlement.name}`, tick, "🦅", true);
    if (prevSov && prevSov.id !== coupLordAgent.id) {
      prevSov.isMonarch = false;
      prevSov.addLifeEvent?.("OVERTHROWN", `Ousted in a coup led by ${coupLordAgent.name}`, tick, "⚠️", true);
    }

    const policy = this.sim?.governanceSystem?._ensurePolicy?.(settlement.id);
    if (policy) policy.unrest = Math.max(12, Math.min(85, (policy.unrest || 30) - 10));

    this._assignCourtLords(settlement, state, coupLordAgent);

    this.sim?.diplomacySystem?.recordDiplomaticEvent?.({
      tick,
      type: "regime",
      outcome: "coup",
      title: `🦅 Coup in ${settlement.name}: ${title} ${coupLordAgent.name}`,
      what: `${coupLordAgent.name} ousted ${prevSovName} and established an Autocratic Dictatorship.`,
      why: reason,
      drivers: ["High war/crisis strain", `${coupLordAgent.name}'s ambition: Seize Dictatorial Rule`],
      actors: [settlement.id],
      actorNames: [settlement.name],
      x: settlement.center?.x ?? null,
      y: settlement.center?.y ?? null,
    });

    this.sim?.eventBus?.emit("REGIME_COUP", {
      settlementId: settlement.id,
      settlementName: settlement.name,
      coupLeaderId: coupLordAgent.id,
      coupLeaderName: coupLordAgent.name,
      deposedId: prevSov?.id ?? null,
      deposedName: prevSovName,
      prevRegimeKind: prevRegime,
      newRegimeKind: "dictatorship",
      newGovernmentName: GOVERNMENT_CATALOG.autocratic_dictatorship.name,
      title,
      reason,
      x: settlement.center?.x ?? null,
      y: settlement.center?.y ?? null,
      tick,
    });
  }

  _executeRevolution(settlement, state, leaderAgent, leaderProfile, targetKind, tick, reason) {
    const prevRegime = state.regimeKind || this._regimeKindFor(settlement.id);
    const prevSov = state.sovereignId != null ? this.sim._agentById(state.sovereignId) : null;
    const prevSovName = prevSov?.name || settlement.leadership || "the Old Regime";
    const epochId = this.sim?.civilizationAgeSystem?.getSettlementAge?.(settlement.id)?.ageId || 1;

    let targetGovId = "civic_republic";
    if (targetKind === "democracy") {
      targetGovId = epochId >= 9 ? "digital_federation" : epochId >= 8 ? "constitutional_federation" : epochId >= 7 ? "parliamentary_state" : "citizen_democracy";
    } else if (targetKind === "republic") {
      targetGovId = epochId >= 6 ? "merchant_commonwealth" : "civic_republic";
    } else if (targetKind === "monarchy") {
      targetGovId = epochId >= 5 ? "feudal_monarchy" : epochId >= 3 ? "priest_kingship" : "sacred_chiefdom";
    }

    const govCfg = GOVERNMENT_CATALOG[targetGovId] || GOVERNMENT_CATALOG.civic_republic;
    this.sim?.governanceSystem?.setSettlementGovernment?.(settlement.id, govCfg.id, {
      byPlayer: false,
      organicRegime: true,
      lockTicks: 700,
      reason,
      tick,
    });

    state.regimeKind = govCfg.regimeKind;
    state.sovereignId = leaderAgent.id;
    state.undergroundOpposition = 0;
    state.regimeGrip = 65;

    const title = this._sovereignTitleFor(settlement, govCfg.regimeKind, this._getVassalsOf(settlement.id).length > 0);
    state.sovereignTitle = title;
    settlement.leadership = leaderAgent.name;
    settlement.leadershipTitle = title;
    leaderAgent.isMonarch = govCfg.regimeKind === "monarchy";

    if (govCfg.regimeKind === "democracy" || govCfg.regimeKind === "republic") {
      state.electionInterval = govCfg.regimeKind === "democracy" ? 360 : 480;
      state.nextElectionTick = tick + 120;
      state.rulingParty = govCfg.regimeKind === "democracy" ? "Civic Reformists" : "Civic Senate";
    } else {
      state.rulingParty = "Royal Restoration";
    }

    const dynId = this.sim?.dynastySystem?.settlementDynastyMap?.get(settlement.id);
    const dyn = dynId != null ? this.sim?.dynastySystem?.dynasties?.get(dynId) : null;
    if (dyn) {
      dyn.monarchId = leaderAgent.id;
      dyn.monarchName = leaderAgent.name;
      dyn.monarchTitle = title;
      dyn.legitimacy = 70;
      dyn.crisisTension = 0;
    }

    if (leaderProfile) {
      leaderProfile.progress = 0;
      leaderProfile.loyalty = 100;
      leaderProfile.ambitionId = govCfg.regimeKind === "monarchy" ? "conquer_rivals" : "steward_prosperity";
    }
    this._ensureAgentProfile(leaderAgent, "sovereign", govCfg.regimeKind, settlement, "sovereign", title);
    leaderAgent.addLifeEvent?.(
      govCfg.regimeKind === "monarchy" ? "CORONATION" : "REVOLUTION",
      govCfg.regimeKind === "monarchy"
        ? `Restored the Monarchy in ${settlement.name} as ${title}`
        : `Led the ${govCfg.regimeLabel} revolution in ${settlement.name}`,
      tick,
      govCfg.icon,
      true
    );

    const policy = this.sim?.governanceSystem?._ensurePolicy?.(settlement.id);
    if (policy) policy.unrest = Math.max(0, (policy.unrest || 40) - 24);

    this._assignCourtLords(settlement, state, leaderAgent);

    this.sim?.diplomacySystem?.recordDiplomaticEvent?.({
      tick,
      type: "regime",
      outcome: targetKind,
      title: `${govCfg.icon} ${govCfg.name} Proclaimed in ${settlement.name}`,
      what: `${leaderAgent.name} replaced ${prevSovName}'s ${prevRegime} with a ${govCfg.name}.`,
      why: reason,
      drivers: [reason, `${leaderAgent.name} championed ${govCfg.regimeLabel}`],
      actors: [settlement.id],
      actorNames: [settlement.name],
      x: settlement.center?.x ?? null,
      y: settlement.center?.y ?? null,
    });

    this.sim?.eventBus?.emit("REVOLUTION_OCCURRED", {
      settlementId: settlement.id,
      settlementName: settlement.name,
      leaderId: leaderAgent.id,
      leaderName: leaderAgent.name,
      deposedId: prevSov?.id ?? null,
      deposedName: prevSovName,
      prevRegimeKind: prevRegime,
      newRegimeKind: govCfg.regimeKind,
      newGovernmentName: govCfg.name,
      title,
      kind: targetKind,
      reason,
      x: settlement.center?.x ?? null,
      y: settlement.center?.y ?? null,
      tick,
    });
  }

  _executeCourtIntrigue(settlement, state, actor, actorProfile, tick) {
    const regimeKind = state.regimeKind || this._regimeKindFor(settlement.id);
    const ambId = actorProfile?.ambitionId;
    if (!actor || !actor.alive || !ambId) return false;

    const sCenter = settlement.center || {};
    const emitIntrigue = (intrigueKind, title, detail, target = null, milestone = false) => {
      actorProfile.progress = 0;
      if (actor.ambition) actor.ambition.progress = 0;
      this.sim?.eventBus?.emit("COURT_INTRIGUE", {
        settlementId: settlement.id,
        settlementName: settlement.name,
        actorId: actor.id,
        actorName: actor.name,
        actorTitle: actor.politicalRole || "Lord",
        targetId: target?.id ?? null,
        targetName: target?.name ?? null,
        intrigueKind,
        title,
        detail,
        milestone,
        x: sCenter.x ?? null,
        y: sCenter.y ?? null,
        tick,
      });
      return true;
    };

    // 1. Expansionist Ambition: provoke rival or push hostility
    if (ambId === "conquer_rivals" && this.sim?.diplomacySystem && this.sim?.settlementSystem) {
      let rival = null;
      let bestDist = Infinity;
      for (const other of this.sim.settlementSystem.settlements.values()) {
        if (!other || other.ruined || other.id === settlement.id) continue;
        if (other.overlordId === settlement.id || settlement.overlordId === other.id) continue;
        const d = Math.hypot((other.center?.x || 0) - (sCenter.x || 0), (other.center?.y || 0) - (sCenter.y || 0));
        if (d < bestDist) {
          bestDist = d;
          rival = other;
        }
      }
      if (rival) {
        const rel = this.sim.diplomacySystem.getRelation?.(settlement.id, rival.id);
        if (rel && rel.status !== "war" && rel.status !== "alliance") {
          rel.score = Math.max(-90, (rel.score ?? 40) - 22);
          if (rel.score <= -25) rel.status = "tension";
          actor.addLifeEvent?.("INTRIGUE", `Pressed territorial ambitions against ${rival.name}`, tick, "⚔️", false);
          return emitIntrigue(
            "border_claim",
            `Border Ambitions Against ${rival.name}`,
            `${actor.politicalRole || "Lord"} ${actor.name} staked aggressive claims along ${rival.name}'s frontier.`,
            null,
            false
          );
        }
      }
    }

    // 2. Steward Prosperity: feed granary / calm unrest
    if (ambId === "steward_prosperity") {
      const policy = this.sim?.governanceSystem?._ensurePolicy?.(settlement.id);
      if (policy) policy.unrest = Math.max(0, (policy.unrest || 0) - 10);
      if (settlement.stockpile) settlement.stockpile.food = (settlement.stockpile.food || 0) + 12;
      actor.addLifeEvent?.("CIVIC", `Sponsored civic grain relief in ${settlement.name}`, tick, "⚖️", false);
      return emitIntrigue(
        "civic_relief",
        `Civic Relief Charter`,
        `${actor.politicalRole || "Steward"} ${actor.name} opened reserve granaries and lowered unrest in ${settlement.name}.`,
        null,
        false
      );
    }

    // 3. Wonder Patronage: boost wonder & cultural renown
    if (ambId === "patron_wonders") {
      this.sim?.civilizationAgeSystem?.advanceActiveWonder?.(settlement.id, 14);
      const cul = this.sim?.cultureSystem?.getSettlementCulture?.(settlement.id);
      if (cul) cul.culturalRenown = (cul.culturalRenown || 10) + 6;
      actor.addLifeEvent?.("WONDER", `Patronized grand architectural works in ${settlement.name}`, tick, "✨", false);
      return emitIntrigue(
        "wonder_patronage",
        `Monument Patronage`,
        `${actor.politicalRole || "Patron"} ${actor.name} endowed artisans to accelerate monumental construction.`,
        null,
        false
      );
    }

    // 4. Purge / Exile a disloyal court lord under Dictatorship or tense Monarchy
    if ((regimeKind === "dictatorship" || regimeKind === "monarchy") && actor.id === state.sovereignId) {
      const disloyal = (state.courtLords || []).find((c) => c.loyalty < 28 && c.agentId !== actor.id);
      if (disloyal) {
        const target = this.sim._agentById(disloyal.agentId);
        state.courtLords = (state.courtLords || []).filter((c) => c.agentId !== disloyal.agentId);
        if (target) {
          target.politicalRole = "Exiled Dissident";
          target.addLifeEvent?.("PURGED", `Purged from court by ${actor.politicalRole || "Ruler"} ${actor.name}`, tick, "🚨", true);
        }
        const prof = this.agentProfiles.get(disloyal.agentId);
        if (prof) {
          prof.officeKey = null;
          prof.officeTitle = null;
          prof.loyalty = 10;
        }
        this._assignCourtLords(settlement, state, actor);
        return emitIntrigue(
          "court_purge",
          `Court Purge in ${settlement.name}`,
          `${actor.politicalRole || "Ruler"} ${actor.name} stripped ${disloyal.officeTitle} ${disloyal.agentName} of office for suspected treason.`,
          target,
          true
        );
      }
    }

    return false;
  }

  _processPlotsAndRegimeShifts(settlement, state, sovereign, tick) {
    const regimeKind = state.regimeKind || this._regimeKindFor(settlement.id);
    const gov = this.sim?.governanceSystem?.getSettlementGovernance?.(settlement.id, { includeCatalog: false });
    const policy = this.sim?.governanceSystem?._ensurePolicy?.(settlement.id);
    const unrest = gov?.unrest || 0;
    const pop = settlement.population || settlement.agentIds?.size || 1;
    if (state.activeDecree && (state.activeDecree.expiresAtTick || 0) <= tick) {
      state.activeDecree = null;
      this._councilDirtySeq = (this._councilDirtySeq + 1) | 0;
    }
    const atWar = (this.sim?.diplomacySystem?.activeWars || []).some(
      (w) => w.attackerId === settlement.id || w.defenderId === settlement.id
    );
    const dynId = this.sim?.dynastySystem?.settlementDynastyMap?.get(settlement.id);
    const dyn = dynId != null ? this.sim?.dynastySystem?.dynasties?.get(dynId) : null;
    const legitimacy = dyn?.legitimacy ?? 75;

    // Dictatorship grip vs underground opposition
    if (regimeKind === "dictatorship") {
      const gripDelta = atWar ? -2 : unrest >= 45 ? -4 : 1;
      state.regimeGrip = Math.max(10, Math.min(100, (state.regimeGrip ?? 70) + gripDelta));
      const oppDelta = (unrest >= 30 ? 5 : 2) + (state.regimeGrip < 45 ? 5 : 0);
      state.undergroundOpposition = Math.max(0, Math.min(100, (state.undergroundOpposition || 0) + oppDelta));
    } else {
      state.undergroundOpposition = Math.max(0, (state.undergroundOpposition || 0) - 5);
    }

    // Scheduled elections for Republic & Democracy
    if ((regimeKind === "republic" || regimeKind === "democracy") && tick >= (state.nextElectionTick || 0) && pop >= 4) {
      this._runElection(settlement, state, tick);
    }

    // Progress ambitions & loyalties for Sovereign and Court Lords
    const actors = [];
    if (sovereign) actors.push({ agent: sovereign, isSovereign: true });
    for (const c of state.courtLords || []) {
      const ag = this.sim._agentById(c.agentId);
      if (ag && ag.alive) actors.push({ agent: ag, isSovereign: false, seat: c });
    }

    for (const item of actors) {
      const prof = this.agentProfiles.get(item.agent.id);
      if (!prof) continue;

      let delta = 7;
      if (prof.ambitionId === "emergency_dictatorship" && (atWar || unrest >= 30 || legitimacy < 55)) delta += 10;
      if ((prof.ambitionId === "champion_democracy" || prof.ambitionId === "forge_republic") && (regimeKind === "dictatorship" || unrest >= 28)) {
        delta += 9;
      }
      if (prof.ambitionId === "seize_throne" && legitimacy < 60) delta += 8;
      if (prof.ambitionId === "restore_monarchy" && regimeKind !== "monarchy" && unrest >= 25) delta += 7;
      prof.progress = Math.min(100, (prof.progress || 0) + delta);

      if (!item.isSovereign) {
        let loyalDelta = unrest >= 45 ? -4 : 1;
        if (prof.ambitionId === "defend_realm" || prof.ambitionId === "steward_prosperity") loyalDelta += 2;
        if (prof.ambitionId === "seize_throne" || prof.ambitionId === "emergency_dictatorship") loyalDelta -= 2;
        if (regimeKind === "dictatorship" && state.undergroundOpposition >= 50) loyalDelta -= 3;
        prof.loyalty = Math.max(5, Math.min(100, (prof.loyalty ?? 60) + loyalDelta));
        if (item.seat) {
          item.seat.loyalty = Math.round(prof.loyalty);
          item.seat.progress = Math.round(prof.progress);
        }
      }
      if (item.agent.ambition) {
        item.agent.ambition.progress = Math.round(prof.progress);
        item.agent.ambition.loyalty = Math.round(prof.loyalty);
      }
    }

    // Check major regime transitions (respect playerLock & minimum cooldown unless extreme)
    const canShiftRegime = pop >= 6 && !policy?.playerLocked && tick - (state.lastPlotTick || 0) >= 180;
    if (canShiftRegime) {
      // A. Dictatorship Coup check
      if (regimeKind !== "dictatorship") {
        const coupPlotter = (state.courtLords || []).find((c) => {
          const p = this.agentProfiles.get(c.agentId);
          return p && p.progress >= 95 && (p.ambitionId === "emergency_dictatorship" || (p.ambitionId === "seize_throne" && c.officeKey === "marshal"));
        });
        if (coupPlotter && (atWar || unrest >= 32 || legitimacy <= 52)) {
          const agent = this.sim._agentById(coupPlotter.agentId);
          const prof = this.agentProfiles.get(coupPlotter.agentId);
          if (agent && agent.alive) {
            state.lastPlotTick = tick;
            this._executeCoup(
              settlement,
              state,
              agent,
              prof,
              tick,
              atWar ? "Wartime Emergency Coup" : "Strongman Junta Seizure"
            );
            return;
          }
        }
      }

      // B. Revolution into Democracy or Republic
      if (regimeKind === "dictatorship" || regimeKind === "monarchy" || regimeKind === "tribal") {
        const reformer = (state.courtLords || []).find((c) => {
          const p = this.agentProfiles.get(c.agentId);
          return p && p.progress >= 95 && (p.ambitionId === "champion_democracy" || p.ambitionId === "forge_republic");
        });
        const crisisReady = regimeKind === "dictatorship"
          ? (state.undergroundOpposition >= 55 || unrest >= 38)
          : (unrest >= 38 || legitimacy <= 48 || pop >= 14);
        if (reformer && crisisReady) {
          const agent = this.sim._agentById(reformer.agentId);
          const prof = this.agentProfiles.get(reformer.agentId);
          if (agent && agent.alive) {
            state.lastPlotTick = tick;
            const kind = prof.ambitionId === "champion_democracy" ? "democracy" : "republic";
            this._executeRevolution(
              settlement,
              state,
              agent,
              prof,
              kind,
              tick,
              regimeKind === "dictatorship"
                ? `Anti-Autocratic Uprising led by ${agent.name}`
                : `Constitutional Charter Reform led by ${agent.name}`
            );
            return;
          }
        }
      }

      // C. Monarchist Restoration inside a troubled Republic / Democracy / Dictatorship
      if (regimeKind !== "monarchy" && regimeKind !== "tribal") {
        const royalist = (state.courtLords || []).find((c) => {
          const p = this.agentProfiles.get(c.agentId);
          return p && p.progress >= 95 && (p.ambitionId === "restore_monarchy" || p.ambitionId === "seize_throne");
        });
        if (royalist && (unrest >= 36 || state.undergroundOpposition >= 60)) {
          const agent = this.sim._agentById(royalist.agentId);
          const prof = this.agentProfiles.get(royalist.agentId);
          if (agent && agent.alive) {
            state.lastPlotTick = tick;
            this._executeRevolution(
              settlement,
              state,
              agent,
              prof,
              "monarchy",
              tick,
              `Royalist Restoration crowning ${agent.name}`
            );
            return;
          }
        }
      }
    }

    // D. Periodic Ruling Council Sessions & Policy Decrees
    if (pop >= 4 && (state.courtLords?.length || 0) >= 2 && tick - (state.lastCouncilTick ?? -120) >= 240) {
      this.conveneCouncil(settlement.id, "Regular Council Session");
    }

    // E. Smaller ongoing Court Intrigue / Ambition Deeds
    if (tick - (this.lastIntrigueTick || 0) >= 120) {
      for (const item of actors) {
        const prof = this.agentProfiles.get(item.agent.id);
        if (!prof || prof.progress < 85) continue;
        if (this._executeCourtIntrigue(settlement, state, item.agent, prof, tick)) {
          this.lastIntrigueTick = tick;
          break;
        }
      }
    }
  }

  onLawChanged(settlementId, _slotKey = null, _lawId = null, _tick = 0) {
    const settlement = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (!settlement || settlement.ruined) return;
    const state = this._ensureSettlementState(settlementId);
    const sov = this._syncSovereign(settlement, state);
    this._assignCourtLords(settlement, state, sov);
    this._councilDirtySeq = (this._councilDirtySeq + 1) | 0;
  }

  onGovernmentChanged(settlementId, governmentId, tick = 0, meta = {}) {
    const settlement = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (!settlement || settlement.ruined) return;
    const state = this._ensureSettlementState(settlementId);
    const nextKind = getRegimeKindForGovernment(governmentId);
    const prevKind = state.regimeKind;
    state.regimeKind = nextKind;
    if ((nextKind === "republic" || nextKind === "democracy") && prevKind !== nextKind && !meta.organicRegime) {
      state.electionInterval = nextKind === "democracy" ? 360 : 480;
      state.nextElectionTick = tick + 180;
      if (
        !state.rulingParty ||
        state.rulingParty === "Royal Court" ||
        state.rulingParty === "Royal Restoration" ||
        state.rulingParty === "Directorate" ||
        state.rulingParty === "Military Directorate"
      ) {
        state.rulingParty = nextKind === "democracy" ? "Civic Reformists" : "Civic Senate";
      }
    }
    if (nextKind === "dictatorship" && prevKind !== "dictatorship" && !meta.organicRegime) {
      state.regimeGrip = 72;
      state.undergroundOpposition = 12;
      state.rulingParty = "Directorate";
    }
    if ((nextKind === "monarchy" || nextKind === "tribal") && prevKind !== nextKind && !meta.organicRegime) {
      state.rulingParty = "Royal Court";
    }
    const sov = this._syncSovereign(settlement, state);
    this._assignCourtLords(settlement, state, sov);
    this._councilDirtySeq = (this._councilDirtySeq + 1) | 0;
  }

  onAgentDied(agent, cause = "natural") {
    if (!agent || agent.id == null) return;
    const tick = this.sim?.clock?.tick ?? 0;
    for (const [sid, state] of this.settlementPolitics) {
      const settlement = this.sim?.settlementSystem?.settlements?.get(sid);
      if (!settlement || settlement.ruined) continue;
      if (state.sovereignId === agent.id) {
        state.sovereignId = null;
        if (state.regimeKind === "republic" || state.regimeKind === "democracy") {
          this._runElection(settlement, state, tick, { reason: `Emergency Special Election (${cause})` });
        } else {
          const nextSov = this._syncSovereign(settlement, state);
          this._assignCourtLords(settlement, state, nextSov);
        }
      } else if ((state.courtLords || []).some((c) => c.agentId === agent.id)) {
        state.courtLords = (state.courtLords || []).filter((c) => c.agentId !== agent.id);
        const sov = this._syncSovereign(settlement, state);
        this._assignCourtLords(settlement, state, sov);
      }
    }
  }

  update(tick) {
    if (!this.sim?.settlementSystem?.settlements) return;
    if (tick - this.lastUpdateTick < 60) return;
    this.lastUpdateTick = tick;

    const settlements = Array.from(this.sim.settlementSystem.settlements.values())
      .filter((s) => s && !s.ruined)
      .sort((a, b) => a.id - b.id);

    for (const s of settlements) {
      const state = this._ensureSettlementState(s.id);
      const sovereign = this._syncSovereign(s, state);
      this._assignCourtLords(s, state, sovereign);
      this._updateVassalState(s, state, tick);
      this._processPlotsAndRegimeShifts(s, state, sovereign, tick);
      this._autoConveneCouncilIfCrisis(s, state, tick);
    }
  }

  _autoConveneCouncilIfCrisis(settlement, state, tick) {
    if (!settlement || settlement.ruined || !state) return null;
    if ((settlement.population || settlement.agentIds?.size || 0) < 3) return null;
    const hasActiveDecree = Boolean(state.activeDecree && (state.activeDecree.expiresAtTick || 0) > tick);
    if (hasActiveDecree) return null;
    if (tick - (state.lastCouncilTick ?? -120) < 240) return null;

    const govInfo = this.sim?.governanceSystem?.getSettlementGovernance?.(settlement.id, { includeCatalog: false });
    const unrest = govInfo?.unrest || 0;
    const pop = Math.max(1, settlement.population || settlement.agentIds?.size || 1);
    const foodPerCap = ((settlement.stockpile?.food || 0) + (settlement.stockpile?.bread || 0)) / pop;
    const atWar = (this.sim?.diplomacySystem?.activeWars || []).some(
      (w) => w.attackerId === settlement.id || w.defenderId === settlement.id
    );
    const activeCrises = this.sim?.crisisSystem?.getActiveCrises?.() || [];
    const underActiveCrisis = activeCrises.some(
      (c) => !c.resolved && (c.settlementId == null || c.settlementId === settlement.id)
    );
    const recentDisaster = tick - (this.sim?.weatherSystem?.lastDisasterTick ?? -999) <= 180;

    let reason = null;
    if (atWar) reason = "Wartime Emergency Session";
    else if (foodPerCap < 1.3) reason = "Emergency Famine Relief";
    else if (unrest >= 32) reason = "Civic Unrest Inquiry";
    else if (underActiveCrisis || recentDisaster) reason = "Emergency Crisis Council";

    if (!reason) return null;
    return this.conveneCouncil(settlement.id, reason);
  }

  syncSettlement(settlementId) {
    const s = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (!s || s.ruined) return null;
    const state = this._ensureSettlementState(settlementId);
    const tick = this.sim?.clock?.tick ?? 0;
    const sov = this._syncSovereign(s, state);
    this._assignCourtLords(s, state, sov);
    this._updateVassalState(s, state, tick);
    return state;
  }

  // Trigger an explicit election or coup via simulation/test helper or player intervention
  holdElection(settlementId, reason = "Special Election") {
    const s = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (!s || s.ruined) return null;
    const state = this._ensureSettlementState(settlementId);
    return this._runElection(s, state, this.sim?.clock?.tick ?? 0, { reason });
  }

  stageCoup(settlementId, actorId = null, reason = "Military Coup") {
    const s = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (!s || s.ruined) return null;
    const state = this._ensureSettlementState(settlementId);
    const sov = this._syncSovereign(s, state);
    this._assignCourtLords(s, state, sov);
    let plotter = actorId != null ? this.sim._agentById(actorId) : null;
    if (!plotter && (state.courtLords || []).length > 0) {
      plotter = this.sim._agentById(state.courtLords[0].agentId);
    }
    if (!plotter) {
      plotter = this._pickLivingCitizens(s, new Set(sov ? [sov.id] : []))[0] || sov;
    }
    if (!plotter) return null;
    const prof = this._ensureAgentProfile(plotter, "marshal", state.regimeKind, s);
    this._executeCoup(s, state, plotter, prof, this.sim?.clock?.tick ?? 0, reason);
    return state;
  }

  sparkRevolution(settlementId, targetKind = "democracy", actorId = null, reason = "Popular Revolution") {
    const s = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (!s || s.ruined) return null;
    const state = this._ensureSettlementState(settlementId);
    const sov = this._syncSovereign(s, state);
    this._assignCourtLords(s, state, sov);
    let leader = actorId != null ? this.sim._agentById(actorId) : null;
    if (!leader && (state.courtLords || []).length > 0) {
      leader = this.sim._agentById(state.courtLords[0].agentId);
    }
    if (!leader) leader = this._pickLivingCitizens(s)[0] || sov;
    if (!leader) return null;
    const prof = this._ensureAgentProfile(leader, "chancellor", state.regimeKind, s);
    this._executeRevolution(s, state, leader, prof, targetKind, this.sim?.clock?.tick ?? 0, reason);
    return state;
  }

  conveneCouncil(settlementId, reason = "Council Session") {
    const s = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (!s || s.ruined) return null;
    const state = this._ensureSettlementState(settlementId);
    const sov = this._syncSovereign(s, state);
    this._assignCourtLords(s, state, sov);
    const tick = this.sim?.clock?.tick ?? 0;
    const govInfo = this.sim?.governanceSystem?.getSettlementGovernance?.(settlementId, { includeCatalog: false });
    const regimeKind = state.regimeKind || govInfo?.regimeKind || "tribal";
    const councilName = govInfo?.councilName || "Ruling Council";
    const councilIcon = govInfo?.councilIcon || "⚖️";
    const unrest = govInfo?.unrest || 0;
    const pop = Math.max(1, s.population || s.agentIds?.size || 1);
    const foodPerCap = ((s.stockpile?.food || 0) + (s.stockpile?.bread || 0)) / pop;
    const atWar = (this.sim?.diplomacySystem?.activeWars || []).some(
      (w) => w.attackerId === s.id || w.defenderId === s.id
    );
    const activeWonder = this.sim?.civilizationAgeSystem?.getWonderState?.(s.id);
    const hasActiveWonder = Boolean(activeWonder && !activeWonder.complete);
    const councilors = state.courtLords || [];

    // Pick policy motion from realm condition
    let motion;
    if (
      (regimeKind === "republic" || regimeKind === "democracy") &&
      unrest >= 45 &&
      (state.councilUnity ?? 65) <= 42 &&
      councilors.length >= 2 &&
      tick - (state.lastPlotTick || 0) >= 120
    ) {
      motion = {
        id: "vote_of_no_confidence",
        title: "Vote of No Confidence",
        icon: "🗳️",
        kind: "no_confidence",
        summary: `Called snap elections after ${councilName} withdrew confidence in sitting leadership.`,
        modifiers: null,
      };
    } else if (atWar) {
      motion = {
        id: "war_mobilization",
        title: "War Mobilization Decree",
        icon: "⚔️",
        kind: "military",
        summary: "Expanded warband levies and +12% combat readiness for 220 ticks.",
        modifiers: { combatDamageMult: 1.12, squadBonus: 1 },
      };
    } else if (foodPerCap < 1.35 || unrest >= 30) {
      motion = {
        id: "granary_relief",
        title: "Granary & Civic Relief Act",
        icon: "🌾",
        kind: "civic",
        summary: "+14% food distribution and calming civic grain rationing for 220 ticks.",
        modifiers: { foodMult: 1.14, unrestDelta: -3 },
      };
    } else if (hasActiveWonder) {
      motion = {
        id: "wonder_endowment",
        title: "Monument Endowment Decree",
        icon: "🏛️",
        kind: "wonder",
        summary: "+22% Wonder construction speed and +8% research output for 220 ticks.",
        modifiers: { wonderMult: 1.22, knowledgeMult: 1.08 },
      };
    } else if (regimeKind === "dictatorship") {
      motion = {
        id: "emergency_security",
        title: "Emergency Security Edict",
        icon: "🦅",
        kind: "security",
        summary: "Directed state workshops (+10% craft, +10% martial force) under junta mandate.",
        modifiers: { combatDamageMult: 1.1, craftMult: 1.1, unrestDelta: 1 },
      };
    } else {
      motion = {
        id: "guild_charter",
        title: "Guild & Charter Stimulus",
        icon: "⚖️",
        kind: "economic",
        summary: "+14% workshop craft, +16% trade revenue, and +8% scholarship for 220 ticks.",
        modifiers: { craftMult: 1.14, tradeMult: 1.16, knowledgeMult: 1.08 },
      };
    }

    let ayes = 0;
    let nays = 0;
    const votes = [];
    for (let i = 0; i < councilors.length; i++) {
      const seat = councilors[i];
      const loyalty = seat.loyalty ?? 60;
      const ambId = seat.ambitionId;
      let score = (loyalty - 45) * 0.8 + (this._hashRatio(seat.agentId, tick, 173) - 0.5) * 28;
      if (motion.kind === "no_confidence") {
        score = (52 - loyalty) * 1.1 + (ambId === "champion_democracy" || ambId === "forge_republic" ? 14 : 0) + (this._hashRatio(seat.agentId, tick, 179) - 0.5) * 18;
      } else if (motion.kind === "military") {
        if (seat.officeKey === "marshal" || ambId === "conquer_rivals" || ambId === "defend_realm") score += 22;
        if (ambId === "steward_prosperity" && loyalty < 58) score -= 14;
      } else if (motion.kind === "civic" || motion.kind === "economic" || motion.kind === "wonder") {
        if (seat.officeKey === "chancellor" || seat.officeKey === "steward" || ambId === "steward_prosperity" || ambId === "patron_wonders") {
          score += 20;
        }
      }
      if (ambId === "seize_throne" || ambId === "emergency_dictatorship") score -= 12;

      const vote = score >= 0 ? "Aye" : "Nay";
      if (vote === "Aye") ayes++;
      else nays++;
      seat.lastVote = vote;
      votes.push({
        agentId: seat.agentId,
        agentName: seat.agentName,
        officeTitle: seat.officeTitle,
        policyOffice: seat.policyOffice || seat.officeTitle,
        vote,
      });
    }

    // Sovereign decides ties (or enforces junta decree unless council mutinies near-unanimously)
    let passed = ayes > nays;
    if (motion.kind !== "no_confidence" && ayes === nays) {
      passed = true;
    }
    if (regimeKind === "dictatorship" && motion.kind === "emergency_security" && ayes + 1 >= nays) {
      passed = true;
    }

    state.lastCouncilTick = tick;
    const totalCast = ayes + nays;
    const consensusPct = totalCast > 0 ? Math.round(((passed ? ayes : nays) / totalCast) * 100) : 75;
    state.councilUnity = Math.max(10, Math.min(100, Math.round((state.councilUnity ?? 68) * 0.55 + consensusPct * 0.45)));

    const sessionRecord = {
      tick,
      councilName,
      councilIcon,
      decreeId: motion.id,
      decreeTitle: motion.title,
      icon: motion.icon,
      kind: motion.kind,
      passed,
      ayes,
      nays,
      reason,
      summary: passed
        ? motion.summary
        : `Motion "${motion.title}" was voted down (${ayes}-${nays}) by ${councilName}.`,
      votes,
    };
    state.lastCouncilSession = sessionRecord;
    if (!Array.isArray(state.councilHistory)) state.councilHistory = [];
    state.councilHistory.unshift(sessionRecord);
    if (state.councilHistory.length > 12) state.councilHistory.length = 12;

    if (passed) {
      if (motion.kind === "no_confidence") {
        state.activeDecree = null;
        this._runElection(s, state, tick, { reason: "Council Vote of No Confidence" });
      } else {
        state.activeDecree = {
          id: motion.id,
          title: motion.title,
          icon: motion.icon,
          kind: motion.kind,
          passed: true,
          ayes,
          nays,
          issuedTick: tick,
          expiresAtTick: tick + 220,
          summary: motion.summary,
          modifiers: motion.modifiers ? { ...motion.modifiers } : null,
        };
        if (motion.id === "granary_relief") {
          const policy = this.sim?.governanceSystem?._ensurePolicy?.(s.id);
          if (policy) policy.unrest = Math.max(0, (policy.unrest || 0) - 8);
        }
      }
    }

    this._councilDirtySeq = (this._councilDirtySeq + 1) | 0;

    this.sim?.eventBus?.emit("COUNCIL_SESSION", {
      settlementId: s.id,
      settlementName: s.name,
      councilName,
      councilIcon,
      decreeId: motion.id,
      decreeTitle: motion.title,
      icon: motion.icon,
      kind: motion.kind,
      passed,
      ayes,
      nays,
      reason,
      summary: sessionRecord.summary,
      councilUnity: state.councilUnity,
      votes,
      x: s.center?.x ?? null,
      y: s.center?.y ?? null,
      tick,
    });

    return sessionRecord;
  }

  getSettlementPolitics(settlementId) {
    const s = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (!s || s.ruined) return null;
    const state = this._ensureSettlementState(settlementId);
    const sovereign = state.sovereignId != null ? this.sim._agentById(state.sovereignId) : null;
    const sovProf = sovereign ? this.agentProfiles.get(sovereign.id) : null;
    const vassals = this._getVassalsOf(settlementId).map((vs) => {
      const vsState = this.settlementPolitics.get(vs.id);
      const vAmbId = vsState?.vassalState?.ambitionId;
      const vAmb = vAmbId ? AMBITIONS_CATALOG[vAmbId] : null;
      const lordId = vsState?.vassalState?.lordId ?? vs.governorId ?? null;
      const lordName = vsState?.vassalState?.lordName ?? vs.governorName ?? vs.leadership ?? "Governor";
      return {
        settlementId: vs.id,
        settlementName: vs.name,
        lordId,
        lordName,
        vassalLordId: lordId,
        vassalLordName: lordName,
        vassalTitle: vsState?.vassalState?.vassalTitle ?? "Vassal Lord",
        fealty: Math.round(vsState?.vassalState?.fealty ?? 55),
        ambitionLabel: vsState?.vassalState?.ambitionLabel || vAmb?.label || "Win Sovereignty",
        ambitionIcon: vAmb?.icon || "🗝️",
        rebellious: Math.round(vsState?.vassalState?.fealty ?? 55) < 35,
        status: vs.status === "annexed" ? "Annexed" : "Tributary",
      };
    });

    const govInfo = this.sim?.governanceSystem?.getSettlementGovernance?.(settlementId, { includeCatalog: false });
    const regimeKind = state.regimeKind || govInfo?.regimeKind || "tribal";
    const regimeLabelMap = {
      tribal: "Tribal Council",
      monarchy: "Monarchy",
      republic: "Republic",
      democracy: "Democracy",
      dictatorship: "Dictatorship",
    };
    const tick = this.sim?.clock?.tick ?? 0;
    const sovAmb = sovProf ? (AMBITIONS_CATALOG[sovProf.ambitionId] || AMBITIONS_CATALOG.steward_prosperity) : null;
    const activeDecree =
      state.activeDecree && (state.activeDecree.expiresAtTick || 0) > tick
        ? {
            ...state.activeDecree,
            ticksRemaining: Math.max(0, (state.activeDecree.expiresAtTick || 0) - tick),
          }
        : null;

    return {
      settlementId,
      settlementName: s.name,
      regimeKind,
      regimeLabel: govInfo?.regimeLabel || regimeLabelMap[regimeKind] || "Realm",
      councilName: govInfo?.councilName || "Ruling Council",
      councilIcon: govInfo?.councilIcon || "⚖️",
      councilStyle: govInfo?.councilStyle || "Advisory Council",
      tribuneTitle: govInfo?.tribuneTitle || "Tribune of the Realm",
      councilUnity: Math.round(state.councilUnity ?? 68),
      activeDecree,
      lastCouncilSession: state.lastCouncilSession ? { ...state.lastCouncilSession } : null,
      sovereignId: state.sovereignId,
      sovereignName: sovereign?.name || s.leadership || "Council",
      sovereignTitle: state.sovereignTitle || s.leadershipTitle || "Leader",
      sovereignAmbition: sovProf && sovAmb
        ? {
            id: sovAmb.id,
            label: sovAmb.label,
            icon: sovAmb.icon,
            summary: sovAmb.summary,
            progress: Math.round(sovProf.progress || 0),
          }
        : null,
      nextElectionTick: state.nextElectionTick,
      ticksUntilElection: Math.max(0, (state.nextElectionTick || 0) - tick),
      termCount: state.termCount || 0,
      rulingParty:
        state.rulingParty ||
        (regimeKind === "democracy"
          ? "Civic Reformists"
          : regimeKind === "republic"
            ? "Civic Senate"
            : regimeKind === "dictatorship"
              ? "Directorate"
              : "Royal Court"),
      lastElection: state.lastElection ? { ...state.lastElection } : null,
      regimeGrip: Math.round(state.regimeGrip ?? 70),
      undergroundOpposition: Math.round(state.undergroundOpposition || 0),
      courtLords: (state.courtLords || []).map((c) => ({ ...c })),
      vassals,
      overlord: state.vassalState ? { ...state.vassalState } : null,
    };
  }

  getAgentPoliticalInfo(agentId) {
    const prof = this.agentProfiles.get(agentId);
    if (!prof) return null;
    const amb = AMBITIONS_CATALOG[prof.ambitionId] || AMBITIONS_CATALOG.steward_prosperity;
    return {
      officeKey: prof.officeKey || null,
      officeTitle: prof.officeTitle || null,
      roleKind: prof.roleKind,
      ambitionId: amb.id,
      ambitionLabel: amb.label,
      ambitionIcon: amb.icon,
      ambitionSummary: amb.summary,
      loyalty: Math.round(prof.loyalty ?? 60),
      progress: Math.round(prof.progress || 0),
    };
  }

  serialize() {
    return {
      lastUpdateTick: this.lastUpdateTick,
      lastIntrigueTick: this.lastIntrigueTick,
      settlementPolitics: Array.from(this.settlementPolitics.entries()).map(([sid, st]) => [
        sid,
        {
          ...st,
          lastElection: st.lastElection ? { ...st.lastElection } : null,
          activeDecree: st.activeDecree
            ? {
                ...st.activeDecree,
                modifiers: st.activeDecree.modifiers ? { ...st.activeDecree.modifiers } : null,
              }
            : null,
          lastCouncilSession: st.lastCouncilSession
            ? {
                ...st.lastCouncilSession,
                votes: Array.isArray(st.lastCouncilSession.votes)
                  ? st.lastCouncilSession.votes.map((v) => ({ ...v }))
                  : [],
              }
            : null,
          councilHistory: Array.isArray(st.councilHistory)
            ? st.councilHistory.map((h) => ({
                ...h,
                votes: Array.isArray(h.votes) ? h.votes.map((v) => ({ ...v })) : [],
              }))
            : [],
          courtLords: Array.isArray(st.courtLords) ? st.courtLords.map((c) => ({ ...c })) : [],
          vassalState: st.vassalState ? { ...st.vassalState } : null,
        },
      ]),
      agentProfiles: Array.from(this.agentProfiles.entries()).map(([aid, p]) => [aid, { ...p }]),
    };
  }

  static deserialize(data, sim) {
    const sys = new PoliticsSystem(sim);
    if (!data) return sys;
    sys.lastUpdateTick = data.lastUpdateTick ?? -60;
    sys.lastIntrigueTick = data.lastIntrigueTick ?? -120;
    if (Array.isArray(data.settlementPolitics)) {
      sys.settlementPolitics = new Map(
        data.settlementPolitics.map(([sid, st]) => [
          sid,
          {
            ...st,
            councilUnity: st?.councilUnity ?? 68,
            lastCouncilTick: st?.lastCouncilTick ?? -120,
            lastElection: st?.lastElection ? { ...st.lastElection } : null,
            activeDecree: st?.activeDecree
              ? {
                  ...st.activeDecree,
                  modifiers: st.activeDecree.modifiers ? { ...st.activeDecree.modifiers } : null,
                }
              : null,
            lastCouncilSession: st?.lastCouncilSession
              ? {
                  ...st.lastCouncilSession,
                  votes: Array.isArray(st.lastCouncilSession.votes)
                    ? st.lastCouncilSession.votes.map((v) => ({ ...v }))
                    : [],
                }
              : null,
            councilHistory: Array.isArray(st?.councilHistory)
              ? st.councilHistory.map((h) => ({
                  ...h,
                  votes: Array.isArray(h.votes) ? h.votes.map((v) => ({ ...v })) : [],
                }))
              : [],
            courtLords: Array.isArray(st?.courtLords) ? st.courtLords.map((c) => ({ ...c })) : [],
            vassalState: st?.vassalState ? { ...st.vassalState } : null,
          },
        ])
      );
    }
    if (Array.isArray(data.agentProfiles)) {
      sys.agentProfiles = new Map(data.agentProfiles.map(([aid, p]) => [aid, { ...p }]));
    }
    return sys;
  }
}
