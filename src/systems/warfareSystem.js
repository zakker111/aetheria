/**
 * Warfare System
 * Orchestrates militia drafting, army warbands, tactical formations,
 * real-time battlefield engagements, sieges, and plunder.
 */

import { Agent } from "../simulation/agent.js";
import { applyCombatKnockback, encodeStrikeDir, triggerAgentQuip } from "../core/combatQuips.js";

export class WarfareSystem {
  constructor(simulation) {
    this.sim = simulation;
    // Map of warbandId -> Warband
    this.warbands = new Map();
    this.nextWarbandId = 1;
    this.lastExternalRaidTick = 0;
    // Clashing battle visual effects for renderer: [{ x, y, duration, type }]
    this.combatEffects = [];
    this._milStrCache = new Map();
    this._milDirtySeq = 0;
    this._hasExternalRaid = false;
  }

  _pushCombatEffect(eff, cap = 96) {
    if (!eff) return;
    if (this.combatEffects.length >= cap) {
      // Trim oldest low-priority dust/blood/clash effect before dropping new impacts
      for (let i = 0; i < this.combatEffects.length; i++) {
        const t = this.combatEffects[i]?.type;
        if (t === "blood_hit" || t === "knockback_dust" || t === "clash" || t === "arrow") {
          this.combatEffects.splice(i, 1);
          break;
        }
      }
      if (this.combatEffects.length >= cap) return;
    }
    this.combatEffects.push(eff);
  }

  _invalidateMilCache() {
    this._milDirtySeq = (this._milDirtySeq + 1) | 0;
  }

  // Called when war is declared between two settlements
  onWarDeclared(war) {
    // Mobilize offensive warband for attacker (require >=3 fighters if non-emergency)
    this.mobilizeWarband(war.attackerId, war.defenderId, "assault");
    // Mobilize defensive warband for defender (with emergency home defense readiness)
    this.mobilizeWarband(war.defenderId, war.attackerId, "defense", { emergencyDefense: true });
  }

  /**
   * Deterministic pool of unassigned eligible fighters in a settlement.
   * When includeReserve is true (home defense), teens (16+) and elders (<=62)
   * with >25 HP also step up to defend their walls.
   */
  getEligibleMilitaryPool(settlement, includeReserve = false) {
    const veterans = [];
    const eligible = [];
    if (!settlement || !settlement.agentIds) return { veterans, eligible, all: [] };
    const minAge = includeReserve ? 16 : 18;
    const maxAge = includeReserve ? 62 : 55;
    const minHealth = includeReserve ? 25 : 40;
    for (const aId of settlement.agentIds) {
      const a = this.sim._agentById(aId);
      if (
        a && a.alive &&
        (a.age ?? 20) >= minAge && (a.age ?? 20) <= maxAge &&
        ((a.needs?.health ?? a.health ?? 100) > minHealth) &&
        !a.wounded && !a.militaryDuty && a.warbandId == null
      ) {
        if (a.job === "soldier") veterans.push(a);
        else eligible.push(a);
      }
    }
    return { veterans, eligible, all: veterans.concat(eligible) };
  }

  /**
   * Compute a settlement's deterministic military power, projected squad sizes,
   * fortifications, and nuclear deterrence for AI war/defense decisions.
   */
  estimateSettlementMilitaryStrength(settlementId) {
    const s = this.sim.settlementSystem?.settlements?.get(settlementId);
    if (!s || s.ruined) {
      return {
        settlementId,
        pop: 0,
        poolCount: 0,
        reservePoolCount: 0,
        activeSoldiers: 0,
        activeAssaultSize: 0,
        activeDefenseSize: 0,
        projectedAssaultSize: 0,
        projectedDefenseSize: 0,
        eraId: 1,
        offensePower: 0,
        defensePower: 0,
        hasActiveNukes: false,
      };
    }

    const inTick = Boolean(this.sim?._inSimTick);
    const tick = this.sim.clock?.tick ?? 0;
    const pop = s.population || s.agentIds?.size || 0;
    const mSeq = this._milDirtySeq;
    const bSeq = this.sim?._bldgDirtySeq ?? 0;
    const wbSize = this.warbands.size;
    const cached = this._milStrCache.get(settlementId);
    if (inTick && cached && cached.tick === tick && cached.mSeq === mSeq && cached.bSeq === bSeq && cached.wbSize === wbSize && cached.pop === pop) {
      return cached.value;
    }

    const stdPool = this.getEligibleMilitaryPool(s, false).all.length;
    const resPool = this.getEligibleMilitaryPool(s, true).all.length;

    let activeSoldiers = 0;
    let activeAssaultSize = 0;
    let activeDefenseSize = 0;
    let activeBandCount = 0;
    for (const wb of this.warbands.values()) {
      if (!wb.active || wb.settlementId !== settlementId || wb.isCivilWar || wb.isRebellion) continue;
      activeBandCount++;
      const sz = wb.soldiers?.length || 0;
      activeSoldiers += sz;
      if (wb.role === "defense") activeDefenseSize += sz;
      else activeAssaultSize += sz;
    }

    const eraId = this.sim.civilizationAgeSystem?.getEraCombatDoctrine?.(settlementId)?.ageId || 1;
    const govMods = this.sim.governanceSystem?.getSettlementModifiers?.(settlementId) || {};
    const wonderBuffs = this.sim.civilizationAgeSystem?.getWonderBuffs?.(settlementId) || {};

    const assMax = Math.min(15, Math.max(2, ((eraId >= 8) ? 13 : (eraId >= 5 ? 11 : 9)) + (govMods.squadBonus || 0)));
    const assShare = eraId >= 8 ? 0.66 : (activeBandCount > 0 ? 0.54 : 0.62);
    const projectedAssaultSize = stdPool >= 4
      ? Math.min(assMax, stdPool, Math.max(4, Math.floor(stdPool * assShare)))
      : stdPool;

    const defMax = Math.min(16, Math.max(4, ((eraId >= 8) ? 15 : (eraId >= 5 ? 12 : 10)) + (govMods.squadBonus || 0)));
    const projectedDefenseSize = resPool > 0
      ? Math.min(defMax, resPool, Math.max(Math.min(resPool, 4), Math.floor(resPool * 0.72)))
      : 0;

    const stock = s.stockpile || {};
    const gearScore = Math.min(
      12,
      Math.floor(stock.weapon_sword || 0) * 1.4 +
      Math.floor(stock.weapon_spear || 0) * 1.2 +
      Math.floor(stock.weapon_pike || 0) * 1.35 +
      Math.floor(stock.weapon_bow || 0) * 1.2 +
      Math.floor(stock.armor_shield || 0) * 1.0 +
      Math.floor(stock.mount_horse || 0) * 1.8
    );

    const eraMult = 1 + (eraId - 1) * 0.42;
    const dmgMult = govMods.combatDamageMult || 1.0;

    let wallCount = 0;
    let towerCount = 0;
    if (this.sim.fortificationSystem) {
      for (const seg of this.sim.fortificationSystem.segments?.values() || []) {
        if (seg && seg.settlementId === settlementId && seg.state !== "breach" && seg.hp > 0) wallCount++;
      }
      for (const tw of this.sim.fortificationSystem.towers?.values() || []) {
        if (tw && tw.settlementId === settlementId && !tw.ruined) towerCount++;
      }
    }
    const castleLvl = this.sim.getSettlementBuildingBonus?.(settlementId, "castle")?.maxLevel || 0;

    const fortMult = 1 + Math.min(0.45, wallCount * 0.015 + towerCount * 0.08 + castleLvl * 0.12 + (govMods.defenseBonus || 0));

    const nProg = this.sim.civilizationAgeSystem?.getNuclearProgram?.(settlementId);
    const nInfra = this.sim.civilizationAgeSystem?.getNuclearInfrastructureStatus?.(settlementId);
    const hasActiveNukes = Boolean(
      nProg && nProg.unlocked && nProg.warheads > 0 &&
      !((nProg.deterrenceDisruptedUntil || 0) > tick || nInfra?.deterrenceDisrupted) &&
      (nInfra ? nInfra.canLaunch : true)
    );

    const offensiveForce = Math.max(projectedAssaultSize, activeAssaultSize);
    const defensiveForce = Math.max(projectedDefenseSize, activeDefenseSize) + Math.min(stdPool, 2) * 0.25;
    const wonderBoost = 1 + ((wonderBuffs.moraleBonus || 0) * 0.005);

    const offensePower = (offensiveForce * 10 * eraMult + gearScore * 3.5) * dmgMult * wonderBoost;
    const defensePower = (defensiveForce * 10.5 * eraMult + gearScore * 3.5) * fortMult * dmgMult * wonderBoost + (hasActiveNukes ? 45 : 0);

    const value = {
      settlementId,
      pop,
      poolCount: stdPool,
      reservePoolCount: resPool,
      activeSoldiers,
      activeAssaultSize,
      activeDefenseSize,
      projectedAssaultSize,
      projectedDefenseSize,
      eraId,
      offensePower,
      defensePower,
      hasActiveNukes,
    };
    this._milStrCache.set(settlementId, { tick, mSeq, bSeq, wbSize, pop, value });
    return value;
  }

  /**
   * Estimate total defending power of defenderId plus its active defensive allies
   * (excluding attackerId). Used so attackers do not suicidally attack ally-backed realms.
   */
  estimateCoalitionDefensePower(defenderId, attackerId = null) {
    const base = this.estimateSettlementMilitaryStrength(defenderId);
    let total = base.defensePower;
    let allyCount = 0;
    let coalitionHasNukes = base.hasActiveNukes;

    const allies = this.sim.diplomacySystem?.getAllies?.(defenderId) || [];
    for (const allyId of allies) {
      if (allyId === attackerId || allyId === defenderId) continue;
      const ally = this.sim.settlementSystem?.settlements?.get(allyId);
      if (!ally || ally.ruined) continue;
      if (ally.demilitarizedUntil && ally.demilitarizedUntil > (this.sim.clock?.tick ?? 0)) continue;
      const aStr = this.estimateSettlementMilitaryStrength(allyId);
      total += aStr.offensePower * 0.72;
      if (aStr.hasActiveNukes) coalitionHasNukes = true;
      allyCount++;
    }

    return {
      totalDefensePower: total,
      base,
      allyCount,
      coalitionHasNukes,
    };
  }

  /**
   * Strategic check for autonomous offensive war declarations so weak/unready towns
   * do not throw 1-2 fighters into a hopeless slaughter.
   */
  evaluateWarViability(attackerId, defenderId, options = {}) {
    const att = this.estimateSettlementMilitaryStrength(attackerId);
    const defInfo = this.estimateCoalitionDefensePower(defenderId, attackerId);
    const def = defInfo.base;
    const attSettlement = this.sim.settlementSystem?.settlements?.get(attackerId);
    const attBell = attSettlement?.culture?.values?.belligerence ?? 0.35;

    const minAssaultRequired = options.minAssaultSize ?? 4;
    if (Math.max(att.projectedAssaultSize, att.activeAssaultSize) < minAssaultRequired || att.poolCount < 4) {
      return {
        viable: false,
        reason: `Insufficient muster (${att.projectedAssaultSize}/${minAssaultRequired} assault fighters ready)`,
        strengthRatio: 0,
        att,
        defCoalitionPower: defInfo.totalDefensePower,
      };
    }

    // Count existing wars for overextension guard
    let currentWars = 0;
    let losingBadly = false;
    for (const w of this.sim.diplomacySystem?.activeWars || []) {
      if (!w.active) continue;
      if (w.attackerId === attackerId || w.defenderId === attackerId) {
        currentWars++;
        const rawScore = this.sim.diplomacySystem?.calculateWarScore?.(w) ?? 0;
        const myScore = w.attackerId === attackerId ? rawScore : -rawScore;
        if (myScore <= -20) losingBadly = true;
      }
    }
    if (losingBadly || (currentWars >= 1 && att.poolCount < 7)) {
      return {
        viable: false,
        reason: "Already overextended or losing an active war",
        strengthRatio: 0,
        att,
        defCoalitionPower: defInfo.totalDefensePower,
      };
    }

    const strengthRatio = att.offensePower / Math.max(1, defInfo.totalDefensePower);
    const minRatio = options.minRatio ?? (attBell >= 0.72 ? 0.72 : (attBell >= 0.50 ? 0.80 : 0.88));

    if (def.eraId >= att.eraId + 3 && strengthRatio < 1.15) {
      return {
        viable: false,
        reason: `Overwhelming enemy tech advantage (Epoch ${def.eraId} vs Epoch ${att.eraId})`,
        strengthRatio,
        att,
        defCoalitionPower: defInfo.totalDefensePower,
      };
    }

    if (defInfo.coalitionHasNukes && !att.hasActiveNukes && strengthRatio < 1.35) {
      return {
        viable: false,
        reason: "Deterred by enemy nuclear arsenal",
        strengthRatio,
        att,
        defCoalitionPower: defInfo.totalDefensePower,
      };
    }

    if (strengthRatio < minRatio) {
      return {
        viable: false,
        reason: `Unfavorable military balance (${strengthRatio.toFixed(2)}x < ${minRatio.toFixed(2)}x)`,
        strengthRatio,
        att,
        defCoalitionPower: defInfo.totalDefensePower,
      };
    }

    return {
      viable: true,
      reason: `Formidable force ready (${att.projectedAssaultSize} fighters, ${strengthRatio.toFixed(2)}x strength ratio)`,
      strengthRatio,
      att,
      defCoalitionPower: defInfo.totalDefensePower,
    };
  }

  _equipRecruit(soldier, idx, totalRecruited, warbandId, settlement, targetSettlementId, role, eraId, govMods, activeWar, gearStock) {
    soldier.militaryDuty = true;
    soldier.warbandId = warbandId;
    if (soldier.job !== "soldier") {
      this.sim.economySystem?.agentJobs?.set(soldier.id, {
        job: soldier.job || "unemployed",
        skillLevel: 1,
        experience: 0,
        assignedAt: this.sim.clock.tick
      });
    }
    soldier.job = "soldier";
    soldier.veteranCampaigns = (soldier.veteranCampaigns ?? 0) + 1;

    const hasOre = (settlement.stockpile?.ore ?? 0) >= 2;
    const hasWood = (settlement.stockpile?.wood ?? 0) >= 2;

    const isCatapultSlot = (eraId >= 3 && eraId <= 4 && totalRecruited >= 5 && idx === totalRecruited - 1);
    const isTrebuchetSlot = (eraId === 5 && totalRecruited >= 4 && idx === totalRecruited - 1);
    const isArtillerySlot = (eraId >= 6 && eraId <= 7 && totalRecruited >= 4 && idx === totalRecruited - 1) ||
                            (eraId >= 8 && totalRecruited >= 6 && idx >= totalRecruited - 2) ||
                            (eraId >= 8 && totalRecruited >= 3 && idx === totalRecruited - 1);
    const isKnightSlot = (eraId === 5 && !isTrebuchetSlot && totalRecruited >= 5 && idx === 1);
    const isTankSlot = !isArtillerySlot && eraId >= 8 && (
      (totalRecruited >= 4 && idx === 1) ||
      (totalRecruited >= 9 && idx === 3)
    );
    const isPlaneSlot = !isArtillerySlot && !isTankSlot && eraId >= 8 && (
      (totalRecruited >= 5 && idx === 2) ||
      (eraId >= 9 && totalRecruited >= 6 && idx === 4)
    );
    const isCavalrySlot = !isCatapultSlot && !isTrebuchetSlot && !isArtillerySlot && !isKnightSlot && !isTankSlot && !isPlaneSlot && (
      ((eraId >= 3 && eraId <= 4) && totalRecruited >= 4 && idx === 1) ||
      (eraId === 5 && totalRecruited >= 7 && idx === 5) ||
      (eraId === 6 && totalRecruited >= 6 && idx === 1)
    );

    let weaponType = "unarmed";
    let weaponDamage = 15 + (eraId - 1) * 3;
    let weaponRange = 1.9;
    let attackSpeed = Math.max(18, 36 - (eraId - 1) * 2);
    let splashRadius = 0;
    let unitMaxHealth = 100;
    let speedMultiplier = 1.0;
    let isFlying = false;
    let isArmored = false;
    let preferShieldWarrior = false;

    if (isCatapultSlot) {
      weaponType = "catapult";
      weaponDamage = 38 + (eraId >= 4 ? 6 : 0);
      weaponRange = 10.5;
      attackSpeed = 52;
      splashRadius = 2.0;
    } else if (isTrebuchetSlot) {
      weaponType = "trebuchet";
      weaponDamage = 48;
      weaponRange = 12.0;
      attackSpeed = 54;
      splashRadius = 2.6;
    } else if (isArtillerySlot) {
      if (eraId >= 9) {
        weaponType = "artillery";
        weaponDamage = 78;
        weaponRange = 15.5;
        attackSpeed = 34;
        splashRadius = 4.0;
      } else if (eraId >= 8) {
        weaponType = "artillery";
        weaponDamage = 68;
        weaponRange = 14.5;
        attackSpeed = 36;
        splashRadius = 3.5;
      } else if (eraId === 7) {
        weaponType = "artillery";
        weaponDamage = 58;
        weaponRange = 13.0;
        attackSpeed = 42;
        splashRadius = 3.0;
      } else {
        weaponType = "cannon";
        weaponDamage = 46;
        weaponRange = 11.5;
        attackSpeed = 48;
        splashRadius = 2.2;
      }
    } else if (isKnightSlot) {
      weaponType = "knight";
      isArmored = true;
      weaponDamage = 44;
      weaponRange = 2.2;
      attackSpeed = 26;
      unitMaxHealth = 155;
      speedMultiplier = 1.38;
    } else if (isTankSlot) {
      weaponType = "tank";
      isArmored = true;
      if (eraId >= 9) {
        weaponDamage = 86;
        weaponRange = 13.0;
        attackSpeed = 28;
        splashRadius = 3.0;
        unitMaxHealth = 290;
        speedMultiplier = 1.45;
      } else {
        weaponDamage = 78;
        weaponRange = 12.2;
        attackSpeed = 30;
        splashRadius = 2.8;
        unitMaxHealth = 260;
        speedMultiplier = 1.4;
      }
    } else if (isPlaneSlot) {
      isFlying = true;
      if (eraId >= 10 && idx === 4) {
        weaponType = "orbital_striker";
        weaponDamage = 76;
        weaponRange = 16.5;
        attackSpeed = 17;
        splashRadius = 3.6;
        unitMaxHealth = 190;
        speedMultiplier = 2.6;
      } else if (eraId >= 9 && idx === 4) {
        weaponType = "drone";
        weaponDamage = 66;
        weaponRange = 15.5;
        attackSpeed = 16;
        splashRadius = 2.8;
        unitMaxHealth = 155;
        speedMultiplier = 2.5;
      } else {
        weaponType = "plane";
        weaponDamage = eraId >= 9 ? 70 : 62;
        weaponRange = eraId >= 9 ? 15.8 : 15.0;
        attackSpeed = eraId >= 9 ? 19 : 21;
        splashRadius = eraId >= 9 ? 3.2 : 2.8;
        unitMaxHealth = eraId >= 9 ? 175 : 160;
        speedMultiplier = eraId >= 9 ? 2.4 : 2.25;
      }
    } else if (isCavalrySlot || (eraId <= 6 && gearStock.horseStock > 0 && idx > 0)) {
      if (gearStock.horseStock > 0 && (settlement.stockpile?.mount_horse || 0) > 0) {
        gearStock.horseStock--;
        settlement.stockpile.mount_horse = (settlement.stockpile.mount_horse || 0) - 1;
        soldier.inventory.mount_horse = (soldier.inventory.mount_horse || 0) + 1;
      }
      weaponType = "cavalry";
      weaponDamage = 35 + (eraId >= 5 ? 6 : eraId >= 4 ? 3 : 0);
      weaponRange = 2.2;
      attackSpeed = 24;
      unitMaxHealth = 135;
      speedMultiplier = 1.50;
    } else if (gearStock.pikeStock > 0 && eraId <= 7) {
      gearStock.pikeStock--;
      settlement.stockpile.weapon_pike = (settlement.stockpile.weapon_pike || 0) - 1;
      soldier.inventory.weapon_pike = (soldier.inventory.weapon_pike || 0) + 1;
      weaponType = "pike";
      weaponDamage = 29 + (eraId >= 5 ? 6 : eraId >= 3 ? 3 : 0);
      weaponRange = 3.1;
      attackSpeed = 38;
      unitMaxHealth = 110;
      speedMultiplier = 0.93;
    } else if (gearStock.swordStock > 0) {
      gearStock.swordStock--;
      settlement.stockpile.weapon_sword = (settlement.stockpile.weapon_sword || 0) - 1;
      soldier.inventory.weapon_sword = (soldier.inventory.weapon_sword || 0) + 1;
      if (eraId >= 10) {
        weaponType = "exo_trooper";
        weaponDamage = 66;
        weaponRange = 13.0;
        attackSpeed = 16;
        unitMaxHealth = 140;
        speedMultiplier = 1.2;
      } else if (eraId >= 7) {
        weaponType = "rifle";
        weaponDamage = eraId >= 8 ? 54 : 46;
        weaponRange = eraId >= 8 ? 11.5 : 10.2;
        attackSpeed = eraId >= 8 ? 19 : 23;
      } else if (eraId === 6) {
        weaponType = "musket";
        weaponDamage = 39;
        weaponRange = 8.5;
        attackSpeed = 30;
      } else {
        weaponType = "sword";
        weaponDamage = 34 + (eraId >= 5 ? 6 : eraId >= 3 ? 2 : 0);
        weaponRange = 1.95;
        attackSpeed = eraId >= 5 ? 26 : 29;
        speedMultiplier = 1.02;
      }
    } else if (gearStock.spearStock > 0) {
      gearStock.spearStock--;
      settlement.stockpile.weapon_spear = (settlement.stockpile.weapon_spear || 0) - 1;
      soldier.inventory.weapon_spear = (soldier.inventory.weapon_spear || 0) + 1;
      if (eraId >= 10) {
        weaponType = "exo_trooper";
        weaponDamage = 64;
        weaponRange = 12.8;
        attackSpeed = 16;
        unitMaxHealth = 135;
        speedMultiplier = 1.18;
      } else if (eraId >= 7) {
        weaponType = "rifle";
        weaponDamage = eraId >= 8 ? 52 : 44;
        weaponRange = eraId >= 8 ? 11.2 : 10.0;
        attackSpeed = eraId >= 8 ? 20 : 24;
      } else {
        weaponType = "spear";
        weaponDamage = 29 + (eraId >= 5 ? 5 : eraId >= 3 ? 3 : 0);
        weaponRange = 2.35;
        attackSpeed = 32;
        speedMultiplier = 1.0;
      }
    } else if (gearStock.bowStock > 0) {
      gearStock.bowStock--;
      settlement.stockpile.weapon_bow = (settlement.stockpile.weapon_bow || 0) - 1;
      soldier.inventory.weapon_bow = (soldier.inventory.weapon_bow || 0) + 1;
      if (eraId >= 10) {
        weaponType = "exo_trooper";
        weaponDamage = 66;
        weaponRange = 13.5;
        attackSpeed = 15;
        unitMaxHealth = 140;
        speedMultiplier = 1.2;
      } else if (eraId >= 7) {
        weaponType = "rifle";
        weaponDamage = eraId >= 8 ? 54 : 46;
        weaponRange = eraId >= 8 ? 11.5 : 10.5;
        attackSpeed = eraId >= 8 ? 19 : 22;
      } else if (eraId === 6) {
        weaponType = "musket";
        weaponDamage = 38;
        weaponRange = 8.5;
        attackSpeed = 32;
      } else if (eraId === 2) {
        weaponType = "sling";
        weaponDamage = 22;
        weaponRange = 5.0;
        attackSpeed = 35;
        unitMaxHealth = 85;
        speedMultiplier = 1.08;
      } else {
        weaponType = "bow";
        weaponDamage = 26 + (eraId >= 4 ? 4 : eraId >= 3 ? 2 : 0);
        weaponRange = 6.2 + (eraId >= 5 ? 0.8 : 0);
        attackSpeed = eraId >= 5 ? 32 : 36;
        unitMaxHealth = 85;
        speedMultiplier = 1.08;
      }
    } else if (eraId >= 10) {
      weaponType = "exo_trooper";
      weaponDamage = 64;
      weaponRange = 13.2;
      attackSpeed = 16;
      unitMaxHealth = 135;
      speedMultiplier = 1.2;
    } else if (eraId >= 7) {
      weaponType = "rifle";
      weaponDamage = eraId >= 9 ? 56 : eraId >= 8 ? 52 : 44;
      weaponRange = eraId >= 9 ? 12.2 : eraId >= 8 ? 11.5 : 10.4;
      attackSpeed = eraId >= 9 ? 17 : eraId >= 8 ? 19 : 23;
    } else if (eraId === 6) {
      if (idx > 0 && idx % 5 === 3 && idx !== 2) {
        weaponType = "pike";
        weaponDamage = 34;
        weaponRange = 3.1;
        attackSpeed = 37;
        unitMaxHealth = 112;
        speedMultiplier = 0.93;
      } else {
        weaponType = "musket";
        weaponDamage = 38;
        weaponRange = 8.5;
        attackSpeed = 32;
      }
    } else if (eraId === 2) {
      if (idx > 0 && idx % 5 === 1) {
        weaponType = "sling";
        weaponDamage = 22;
        weaponRange = 5.0;
        attackSpeed = 35;
        unitMaxHealth = 85;
        speedMultiplier = 1.08;
      } else if (idx > 0 && idx % 5 === 2) {
        weaponType = "spear";
        weaponDamage = 23;
        weaponRange = 1.85;
        attackSpeed = 34;
        unitMaxHealth = 122;
        speedMultiplier = 0.88;
        preferShieldWarrior = true;
      } else if (idx > 0 && idx % 5 === 3) {
        weaponType = "pike";
        weaponDamage = 29;
        weaponRange = 3.0;
        attackSpeed = 38;
        unitMaxHealth = 110;
        speedMultiplier = 0.93;
      } else if (idx > 0 && idx % 5 === 4) {
        weaponType = "bow";
        weaponDamage = 26;
        weaponRange = 6.0;
        attackSpeed = 36;
        unitMaxHealth = 85;
        speedMultiplier = 1.08;
      } else {
        weaponType = "axe";
        weaponDamage = 29;
        weaponRange = 1.95;
        attackSpeed = 28;
        unitMaxHealth = 100;
        speedMultiplier = 1.02;
      }
    } else if (eraId >= 3) {
      // Eras 3-5 combined-arms roster: cavalry/knights, pikemen, shield warriors, bowmen/crossbowmen, basic warriors
      const mod = idx % 4;
      if (idx > 0 && mod === 2) {
        weaponType = "sword";
        weaponDamage = 23 + eraId * 2;
        weaponRange = 1.85;
        attackSpeed = 34;
        unitMaxHealth = 125;
        speedMultiplier = 0.88;
        preferShieldWarrior = true;
      } else if (idx > 0 && mod === 3) {
        weaponType = eraId >= 4 ? "crossbow" : "bow";
        weaponDamage = eraId >= 4 ? 33 : 27;
        weaponRange = eraId >= 4 ? 7.0 : 6.4;
        attackSpeed = eraId >= 4 ? 38 : 34;
        unitMaxHealth = 85;
        speedMultiplier = 1.08;
      } else if (idx > 0 && mod === 0) {
        weaponType = "pike";
        weaponDamage = 30 + (eraId >= 4 ? 4 : 2);
        weaponRange = 3.1;
        attackSpeed = 38;
        unitMaxHealth = 112;
        speedMultiplier = 0.93;
      } else {
        weaponType = eraId >= 4 ? "sword" : "axe";
        weaponDamage = 33 + (eraId >= 5 ? 6 : 3);
        weaponRange = 1.95;
        attackSpeed = 26;
        unitMaxHealth = 100;
        speedMultiplier = 1.03;
      }
    } else {
      // Era 1 diverse tribal militia: shield warrior, bowman, pikeman, basic warrior
      const mod = idx % 4;
      if (idx > 0 && mod === 1) {
        weaponType = "spear";
        weaponDamage = 20;
        weaponRange = 1.85;
        attackSpeed = 35;
        unitMaxHealth = 120;
        speedMultiplier = 0.88;
        preferShieldWarrior = true;
      } else if (idx > 0 && mod === 2) {
        weaponType = "bow";
        weaponDamage = 24;
        weaponRange = 5.6;
        attackSpeed = 38;
        unitMaxHealth = 85;
        speedMultiplier = 1.07;
      } else if (idx > 0 && mod === 3) {
        weaponType = "pike";
        weaponDamage = 26;
        weaponRange = 2.95;
        attackSpeed = 38;
        unitMaxHealth = 108;
        speedMultiplier = 0.93;
      } else {
        const hasTool = !!(soldier.inventory?.tool_pickaxe || soldier.inventory?.tool_axe);
        weaponType = (hasOre || hasTool || idx > 0) ? "axe" : "improvised";
        weaponDamage = weaponType === "axe" ? 26 : 21;
        weaponRange = 1.9;
        attackSpeed = 30;
        unitMaxHealth = 100;
        speedMultiplier = 1.02;
      }
    }

    const isRangedArcher = weaponType === "bow" || weaponType === "crossbow" || weaponType === "sling";
    const isTwoHandedPolearm = weaponType === "pike";
    const isMounted = weaponType === "cavalry" || weaponType === "knight";

    let hasShield = false;
    let shieldDef = eraId >= 8 ? 0.16 : eraId >= 6 ? 0.08 : 0.0;
    let blockChance = 0.0;
    if (isTankSlot || isPlaneSlot || isRangedArcher || isTwoHandedPolearm) {
      hasShield = false;
      blockChance = 0.0;
      if (isRangedArcher) shieldDef = 0.0;
    } else if (isMounted) {
      hasShield = weaponType === "knight" || gearStock.shieldStock > 0;
      if (gearStock.shieldStock > 0 && (settlement.stockpile?.armor_shield || 0) > 0 && weaponType === "cavalry") {
        gearStock.shieldStock--;
        settlement.stockpile.armor_shield = (settlement.stockpile.armor_shield || 0) - 1;
        soldier.inventory.armor_shield = (soldier.inventory.armor_shield || 0) + 1;
      }
      shieldDef = weaponType === "knight" ? 0.22 : (hasShield ? 0.12 : 0.08);
      blockChance = weaponType === "knight" ? 0.18 : (hasShield ? 0.15 : 0.08);
    } else if (gearStock.shieldStock > 0) {
      gearStock.shieldStock--;
      settlement.stockpile.armor_shield = (settlement.stockpile.armor_shield || 0) - 1;
      soldier.inventory.armor_shield = (soldier.inventory.armor_shield || 0) + 1;
      hasShield = true;
      shieldDef = Math.max(shieldDef, 0.25);
      blockChance = 0.38;
      if (role === "defense" || idx % 3 === 1) preferShieldWarrior = true;
    } else if (preferShieldWarrior || (eraId <= 5 && idx === 0 && (role === "defense" || hasWood))) {
      hasShield = true;
      shieldDef = preferShieldWarrior ? 0.26 : 0.15;
      blockChance = preferShieldWarrior ? 0.45 : 0.20;
    }

    soldier.hasWeapon = weaponType !== "unarmed";
    soldier.hasShield = hasShield;

    if (idx === 0) {
      soldier.combatRole = "commander";
    } else if (weaponType === "tank") {
      soldier.combatRole = "tank";
    } else if (weaponType === "plane" || weaponType === "drone" || weaponType === "orbital_striker") {
      soldier.combatRole = "plane";
    } else if (weaponType === "cannon" || weaponType === "artillery" || weaponType === "catapult" || weaponType === "trebuchet") {
      soldier.combatRole = "artillery";
    } else if (weaponType === "knight") {
      soldier.combatRole = "knight";
    } else if (weaponType === "cavalry") {
      soldier.combatRole = "cavalry";
    } else if (weaponType === "pike") {
      soldier.combatRole = "pikeman";
    } else if (weaponType === "exo_trooper") {
      soldier.combatRole = "exo_trooper";
    } else if (weaponType === "rifle") {
      soldier.combatRole = "rifleman";
    } else if (weaponType === "musket") {
      soldier.combatRole = "musketeer";
    } else if (isRangedArcher) {
      soldier.combatRole = "archer";
    } else if (hasShield && (preferShieldWarrior || role === "defense" || idx % 3 === 1)) {
      soldier.combatRole = "shieldbearer";
      unitMaxHealth = Math.max(unitMaxHealth, 122);
      shieldDef = Math.max(shieldDef, 0.25);
      blockChance = Math.max(blockChance, 0.44);
      speedMultiplier = Math.min(speedMultiplier, 0.88);
      weaponDamage = Math.min(weaponDamage, 25 + eraId * 2);
    } else {
      soldier.combatRole = "vanguard";
    }

    if (typeof soldier.addLifeEvent === "function") {
      let oppName = "home defense";
      if (targetSettlementId != null) {
        if (targetSettlementId < 0) {
          for (const wb of this.warbands.values()) {
            if (wb.settlementId === targetSettlementId) {
              oppName = wb.raiderClan || wb.settlementName || "border raiders";
              break;
            }
          }
        } else {
          oppName = this.sim.settlementSystem?.settlements?.get(targetSettlementId)?.name || "rivals";
        }
      }
      soldier.addLifeEvent(
        "WAR",
        role === "defense"
          ? `Mustered as ${soldier.combatRole} to defend ${settlement.name} vs ${oppName}`
          : `Marched as ${soldier.combatRole} against ${oppName}`,
        this.sim.clock?.tick ?? 0,
        isFlying ? "✈️" : isMounted ? "🐎" : (weaponType === "tank" || soldier.combatRole === "shieldbearer") ? "🛡️" : isRangedArcher ? "🏹" : "⚔️",
        soldier.veteranCampaigns === 1
      );
    }

    const isHolyWar = !!(activeWar?.isHolyWar || activeWar?.casusBelli?.includes("Holy War"));
    const training = soldier.skills?.combat ?? 1.0;
    const hardening = 1 + Math.min(0.18, (soldier.veteranCampaigns ?? 1) > 1 ? ((soldier.veteranCampaigns ?? 1) - 1) * 0.06 : 0);
    let dmg = Math.round(weaponDamage * (0.85 + 0.2 * training) * hardening * (govMods.combatDamageMult || 1.0));
    if (isHolyWar) dmg = Math.round(dmg * 1.25);
    const baseRoleDef = isRangedArcher ? 0.05 : isTwoHandedPolearm ? 0.22 : (hasShield ? (0.18 + shieldDef) : (0.10 + shieldDef));
    let def = Math.min(0.70, baseRoleDef + Math.min(0.14, (training - 1) * 0.05) + ((soldier.veteranCampaigns ?? 1) - 1) * 0.02);
    if (isTankSlot) {
      def = Math.min(0.74, (eraId >= 9 ? 0.65 : 0.60) + Math.min(0.08, (training - 1) * 0.03));
    } else if (isKnightSlot) {
      def = Math.min(0.60, 0.44 + Math.min(0.08, (training - 1) * 0.03));
    } else if (weaponType === "cavalry") {
      def = Math.min(0.45, 0.24 + (hasShield ? 0.06 : 0) + Math.min(0.06, (training - 1) * 0.03));
    } else if (isPlaneSlot) {
      def = Math.min(0.58, (eraId >= 9 ? 0.46 : 0.40) + Math.min(0.08, (training - 1) * 0.03));
    } else if (soldier.combatRole === "shieldbearer") {
      def = Math.min(0.56, Math.max(def, 0.38) + Math.min(0.06, (training - 1) * 0.03));
    }

    soldier.maxHealth = unitMaxHealth;
    if (unitMaxHealth !== 100) {
      const prevMax = soldier.combat?.maxHealth || 100;
      const hpRatio = Math.max(0.5, Math.min(1, (soldier.health ?? 100) / prevMax));
      soldier.health = Math.round(unitMaxHealth * hpRatio);
      if (soldier.needs) soldier.needs.health = soldier.health;
    }

    soldier.combat = {
      health: soldier.health ?? unitMaxHealth,
      maxHealth: unitMaxHealth,
      damage: dmg,
      defense: def,
      range: weaponRange,
      attackCooldown: 0,
      attackSpeed,
      weaponType,
      splashRadius,
      hasShield,
      blockChance,
      zealotFervor: isHolyWar,
      speedMultiplier,
      isFlying,
      isArmored
    };
  }

  _reinforceWarband(warband, additions, settlement, targetSettlementId, eraId, govMods, activeWar) {
    if (!warband || !additions || additions.length === 0) return 0;
    const gearStock = {
      swordStock: Math.floor(settlement.stockpile?.weapon_sword ?? 0),
      spearStock: Math.floor(settlement.stockpile?.weapon_spear ?? 0),
      pikeStock: Math.floor(settlement.stockpile?.weapon_pike ?? 0),
      bowStock: Math.floor(settlement.stockpile?.weapon_bow ?? 0),
      shieldStock: Math.floor(settlement.stockpile?.armor_shield ?? 0),
      horseStock: Math.floor(settlement.stockpile?.mount_horse ?? 0),
    };
    const startIdx = warband.soldiers.length;
    const newTotal = startIdx + additions.length;
    additions.forEach((soldier, i) => {
      this._equipRecruit(
        soldier,
        startIdx + i,
        newTotal,
        warband.id,
        settlement,
        targetSettlementId,
        warband.role,
        eraId,
        govMods,
        activeWar,
        gearStock
      );
      warband.soldiers.push(soldier.id);
    });
    warband.initialSize = Math.max(warband.initialSize || 0, warband.soldiers.length);
    this.applyFormationPositions(warband);
    return additions.length;
  }

  // Mobilize a warband for a settlement (creating a formidable band or reinforcing an understrength one)
  mobilizeWarband(settlementId, targetSettlementId = null, role = "assault", options = {}) {
    const settlement = this.sim.settlementSystem?.settlements.get(settlementId);
    if (!settlement) return null;

    // Phase 3b Step 7: check demilitarization treaty terms
    if (settlement.demilitarizedUntil && settlement.demilitarizedUntil > this.sim.clock.tick) {
      return null;
    }

    const eraInfo = this.sim.civilizationAgeSystem?.getEraCombatDoctrine?.(settlementId) || { ageId: 1, doctrine: "skirmish" };
    const eraId = eraInfo.ageId || 1;
    const doctrine = eraInfo.doctrine || "skirmish";
    const govMods = this.sim.governanceSystem?.getSettlementModifiers?.(settlementId) || {};

    const activeTotalWar = targetSettlementId != null && Boolean(
      this.sim.diplomacySystem?.activeWars?.some(w =>
        w.active && w.totalWar &&
        ((w.attackerId === settlementId && w.defenderId === targetSettlementId) ||
         (w.defenderId === settlementId && w.attackerId === targetSettlementId))
      )
    );
    const activeWar = targetSettlementId != null ? this.sim.diplomacySystem?.activeWars?.find(w =>
      (w.attackerId === settlementId && w.defenderId === targetSettlementId) ||
      (w.defenderId === settlementId && w.attackerId === targetSettlementId)
    ) : null;

    const includeReserve = role === "defense" && Boolean(options.emergencyDefense);
    const { veterans, eligible } = this.getEligibleMilitaryPool(settlement, includeReserve);
    const combinedPool = veterans.concat(eligible);
    const poolSize = combinedPool.length;

    // Support multi-front warbands (up to 3 concurrent bands per settlement: 1 defense + up to 2 assault fronts)
    const activeBands = [];
    let existingMatch = null;
    for (const wb of this.warbands.values()) {
      if (wb.settlementId === settlementId && wb.active && !wb.isCivilWar && !wb.isRebellion) {
        activeBands.push(wb);
        if (role === "defense" && wb.role === "defense") {
          if (targetSettlementId && !wb.targetSettlementId) wb.targetSettlementId = targetSettlementId;
          existingMatch = wb;
          break;
        }
        if (targetSettlementId != null && wb.targetSettlementId === targetSettlementId) {
          existingMatch = wb;
          break;
        }
        if (!wb.targetSettlementId && targetSettlementId != null) {
          wb.targetSettlementId = targetSettlementId;
          wb.role = role;
          wb.state = role === "defense" ? "defending" : "marching";
          existingMatch = wb;
          break;
        }
      }
    }

    if (existingMatch) {
      // Reinforce an understrength existing defense band (or still-staging assault band near home)
      if (!existingMatch.embarked && existingMatch.state !== "retreating" && poolSize > 0) {
        const cmd = this.sim._agentById(existingMatch.commanderId);
        const nearHome = cmd && settlement.center ? Math.hypot(cmd.x - settlement.center.x, cmd.y - settlement.center.y) <= 14 : true;
        const canReinforce = existingMatch.role === "defense" || (existingMatch.state === "marching" && nearHome);
        const capTarget = existingMatch.role === "defense"
          ? Math.min(16, Math.max(4, ((eraId >= 8 || activeTotalWar) ? 15 : (eraId >= 5 ? 12 : 10)) + (govMods.squadBonus || 0)))
          : Math.min(15, Math.max(4, ((eraId >= 8 || activeTotalWar) ? 13 : (eraId >= 5 ? 11 : 9)) + (govMods.squadBonus || 0)));
        if (canReinforce && existingMatch.soldiers.length < capTarget) {
          const curTotal = existingMatch.soldiers.length + poolSize;
          const share = existingMatch.role === "defense" ? 0.72 : ((eraId >= 8 || activeTotalWar) ? 0.66 : 0.62);
          const desired = Math.min(capTarget, Math.max(Math.min(curTotal, 4), Math.floor(curTotal * share)));
          const needed = Math.max(0, desired - existingMatch.soldiers.length);
          if (needed > 0) {
            this._reinforceWarband(existingMatch, combinedPool.slice(0, needed), settlement, targetSettlementId, eraId, govMods, activeWar);
          }
        }
      }
      return existingMatch;
    }

    if (activeBands.length >= 3) return activeBands[0];
    if (poolSize === 0) return activeBands[0] || null;
    if (role === "assault" && options.requireFormidable && poolSize < (options.minSize ?? 4)) {
      return null;
    }
    if (activeBands.length > 0 && poolSize < 2) return activeBands[0];

    // Determine formidable squad size: stronger assault armies and strong home defense levies
    const rawBaseMax = role === "defense"
      ? ((eraId >= 8 || activeTotalWar) ? 15 : (eraId >= 5 ? 12 : 10))
      : ((eraId >= 8 || activeTotalWar) ? 13 : (eraId >= 5 ? 11 : 9));
    const maxCap = role === "defense" ? 16 : 15;
    const maxSquad = Math.min(maxCap, Math.max(2, rawBaseMax + (govMods.squadBonus || 0)));

    let recruitShare;
    if (role === "defense") {
      recruitShare = activeBands.length === 0 ? 0.72 : 0.58;
    } else {
      recruitShare = (eraId >= 8 || activeTotalWar) ? 0.66 : (activeBands.length > 0 ? 0.54 : 0.62);
    }

    const minSquad = poolSize >= 4 ? Math.min(poolSize, 4) : Math.min(poolSize, role === "defense" ? poolSize : 3);
    const squadSize = Math.max(minSquad, Math.min(maxSquad, Math.floor(poolSize * recruitShare)));
    const recruited = combinedPool.slice(0, squadSize);

    // Pick commander: prefer the most experienced soldier, else highest brave.
    recruited.sort((a, b) => {
      const aSoldier = a.job === "soldier" ? 1 : 0;
      const bSoldier = b.job === "soldier" ? 1 : 0;
      if (aSoldier !== bSoldier) return bSoldier - aSoldier;
      const braveDiff = (b.personality?.brave ?? 0.5) - (a.personality?.brave ?? 0.5);
      if (Math.abs(braveDiff) > 1e-9) return braveDiff;
      return String(a.id).localeCompare(String(b.id));
    });
    const commander = recruited[0];

    const warbandId = this.nextWarbandId++;
    const formationType = role === "defense" ? "shield" : "wedge";

    const gearStock = {
      swordStock: Math.floor(settlement.stockpile?.weapon_sword ?? 0),
      spearStock: Math.floor(settlement.stockpile?.weapon_spear ?? 0),
      pikeStock: Math.floor(settlement.stockpile?.weapon_pike ?? 0),
      bowStock: Math.floor(settlement.stockpile?.weapon_bow ?? 0),
      shieldStock: Math.floor(settlement.stockpile?.armor_shield ?? 0),
      horseStock: Math.floor(settlement.stockpile?.mount_horse ?? 0),
    };

    recruited.forEach((soldier, idx) => {
      this._equipRecruit(
        soldier,
        idx,
        recruited.length,
        warbandId,
        settlement,
        targetSettlementId,
        role,
        eraId,
        govMods,
        activeWar,
        gearStock
      );
    });



    const targetSettlement = targetSettlementId ? this.sim.settlementSystem.settlements.get(targetSettlementId) : null;
    const marchTarget = targetSettlement ? { ...targetSettlement.center } : { ...settlement.center };

    const activeWarForBand = this.sim.diplomacySystem?.activeWars?.find(w => 
      (w.attackerId === settlementId && w.defenderId === targetSettlementId) ||
      (w.defenderId === settlementId && w.attackerId === targetSettlementId)
    );
    const bandHolyWar = !!(activeWarForBand?.isHolyWar || activeWarForBand?.casusBelli?.includes("Holy War"));

    const wonderMorale = this.sim.civilizationAgeSystem?.getWonderBuffs?.(settlementId)?.moraleBonus || 0;
    const warband = {
      id: warbandId,
      settlementId,
      settlementName: settlement.name,
      bannerColor: settlement.bannerColor || "#ef4444",
      commanderId: commander.id,
      soldiers: recruited.map(a => a.id),
      role, // "assault" or "defense"
      formation: formationType,
      eraId,
      doctrine,
      state: role === "defense" ? "defending" : "marching",
      targetSettlementId,
      marchTarget,
      isHolyWar: bandHolyWar,
      morale: (bandHolyWar ? 120 : 100) + wonderMorale,
      initialSize: recruited.length,
      startedAtTick: this.sim.clock?.tick ?? 0,
      active: true,
      plunderCargo: { food: 0, wood: 0, ore: 0 }
    };

    this.warbands.set(warbandId, warband);
    this._invalidateMilCache();

    // Apply formation offsets
    this.applyFormationPositions(warband);

    if (this.sim.eventBus) {
      this.sim.eventBus.emit("WARBAND_MOBILIZED", {
        warbandId,
        settlementName: settlement.name,
        size: recruited.length,
        role,
        eraId,
        doctrine
      });
    }

    return warband;
  }

  // Mobilize Loyalist and Rebel warbands for a dynastic Succession Crisis
  mobilizeCivilWar(dynasty, claimant, monarch) {
    const settlement = this.sim.settlementSystem?.settlements.get(dynasty.settlementId);
    if (!settlement || !settlement.agentIds || !claimant || !claimant.alive) return null;

    const pool = [];
    for (const aid of settlement.agentIds) {
      const a = this.sim._agentById(aid);
      if (a && a.alive && (a.age || 0) >= 18 && !a.wounded && a.id !== claimant.id && a.id !== monarch?.id && !a.militaryDuty) {
        pool.push(a);
      }
    }
    pool.sort((a, b) => ((b.skills?.combat || 1) + (b.personality?.brave || 0.5)) - ((a.skills?.combat || 1) + (a.personality?.brave || 0.5)) || (a.id - b.id));

    const rebels = [claimant];
    const loyalists = [];
    if (monarch && monarch.alive && !monarch.militaryDuty) loyalists.push(monarch);

    for (let i = 0; i < pool.length && (rebels.length < 4 || loyalists.length < 4); i++) {
      if (i % 2 === 0 && rebels.length < 4) rebels.push(pool[i]);
      else if (loyalists.length < 4) loyalists.push(pool[i]);
    }
    if (loyalists.length === 0 && rebels.length > 1) {
      loyalists.push(rebels.pop());
    }
    if (loyalists.length === 0) return null;

    const eraInfo = this.sim.civilizationAgeSystem?.getEraCombatDoctrine?.(dynasty.settlementId) || { ageId: 1, doctrine: 'skirmish' };
    const eraId = eraInfo.ageId || 1;
    const doctrine = eraInfo.doctrine || 'skirmish';

    const equipSoldier = (soldier, wbId, roleTag, isRebelSide) => {
      soldier.militaryDuty = true;
      soldier.warbandId = wbId;
      soldier.isRebel = isRebelSide;
      if (soldier.job !== 'soldier') {
        this.sim.economySystem?.agentJobs?.set(soldier.id, {
          job: soldier.job || 'unemployed',
          skillLevel: 1,
          experience: 0,
          assignedAt: this.sim.clock.tick
        });
      }
      soldier.job = "soldier";
      soldier.hasWeapon = true;
      soldier.hasShield = eraId <= 5;
      const weaponType = eraId >= 7 ? "rifle" : eraId === 6 ? "musket" : "sword";
      const finalRole = roleTag === "commander" ? "commander" : eraId >= 7 ? "rifleman" : eraId === 6 ? "musketeer" : roleTag;
      soldier.combatRole = finalRole;
      const training = soldier.skills?.combat ?? 1.0;
      const baseDmg = eraId >= 7 ? 42 : eraId === 6 ? 36 : (26 + (eraId - 1) * 2);
      soldier.combat = {
        health: soldier.health ?? 100,
        maxHealth: 100,
        damage: Math.round(baseDmg * (0.85 + 0.15 * training)),
        defense: Math.min(0.65, (eraId >= 7 ? 0.24 : 0.22) + (training - 1) * 0.05),
        range: eraId >= 7 ? 10.5 : eraId === 6 ? 8.5 : 1.9,
        attackCooldown: 0,
        attackSpeed: eraId >= 7 ? 22 : eraId === 6 ? 32 : 30,
        weaponType,
        splashRadius: 0,
        hasShield: eraId <= 5,
        blockChance: eraId <= 5 ? 0.25 : 0.0,
        zealotFervor: false
      };
    };

    const rebelBandId = this.nextWarbandId++;
    rebels.forEach((s, idx) => equipSoldier(s, rebelBandId, idx === 0 ? "commander" : "vanguard", true));
    const rebelBand = {
      id: rebelBandId,
      settlementId: dynasty.settlementId,
      settlementName: `${claimant.name}'s Rebels`,
      bannerColor: "#dc2626",
      commanderId: claimant.id,
      soldiers: rebels.map(a => a.id),
      role: "assault",
      formation: "wedge",
      eraId,
      doctrine,
      state: "defending",
      targetSettlementId: dynasty.settlementId,
      marchTarget: { ...settlement.center },
      isCivilWar: true,
      civilWarSide: "rebel",
      dynastyId: dynasty.id,
      morale: 105,
      initialSize: rebels.length,
      active: true,
      plunderCargo: { food: 0, wood: 0, ore: 0 }
    };
    this.warbands.set(rebelBandId, rebelBand);

    const loyalBandId = this.nextWarbandId++;
    loyalists.forEach((s, idx) => equipSoldier(s, loyalBandId, idx === 0 ? "commander" : "shieldbearer", false));
    const loyalBand = {
      id: loyalBandId,
      settlementId: dynasty.settlementId,
      settlementName: `${settlement.name} Loyalists`,
      bannerColor: settlement.bannerColor || "#38bdf8",
      commanderId: loyalists[0].id,
      soldiers: loyalists.map(a => a.id),
      role: "defense",
      formation: "shield",
      eraId,
      doctrine,
      state: "defending",
      targetSettlementId: dynasty.settlementId,
      marchTarget: { ...settlement.center },
      isCivilWar: true,
      civilWarSide: "loyalist",
      dynastyId: dynasty.id,
      morale: 105,
      initialSize: loyalists.length,
      active: true,
      plunderCargo: { food: 0, wood: 0, ore: 0 }
    };
    this.warbands.set(loyalBandId, loyalBand);

    return { rebelWarbandId: rebelBandId, loyalistWarbandId: loyalBandId };
  }

  demobilizeCivilWar(dynastyId) {
    for (const wb of this.warbands.values()) {
      if (wb.isCivilWar && wb.dynastyId === dynastyId && wb.active) {
        wb.active = false;
        wb.state = "disbanded";
        for (const sId of wb.soldiers) {
          const soldier = this.sim._agentById(sId);
          if (soldier) {
            soldier.militaryDuty = false;
            soldier.warbandId = null;
            soldier.combatRole = null;
            soldier.isRebel = false;
            soldier.maxHealth = 100;
            soldier.health = Math.min(100, soldier.health ?? 100);
            if (soldier.needs) soldier.needs.health = soldier.health;
            if (soldier.combat) {
              soldier.combat.isFlying = false;
              soldier.combat.isArmored = false;
              soldier.combat.maxHealth = 100;
              soldier.combat.health = soldier.health;
            }
            const rec = this.sim.economySystem?.getAgentJob?.(sId);
            if (rec && rec.job !== 'soldier') {
              soldier.job = rec.job;
              soldier.jobTitle = this.sim.economySystem.jobDefinitions[rec.job]?.name || rec.job;
            }
          }
        }
      }
    }
  }

  applyFormationPositions(warband) {
    const commander = this.sim._agentById(warband.commanderId);
    if (!commander || !commander.alive) return;

    const offsets = warband.formation === "shield" ? 
      [[-1, 0], [1, 0], [-2, 0], [2, 0], [0, 1], [-1, 1], [1, 1]] :
      [[0, 0], [-1.5, 1.5], [1.5, 1.5], [-3, 3], [3, 3], [0, 2]];

    let idx = 0;
    for (const soldierId of warband.soldiers) {
      const soldier = this.sim._agentById(soldierId);
      if (soldier && soldier.alive && soldier.id !== commander.id) {
        soldier.formationOffset = offsets[idx % offsets.length];
        idx++;
      }
    }
  }

  // Demobilize warbands for a settlement when peace is signed (front-aware when targetId provided)
  demobilizeSettlement(settlementId, targetId = null) {
    const remainingEnemies = targetId != null
      ? (this.sim.diplomacySystem?.getEnemies?.(settlementId) || []).filter(eid => eid !== targetId)
      : [];

    for (const wb of this.warbands.values()) {
      if (wb.settlementId === settlementId && wb.active && !wb.isCivilWar && !wb.isRebellion) {
        if (targetId != null) {
          const matchesTarget = wb.targetSettlementId === targetId;
          const isIdleDefense = wb.role === "defense" && remainingEnemies.length === 0;
          if (!matchesTarget && !isIdleDefense) continue;
        }
        wb.active = false;
        wb.state = "disbanded";
        for (const sId of wb.soldiers) {
          const soldier = this.sim._agentById(sId);
          if (soldier) {
            soldier.militaryDuty = false;
            soldier.warbandId = null;
            soldier.combatRole = null;
            soldier.embarked = false;
            soldier.vesselId = null;
            soldier.maxHealth = 100;
            soldier.health = Math.min(100, soldier.health ?? 100);
            if (soldier.needs) soldier.needs.health = soldier.health;
            if (soldier.combat) {
              soldier.combat.isFlying = false;
              soldier.combat.isArmored = false;
              soldier.combat.speedMultiplier = 1.0;
              soldier.combat.weaponType = "unarmed";
              soldier.combat.splashRadius = 0;
              soldier.combat.range = 1.8;
              soldier.combat.blockChance = 0;
              soldier.combat.maxHealth = 100;
              soldier.combat.health = soldier.health;
            }
            const rec = this.sim.economySystem?.getAgentJob?.(sId);
            const isProfessional = rec ? rec.job === 'soldier' : soldier.job === 'soldier';
            if (isProfessional) {
              soldier.job = 'soldier';
              soldier.jobTitle = this.sim.economySystem.jobDefinitions?.soldier?.name || 'Soldier';
              if (!rec) {
                this.sim.economySystem?.assignJob?.(soldier, ['soldier']);
              }
            } else if (rec && rec.job !== 'soldier') {
              soldier.job = rec.job;
              soldier.jobTitle = this.sim.economySystem.jobDefinitions[rec.job]?.name || rec.job;
            } else {
              soldier.job = "unemployed";
            }

            const sHome = this.sim.settlementSystem?.settlements.get(settlementId);
            if (sHome?.stockpile && soldier.inventory) {
              for (const gearKey of ['weapon_sword', 'weapon_spear', 'weapon_pike', 'weapon_bow', 'armor_shield', 'mount_horse']) {
                if (soldier.inventory[gearKey]) {
                  sHome.stockpile[gearKey] = (sHome.stockpile[gearKey] || 0) + soldier.inventory[gearKey];
                  delete soldier.inventory[gearKey];
                }
              }
            }
          }
        }
      }
    }
  }

  // Urban rebellion uprisings inside weakened, starving, war-weary, or irradiated settlements
  evaluateRebellions(tick) {
    if (!this.sim.settlementSystem?.settlements || (tick % 50) !== 0) return;
    const settlements = Array.from(this.sim.settlementSystem.settlements.values())
      .filter(s => s && !s.ruined && (s.population || s.agentIds?.size || 0) >= 6)
      .sort((a, b) => a.id - b.id);

    for (const s of settlements) {
      // Skip if an internal conflict is already raging here
      let hasInternalStrife = false;
      for (const wb of this.warbands.values()) {
        if (wb.active && wb.settlementId === s.id && (wb.isCivilWar || wb.isRebellion)) {
          hasInternalStrife = true;
          break;
        }
      }
      if (hasInternalStrife) continue;

      let unrest = 0;
      const drivers = [];
      if (s.tributeTo) {
        unrest += 25;
        drivers.push("Resentment over foreign tribute");
      }
      if (s.status === "annexed") {
        unrest += 15;
        drivers.push("Occupation under foreign governor");
      }
      if ((s.stockpile?.food ?? 20) <= 3) {
        unrest += 25;
        drivers.push("Severe granary famine");
      }
      const maxWear = this.sim.diplomacySystem?.activeWars?.reduce((mx, w) => {
        if (!w.active) return mx;
        if (w.attackerId === s.id || w.defenderId === s.id) {
          return Math.max(mx, w.weariness?.[s.id] || 0);
        }
        return mx;
      }, 0) || 0;
      if (maxWear >= 50) {
        unrest += 25;
        drivers.push(`War exhaustion (${Math.round(maxWear)}%)`);
      }
      const radLevel = s.center ? (this.sim.world?.getRadiation?.(s.center.x, s.center.y) || 0) : 0;
      if (radLevel >= 40) {
        unrest += 25;
        drivers.push("Atomic fallout panic & collapse of order");
      }

      const innMaxLvl = this.sim.getSettlementBuildingBonus?.(s.id, 'inn')?.maxLevel || 0;
      if (innMaxLvl > 0) {
        const calmBonus = 12 + (innMaxLvl - 1) * 6;
        unrest = Math.max(0, unrest - calmBonus);
      }

      if (unrest < 45) continue;
      if (((s.id * 19 + Math.floor(tick / 50)) % 3) !== 0) continue;

      this.spawnUrbanRebellion(s.id, drivers.join(" · "), tick, drivers);
    }
  }

  spawnUrbanRebellion(settlementId, reason = "Popular revolt inside the walls", tick = null, customDrivers = null) {
    const s = this.sim.settlementSystem?.settlements?.get(settlementId);
    if (!s || s.ruined) return null;
    const now = tick ?? (this.sim.clock?.tick ?? 0);

    for (const wb of this.warbands.values()) {
      if (wb.active && wb.settlementId === s.id && (wb.isCivilWar || wb.isRebellion)) {
        return null;
      }
    }

    const drivers = Array.isArray(customDrivers) && customDrivers.length > 0 ? customDrivers : [reason];

    // Gather idle adult rebels + loyalists inside settlement
    const candidates = [];
    for (const aid of s.agentIds || []) {
      const a = this.sim._agentById(aid);
      if (a && a.alive && (a.age || 0) >= 18 && !a.wounded && !a.militaryDuty && a.warbandId == null) {
        candidates.push(a);
      }
    }
    if (candidates.length < 2) return null;
    candidates.sort((a, b) => a.id - b.id);

    const rebels = [];
    const loyalists = [];
    for (let i = 0; i < candidates.length && (rebels.length < 3 || loyalists.length < 3); i++) {
      if (i % 2 === 0 && rebels.length < 3) rebels.push(candidates[i]);
      else if (loyalists.length < 3) loyalists.push(candidates[i]);
    }
    if (rebels.length === 0 || loyalists.length === 0) return null;

    const eraId = this.sim.civilizationAgeSystem?.getSettlementAge?.(s.id)?.ageId || 1;
    const rebelGroupId = `reb_${s.id}_${now}`;
    const outfit = (soldier, wbId, isRebel) => {
      soldier.militaryDuty = true;
      soldier.warbandId = wbId;
      soldier.isRebel = isRebel;
      if (soldier.job !== 'soldier') {
        this.sim.economySystem?.agentJobs?.set(soldier.id, {
          job: soldier.job || 'unemployed',
          skillLevel: 1,
          experience: 0,
          assignedAt: now
        });
      }
      soldier.job = "soldier";
      soldier.hasWeapon = true;
      soldier.hasShield = eraId <= 5;
      const wType = eraId >= 7 ? "rifle" : eraId === 6 ? "musket" : "sword";
      soldier.combatRole = eraId >= 7 ? "rifleman" : eraId === 6 ? "musketeer" : "vanguard";
      soldier.combat = {
        health: soldier.health ?? 100,
        maxHealth: 100,
        damage: eraId >= 7 ? 38 : eraId === 6 ? 32 : 24,
        defense: 0.16,
        range: eraId >= 7 ? 10 : eraId === 6 ? 8 : 1.9,
        attackCooldown: 0,
        attackSpeed: eraId >= 7 ? 24 : 32,
        weaponType: wType,
        splashRadius: 0,
        hasShield: eraId <= 5,
        blockChance: eraId <= 5 ? 0.2 : 0,
        zealotFervor: false
      };
      if (typeof soldier.addLifeEvent === "function") {
        soldier.addLifeEvent(
          "REBELLION",
          isRebel ? `Joined armed uprising in ${s.name}` : `Defended order against rebels in ${s.name}`,
          now,
          isRebel ? "✊" : "🛡️",
          true
        );
      }
    };

    const rebBandId = this.nextWarbandId++;
    rebels.forEach(a => outfit(a, rebBandId, true));
    const rebelWarband = {
      id: rebBandId,
      settlementId: s.id,
      settlementName: `${s.name} Insurgents`,
      bannerColor: "#dc2626",
      commanderId: rebels[0].id,
      soldiers: rebels.map(a => a.id),
      role: "assault",
      formation: "wedge",
      eraId,
      doctrine: "uprising",
      state: "defending",
      targetSettlementId: s.id,
      marchTarget: { ...s.center },
      isRebellion: true,
      rebelGroupId,
      rebelSide: "rebel",
      startedAtTick: now,
      morale: 100,
      initialSize: rebels.length,
      active: true,
      plunderCargo: { food: 0, wood: 0, ore: 0 }
    };
    this.warbands.set(rebBandId, rebelWarband);

    const loyBandId = this.nextWarbandId++;
    loyalists.forEach(a => outfit(a, loyBandId, false));
    this.warbands.set(loyBandId, {
      id: loyBandId,
      settlementId: s.id,
      settlementName: `${s.name} Garrison`,
      bannerColor: s.bannerColor || "#38bdf8",
      commanderId: loyalists[0].id,
      soldiers: loyalists.map(a => a.id),
      role: "defense",
      formation: "shield",
      eraId,
      doctrine: "garrison",
      state: "defending",
      targetSettlementId: s.id,
      marchTarget: { ...s.center },
      isRebellion: true,
      rebelGroupId,
      rebelSide: "loyalist",
      startedAtTick: now,
      morale: 100,
      initialSize: loyalists.length,
      active: true,
      plunderCargo: { food: 0, wood: 0, ore: 0 }
    });

    // Ignite minor street riot sparks
    if (this.sim.world?.startFire && s.center) {
      this.sim.world.startFire(Math.floor(s.center.x + 1), Math.floor(s.center.y), 18);
    }

    const whySummary = drivers.join(" · ");
    if (this.sim.diplomacySystem?.recordDiplomaticEvent) {
      this.sim.diplomacySystem.recordDiplomaticEvent({
        tick: now,
        type: "rebellion",
        outcome: "uprising",
        title: `Urban Rebellion in ${s.name}`,
        what: `Armed insurgents clashed with the town garrison inside ${s.name}.`,
        why: whySummary,
        drivers,
        actors: [s.id],
        actorNames: [s.name],
        x: s.center?.x ?? null,
        y: s.center?.y ?? null
      });
    }
    this.sim.eventBus?.emit("URBAN_REBELLION", {
      settlementId: s.id,
      settlementName: s.name,
      rebels: rebels.length,
      reason: whySummary,
      drivers,
      x: s.center?.x ?? 0,
      y: s.center?.y ?? 0,
      tick: now
    });
    return rebelWarband;
  }

  // Periodic map-edge external raids targeting established settlements
  evaluateExternalRaids(tick) {
    if (!this.sim.world || !this.sim.settlementSystem?.settlements) return;
    if (tick < 500 || (tick - (this.lastExternalRaidTick || 0)) < 520) return;

    const cap = this.sim.maxAgents ?? 420;
    if ((this.sim.agents?.length || 0) >= cap - 8) return;

    let activeRaids = 0;
    for (const wb of this.warbands.values()) {
      if (wb.active && wb.isExternalRaid) activeRaids++;
    }
    if (activeRaids >= 2) return;

    const eligible = Array.from(this.sim.settlementSystem.settlements.values())
      .filter(s =>
        s &&
        !s.ruined &&
        s.center &&
        (s.population || s.agentIds?.size || 0) >= 12 &&
        (tick - (s.foundedAt || 0)) >= 480
      )
      .sort((a, b) => a.id - b.id);
    if (eligible.length === 0) return;

    const target = eligible[Math.floor(tick / 520) % eligible.length];
    this.spawnExternalRaid(target.id, tick);
  }

  spawnExternalRaid(targetSettlementId, tick = null) {
    const target = this.sim.settlementSystem?.settlements?.get(targetSettlementId);
    const world = this.sim.world;
    if (!target || !target.center || target.ruined || !world) return null;

    const now = tick ?? (this.sim.clock?.tick ?? 0);
    const cap = this.sim.maxAgents ?? 420;
    const headRoom = cap - (this.sim.agents?.length || 0);
    if (headRoom <= 0) return null;

    const W = world.width || 160;
    const H = world.height || 160;

    // Pick closest walkable map border coordinate near the target settlement
    let bestEdge = null;
    let bestDistSq = Infinity;
    const checkCandidate = (tx, ty) => {
      if (tx < 2 || ty < 2 || tx >= W - 2 || ty >= H - 2) return;
      if (!world.isWalkable(tx, ty)) return;
      const dx = tx - target.center.x;
      const dy = ty - target.center.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestEdge = { x: tx, y: ty };
      }
    };
    for (let x = 2; x <= W - 3; x += 2) {
      checkCandidate(x, 2);
      checkCandidate(x, H - 3);
    }
    for (let y = 2; y <= H - 3; y += 2) {
      checkCandidate(2, y);
      checkCandidate(W - 3, y);
    }
    if (!bestEdge) return null;

    const clans = [
      "Ironjaw Marauders",
      "Ashland Reavers",
      "Frostfang Corsairs",
      "Crimson Outriders",
      "Thornwood Brigands",
      "Blackcrest Raiders"
    ];
    const clanIndex = Math.abs(Math.floor(now / 280) + target.id) % clans.length;
    const clanName = clans[clanIndex];

    const rawEra = this.sim.civilizationAgeSystem?.getSettlementAge?.(target.id)?.ageId || 1;
    const eraId = Math.min(8, Math.max(1, rawEra));
    const rawRaidSize = 3 + ((Math.floor(now / 280) + target.id) % 3);
    const raidSize = Math.min(headRoom, rawRaidSize);
    if (raidSize <= 0) return null;

    const warbandId = this.nextWarbandId++;
    const raidSid = -(1000 + warbandId);

    const raiders = [];
    for (let i = 0; i < raidSize; i++) {
      let sx = bestEdge.x;
      let sy = bestEdge.y;
      const offsets = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1]];
      const [ox, oy] = offsets[i % offsets.length];
      if (sx + ox >= 2 && sx + ox < W - 2 && sy + oy >= 2 && sy + oy < H - 2 && world.isWalkable(sx + ox, sy + oy)) {
        sx += ox;
        sy += oy;
      }

      const age = 22 + (i % 6);
      const raider = new Agent(sx + 0.5, sy + 0.5, this.sim.idGen, age, world.rng);
      raider.settlementId = null;
      raider.isExternalRaider = true;
      raider.raiderClan = clanName;
      raider.militaryDuty = true;
      raider.warbandId = warbandId;
      raider.job = "soldier";
      raider.jobTitle = "Border Raider";
      raider.age = age;
      raider.lifeStage = "adult";
      raider.health = 110;
      raider.maxHealth = 110;
      raider.needs.health = 110;
      raider.skills.combat = Math.max(raider.skills.combat || 1, 1.4 + eraId * 0.15);

      const weaponType = eraId >= 7 ? "rifle" : eraId === 6 ? "musket" : "sword";
      const dmg = eraId >= 7 ? 38 : eraId === 6 ? 30 : 20 + eraId * 2;
      const range = eraId >= 7 ? 10.0 : eraId === 6 ? 8.0 : 2.0;
      const attackSpeed = eraId >= 7 ? 22 : 30;
      const hasShield = eraId <= 5;

      raider.hasWeapon = true;
      raider.hasShield = hasShield;
      raider.combatRole = i === 0 ? "commander" : (eraId >= 7 ? "rifleman" : eraId === 6 ? "musketeer" : "vanguard");
      raider.combat = {
        health: 110,
        maxHealth: 110,
        damage: dmg,
        defense: 0.14 + Math.min(0.18, eraId * 0.03),
        range,
        attackCooldown: 0,
        attackSpeed,
        weaponType,
        splashRadius: 0,
        hasShield,
        blockChance: hasShield ? 0.2 : 0,
        zealotFervor: false
      };
      raider.inventory = {
        ...raider.inventory,
        wheat: 2,
        ore_iron: 2,
        ...(hasShield ? { armor_shield: 1 } : {}),
        ...(weaponType === "sword" ? { weapon_sword: 1 } : {})
      };

      this.sim.addAgent(raider);
      world.addToSpatialIndex(Math.floor(raider.x), Math.floor(raider.y), raider);
      raiders.push(raider);
    }

    if (raiders.length === 0) return null;

    const warband = {
      id: warbandId,
      settlementId: raidSid,
      settlementName: clanName,
      bannerColor: "#991b1b",
      commanderId: raiders[0].id,
      soldiers: raiders.map(a => a.id),
      role: "assault",
      formation: "wedge",
      eraId,
      doctrine: "raid",
      state: "marching",
      targetSettlementId: target.id,
      marchTarget: { ...target.center },
      isExternalRaid: true,
      raiderClan: clanName,
      raidOrigin: { x: bestEdge.x + 0.5, y: bestEdge.y + 0.5 },
      startedAtTick: now,
      morale: 100,
      initialSize: raiders.length,
      active: true,
      plunderCargo: { food: 0, wood: 0, ore: 0 }
    };

    this.warbands.set(warbandId, warband);
    this._hasExternalRaid = true;
    this._invalidateMilCache();
    this.applyFormationPositions(warband);
    this.lastExternalRaidTick = now;

    if (this.sim.chronicleSystem?.addEntry) {
      this.sim.chronicleSystem.addEntry(
        "EXTERNAL_RAID",
        `🏴 ${clanName} (${raiders.length} raiders) emerged from the border marching on ${target.name}!`
      );
    }
    this.sim.eventBus?.emit("EXTERNAL_RAID_SPAWNED", {
      warbandId,
      clanName,
      targetSettlementId: target.id,
      targetSettlementName: target.name,
      size: raiders.length,
      x: bestEdge.x,
      y: bestEdge.y,
      tick: now
    });
    return warband;
  }

  // Update warfare engine each tick
  update() {
    // 1. Update visual combat effects
    for (let i = this.combatEffects.length - 1; i >= 0; i--) {
      this.combatEffects[i].duration--;
      if (this.combatEffects[i].duration <= 0) {
        this.combatEffects.splice(i, 1);
      }
    }

    // Periodic urban rebellion, external border raid, and wartime defense/reinforcement checks
    const tickNow = this.sim.clock?.tick ?? 0;
    this.evaluateRebellions(tickNow);
    this.evaluateExternalRaids(tickNow);
    if (tickNow > 0 && (tickNow % 25) === 0) {
      this._maintainWartimeMobilization(tickNow);
    }

    // Perf: invalidate the per-tick enemy snapshot cache so the first
    // getAllNearbyEnemies() call of this tick rebuilds it.
    this._enemySnapshot = null;

    // 2. Update active warbands and prune inactive/disbanded entries
    for (const [wbId, warband] of this.warbands.entries()) {
      if (!warband.active) {
        this.warbands.delete(wbId);
        continue;
      }
      this.updateWarband(warband);
    }

    // Step G (presentation bookkeeping only — never read by sim logic):
    // stamp each active warband with its centroid + average morale so the
    // canvas renderer can draw clashing-army markers without scanning
    // soldier rosters every frame. Determinism-safe: purely derived data.
    // Perf: track whether any external raid is active so getAllNearbyEnemies skips
    // scanning warbands when none exist; also compute warband centroids for UI/renderer.
    let hasExt = false;
    for (const wb of this.warbands.values()) {
      if (!wb.active || wb.state === "destroyed") continue;
      if (wb.isExternalRaid) hasExt = true;
      let sx = 0, sy = 0, n = 0;
      for (const sid of wb.soldiers) {
        const a = this.sim._agentById(sid);
        if (a && a.alive) { sx += a.x; sy += a.y; n++; }
      }
      if (n > 0) {
        wb.centroidX = sx / n;
        wb.centroidY = sy / n;
        wb.markerSize = n;
      }
      wb.markerMorale = wb.morale;
    }
    this._hasExternalRaid = hasExt;
  }

  // Build (once per tick) a compact list of combat-capable agents bucketed by
  // settlement. Previously every getAllNearbyEnemies() call scanned the entire
  // roster; with many warbands clashing that was O(warbands x agents) per tick.
  // Bucket order follows this.sim.agents order, so results stay deterministic.
  _getEnemySnapshot() {
    const tickNow = this.sim.clock?.tick ?? 0;
    if (this._enemySnapshot && this._enemySnapshot.tick === tickNow) {
      return this._enemySnapshot;
    }
    const buckets = new Map(); // settlementId -> array of agents (roster order)
    const seenBySid = new Map();
    const agentMap = this.sim.settlementSystem?.agentSettlementMap;
    for (const wb of this.warbands.values()) {
      if (!wb.active || wb.state === "destroyed") continue;
      let arr = buckets.get(wb.settlementId);
      let seen = seenBySid.get(wb.settlementId);
      for (const sId of wb.soldiers) {
        if (seen && seen.has(sId)) continue;
        const a = this.sim._agentById(sId);
        // Only bucket soldiers whose home settlement matches the warband's —
        // exactly the agents the old full-roster filter could return for this
        // sid (agents stamped with a different settlementId belong to another
        // warband's bucket).
        if (!a || !a.alive) continue;
        const home = a.settlementId || (agentMap ? agentMap.get(a.id) : null);
        if (home !== wb.settlementId) continue;
        if (!arr) {
          arr = [];
          seen = new Set();
          buckets.set(wb.settlementId, arr);
          seenBySid.set(wb.settlementId, seen);
        }
        seen.add(sId);
        arr.push(a);
      }
    }
    this._enemySnapshot = { tick: tickNow, buckets };
    return this._enemySnapshot;
  }

  updateWarband(warband) {
    // Filter alive soldiers — perf: O(1) id lookup per soldier instead of a
    // full roster scan (agents.find) for each one. Order preserved.
    const soldiers = warband.soldiers;
    let w = 0;
    for (let i = 0; i < soldiers.length; i++) {
      const a = this.sim._agentById(soldiers[i]);
      if (a && a.alive) soldiers[w++] = soldiers[i];
    }
    if (w < soldiers.length) soldiers.length = w;

    if (soldiers.length === 0) {
      warband.active = false;
      warband.state = "destroyed";
      if (warband.isRebellion) {
        const tickNow = this.sim.clock?.tick ?? 0;
        for (const other of this.warbands.values()) {
          if (other.active && other.isRebellion && other.rebelGroupId === warband.rebelGroupId) {
            other.active = false;
            other.state = "disbanded";
            for (const sid of other.soldiers) {
              const a = this.sim._agentById(sid);
              if (a) {
                a.militaryDuty = false;
                a.warbandId = null;
                a.combatRole = null;
                a.isRebel = false;
                a.maxHealth = 100;
                a.health = Math.min(100, a.health ?? 100);
                if (a.needs) a.needs.health = a.health;
                if (a.combat) { a.combat.isFlying = false; a.combat.isArmored = false; a.combat.maxHealth = 100; a.combat.health = a.health; }
                const rec = this.sim.economySystem?.getAgentJob?.(sid);
                if (rec && rec.job && rec.job !== 'soldier') {
                  a.job = rec.job;
                  a.jobTitle = this.sim.economySystem.jobDefinitions?.[rec.job]?.name || rec.job;
                }
              }
            }
          }
        }
        const st = this.sim.settlementSystem?.settlements?.get(warband.settlementId);
        if (st && warband.rebelSide === "loyalist") {
          // Rebels won! Break tribute/vassalage!
          const hadOverlord = st.tributeTo || st.overlordId;
          st.tributeTo = null;
          st.overlordId = null;
          st.vassalOf = null;
          st.status = "independent";
          if (hadOverlord) {
            this.sim.diplomacySystem?.recordDiplomaticEvent?.({
              tick: tickNow,
              type: "rebellion",
              outcome: "rebel_victory",
              title: `${st.name} Uprising Proclaims Independence`,
              what: `Rebels overthrew the garrison in ${st.name} and threw off foreign tribute.`,
              why: "Garrison defeated during urban uprising.",
              drivers: ["Loyalist garrison wiped out", "Tribute & overlordship abolished"],
              actors: [st.id],
              actorNames: [st.name],
              x: st.center?.x ?? null,
              y: st.center?.y ?? null
            });
          }
        }
      }
      if (warband.isExternalRaid) {
        const tgt = this.sim.settlementSystem?.settlements?.get(warband.targetSettlementId);
        if (warband.targetSettlementId != null) {
          this.demobilizeSettlement(warband.targetSettlementId, warband.settlementId);
        }
        this.sim.chronicleSystem?.addEntry?.(
          "EXTERNAL_RAID_REPELLED",
          `🛡️ Defenders near ${tgt?.name || "the frontier"} wiped out the ${warband.raiderClan || warband.settlementName} raiding party!`
        );
        this.sim.eventBus?.emit("EXTERNAL_RAID_REPELLED", {
          warbandId: warband.id,
          clanName: warband.raiderClan || warband.settlementName,
          targetSettlementId: warband.targetSettlementId,
          targetSettlementName: tgt?.name || null
        });
      }
      return;
    }

    // Timeout safety on rebellions so garrison skirmishes don't stall forever
    if (warband.isRebellion && ((this.sim.clock?.tick ?? 0) - (warband.startedAtTick || 0)) > 160) {
      warband.active = false;
      warband.state = "disbanded";
      for (const sid of soldiers) {
        const a = this.sim._agentById(sid);
        if (a) {
          a.militaryDuty = false;
          a.warbandId = null;
          a.combatRole = null;
          a.isRebel = false;
          a.maxHealth = 100;
          a.health = Math.min(100, a.health ?? 100);
          if (a.needs) a.needs.health = a.health;
          if (a.combat) { a.combat.isFlying = false; a.combat.isArmored = false; a.combat.maxHealth = 100; a.combat.health = a.health; }
          const rec = this.sim.economySystem?.getAgentJob?.(sid);
          if (rec && rec.job && rec.job !== 'soldier') {
            a.job = rec.job;
            a.jobTitle = this.sim.economySystem.jobDefinitions?.[rec.job]?.name || rec.job;
          }
        }
      }
      return;
    }

    // Ensure commander is alive
    let commander = this.sim._agentById(warband.commanderId);
    if (!commander || !commander.alive) {
      const nextLead = this.sim._agentById(soldiers[0]);
      if (nextLead && nextLead.alive) {
        warband.commanderId = nextLead.id;
        commander = nextLead;
      } else {
        warband.active = false;
        return;
      }
    }

    // Rebellions skip home-rout retreat since they fight inside the city
    if (!warband.isRebellion) {
      const routThreshold = warband.isHolyWar ? 15 : 25;
      if (warband.morale <= routThreshold && warband.state !== "retreating") {
        warband.state = "retreating";
        if (this.sim.eventBus) {
          this.sim.eventBus.emit("WARBAND_ROUTED", {
            warbandId: warband.id, settlementName: warband.settlementName
          });
        }
      }
      const initialSize = warband.initialSize ?? warband.soldiers.length;
      if (warband.soldiers.length > 0 && warband.soldiers.length * 3 < initialSize && warband.state !== "retreating") {
        warband.state = "retreating";
      }
    }

    // External raiders and stalled assault expeditions automatically retreat if stalled on campaign
    if (warband.isExternalRaid && warband.state !== "retreating" &&
        ((this.sim.clock?.tick ?? 0) - (warband.startedAtTick || 0)) > 420) {
      warband.state = "retreating";
    } else if (!warband.isRebellion && !warband.isCivilWar && warband.role === "assault" &&
        warband.state === "marching" && warband.startedAtTick != null &&
        ((this.sim.clock?.tick ?? 0) - warband.startedAtTick) > 480) {
      warband.state = "retreating";
      warband.retreatStartedAtTick = this.sim.clock?.tick ?? 0;
    }

    // Phase 3b Step 3: wounded soldiers recover at home. Once the band is
    // back inside its settlement, every wounded man begins a convalescence
    // countdown; when it expires he is healed and returns to full duty.
    if (!warband.isExternalRaid && (warband.state === "defending" || warband.state === "retreating")) {
      const homeW2 = this.sim.settlementSystem.settlements.get(warband.settlementId);
      if (homeW2) {
        for (const sId of warband.soldiers) {
          const wsa = this.sim._agentById(sId);
          if (!wsa || !wsa.alive || !wsa.wounded) continue;
          const dH = Math.hypot(wsa.x - homeW2.center.x, wsa.y - homeW2.center.y);
          if (dH <= 6.0) {
            wsa.woundRecovery = (wsa.woundRecovery ?? 0) + 1;
            if (wsa.woundRecovery >= 150) {
              wsa.wounded = false;
              wsa.woundRecovery = 0;
              // Heal the CANONICAL field too — needs.health is only a mirror
              // rebuilt from agent.health every tick by updateNeeds(), so
              // writing just the mirror was silently overwritten and wounded
              // men never actually recovered to fight strength again.
              wsa.health = Math.max(wsa.health ?? 100, 70);
              wsa.needs.health = wsa.health;
              if (this.sim.eventBus) {
                this.sim.eventBus.emit("SOLDIER_RECOVERED", { agentId: wsa.id });
              }
            }
          }
        }
      }
    }

    // Military supplies consumption: active warband consumes home rations on campaign
    if (this.sim.clock && (this.sim.clock.tick % 15 === 0) &&
        (warband.state === "marching" || warband.state === "engaging" || warband.state === "sieging")) {
      const homeSettlement = this.sim.settlementSystem?.settlements?.get(warband.settlementId);
      if (homeSettlement && homeSettlement.stockpile) {
        const foodCost = Math.max(1, Math.floor(warband.soldiers.length * 0.2));
        if (homeSettlement.stockpile.food >= foodCost) {
          homeSettlement.stockpile.food -= foodCost;
        } else {
          homeSettlement.stockpile.food = 0;
          warband.morale = Math.max(20, (warband.morale ?? 100) - 2);
        }
      }
    }

    // Execute state behavior
    switch (warband.state) {
      case "marching":
        this.handleMarching(warband, commander);
        break;

      case "defending":
        this.handleDefending(warband, commander);
        break;

      case "engaging":
        this.handleEngaging(warband, commander);
        break;

      case "breaching":
        this.handleBreaching(warband, commander);
        break;

      case "sieging":
        this.handleSieging(warband, commander);
        break;

      case "retreating":
        this.handleRetreating(warband, commander);
        break;
    }
  }

  handleMarching(warband, commander) {
    const targetSettlement = this.sim.settlementSystem.settlements.get(warband.targetSettlementId);
    if (!targetSettlement || targetSettlement.ruined || ((targetSettlement.abandonedTicks || 0) > 15 && (targetSettlement.population || targetSettlement.agentIds?.size || 0) === 0)) {
      warband.state = "retreating";
      return;
    }

    // Check if in range of any enemy soldier or blocked by intact city walls (disembarked only)
    if (!warband.embarked) {
      // Check for intact city perimeter walls or closed gates blocking the assault
      const blockingWall = this.sim.fortificationSystem?.findBlockingWallForWarband?.(
        commander.x,
        commander.y,
        warband.targetSettlementId
      );
      let hasArtillery = false;
      let hasTank = false;
      if (blockingWall) {
        for (const sid of warband.soldiers) {
          const s = this.sim._agentById(sid);
          if (!s || !s.alive) continue;
          if (s.combatRole === "artillery") hasArtillery = true;
          if (s.combatRole === "tank") hasTank = true;
        }
        const breachRange = hasArtillery ? 9.5 : hasTank ? 7.5 : 3.2;
        const distToWall = Math.hypot(commander.x - (blockingWall.x + 0.5), commander.y - (blockingWall.y + 0.5));
        const closeEnemy = this.findNearbyEnemy(commander, warband.settlementId, 3.5);
        if (closeEnemy) {
          warband.state = "engaging";
          return;
        }
        if (distToWall <= breachRange) {
          warband.state = "breaching";
          return;
        }
      }

      const nearbyEnemy = this.findNearbyEnemy(commander, warband.settlementId, blockingWall ? 4.5 : 8.0);
      if (nearbyEnemy) {
        warband.state = "engaging";
        return;
      }
    }

    // Check if reached enemy settlement center for siege (muster home defense against ANY approaching invader!)
    const distToCenter = Math.hypot(commander.x - targetSettlement.center.x, commander.y - targetSettlement.center.y);
    if (distToCenter <= 26 && !warband.embarked && !warband.isCivilWar && !warband.isRebellion) {
      this.mobilizeWarband(targetSettlement.id, warband.settlementId, "defense", { emergencyDefense: true });
    }
    if (!warband.isExternalRaid && !warband.isCivilWar && !warband.isRebellion && distToCenter > 10 && warband.soldiers.length <= 2) {
      // Do not march a tiny remnant of 1-2 fighters into a hopeless slaughter — retreat & regroup
      warband.state = "retreating";
      return;
    }
    if (distToCenter < 5.0 && !warband.embarked) {
      warband.state = "sieging";
      return;
    }

    // Amphibious embarkation when crossing rivers or coastal waters
    if (warband.embarked) {
      // Un-embarked air units fly directly toward the target beachhead/city as air cover
      for (const sid of warband.soldiers) {
        const s = this.sim._agentById(sid);
        if (s && s.alive && !s.embarked && (s.combatRole === "plane" || s.combat?.isFlying)) {
          s.moveToward(targetSettlement.center, this.sim.world);
        }
      }
      return; // NavalSystem steers the raid vessel and embarked troops
    }
    if (this.sim.navalSystem?.tryEmbarkWarband(warband, commander, targetSettlement.center)) {
      return;
    }

    // Move commander toward enemy settlement
    commander.moveToward(targetSettlement.center, this.sim.world);

    // Keep squad in formation
    this.keepSquadInFormation(warband, commander);
  }

  handleBreaching(warband, commander) {
    const enemySettlement = this.sim.settlementSystem.settlements.get(warband.targetSettlementId);
    if (!enemySettlement || enemySettlement.ruined || ((enemySettlement.abandonedTicks || 0) > 15 && (enemySettlement.population || enemySettlement.agentIds?.size || 0) === 0)) {
      warband.state = "retreating";
      return;
    }

    const defenders = this.getAllNearbyEnemies(commander, warband.settlementId, 3.5);
    if (defenders.length > 0) {
      warband.state = "engaging";
      return;
    }
    if (!warband.isCivilWar && !warband.isRebellion) {
      this.mobilizeWarband(enemySettlement.id, warband.settlementId, "defense", { emergencyDefense: true });
    }

    const fort = this.sim.fortificationSystem;
    const seg = fort?.findBlockingWallForWarband?.(commander.x, commander.y, warband.targetSettlementId);
    if (!seg) {
      warband.hasRam = true;
      warband.siegeStage = "breach";
      warband.state = "sieging";
      return;
    }

    let hasArtillery = false;
    let isCatapult = false;
    let tankCount = 0;
    let firstTank = null;
    const planes = [];
    let activeSoldiers = 0;
    for (const sid of warband.soldiers) {
      const s = this.sim._agentById(sid);
      if (s && s.alive) {
        activeSoldiers++;
        if (s.combatRole === "artillery") {
          hasArtillery = true;
          if (s.combat?.weaponType === "catapult") isCatapult = true;
        } else if (s.combatRole === "tank") {
          tankCount++;
          if (!firstTank) firstTank = s;
        } else if (s.combatRole === "plane") {
          planes.push(s);
        }
      }
    }

    // Airborne planes fly over enemy walls during a breach to strike defenders inside!
    if (planes.length > 0) {
      const airTargets = this.getAllNearbyEnemies(commander, warband.settlementId, 16.0);
      for (const plane of planes) {
        if (airTargets.length > 0) {
          const tgt = airTargets[0];
          const pDist = Math.hypot(plane.x - tgt.x, plane.y - tgt.y);
          if (pDist <= (plane.combat?.range || 15)) {
            this.executeMeleeAttack(plane, tgt, warband);
          } else {
            plane.moveToward(tgt, this.sim.world);
          }
        } else {
          plane.moveToward(enemySettlement.center, this.sim.world);
        }
      }
    }

    const wallTarget = { x: seg.x + 0.5, y: seg.y + 0.5 };
    const breachRange = hasArtillery ? 9.0 : tankCount > 0 ? 7.0 : 2.8;
    const dist = Math.hypot(commander.x - wallTarget.x, commander.y - wallTarget.y);

    if (dist > breachRange) {
      commander.moveToward(wallTarget, this.sim.world);
      this.keepSquadInFormation(warband, commander);
      return;
    }

    warband.hasRam = true;
    warband.siegeStage = "breach";
    warband.siegeTicks = (warband.siegeTicks || 0) + 1;

    if (hasArtillery) {
      this.combatEffects.push({
        x: wallTarget.x,
        y: wallTarget.y,
        fromX: commander.x,
        fromY: commander.y,
        toX: wallTarget.x,
        toY: wallTarget.y,
        type: isCatapult ? "catapult_boulder" : "artillery_shell",
        duration: isCatapult ? 18 : 14
      });
    }
    if (firstTank) {
      this.combatEffects.push({
        x: wallTarget.x,
        y: wallTarget.y,
        fromX: firstTank.x,
        fromY: firstTank.y,
        toX: wallTarget.x,
        toY: wallTarget.y,
        type: "tank_shell",
        duration: 14
      });
    }

    const wallDmg = Math.max(30, activeSoldiers * 11 + (hasArtillery ? 48 : 22) + (tankCount * 54));
    const res = fort.damageSegment(seg, wallDmg, warband.settlementName, warband);
    if (res?.breached) {
      warband.state = "sieging";
    }
    this.keepSquadInFormation(warband, commander);
  }

  handleDefending(warband, commander) {
    const home = this.sim.settlementSystem.settlements.get(warband.settlementId);
    if (!home) return;

    // Stand down frontier militia once the targeting external raid has disbanded or departed
    if (warband.targetSettlementId != null && warband.targetSettlementId < 0) {
      let raidStillActive = false;
      for (const wb of this.warbands.values()) {
        if (wb.active && wb.isExternalRaid && wb.settlementId === warband.targetSettlementId) {
          raidStillActive = true;
          break;
        }
      }
      if (!raidStillActive) {
        this.demobilizeSettlement(warband.settlementId, warband.targetSettlementId);
        return;
      }
    }

    // Look for hostile attackers near home territory (around commander OR home center/walls)
    const nearbyEnemy =
      this.findNearbyEnemy(commander, warband.settlementId, 20.0) ||
      this.findNearbyEnemy({ id: -1, warbandId: warband.id, x: home.center.x, y: home.center.y }, warband.settlementId, 22.0);
    if (nearbyEnemy) {
      if (Math.hypot(commander.x - nearbyEnemy.x, commander.y - nearbyEnemy.y) > 17.5) {
        commander.moveToward(nearbyEnemy, this.sim.world);
        this.keepSquadInFormation(warband, commander);
      } else {
        warband.state = "engaging";
      }
      return;
    }

    // Guard home center
    const distToCenter = Math.hypot(commander.x - home.center.x, commander.y - home.center.y);
    if (distToCenter > 6.0) {
      commander.moveToward(home.center, this.sim.world);
    }

    this.keepSquadInFormation(warband, commander);
  }

  /**
   * Ensure settlements at war keep strong defense garrisons raised & reinforced,
   * and only dispatch fresh offensive warbands when formidable forces (>=4 fighters)
   * are ready and home is not currently under active siege.
   */
  _maintainWartimeMobilization() {
    const activeWars = this.sim.diplomacySystem?.activeWars;
    const settlements = this.sim.settlementSystem?.settlements;
    if (!activeWars || activeWars.length === 0 || !settlements) return;

    const checkedDefense = new Set();
    for (const w of activeWars) {
      if (!w || !w.active) continue;
      const sA = settlements.get(w.attackerId);
      const sD = settlements.get(w.defenderId);
      if (!sA || !sD || sA.ruined || sD.ruined) continue;

      const pairs = [
        [w.defenderId, w.attackerId, true],
        [w.attackerId, w.defenderId, false],
      ];
      for (const [sid, enemyId, isDefender] of pairs) {
        if (!checkedDefense.has(sid)) {
          checkedDefense.add(sid);
          const s = settlements.get(sid);
          const homeCenter = s?.center;
          let enemyAtGates = false;
          if (homeCenter) {
            for (const wb of this.warbands.values()) {
              if (!wb.active || wb.settlementId === sid) continue;
              if (wb.targetSettlementId === sid || wb.isExternalRaid) {
                const cmd = this.sim._agentById(wb.commanderId);
                if (cmd && cmd.alive && Math.hypot(cmd.x - homeCenter.x, cmd.y - homeCenter.y) <= 28) {
                  enemyAtGates = true;
                  break;
                }
              }
            }
          }
          // Keep strong defender levy raised if besieged OR defender has unassigned pool
          if (isDefender || enemyAtGates) {
            this.mobilizeWarband(sid, enemyId, "defense", { emergencyDefense: enemyAtGates || isDefender });
          }
        }

        // Only mount a new assault expedition if this side has no assault band on this front,
        // is not itself under siege at home, and has >= 4 formidable fighters + viable odds
        let hasAssaultBand = false;
        for (const wb of this.warbands.values()) {
          if (wb.active && !wb.isCivilWar && !wb.isRebellion && wb.settlementId === sid && wb.role === "assault" && wb.targetSettlementId === enemyId) {
            hasAssaultBand = true;
            break;
          }
        }
        if (!hasAssaultBand) {
          const s = settlements.get(sid);
          let underSiegeAtHome = false;
          if (s?.center) {
            const scx = s.center.x, scy = s.center.y;
            for (const wb of this.warbands.values()) {
              if (!wb.active || wb.settlementId !== enemyId || wb.targetSettlementId !== sid) continue;
              const cmd = this.sim._agentById(wb.commanderId);
              if (cmd && cmd.alive) {
                const dx = cmd.x - scx;
                const dy = cmd.y - scy;
                if (dx >= -24 && dx <= 24 && dy >= -24 && dy <= 24 && dx * dx + dy * dy <= 576) {
                  underSiegeAtHome = true;
                  break;
                }
              }
            }
          }
          if (!underSiegeAtHome && (s?.population || s?.agentIds?.size || 0) >= 8) {
            const viability = this.evaluateWarViability(sid, enemyId, { minAssaultSize: 4, minRatio: 0.62 });
            if (viability.viable) {
              this.mobilizeWarband(sid, enemyId, "assault", { requireFormidable: true, minSize: 4 });
            }
          }
        }
      }
    }
  }

  handleEngaging(warband, commander) {
    const searchRadius = (warband.eraId || 1) >= 6 ? 18.0 : 14.0;
    const enemies = this.getAllNearbyEnemies(commander, warband.settlementId, searchRadius);
    if (enemies.length === 0) {
      // Revert to marching or defending
      warband.state = warband.role === "defense" ? "defending" : "marching";
      return;
    }

    const tickNow = this.sim.clock?.tick ?? 0;

    // Collect friendly ranged/mechanized positions for shieldbearer screening
    const rangedAllies = [];
    for (const sid of warband.soldiers) {
      const a = this.sim._agentById(sid);
      if (a && a.alive && !a.wounded && (a.combatRole === "archer" || a.combatRole === "musketeer" || a.combatRole === "rifleman" || a.combatRole === "artillery" || a.combatRole === "tank" || a.combatRole === "plane")) {
        rangedAllies.push(a);
      }
    }

    // Tactical engagement per soldier role
    for (const soldierId of warband.soldiers) {
      const s = this.sim._agentById(soldierId);
      const soldier = (s && s.alive) ? s : null;
      if (!soldier) continue;

      // Wounded soldiers break off the line and limp home slowly (alternate ticks)
      if (soldier.wounded) {
        if ((tickNow & 1) === 0) {
          const homeW = this.sim.settlementSystem.settlements.get(warband.settlementId);
          if (homeW) soldier.moveToward(homeW.center, this.sim.world);
        }
        continue;
      }

      const role = soldier.combatRole || "vanguard";
      const range = soldier.combat?.range ?? 1.9;
      const isPlane = role === "plane" || Boolean(soldier.combat?.isFlying);
      const isTank = role === "tank" || Boolean(soldier.combat?.isArmored);
      const isRangedUnit = role === "archer" || role === "musketeer" || role === "rifleman" || role === "artillery" || isTank || isPlane || range >= 4.0;

      let nearest = null;
      let minDist = Infinity;
      let focusTarget = null;
      let bestFocusScore = Infinity;

      for (const e of enemies) {
        if (!e.alive) continue;
        const eIsFlying = Boolean(e.combatRole === "plane" || e.combat?.isFlying);
        const d = Math.hypot(soldier.x - e.x, soldier.y - e.y);
        if (d < minDist) {
          minDist = d;
          nearest = e;
        }
        // Melee ground troops avoid chasing aircraft when ground enemies are present
        const airPenalty = (!isRangedUnit && eIsFlying) ? 40 : 0;
        // Ranged/modernized units focus-fire wounded enemies inside engagement envelope
        const focusScore = d + airPenalty + ((e.health ?? 100) * (isRangedUnit ? 0.08 : 0.03));
        if (focusScore < bestFocusScore) {
          bestFocusScore = focusScore;
          focusTarget = e;
        }
      }

      if (!nearest) continue;

      if (isRangedUnit) {
        const target = (focusTarget && Math.hypot(soldier.x - focusTarget.x, soldier.y - focusTarget.y) <= range + 2.0)
          ? focusTarget
          : nearest;
        const targetDist = Math.hypot(soldier.x - target.x, soldier.y - target.y);
        const minSafeDist = isPlane ? 5.5 : role === "artillery" ? 4.8 : isTank ? 3.2 : Math.min(4.2, range * 0.45);

        // Tactical standoff: kite backwards if enemies close inside safe range (planes strafe & wheel in flight)
        if (minDist < minSafeDist && this.sim.world) {
          const dx = soldier.x - nearest.x;
          const dy = soldier.y - nearest.y;
          const norm = Math.hypot(dx, dy) || 1;
          const retreatTarget = {
            x: Math.max(2, Math.min(this.sim.world.width - 3, soldier.x + (dx / norm) * (isPlane ? 4.0 : 2.5))),
            y: Math.max(2, Math.min(this.sim.world.height - 3, soldier.y + (dy / norm) * (isPlane ? 4.0 : 2.5)))
          };
          if (isPlane || this.sim.world.isWalkable(Math.floor(retreatTarget.x), Math.floor(retreatTarget.y))) {
            soldier.moveToward(retreatTarget, this.sim.world);
          }
          // Still fire volley / strafing pass if target remains within range
          if (targetDist <= range) {
            this.executeMeleeAttack(soldier, target, warband);
          }
        } else if (targetDist <= range) {
          // Hold tactical firing line & engage
          this.executeMeleeAttack(soldier, target, warband);
        } else {
          // Advance into firing envelope
          soldier.moveToward(target, this.sim.world);
        }
      } else {
        // Shieldbearers screen allies under close threat; vanguard charges nearest
        let engageTarget = focusTarget || nearest;
        if (role === "shieldbearer" && rangedAllies.length > 0) {
          let threatEnemy = null;
          let threatDist = Infinity;
          for (const ally of rangedAllies) {
            const ax = ally.x, ay = ally.y;
            for (const e of enemies) {
              if (!e.alive || e.combatRole === "plane" || e.combat?.isFlying) continue;
              const ex = ax - e.x;
              if (ex <= -4.5 || ex >= 4.5) continue;
              const ey = ay - e.y;
              if (ey <= -4.5 || ey >= 4.5) continue;
              const dToAlly = Math.hypot(ex, ey);
              if (dToAlly < 4.5 && dToAlly < threatDist) {
                threatDist = dToAlly;
                threatEnemy = e;
              }
            }
          }
          if (threatEnemy) engageTarget = threatEnemy;
        }
        const tDist = Math.hypot(soldier.x - engageTarget.x, soldier.y - engageTarget.y);
        if (tDist <= range) {
          this.executeMeleeAttack(soldier, engageTarget, warband);
        } else {
          soldier.moveToward(engageTarget, this.sim.world);
        }
      }
    }
  }

  executeMeleeAttack(attacker, defender, warband) {
    if (!attacker || !defender || !defender.alive) return;
    if (!attacker.combat) attacker.combat = { damage: 18, defense: 0.1, attackCooldown: 0, attackSpeed: 36 };
    if (!defender.combat) defender.combat = { damage: 14, defense: 0.1, attackCooldown: 0, attackSpeed: 36, health: defender.health ?? 100 };

    if (attacker.combat.attackCooldown > 0) {
      attacker.combat.attackCooldown--;
      return;
    }

    attacker.combat.attackCooldown = attacker.combat.attackSpeed || 35;

    // Fighting trains soldiers — combat skill rises with experience
    if (attacker.gainSkill) attacker.gainSkill("combat", 0.02, 5, 1, this.sim.clock?.tick ?? 0);
    const veteranBonus = 1 + Math.min(0.3, ((attacker.skills?.combat ?? 1.0) - 1.0) * 0.1);

    // Commander rally aura (+15% damage within 7 tiles of alive warband commander)
    let rallyBonus = 1.0;
    if (warband?.commanderId && warband.commanderId !== attacker.id) {
      const cmd = this.sim._agentById(warband.commanderId);
      if (cmd && cmd.alive && Math.hypot(attacker.x - cmd.x, attacker.y - cmd.y) <= 7.0) {
        rallyBonus = 1.15;
      }
    }

    // Critical strike & execute bonus vs weakened enemies (< 40 HP)
    const isCrit = this.sim.world.rng.next() < 0.15;
    const executeBonus = (defender.health ?? 100) < 40 ? 4 : 0;
    const critMul = isCrit ? 1.30 : 1.0;

    // Damage formula + tactical weapon matchup multipliers
    const wType = attacker.combat.weaponType || "unarmed";
    const dRole = defender.combatRole || "";
    const dWeapon = defender.combat?.weaponType || "unarmed";
    const defIsMounted = dRole === "cavalry" || dRole === "knight" || dWeapon === "cavalry" || dWeapon === "knight";
    const defIsPike = dRole === "pikeman" || dWeapon === "pike";

    let matchupMul = 1.0;
    // Pikemen & spears counter mounted cavalry/knights cleanly
    if (wType === "pike" && defIsMounted) {
      matchupMul = 1.55;
    } else if (wType === "spear" && defIsMounted) {
      matchupMul = 1.25;
    } else if (wType === "cavalry" || wType === "knight") {
      // Cavalry charge deals heavy shock damage to unbraced targets & exposed archers, blunted by pike walls
      if (defIsPike) matchupMul = 0.85;
      else if (dRole === "archer" && !(defender.combat?.hasShield || defender.hasShield)) matchupMul = 1.45;
      else matchupMul = 1.25;
    } else if ((wType === "bow" || wType === "crossbow" || wType === "sling") && !(defender.combat?.hasShield || defender.hasShield) && dWeapon !== "tank") {
      matchupMul = 1.15;
    }

    const variance = this.sim.world.rng.next() * 4 - 2;
    const rawDmg = (attacker.combat.damage * 0.85 * veteranBonus * rallyBonus * matchupMul + executeBonus + variance) * critMul;
    const def = defender.combat.defense || 0;
    let finalDmg = Math.max(4, Math.round(rawDmg * (1 - def)));

    // Shield deflection / block check (reduced block vs gunfire/artillery/tanks/airstrikes and heavy pike anti-cavalry thrusts)
    const isGunfire = wType === "musket" || wType === "rifle" || wType === "cannon" || wType === "artillery" || wType === "tank" || wType === "plane";
    // Melee ground weapons struggle to hit flying aircraft
    if ((attacker.combat.range ?? 1.9) < 3.0 && (defender.combatRole === "plane" || defender.combat?.isFlying)) {
      finalDmg = Math.max(3, Math.round(finalDmg * 0.4));
    }
    const hasShield = defender.combat?.hasShield || defender.hasShield;
    const rawBlock = defender.combat?.blockChance ?? (hasShield ? 0.25 : 0.0);
    const blockChance = isGunfire ? rawBlock * 0.25 : (wType === "pike" && defIsMounted ? rawBlock * 0.5 : rawBlock);
    const blocked = hasShield && (this.sim.world.rng.next() < blockChance);
    const tickNow = this.sim.clock?.tick ?? 0;

    // Attacker strike lunge + direction telemetry (deterministic, packed into worker frame)
    attacker.combat.isAttacking = true;
    attacker.combat.attackFlashTicks = 10;
    attacker.combat.strikeDir = encodeStrikeDir((defender.x ?? 0) - (attacker.x ?? 0), (defender.y ?? 0) - (attacker.y ?? 0));

    if (!defender.visuals) defender.visuals = { flashRed: 0 };
    defender.visuals.flashRed = blocked ? 2 : (isCrit ? 7 : 5);
    defender.combat.recoilTicks = blocked ? 4 : (isCrit ? 10 : 7);

    if (blocked) {
      finalDmg = Math.max(2, Math.round(finalDmg * 0.5));
      this._pushCombatEffect({
        x: (attacker.x + defender.x) / 2,
        y: (attacker.y + defender.y) / 2,
        fromX: attacker.x,
        fromY: attacker.y,
        toX: defender.x,
        toY: defender.y,
        type: "shield_block",
        duration: 15
      });
      triggerAgentQuip(defender, "blocked", tickNow, attacker.id || 0);
    }

    // Apply damage cleanly and suppress passive regen while in active battle
    defender.health = Math.max(0, (defender.health ?? 100) - finalDmg);
    defender.needs.health = defender.health;
    defender._lastCombatTick = tickNow;
    if (defender.combat) defender.combat.health = defender.health;

    // Visual projectile / clash / artillery / tank / air strike effect
    let fxType = "clash";
    if (wType === "catapult" || wType === "trebuchet") fxType = "catapult_boulder";
    else if (wType === "cannon" || wType === "artillery") fxType = "artillery_shell";
    else if (wType === "tank") fxType = "tank_shell";
    else if (wType === "orbital_striker") fxType = "orbital_beam";
    else if (wType === "plane" || wType === "drone") fxType = "air_strafing";
    else if (wType === "rifle" || wType === "exo_trooper") fxType = "tracer_fire";
    else if (wType === "musket") fxType = "musket_shot";
    else if (wType === "bow" || wType === "crossbow" || wType === "sling") fxType = "arrow";

    if (!blocked) {
      this._pushCombatEffect({
        x: (attacker.x + defender.x) / 2,
        y: (attacker.y + defender.y) / 2,
        fromX: attacker.x,
        fromY: attacker.y,
        toX: defender.x,
        toY: defender.y,
        type: fxType,
        duration: (wType === "catapult" || wType === "trebuchet") ? 20 : (wType === "plane" || wType === "orbital_striker") ? 18 : 15
      });

      // Directional blood splatter + dramatic critical slash sparks on non-blocked hits
      this._pushCombatEffect({
        x: defender.x,
        y: defender.y,
        fromX: attacker.x,
        fromY: attacker.y,
        toX: defender.x,
        toY: defender.y,
        type: "blood_hit",
        duration: isCrit ? 17 : 14
      });

      if (isCrit) {
        this._pushCombatEffect({
          x: defender.x,
          y: defender.y,
          fromX: attacker.x,
          fromY: attacker.y,
          toX: defender.x,
          toY: defender.y,
          type: "crit_slash",
          duration: 16
        });
      }

      // Dry-land knockback on crits, heavy weapons, or lethal blows (never knocks into lakes/water)
      const isHeavyWeapon =
        wType === "knight" || wType === "cavalry" || wType === "axe" || wType === "pike" ||
        wType === "catapult" || wType === "trebuchet" || wType === "tank" || wType === "cannon" || wType === "artillery";
      const isLethalHit = defender.needs.health <= 0;
      const knockDist = isLethalHit ? 0.9 : (isCrit ? 0.8 : (isHeavyWeapon ? 0.55 : 0));
      if (knockDist > 0) {
        const moved = applyCombatKnockback(this.sim, attacker, defender, knockDist);
        if (moved > 0.12) {
          this._pushCombatEffect({
            x: defender.x,
            y: defender.y,
            fromX: attacker.x,
            fromY: attacker.y,
            toX: defender.x,
            toY: defender.y,
            type: "knockback_dust",
            duration: 12
          });
        }
      }

      // Witty speech bubbles (deterministic, rate-limited per agent)
      if (isCrit) {
        triggerAgentQuip(attacker, "crit", tickNow, defender.id || 0);
      } else if (isGunfire || wType === "exo_trooper" || wType === "drone") {
        triggerAgentQuip(attacker, "modern", tickNow, defender.id || 0);
      } else {
        triggerAgentQuip(attacker, "charge", tickNow, defender.id || 0);
      }

      if (defender.needs.health > 0 && defender.needs.health < 35) {
        triggerAgentQuip(defender, "panic", tickNow, attacker.id || 0);
      }
    }

    // Artillery / Cannon / Catapult / Tank / Air Bomb AOE splash damage & blast craters
    const splashRad = attacker.combat.splashRadius || 0;
    if (splashRad > 0) {
      this.combatEffects.push({
        x: defender.x,
        y: defender.y,
        fromX: attacker.x,
        fromY: attacker.y,
        toX: defender.x,
        toY: defender.y,
        type: wType === "plane" ? "bomb_blast" : "explosion",
        duration: 22
      });
      this.sim.world?.addCrater?.(defender.x, defender.y, (wType === "artillery" || wType === "plane") ? 2 : 1, 185);
      if (wType === "artillery" || wType === "tank" || wType === "plane") {
        this.sim.world?.scorchTile?.(Math.floor(defender.x), Math.floor(defender.y), 210);
        // Collateral shell/bomb damage to nearby enemy buildings
        if (Array.isArray(this.sim.buildings)) {
          const bldDmg = wType === "plane" ? 38 : wType === "artillery" ? 35 : 26;
          for (const b of this.sim.buildings) {
            if (!b || !b.complete || b.isRuined) continue;
            if (b.settlementId === warband?.settlementId) continue;
            if (Math.hypot(b.x - defender.x, b.y - defender.y) <= splashRad + 0.8) {
              const ruined = typeof b.applyDamage === 'function'
                ? b.applyDamage(bldDmg, { cause: 'collateral', tick: tickNow })
                : (() => { b.health = Math.max(0, (b.health ?? 100) - bldDmg); return b.health <= 0; })();
              this.sim.world?.startFire?.(Math.floor(b.x), Math.floor(b.y), 25);
              if (ruined || b.health <= 0) {
                b.isRuined = true;
                b.ruinedAtTick = tickNow;
                this.sim._invalidateBuildingCache?.();
              }
              break;
            }
          }
        }
      }
      const nearbyTargets = this.getAllNearbyEnemies(attacker, warband.settlementId, (attacker.combat.range || 12) + splashRad);
      let hitCount = 0;
      const maxSplashHits = wType === "artillery" ? 4 : (wType === "plane" || wType === "tank") ? 3 : 2;
      const splashFactor = wType === "artillery" ? 0.55 : (wType === "plane" || wType === "tank") ? 0.50 : 0.45;
      for (const adj of nearbyTargets) {
        if (!adj.alive || adj.id === defender.id) continue;
        if (Math.hypot(adj.x - defender.x, adj.y - defender.y) <= splashRad) {
          const splashDmg = Math.max(5, Math.round(finalDmg * splashFactor));
          adj.health = Math.max(0, (adj.health ?? 100) - splashDmg);
          adj.needs.health = adj.health;
          adj._lastCombatTick = tickNow;
          if (adj.combat) adj.combat.health = adj.health;
          if (adj.needs.health <= 0) {
            this._recordCombatKill(attacker, adj, warband);
          }
          if (++hitCount >= maxSplashHits) break;
        }
      }
    }

    const woundLimit = defender.combat?.isArmored ? 32 : 40;
    if (defender.needs.health <= 0) {
      this._recordCombatKill(attacker, defender, warband);
    } else if (defender.alive && defender.militaryDuty && defender.health < woundLimit) {
      // Surviving gravely wounded soldiers limp off the line (or get captured as POW)
      defender.wounded = true;
      const vBand = this.warbands.get(defender.warbandId);
      if (vBand) vBand.morale = Math.max(0, vBand.morale - 2);

      if (!defender.captive && (this.sim._rng().next() < 0.30)) {
        defender.captive = true;
        defender.prisonerOf = warband.settlementId;
        defender.militaryDuty = false;
        defender.combatRole = null;
        const rec = this.sim.economySystem?.getAgentJob?.(defender.id);
        if (rec && rec.job && rec.job !== 'soldier') {
          defender.job = rec.job;
          defender.jobTitle = this.sim.economySystem.jobDefinitions?.[rec.job]?.name || rec.job;
        }
        defender.addLifeEvent?.("CAPTIVE", `Wounded and captured by ${warband.settlementName}`, tickNow, "⛓️", true);
        if (this.sim.eventBus) {
          this.sim.eventBus.emit("SOLDIER_CAPTURED", {
            agentId: defender.id,
            captorSettlementId: warband.settlementId
          });
        }
      }

      if (this.sim.eventBus && !defender._woundEventSent) {
        defender._woundEventSent = true;
        defender.addLifeEvent?.("WOUND", `Gravely wounded in action under ${vBand?.settlementName || "arms"}`, tickNow, "🩹", false);
        this.sim.eventBus.emit("SOLDIER_WOUNDED", {
          agentId: defender.id, warbandId: defender.warbandId
        });
      }
    }
  }

  _recordCombatKill(attacker, defender, warband) {
    if (!defender || !defender.alive) return;
    defender.alive = false;
    defender.deathCause = "combat";
    defender.health = 0;
    defender.needs.health = 0;

    const tickNow = this.sim.clock?.tick ?? 0;
    if (attacker) {
      attacker.kills = (attacker.kills || 0) + 1;
      attacker.battlesFought = (attacker.battlesFought || 0) + 1;
      if (!attacker.epithet) {
        if (attacker.kills >= 5) attacker.epithet = "the Dreaded";
        else if (attacker.kills >= 3) attacker.epithet = "the Slayer";
        else if (attacker.kills >= 2) attacker.epithet = "the Fierce";
        else attacker.epithet = "the Blooded";
      }
      if (attacker.kills >= 3 && !attacker.legendaryWeapon) {
        const relicNames = ["Oathkeeper", "Dawnbreaker", "Bloodthorn", "Ashfang", "Kingsbane", "Ironcrown", "Stormbrand", "Grimfang"];
        attacker.legendaryWeapon = relicNames[(Number(attacker.id) || 0) % relicNames.length];
        attacker.addLifeEvent?.("RELIC", `Forged famed relic ${attacker.legendaryWeapon} in battle`, tickNow, "🗡️", true);
      }
    }
    defender.battlesFought = (defender.battlesFought || 0) + 1;

    // Scavengable gear left behind on the field
    const droppedPile = this.sim.dropInventoryOnGround(defender, { forceWarSpoils: true });

    // Field battle plunder onto warband cargo + war ledger
    let fieldSpoils = 0;
    if (warband && !warband.isRebellion && defender.militaryDuty) {
      warband.plunderCargo = warband.plunderCargo || { food: 0, wood: 0, ore: 0 };
      const spoilFood = 1;
      const spoilOre = defender.hasWeapon ? 1 : 0;
      warband.plunderCargo.food = (warband.plunderCargo.food || 0) + spoilFood;
      if (spoilOre > 0) warband.plunderCargo.ore = (warband.plunderCargo.ore || 0) + spoilOre;
      fieldSpoils = spoilFood + spoilOre;
    }

    // Civil war casualty tracking & immediate resolution if claimant/monarch fell
    if (warband?.isCivilWar && this.sim.dynastySystem) {
      const dyn = this.sim.dynastySystem.dynasties.get(warband.dynastyId);
      if (dyn?.civilWar?.active) {
        if (warband.civilWarSide === "rebel") dyn.civilWar.loyalistCasualties = (dyn.civilWar.loyalistCasualties || 0) + 1;
        else dyn.civilWar.rebelCasualties = (dyn.civilWar.rebelCasualties || 0) + 1;

        if (defender.id === dyn.civilWar.claimantId) {
          this.sim.dynastySystem.resolveCivilWar(dyn, "loyalist_victory");
        } else if (defender.id === dyn.monarchId) {
          this.sim.dynastySystem.resolveCivilWar(dyn, "usurpation");
        }
      }
    }

    // Morale swing
    const killerBand = attacker?.warbandId ? this.warbands.get(attacker.warbandId) : warband;
    const victimBand = defender.warbandId ? this.warbands.get(defender.warbandId) : null;
    if (killerBand) killerBand.morale = Math.min(100, (killerBand.morale ?? 100) + 4);
    if (victimBand) victimBand.morale = Math.max(0, (victimBand.morale ?? 100) - 6);

    // Record war casualty, loot & weariness
    let battleName = warband?.isRebellion ? `Street Clashes of ${warband.settlementName}` : "the Front Line";
    if (this.sim.diplomacySystem && warband && !warband.isRebellion && !warband.isExternalRaid && !defender.isExternalRaider) {
      const defenderSettlementId = this.sim.settlementSystem.getAgentSettlement(defender.id)?.id;
      const war = this.sim.diplomacySystem.activeWars.find(w =>
        (w.attackerId === warband.settlementId && w.defenderId === defenderSettlementId) ||
        (w.defenderId === warband.settlementId && w.attackerId === defenderSettlementId)
      );
      if (war && defenderSettlementId) {
        war.casualties[defenderSettlementId] = (war.casualties[defenderSettlementId] || 0) + 1;
        if (fieldSpoils > 0) {
          war.plundered = war.plundered || { food: 0, wood: 0, ore: 0 };
          war.plundered.food = (war.plundered.food || 0) + 1;
          if (fieldSpoils > 1) war.plundered.ore = (war.plundered.ore || 0) + 1;
          war.plunderedBy = war.plunderedBy || {};
          war.plunderedBy[warband.settlementId] = (war.plunderedBy[warband.settlementId] || 0) + fieldSpoils;
        }
        war.weariness = war.weariness || {};
        const killWeariness = (war.totalWar || (warband.eraId || 1) >= 8) ? 8 : 12;
        war.weariness[defenderSettlementId] = (war.weariness[defenderSettlementId] || 0) + killWeariness;
        war.frontLine = { x: defender.x, y: defender.y, tick: tickNow };
        const defSet = this.sim.settlementSystem.settlements.get(defenderSettlementId);
        const attSet = this.sim.settlementSystem.settlements.get(warband.settlementId);
        battleName = this.generateBattleName(defSet, attSet, defender.x, defender.y, war.battles.length);
        war.battles.push({
          name: battleName,
          tick: tickNow,
          eraId: warband.eraId || 1,
          x: defender.x,
          y: defender.y,
          casualties: war.casualties[defenderSettlementId]
        });
        if (war.battles.length > 50) war.battles.splice(0, war.battles.length - 50);

        const totalWarDead = (war.casualties[war.attackerId] || 0) + (war.casualties[war.defenderId] || 0);
        if ((totalWarDead >= 3 && (totalWarDead % 3) === 0) || defender.id === victimBand?.commanderId) {
          this.sim.world?.addSkullMonument?.(battleName, defender.x, defender.y, 1, "battle", tickNow);
        }
        if (attSet && defender.id === victimBand?.commanderId) {
          if (!attSet.stats) {
            attSet.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: attSet.population || 0 };
          }
          attSet.stats.battlesWon = (attSet.stats.battlesWon || 0) + 1;
        }
      }
    }
    if ((droppedPile || fieldSpoils > 0) && this.combatEffects.length < 44) {
      const totalAmt = Math.max(fieldSpoils, droppedPile?.total?.() || 0);
      this.combatEffects.push({
        x: defender.x,
        y: defender.y,
        type: "loot",
        label: totalAmt > 0 ? `+${totalAmt} Spoils` : "Spoils",
        duration: 24
      });
    }

    attacker?.addLifeEvent?.("KILL", `Slew ${defender.name} at ${battleName}`, tickNow, "🩸", attacker.kills === 1 || attacker.kills >= 3);
    defender.addLifeEvent?.("DEATH", `Fell in combat vs ${attacker?.name || "enemy forces"} at ${battleName}`, tickNow, "💀", true);

    if (this.sim.eventBus) {
      this.sim.eventBus.emit("COMBAT_KILL", {
        killerId: attacker?.id ?? null,
        killerName: attacker?.name || warband?.settlementName || "Raiders",
        killerEpithet: attacker?.epithet || null,
        victimId: defender.id,
        victimName: defender.name,
        victimSettlementId: this.sim.settlementSystem.getAgentSettlement(defender.id)?.id,
        battleName,
        x: defender.x,
        y: defender.y
      });
    }

    if (attacker) {
      triggerAgentQuip(attacker, "victory", tickNow, defender.id || 0);
    }

    this._pushCombatEffect({
      x: defender.x,
      y: defender.y,
      fromX: attacker?.x ?? defender.x,
      fromY: attacker?.y ?? defender.y,
      toX: defender.x,
      toY: defender.y,
      type: "casualty_splatter",
      duration: 24
    });

    this._pushCombatEffect({
      x: defender.x,
      y: defender.y,
      type: "casualty",
      duration: 25
    });
  }

  handleSieging(warband, commander) {
    const enemySettlement = this.sim.settlementSystem.settlements.get(warband.targetSettlementId);
    if (!enemySettlement || enemySettlement.ruined) {
      warband.state = "retreating";
      return;
    }

    // Check if enemy defenders attack us
    const defenders = this.getAllNearbyEnemies(commander, warband.settlementId, 10.0);
    if (defenders.length > 0) {
      warband.state = "engaging";
      return;
    }

    // External map-edge raiders plunder supplies quickly and flee toward the border (never annex/raze)
    if (warband.isExternalRaid) {
      const stock = enemySettlement.stockpile;
      const stolenFood = stock ? Math.min(10, Math.floor((stock.food || 0) * 0.35)) : 0;
      const stolenWood = stock ? Math.min(6, Math.floor((stock.wood || 0) * 0.25)) : 0;
      const stolenOre = stock ? Math.min(5, Math.floor((stock.ore || 0) * 0.3)) : 0;
      if (stock) {
        stock.food = Math.max(0, (stock.food || 0) - stolenFood);
        stock.wood = Math.max(0, (stock.wood || 0) - stolenWood);
        stock.ore = Math.max(0, (stock.ore || 0) - stolenOre);
      }
      warband.plunderCargo = warband.plunderCargo || { food: 0, wood: 0, ore: 0 };
      warband.plunderCargo.food = (warband.plunderCargo.food || 0) + stolenFood;
      warband.plunderCargo.wood = (warband.plunderCargo.wood || 0) + stolenWood;
      warband.plunderCargo.ore = (warband.plunderCargo.ore || 0) + stolenOre;
      const totalStolen = stolenFood + stolenWood + stolenOre;
      if (totalStolen > 0 && this.combatEffects.length < 44) {
        this.combatEffects.push({
          x: enemySettlement.center.x,
          y: enemySettlement.center.y,
          type: "loot",
          label: `+${totalStolen} Raided`,
          duration: 28
        });
      }
      this.sim.eventBus?.emit("SETTLEMENT_PLUNDERED", {
        attackerName: warband.settlementName,
        defenderName: enemySettlement.name,
        food: stolenFood,
        wood: stolenWood,
        ore: stolenOre
      });
      if (totalStolen > 0 && this.sim.chronicleSystem?.addEntry) {
        this.sim.chronicleSystem.addEntry(
          "EXTERNAL_RAID_PLUNDER",
          `🏴 ${warband.raiderClan || warband.settlementName} pillaged ${totalStolen} crates from ${enemySettlement.name} and fled toward the frontier!`
        );
      }
      warband.state = "retreating";
      return;
    }

    let hasArtillery = false;
    let isCatapult = false;
    let hasTank = false;
    let hasPlane = false;
    for (const sid of warband.soldiers) {
      const s = this.sim._agentById(sid);
      if (!s || !s.alive) continue;
      if (s.combatRole === "artillery") {
        hasArtillery = true;
        if (s.combat?.weaponType === "catapult" || s.combat?.weaponType === "trebuchet") isCatapult = true;
      } else if (s.combatRole === "tank") {
        hasTank = true;
      } else if (s.combatRole === "plane" || s.combat?.isFlying) {
        hasPlane = true;
      }
    }

    const activeWarForSiege = this.sim.diplomacySystem?.activeWars?.find(w =>
      (w.attackerId === warband.settlementId && w.defenderId === enemySettlement.id) ||
      (w.defenderId === warband.settlementId && w.attackerId === enemySettlement.id)
    );
    const warbandEraId = warband.eraId || this.sim.civilizationAgeSystem?.getSettlementAge?.(warband.settlementId)?.ageId || 1;
    const isDevastatingSiege = Boolean(activeWarForSiege?.totalWar) || warbandEraId >= 8;
    const hasHeavySupport = hasArtillery || hasTank || hasPlane;

    // Multi-stage siege progression (accelerated with artillery, tanks, and air bombing runs)
    warband.siegeTicks = (warband.siegeTicks || 0) + (hasHeavySupport ? 2 : 1);
    if (hasArtillery) {
      this.combatEffects.push({
        x: enemySettlement.center.x,
        y: enemySettlement.center.y,
        type: "explosion",
        duration: 20
      });
      this.combatEffects.push({
        x: commander.x,
        y: commander.y,
        fromX: commander.x,
        fromY: commander.y,
        toX: enemySettlement.center.x,
        toY: enemySettlement.center.y,
        type: isCatapult ? "catapult_boulder" : "artillery_shell",
        duration: isCatapult ? 20 : 15
      });
      this.sim.world?.addCrater?.(enemySettlement.center.x, enemySettlement.center.y, isDevastatingSiege ? 2 : 1, isDevastatingSiege ? 220 : 170);
    }
    if (hasTank) {
      this.combatEffects.push({
        x: enemySettlement.center.x,
        y: enemySettlement.center.y,
        fromX: commander.x,
        fromY: commander.y,
        toX: enemySettlement.center.x,
        toY: enemySettlement.center.y,
        type: "tank_shell",
        duration: 15
      });
    }
    if (hasPlane) {
      this.combatEffects.push({
        x: enemySettlement.center.x,
        y: enemySettlement.center.y,
        fromX: commander.x,
        fromY: commander.y,
        toX: enemySettlement.center.x,
        toY: enemySettlement.center.y,
        type: "bomb_blast",
        duration: 22
      });
      this.sim.world?.addCrater?.(enemySettlement.center.x, enemySettlement.center.y, 2, 200);
    }

    if (warband.siegeTicks < 3) {
      warband.siegeStage = "encirclement";
    } else if (warband.siegeTicks < 6) {
      warband.siegeStage = "breach";
      warband.hasRam = true;
    } else {
      warband.siegeStage = "assault";
    }

    const victorSettlement = this.sim.settlementSystem?.settlements?.get(warband.settlementId);
    const victorBell = victorSettlement?.culture?.values?.belligerence ?? 0.4;
    const war = activeWarForSiege;
    const isHolyWar = Boolean(war?.isHolyWar || warband.isHolyWar);
    const isConquest = Boolean(war?.goal === "conquest" || war?.isConquest || warband.isConquest);
    const warKey = Math.abs(
      ((war?.id ?? 0) * 17) +
      ((warband.id ?? 0) * 13) +
      ((warband.settlementId ?? 0) * 7) +
      ((enemySettlement.id ?? 0) * 11)
    );
    const shouldCapture = !isHolyWar && (
      isConquest ||
      !war ||
      victorBell >= 0.35 ||
      (warKey % 4 !== 0)
    );
    const shouldPillage = Boolean(
      warband.forcePillage ||
      war?.goal === "pillage" ||
      (!shouldCapture && victorBell >= 0.72) ||
      (victorBell >= 0.85 && (warKey % 4 === 0)) ||
      (isDevastatingSiege && victorBell >= 0.78 && (warKey % 5 === 0))
    );

    // Storming/bombardment inflicts garrison & defender fatalities during breach/assault,
    // sparing remaining civilians when capturing rather than wiping out the town
    if (warband.siegeTicks >= 4 && enemySettlement.agentIds && enemySettlement.agentIds.size > 0) {
      let aliveDefenders = 0;
      for (const did of enemySettlement.agentIds) {
        const v = this.sim._agentById(did);
        if (v && v.alive) aliveDefenders++;
      }
      const minSurvivors = shouldPillage ? 0 : 2;
      let stormKills = 0;
      const maxStormKills = isDevastatingSiege ? (hasHeavySupport ? 4 : 3) : (hasArtillery ? 2 : 1);
      for (const did of enemySettlement.agentIds) {
        if (stormKills >= maxStormKills || aliveDefenders <= minSurvivors) break;
        const victim = this.sim._agentById(did);
        if (victim && victim.alive && (victim.age ?? 20) >= 16) {
          this._recordCombatKill(commander, victim, warband);
          stormKills++;
          aliveDefenders--;
        }
      }
    }

    // Requisition war supplies (light levy on clean capture, heavy sack when pillaging)
    if (enemySettlement.stockpile) {
      const plunderShare = shouldPillage ? (isDevastatingSiege ? 0.55 : 0.4) : 0.15;
      const stolenFood = Math.min(shouldPillage ? (isDevastatingSiege ? 24 : 15) : 8, Math.floor((enemySettlement.stockpile.food || 0) * plunderShare));
      const stolenWood = Math.min(shouldPillage ? (isDevastatingSiege ? 20 : 12) : 6, Math.floor((enemySettlement.stockpile.wood || 0) * plunderShare));
      const stolenOre = Math.min(shouldPillage ? (isDevastatingSiege ? 16 : 10) : 5, Math.floor((enemySettlement.stockpile.ore || 0) * plunderShare));

      enemySettlement.stockpile.food = Math.max(0, (enemySettlement.stockpile.food || 0) - stolenFood);
      enemySettlement.stockpile.wood = Math.max(0, (enemySettlement.stockpile.wood || 0) - stolenWood);
      enemySettlement.stockpile.ore = Math.max(0, (enemySettlement.stockpile.ore || 0) - stolenOre);

      // Phase 3b Step 4: plunder cargo is carried by the warband on wagons and
      // unloaded only when safely returning to home territory.
      warband.plunderCargo = warband.plunderCargo || { food: 0, wood: 0, ore: 0 };
      warband.plunderCargo.food = (warband.plunderCargo.food || 0) + stolenFood;
      warband.plunderCargo.wood = (warband.plunderCargo.wood || 0) + stolenWood;
      warband.plunderCargo.ore = (warband.plunderCargo.ore || 0) + stolenOre;

      const totalStolen = stolenFood + stolenWood + stolenOre;
      if (activeWarForSiege && totalStolen > 0) {
        activeWarForSiege.plundered = activeWarForSiege.plundered || { food: 0, wood: 0, ore: 0 };
        activeWarForSiege.plundered.food = (activeWarForSiege.plundered.food || 0) + stolenFood;
        activeWarForSiege.plundered.wood = (activeWarForSiege.plundered.wood || 0) + stolenWood;
        activeWarForSiege.plundered.ore = (activeWarForSiege.plundered.ore || 0) + stolenOre;
        activeWarForSiege.plunderedBy = activeWarForSiege.plunderedBy || {};
        activeWarForSiege.plunderedBy[warband.settlementId] = (activeWarForSiege.plunderedBy[warband.settlementId] || 0) + totalStolen;
      }
      if (totalStolen > 0 && this.combatEffects.length < 44) {
        this.combatEffects.push({
          x: enemySettlement.center.x,
          y: enemySettlement.center.y,
          type: "loot",
          label: shouldPillage ? `+${totalStolen} Plunder` : `🏛️ Captured`,
          duration: 28
        });
      }

      // Retaliatory casus belli / resource grievance
      if (this.sim.diplomacySystem) {
        this.sim.diplomacySystem.addGrievance(
          enemySettlement.id,
          warband.settlementId,
          shouldPillage ? "Stockpile Sacked & Plundered" : "City Captured & Requisitioned",
          shouldPillage ? 18 : 12
        );
      }

      if (this.sim.eventBus) {
        this.sim.eventBus.emit("SETTLEMENT_PLUNDERED", {
          attackerName: warband.settlementName,
          defenderId: enemySettlement.id,
          defenderName: enemySettlement.name,
          food: stolenFood,
          wood: stolenWood,
          ore: stolenOre,
          mode: shouldPillage ? "pillage" : "capture"
        });
      }

      // Pillaging (burning buildings & scorching earth) only happens on brutal sacks/raids, not normal captures
      const world = this.sim.world;
      if (shouldPillage && world.startFire) {
        let burned = 0;
        const maxBurn = isDevastatingSiege ? 8 : 5;
        const burnRadius = isDevastatingSiege ? 16 : 14;
        const burnDmg = isDevastatingSiege ? 80 : 45;
        for (const b of this.sim.buildings) {
          if (!b.complete || b.isRuined || (b.health !== undefined && b.health <= 0)) continue;
          const d = Math.hypot(b.x - enemySettlement.center.x, b.y - enemySettlement.center.y);
          if (d < burnRadius && burned < maxBurn) {
            const pillageRuined = typeof b.applyDamage === 'function'
              ? b.applyDamage(burnDmg, { cause: 'pillage', tick: this.sim.clock.tick })
              : (() => { b.health = Math.max(0, (b.health ?? 100) - burnDmg); return b.health <= 0; })();
            world.startFire(Math.floor(b.x), Math.floor(b.y), isDevastatingSiege ? 55 : 40);
            if (world.scorchTile) world.scorchTile(Math.floor(b.x), Math.floor(b.y), 240);
            if (pillageRuined || b.health <= 0) {
              b.isRuined = true;
              b.health = 0;
              b.ruinedAtTick = this.sim.clock.tick;
              this.sim._invalidateBuildingCache?.();
              if (this.sim.eventBus) {
                this.sim.eventBus.emit("BUILDING_PILLAGED", {
                  settlementId: enemySettlement.id,
                  buildingId: b.id,
                  buildingType: b.buildingType,
                  attacker: warband.settlementName
                });
              }
            }
            burned++;
          }
        }
        // Ground fires and scorched earth around the center as well
        const ccx = Math.floor(enemySettlement.center.x);
        const ccy = Math.floor(enemySettlement.center.y);
        world.startFire(ccx + 1, ccy, 35);
        world.startFire(ccx, ccy + 1, 35);
        if (world.scorchTile) {
          world.scorchTile(ccx, ccy, 220);
          world.scorchTile(ccx + 1, ccy, 200);
          world.scorchTile(ccx, ccy + 1, 200);
        }
        if (this.sim.eventBus) {
          this.sim.eventBus.emit("SETTLEMENT_BURNED", {
            attackerName: warband.settlementName,
            defenderId: enemySettlement.id,
            defenderName: enemySettlement.name
          });
        }
      }

      // Phase 3b Step 6 & 7: weariness from sacking + Holy War temple desecration
      const war = activeWarForSiege;

      if (war) {
        war.weariness = war.weariness || {};
        war.weariness[enemySettlement.id] = (war.weariness[enemySettlement.id] || 0) + (shouldPillage ? 22 : 18);
      }

      // Holy War temple desecration
      if (warband.isHolyWar) {
        for (const b of this.sim.buildings) {
          if (b.complete && b.buildingType === "temple" && (b.health === undefined || b.health > 0)) {
            const d = Math.hypot(b.x - enemySettlement.center.x, b.y - enemySettlement.center.y);
            if (d < 15) {
              b.health = 0;
              b.isRuined = true;
              b.ruinedAtTick = this.sim.clock.tick;
              b.destroyedByCause = "holy_war";
              this.sim._invalidateBuildingCache?.();
              world.startFire(Math.floor(b.x), Math.floor(b.y), 45);
              if (this.sim.eventBus) {
                this.sim.eventBus.emit("TEMPLE_DESECRATED", {
                  settlementId: enemySettlement.id,
                  templeId: b.id,
                  desecrator: warband.settlementName
                });
              }
              if (this.sim.chronicleSystem?.addEntry) {
                this.sim.chronicleSystem.addEntry(
                  "TEMPLE_DESECRATED",
                  `🔥 The sacred Temple of ${enemySettlement.name} was desecrated and destroyed by holy crusaders from ${warband.settlementName}!`
                );
              }
              if (enemySettlement.agentIds) {
                for (const aid of enemySettlement.agentIds) {
                  const a = this.sim._agentById(aid);
                  if (a && a.alive && a.religion) {
                    a.religion.faith = Math.max(0, a.religion.faith - 25);
                    if (a.needs?.morale) a.needs.morale = Math.max(0, a.needs.morale - 20);
                  }
                }
              }
              break;
            }
          }
        }
      }

      let defenderPop = 0;
      if (enemySettlement.agentIds) {
        for (const id of enemySettlement.agentIds) {
          const a = this.sim._agentById(id);
          if (a && a.alive) defenderPop++;
        }
      }

      if (this.sim.eventBus) {
        this.sim.eventBus.emit("TOWN_CAPITULATED", {
          attackerName: warband.settlementName,
          defenderName: enemySettlement.name,
          settlementId: enemySettlement.id
        });
      }

      if (defenderPop === 0 && (shouldPillage || isDevastatingSiege)) {
        // Total War pillage/annihilation: empty city wiped out into ruins
        enemySettlement.ruined = true;
        enemySettlement.tier = "Ruins";
        enemySettlement.tierIcon = "🏚️";
        enemySettlement.status = "ruined";
        enemySettlement.name = "Ruins of " + enemySettlement.name.replace(/^Ruins of /, "");
        enemySettlement.abandonedTicks = 120;
        enemySettlement.leadership = null;

        // Destroy all buildings in the settlement into ruins
        if (this.sim.buildings) {
          for (const b of this.sim.buildings) {
            const d = Math.hypot(b.x - enemySettlement.center.x, b.y - enemySettlement.center.y);
            if (d <= 18) {
              b.health = 0;
              b.isRuined = true;
              b.ruinedAtTick = this.sim.clock.tick;
              this.sim._invalidateBuildingCache?.();
              if (world.scorchTile) world.scorchTile(Math.floor(b.x), Math.floor(b.y), 255);
              if (world.startFire) world.startFire(Math.floor(b.x), Math.floor(b.y), 45);
            }
          }
        }

        // Remaining resources plundered & incinerated
        if (enemySettlement.stockpile) {
          enemySettlement.stockpile.food = 0;
          enemySettlement.stockpile.wood = 0;
          enemySettlement.stockpile.ore = 0;
        }

        // Scorch and crater the entire settlement ground + stamp city ruin monument
        const ccx = Math.floor(enemySettlement.center.x);
        const ccy = Math.floor(enemySettlement.center.y);
        enemySettlement.collapseReason = `Razed to total ruin by ${warband.settlementName}`;
        enemySettlement.ruinsTicks = Math.max(enemySettlement.ruinsTicks || 0, 25);
        for (let dy = -6; dy <= 6; dy++) {
          for (let dx = -6; dx <= 6; dx++) {
            if (dx * dx + dy * dy <= 36 && world.scorchTile) {
              world.scorchTile(ccx + dx, ccy + dy, 200);
            }
          }
        }
        world.addCrater?.(ccx, ccy, 2, 200);
        world.addSkullMonument?.(
          enemySettlement.name,
          ccx,
          ccy,
          Math.max(3, enemySettlement.peakPopulation || 5),
          "city_ruin",
          this.sim.clock.tick
        );

        if (this.sim.eventBus) {
          this.sim.eventBus.emit("SETTLEMENT_RAZED", {
            settlementId: enemySettlement.id,
            name: enemySettlement.name,
            razer: warband.settlementName
          });
        }
        if (this.sim.chronicleSystem?.addEntry) {
          this.sim.chronicleSystem.addEntry(
            "SETTLEMENT_RAZED",
            `🔥 The city of ${enemySettlement.name} was wiped out and razed to ruins by ${warband.settlementName}! Its citizens have fallen and only smoking ruins and scorched earth remain.`
          );
        }
        if (this.sim.diplomacySystem) {
          this.sim.diplomacySystem.signPeace(warband.settlementId, enemySettlement.id, warband.settlementId, this.sim.clock.tick, "Total Annihilation & City Razed", `City of ${enemySettlement.name} razed to ashes by ${warband.settlementName}`);
        }
      } else if (shouldCapture) {
        this.annexSettlement(warband.settlementId, enemySettlement.id);
        if (this.sim.diplomacySystem) {
          this.sim.diplomacySystem.signPeace(warband.settlementId, enemySettlement.id, warband.settlementId, this.sim.clock.tick, "Conquest & Annexation");
        }
      } else if (war?.isHolyWar) {
        if (this.sim.diplomacySystem) {
          this.sim.diplomacySystem.signPeace(warband.settlementId, enemySettlement.id, warband.settlementId, this.sim.clock.tick, "Religious Conversion Concordat");
        }
      } else {
        this.makeTributary(warband.settlementId, enemySettlement.id);
        if (this.sim.diplomacySystem) {
          this.sim.diplomacySystem.signPeace(warband.settlementId, enemySettlement.id, warband.settlementId, this.sim.clock.tick, "Tributary Vassalage");
        }
      }

      warband.state = "retreating";
    }
  }

  handleRetreating(warband, commander) {
    if (warband.isExternalRaid) {
      const origin = warband.raidOrigin || { x: 2.5, y: 2.5 };
      const distToOrigin = Math.hypot(commander.x - origin.x, commander.y - origin.y);
      const tickNow = this.sim.clock?.tick ?? 0;
      if (distToOrigin < 3.5 || (tickNow - (warband.startedAtTick || 0)) > 600) {
        for (const sId of warband.soldiers) {
          const r = this.sim._agentById(sId);
          if (r) {
            r.alive = false;
            r.deathCause = "departed";
            r._departedRaider = true;
            r.militaryDuty = false;
            r.warbandId = null;
          }
        }
        warband.active = false;
        warband.state = "disbanded";
        if (warband.targetSettlementId != null) {
          this.demobilizeSettlement(warband.targetSettlementId, warband.settlementId);
        }
        return;
      }
      commander.moveToward(origin, this.sim.world);
      this.keepSquadInFormation(warband, commander);
      return;
    }

    const home = this.sim.settlementSystem.settlements.get(warband.settlementId);
    if (!home) return;

    const distToHome = Math.hypot(commander.x - home.center.x, commander.y - home.center.y);
    if (distToHome < 4.0) {
      // Safely returned home with plunder cargo: unload into home stockpile
      if (home.stockpile && warband.plunderCargo) {
        const pFood = warband.plunderCargo.food || 0;
        const pWood = warband.plunderCargo.wood || 0;
        const pOre = warband.plunderCargo.ore || 0;
        if (pFood > 0 || pWood > 0 || pOre > 0) {
          home.stockpile.food = (home.stockpile.food || 0) + pFood;
          home.stockpile.wood = (home.stockpile.wood || 0) + pWood;
          home.stockpile.ore = (home.stockpile.ore || 0) + pOre;
          if (this.sim.eventBus) {
            this.sim.eventBus.emit("VICTORY_PLUNDER_UNLOADED", {
              warbandId: warband.id,
              settlementId: home.id,
              settlementName: home.name,
              food: pFood,
              wood: pWood,
              ore: pOre
            });
          }
          warband.plunderCargo = { food: 0, wood: 0, ore: 0 };
        }
      }
      this.demobilizeSettlement(warband.settlementId);
      return;
    }

    if (warband.embarked) {
      for (const sid of warband.soldiers) {
        const s = this.sim._agentById(sid);
        if (s && s.alive && !s.embarked && (s.combatRole === "plane" || s.combat?.isFlying)) {
          s.moveToward(home.center, this.sim.world);
        }
      }
      return; // NavalSystem steers the returning raid vessel
    }
    if (this.sim.navalSystem?.tryEmbarkWarband(warband, commander, home.center)) {
      return;
    }

    if (warband.retreatStartedAtTick == null) {
      warband.retreatStartedAtTick = this.sim.clock?.tick ?? 0;
    } else if (((this.sim.clock?.tick ?? 0) - warband.retreatStartedAtTick) > 320 && !warband.embarked) {
      // Stranded across impassable terrain/water for too long: stand down cleanly instead of starving on the shore
      this.demobilizeSettlement(warband.settlementId);
      return;
    }

    commander.moveToward(home.center, this.sim.world);
    this.keepSquadInFormation(warband, commander);
  }

  annexSettlement(victorId, defeatedId) {
    if (victorId == null || defeatedId == null || victorId === defeatedId) return;
    const victor = this.sim.settlementSystem?.settlements.get(victorId);
    const defeated = this.sim.settlementSystem?.settlements.get(defeatedId);
    if (!victor || !defeated || victor.ruined || defeated.ruined) return;

    if (victor.tributeTo === defeatedId || victor.overlordId === defeatedId) {
      victor.tributeTo = null;
      victor.overlordId = null;
      victor.tributeUntil = 0;
    }

    // Reassign any vassals of the defeated realm directly to the new victor (prevent vassal loops)
    const settlements = this.sim.settlementSystem?.settlements;
    if (settlements) {
      for (const s of settlements.values()) {
        if (!s || s.ruined || s.id === victorId || s.id === defeatedId) continue;
        if (s.overlordId === defeatedId || s.tributeTo === defeatedId) {
          if (s.overlordId === defeatedId) s.overlordId = victorId;
          if (s.vassalOf === defeatedId) s.vassalOf = victorId;
          if (s.tributeTo === defeatedId) s.tributeTo = victorId;
          this.sim.politicsSystem?.syncSettlement?.(s.id);
        }
      }
    }

    defeated.overlordId = victorId;
    defeated.vassalOf = victorId;
    defeated.status = "annexed";
    defeated.bannerColor = victor.bannerColor || "#ef4444";

    // Appoint adult non-sovereign governor from victor (or local defeated notable)
    const victorSovId = this.sim.politicsSystem?.settlementPolitics?.get(victorId)?.sovereignId ?? null;
    const victorDynId = this.sim.dynastySystem?.settlementDynastyMap?.get(victorId);
    const victorMonarchId = victorDynId != null ? this.sim.dynastySystem?.dynasties?.get(victorDynId)?.monarchId : null;
    let appointedGov = null;
    if (victor.agentIds) {
      for (const aid of victor.agentIds) {
        if (aid === victorSovId || aid === victorMonarchId) continue;
        const cand = this.sim._agentById(aid);
        if (!cand || !cand.alive || cand.captive || cand.isExternalRaider || (cand.age ?? 20) < 16) continue;
        if (!appointedGov || (cand.job === "soldier" && appointedGov.job !== "soldier")) {
          appointedGov = cand;
          if (cand.job === "soldier") break;
        }
      }
    }
    if (!appointedGov && defeated.agentIds) {
      for (const aid of defeated.agentIds) {
        const cand = this.sim._agentById(aid);
        if (cand && cand.alive && !cand.captive && !cand.isExternalRaider && (cand.age ?? 20) >= 16) {
          appointedGov = cand;
          break;
        }
      }
    }
    if (appointedGov) {
      defeated.governorId = appointedGov.id;
      defeated.governorName = appointedGov.name;
    }

    // Citizens remember conquest
    if (defeated.agentIds) {
      for (const aId of defeated.agentIds) {
        const citizen = this.sim._agentById(aId);
        if (citizen && citizen.alive && typeof citizen.remember === "function") {
          citizen.remember("REALM_CONQUERED", this.sim.clock.tick, { overlordId: victorId });
        }
      }
    }

    if (this.sim.chronicleSystem?.addEntry) {
      this.sim.chronicleSystem.addEntry(
        "CONQUEST",
        `🏛️ ${defeated.name} has been captured and annexed into the sovereign realm of ${victor.name}! Governor ${defeated.governorName || 'appointed magistrate'} has taken administration.`,
        {
          milestone: true,
          settlementId: defeated.id,
          settlementIds: [victorId, defeatedId],
          attackerId: victorId,
          defenderId: defeatedId,
          agentId: defeated.governorId ?? null,
          x: defeated.center?.x ?? null,
          y: defeated.center?.y ?? null,
        }
      );
    }

    this.sim.settlementSystem?.recordSettlementHistory?.(defeated.id, {
      category: 'war',
      icon: '🏛️',
      title: `Captured by ${victor.name}`,
      detail: `${defeated.name} came under the rule of ${victor.name} (Governor ${defeated.governorName || 'appointed magistrate'}).`,
      tick: this.sim.clock?.tick ?? 0,
      x: defeated.center?.x,
      y: defeated.center?.y,
    });
    this.sim.settlementSystem?.recordSettlementHistory?.(victor.id, {
      category: 'war',
      icon: '🏛️',
      title: `Captured ${defeated.name}`,
      detail: `${victor.name} annexed ${defeated.name} and installed Governor ${defeated.governorName || 'magistrate'}.`,
      tick: this.sim.clock?.tick ?? 0,
      x: defeated.center?.x,
      y: defeated.center?.y,
    });

    if (this.sim.politicsSystem?.syncSettlement) {
      this.sim.politicsSystem.syncSettlement(defeated.id);
      this.sim.politicsSystem.syncSettlement(victor.id);
    }

    if (this.sim.eventBus) {
      this.sim.eventBus.emit("SETTLEMENT_ANNEXED", {
        victorId,
        victorName: victor.name,
        defeatedId,
        defeatedName: defeated.name,
        governorName: defeated.governorName
      });
    }
  }

  makeTributary(victorId, defeatedId) {
    if (victorId == null || defeatedId == null || victorId === defeatedId) return;
    const victor = this.sim.settlementSystem?.settlements.get(victorId);
    const defeated = this.sim.settlementSystem?.settlements.get(defeatedId);
    if (!victor || !defeated || victor.ruined || defeated.ruined) return;

    if (victor.tributeTo === defeatedId || victor.overlordId === defeatedId) {
      victor.tributeTo = null;
      victor.overlordId = null;
      victor.tributeUntil = 0;
    }

    defeated.tributeTo = victorId;
    defeated.overlordId = victorId;
    defeated.tributeRate = 0.15;

    if (this.sim.politicsSystem?.syncSettlement) {
      this.sim.politicsSystem.syncSettlement(defeated.id);
      this.sim.politicsSystem.syncSettlement(victor.id);
    }

    if (this.sim.chronicleSystem?.addEntry) {
      this.sim.chronicleSystem.addEntry(
        "TRIBUTARY_VASSALAGE",
        `📜 ${defeated.name} sued for peace and pledged 15% seasonal tribute to ${victor.name}.`,
        {
          milestone: true,
          settlementId: defeated.id,
          settlementIds: [victorId, defeatedId],
          attackerId: victorId,
          defenderId: defeatedId,
          x: defeated.center?.x ?? null,
          y: defeated.center?.y ?? null,
        }
      );
    }

    if (this.sim.eventBus) {
      this.sim.eventBus.emit("TRIBUTARY_ESTABLISHED", {
        overlordId: victorId,
        overlordName: victor.name,
        vassalId: defeatedId,
        vassalName: defeated.name,
        rate: 0.15
      });
    }
  }

  keepSquadInFormation(warband, commander) {
    if (warband.embarked) return;
    for (const sId of warband.soldiers) {
      if (sId === commander.id) continue;
      const s = this.sim._agentById(sId);
      const soldier = (s && s.alive && !s.embarked) ? s : null;
      if (!soldier) continue;
      if (warband.state !== "engaging" && soldier.needs && (soldier.needs.water < 22 || soldier.needs.food < 22)) {
        continue;
      }

      const offset = soldier.formationOffset || [0, 1];
      const targetPos = {
        x: Math.max(2, Math.min(this.sim.world.width - 2, commander.x + offset[0])),
        y: Math.max(2, Math.min(this.sim.world.height - 2, commander.y + offset[1]))
      };

      const d = Math.hypot(soldier.x - targetPos.x, soldier.y - targetPos.y);
      if (d > 0.8) {
        soldier.moveToward(targetPos, this.sim.world);
      }
    }
  }

  findNearbyEnemy(agent, mySettlementId, radius) {
    const enemies = this.getAllNearbyEnemies(agent, mySettlementId, radius);
    return enemies.length > 0 ? enemies[0] : null;
  }

  getAllNearbyEnemies(agent, mySettlementId, radius) {
    const out = [];
    const r2 = radius * radius;

    // Rebellion & Civil War opponents inside same realm
    const myBand = agent.warbandId ? this.warbands.get(agent.warbandId) : null;
    if (myBand?.isCivilWar) {
      for (const wb of this.warbands.values()) {
        if (!wb.active || !wb.isCivilWar || wb.dynastyId !== myBand.dynastyId || wb.civilWarSide === myBand.civilWarSide) continue;
        for (const sId of wb.soldiers) {
          const a = this.sim._agentById(sId);
          if (!a || !a.alive || a.id === agent.id) continue;
          const dx = a.x - agent.x;
          const dy = a.y - agent.y;
          if (dx * dx + dy * dy <= r2) out.push(a);
        }
      }
    }
    if (myBand?.isRebellion) {
      for (const wb of this.warbands.values()) {
        if (!wb.active || !wb.isRebellion || wb.rebelGroupId !== myBand.rebelGroupId || wb.rebelSide === myBand.rebelSide) continue;
        for (const sId of wb.soldiers) {
          const a = this.sim._agentById(sId);
          if (!a || !a.alive || a.id === agent.id) continue;
          const dx = a.x - agent.x;
          const dy = a.y - agent.y;
          if (dx * dx + dy * dy <= r2) out.push(a);
        }
      }
    }

    if (myBand?.isExternalRaid) {
      const scanAgents = this.sim.world?._getScanBuckets
        ? this.sim.world._getScanBuckets(Math.floor(agent.x), Math.floor(agent.y), Math.ceil(radius)).agents
        : (this.sim.agents || []);
      for (let i = 0; i < scanAgents.length; i++) {
        const a = scanAgents[i];
        if (!a || !a.alive || a.id === agent.id || a.isExternalRaider) continue;
        if ((a.age ?? 20) < 16) continue;
        const isTargetOrDefender = a.settlementId === myBand.targetSettlementId || a.militaryDuty || a.job === "soldier";
        if (!isTargetOrDefender) continue;
        const dx = a.x - agent.x;
        if (dx < -radius || dx > radius) continue;
        const dy = a.y - agent.y;
        if (dy < -radius || dy > radius) continue;
        if (dx * dx + dy * dy <= r2) out.push(a);
      }
      if (out.length >= 2) {
        const pos = this.sim._agentIdMap;
        out.sort((p, q) => (pos.get(p.id) ?? 0) - (pos.get(q.id) ?? 0));
      }
      return out;
    }

    // Active external border raiders are hostile to all regular settlement defenders
    if (this._hasExternalRaid) {
      for (const wb of this.warbands.values()) {
        if (!wb.active || !wb.isExternalRaid) continue;
        for (const sId of wb.soldiers) {
          const a = this.sim._agentById(sId);
          if (!a || !a.alive || a.id === agent.id) continue;
          const dx = a.x - agent.x;
          if (dx < -radius || dx > radius) continue;
          const dy = a.y - agent.y;
          if (dy < -radius || dy > radius) continue;
          if (dx * dx + dy * dy <= r2) out.push(a);
        }
      }
    }

    if (this.sim.diplomacySystem) {
      const hostileSettlementIds = this.sim.diplomacySystem.getEnemies(mySettlementId);
      if (hostileSettlementIds.length > 0) {
        // Perf: scan only the agents currently in combat (bucketed by settlement
        // once per tick) instead of filtering the entire roster on every call.
        const snapshot = this._getEnemySnapshot();
        const priorSeen = out.length > 0 ? new Set(out) : null;
        for (const sid of hostileSettlementIds) {
          const bucket = snapshot.buckets.get(sid);
          if (!bucket) continue;
          for (const a of bucket) {
            if (a.id === agent.id) continue;
            const dx = a.x - agent.x;
            if (dx < -radius || dx > radius) continue;
            const dy = a.y - agent.y;
            if (dy < -radius || dy > radius) continue;
            if (dx * dx + dy * dy <= r2 && (!priorSeen || !priorSeen.has(a))) out.push(a);
          }
        }
      }
    }
    if (out.length < 2) return out;
    // Restore global roster ordering across buckets (deterministic tie-break).
    const pos = this.sim._agentIdMap;
    out.sort((p, q) => (pos.get(p.id) ?? 0) - (pos.get(q.id) ?? 0));
    return out;
  }

  generateBattleName(setA, setB, x, y, index = 0) {
    const nameA = setA?.name || "The Frontier";
    const nameB = setB?.name || "The Border";
    const prefixes = ["Battle of", "Clash of", "The Slaughter at", "Siege of", "Assault upon", "The Bloodied Stand at", "The Field of"];
    const terrains = ["Ridge", "Hills", "Fields", "Gates", "Crossing", "Plains", "Ford", "Valley", "Redoubt"];
    const hash = Math.abs((Math.floor(x) * 31 + Math.floor(y) * 17 + index * 13) | 0);
    const prefix = prefixes[hash % prefixes.length];
    const terrain = terrains[(hash >> 2) % terrains.length];
    const chosenName = (hash % 2 === 0) ? nameA : nameB;
    return `${prefix} ${chosenName} ${terrain}`;
  }
}

