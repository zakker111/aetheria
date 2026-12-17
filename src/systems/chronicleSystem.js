// Chronicle System — the world's living history book.
// Subscribes to major simulation events (wars, plagues, famines, founding,
// destruction, great deeds) and records timestamped entries with in-world
// dates derived from the simulation clock. Deterministic: no RNG usage.

const MAX_ENTRIES = 400; // ring buffer cap keeps rolling feed fast
const MAX_MILESTONES = 600; // long-term world timeline archive across centuries
const MILESTONE_KINDS = new Set([
  'founding',
  'era',
  'wonder',
  'plague',
  'famine',
  'ruin',
  'dynasty',
  'politics',
  'figure'
]);

export class ChronicleSystem {
  constructor(sim = null) {
    this.sim = sim;
    this.entries = [];
    this.milestones = [];
    this._nextEntryId = 1;
    this._wireEvents();
  }

  // In-world calendar: 1 year = 400 ticks, 1 season = 100 ticks
  formatDate(tick) {
    const year = Math.floor(tick / 400) + 1;
    const seasonIdx = Math.floor((tick % 400) / 100);
    const seasons = ['Spring', 'Summer', 'Autumn', 'Winter'];
    const day = (tick % 100) + 1;
    return `Y${year} ${seasons[seasonIdx]} d${day}`;
  }

  add(kind, text, extra = {}) {
    const tick = this.sim?.clock?.tick ?? 0;
    const year = Math.floor(tick / 400) + 1;
    const domAge = this.sim?.civilizationAgeSystem?.getDominantAge?.();
    const { milestone: explicitMilestone, ...restExtra } = extra || {};
    const entry = {
      id: this._nextEntryId++,
      tick,
      year,
      date: this.formatDate(tick),
      kind,          // founding | war | plague | famine | fire | death | wonder | ruin | peace | era | espionage | dynasty | figure
      eraId: restExtra.eraId ?? domAge?.id ?? 1,
      eraName: restExtra.eraName ?? domAge?.name ?? 'Stone Age',
      text,
      ...restExtra
    };
    this.entries.push(entry);
    if (this.entries.length > MAX_ENTRIES) {
      this.entries.splice(0, this.entries.length - MAX_ENTRIES);
    }

    const isMilestone = explicitMilestone === true || (explicitMilestone !== false && MILESTONE_KINDS.has(kind));
    if (isMilestone) {
      this.milestones.push({ ...entry, milestone: true });
      if (this.milestones.length > MAX_MILESTONES) {
        this.milestones.splice(0, this.milestones.length - MAX_MILESTONES);
      }
    }
    return entry;
  }

  addEntry(kind, text, extra = {}) {
    return this.add(kind, text, extra);
  }

  getTimeline({ eraId = null, category = null, settlementId = null, limit = 250 } = {}) {
    const source = this.milestones.length > 0 ? this.milestones : this.entries;
    const filtered = source.filter((m) => {
      if (eraId != null && (m.eraId ?? 1) !== eraId) return false;
      if (category && category !== 'all') {
        if (category === 'war') {
          if (m.kind !== 'war' && m.kind !== 'peace' && m.kind !== 'CONQUEST' && m.kind !== 'TRIBUTARY_VASSALAGE') return false;
        } else if (category === 'politics') {
          const isPolWar =
            m.kind === 'CONQUEST' ||
            m.kind === 'TRIBUTARY_VASSALAGE' ||
            (m.kind === 'war' && Boolean(m.text?.includes('VASSAL REBELLION')));
          if (m.kind !== 'politics' && m.kind !== 'dynasty' && !isPolWar) return false;
        } else if (category === 'crisis') {
          if (m.kind !== 'plague' && m.kind !== 'famine' && m.kind !== 'ruin' && m.kind !== 'fire') return false;
        } else if (category === 'culture') {
          if (m.kind !== 'wonder' && m.kind !== 'figure' && m.kind !== 'founding') return false;
        } else if (m.kind !== category) {
          return false;
        }
      }
      if (settlementId != null) {
        const matchesSet = m.settlementId === settlementId ||
          m.attackerId === settlementId ||
          m.defenderId === settlementId ||
          (Array.isArray(m.settlementIds) && m.settlementIds.includes(settlementId));
        if (!matchesSet) return false;
      }
      return true;
    });
    const list = filtered.slice(-limit).reverse();
    this._refreshFrontLines(list);
    return list;
  }

  getByEra(eraId = null) {
    const cacheKey = eraId == null ? -1 : eraId;
    const tick = this.sim?.clock?.tick ?? 0;
    if (this._eraCache && this._eraCacheNextId === this._nextEntryId && this._eraCacheKey === cacheKey) {
      if (this._eraCacheWarTick !== tick && (this.sim?.diplomacySystem?.activeWars?.length || 0) > 0) {
        this._eraCacheWarTick = tick;
        this._refreshFrontLines(this._eraCache);
      }
      return this._eraCache;
    }
    const filtered = eraId == null
      ? this.entries
      : this.entries.filter(e => (e.eraId ?? 1) === eraId);
    const list = filtered.slice().reverse();
    this._refreshFrontLines(list);
    this._eraCache = list;
    this._eraCacheNextId = this._nextEntryId;
    this._eraCacheKey = cacheKey;
    this._eraCacheWarTick = tick;
    return list;
  }

  getHighlights(limit = 60, eraId = null) {
    const cacheKey = `${limit}_${eraId == null ? -1 : eraId}`;
    const tick = this.sim?.clock?.tick ?? 0;
    if (this._hlCache && this._hlCacheNextId === this._nextEntryId && this._hlCacheKey === cacheKey) {
      if (this._hlCacheWarTick !== tick && (this.sim?.diplomacySystem?.activeWars?.length || 0) > 0) {
        this._hlCacheWarTick = tick;
        this._refreshFrontLines(this._hlCache);
      }
      return this._hlCache;
    }
    const list = this.getByEra(eraId).slice(0, limit);
    this._hlCache = list;
    this._hlCacheNextId = this._nextEntryId;
    this._hlCacheKey = cacheKey;
    this._hlCacheWarTick = tick;
    return list;
  }

  recent(limit = 30) {
    const list = this.entries.slice(-limit).reverse();
    this._refreshFrontLines(list);
    return list;
  }

  // Find the (active or historic) war record between two settlements.
  _findWarBetween(idA, idB) {
    if (idA == null || idB == null) return null;
    const dip = this.sim?.diplomacySystem;
    if (!dip) return null;
    const match = (w) => (w.attackerId === idA && w.defenderId === idB) ||
      (w.attackerId === idB && w.defenderId === idA);
    return (dip.activeWars || []).find(match) || (dip.warHistory || []).find(match) || null;
  }

  // Step E: war entries carry a snapshot of the front line taken at
  // declaration time (usually empty — battles haven't happened yet).
  // Refresh it from the live war record when the feed is read, so clicking
  // a ⚔️ entry always jumps to where the fighting actually is. Read-only
  // w.r.t. simulation state; safe during save/load and determinism checks.
  _refreshFrontLines(entries) {
    for (const e of entries) {
      if (e.kind !== 'war' || e.attackerId == null) continue;
      const w = this._findWarBetween(e.attackerId, e.defenderId);
      if (w?.frontLine) e.frontLine = { ...w.frontLine };
    }
  }

  _cityHistory(settlementId, entry) {
    if (settlementId == null) return;
    this.sim?.settlementSystem?.recordSettlementHistory?.(settlementId, entry);
  }

  _wireEvents() {
    const bus = this.sim?.eventBus;
    if (!bus) return;

    bus.on('SETTLEMENT_FOUNDED', (d) => {
      this.add('founding', `${d.name || 'A new settlement'} was founded at (${Math.round(d.x)},${Math.round(d.y)}).`,
        { settlementName: d.name, settlementId: d.id ?? d.settlementId });
      this._cityHistory(d.id ?? d.settlementId, {
        category: 'civic',
        icon: '🏕️',
        title: `${d.name || 'Settlement'} Founded`,
        detail: `Settlers established a new hold at (${Math.round(d.x || 0)}, ${Math.round(d.y || 0)}).`,
        x: d.x,
        y: d.y,
      });
    });
    bus.on('SETTLEMENT_TIER_UP', (d) => {
      this.add('era', `${d.icon || '🏛️'} ${d.name || 'A settlement'} grew from ${d.prevTier || 'Village'} into a ${d.tier || 'Town'} (Pop ${d.population || '?'}).`, {
        icon: d.icon || '🏛️',
        settlementId: d.settlementId ?? d.id,
        x: d.x,
        y: d.y,
      });
      this._cityHistory(d.settlementId ?? d.id, {
        category: 'civic',
        icon: d.icon || '🏛️',
        title: `Elevated to ${d.tier || 'Town'}`,
        detail: `${d.name} rose from ${d.prevTier || 'settlement'} to ${d.tier} with ${d.population || '?'} citizens.`,
        tick: d.tick,
        x: d.x,
        y: d.y,
      });
    });
    bus.on('CIVILIZATION_AGE_ADVANCED', (d) => {
      this.add('era', `${d.icon || '🌟'} ${d.settlementName || 'A civilization'} advanced into Epoch ${d.ageId || '?'}: ${d.age || 'New Age'}!`, {
        icon: d.icon || '🌟',
        eraId: d.ageId,
        eraName: d.age,
        settlementId: d.settlementId,
      });
      this._cityHistory(d.settlementId, {
        category: 'era',
        icon: d.icon || '🌟',
        title: `Entered ${d.age || 'New Epoch'}`,
        detail: `${d.settlementName} unlocked Epoch ${d.ageId}: ${d.age}.`,
        eraId: d.ageId,
        eraName: d.age,
        tick: d.tick,
      });
    });
    bus.on('CITY_EVENT_OCCURRED', (d) => {
      if (!d) return;
      const chronKind =
        d.category === 'crisis' ? 'fire'
        : d.category === 'wonder' ? 'wonder'
        : d.category === 'war' ? 'war'
        : d.category === 'culture' ? 'culture'
        : 'era';
      this.add(chronKind, `${d.icon || '🏛️'} ${d.title}: ${d.detail || ''}`.trim(), {
        icon: d.icon || '🏛️',
        settlementId: d.settlementId,
        eraId: d.eraId,
        eraName: d.eraName,
        x: d.x,
        y: d.y,
      });
      this._cityHistory(d.settlementId, {
        category: d.category || 'civic',
        icon: d.icon || '🏛️',
        title: d.title,
        detail: d.detail,
        eraId: d.eraId,
        eraName: d.eraName,
        tick: d.tick,
        x: d.x,
        y: d.y,
      });
    });
    bus.on('SETTLEMENTS_MERGED', (d) => {
      this.add('era', `🌆 Grand Civic Union! ${d.secondaryName || 'A neighboring city'} merged into ${d.primaryName || 'a metropolis'} (${d.tier || 'City'}, Pop ${d.population || '?'}).`, {
        icon: '🌆',
        settlementId: d.primaryId
      });
    });
    bus.on('DIPLOMATIC_EVENT', (d) => {
      const title = d.title || 'A treaty';
      const a = d.settlementA || 'A realm';
      const b = d.settlementB || 'a neighbor';
      // Step E: ⚔️/🕊️ icons live in the entry text AND as the machine-
      // readable `icon` field so UI layers can render glyphs without
      // string-matching. War entries carry front-line coords for
      // click-to-jump; they refresh from the live war record at read time.
      if (/war/i.test(title)) {
        const w = this._findWarBetween(d.settlementA_id, d.settlementB_id);
        const warLabel = w?.title ? `${w.title} — ` : '';
        this.add('war', `⚔️ ${warLabel}${a} declared war on ${b} ("${title}").`, {
          icon: '⚔️', kind2: 'war',
          milestone: true,
          warId: w?.id ?? null,
          warTitle: w?.title ?? null,
          attackerId: d.settlementA_id, defenderId: d.settlementB_id,
          frontLine: w?.frontLine ? { ...w.frontLine } : null
        });
        this._cityHistory(d.settlementA_id, { category: 'war', icon: '⚔️', title: w?.title || `Declared War on ${b}`, detail: title });
        this._cityHistory(d.settlementB_id, { category: 'war', icon: '⚔️', title: w?.title || `Attacked by ${a}`, detail: title });
      } else if (/peace|treaty/i.test(title)) {
        const w = this._findWarBetween(d.settlementA_id, d.settlementB_id);
        const clean = title.replace(/[^\p{L}\p{P}\p{N}\s]/gu, '').trim() || 'a treaty';
        const warSuffix = w?.title ? ` concluding ${w.title}` : '';
        this.add('peace', `🕊️ ${a} and ${b} made peace${warSuffix}: ${clean}.`, {
          icon: '🕊️', kind2: 'peace',
          milestone: true,
          warId: w?.id ?? null,
          warTitle: w?.title ?? null,
          settlementIds: [d.settlementA_id, d.settlementB_id]
        });
        this._cityHistory(d.settlementA_id, { category: 'war', icon: '🕊️', title: `Peace with ${b}`, detail: clean });
        this._cityHistory(d.settlementB_id, { category: 'war', icon: '🕊️', title: `Peace with ${a}`, detail: clean });
      } else if (/alliance|coalition/i.test(title)) {
        const clean = title.replace(/[^\p{L}\p{P}\p{N}\s]/gu, '').trim() || 'an alliance';
        this.add('peace', `🤝 ${a} and ${b} became allies: ${clean}.`, {
          icon: '🤝', kind2: 'peace',
          milestone: true,
          settlementIds: [d.settlementA_id, d.settlementB_id]
        });
        this._cityHistory(d.settlementA_id, { category: 'civic', icon: '🤝', title: `Alliance with ${b}`, detail: clean });
        this._cityHistory(d.settlementB_id, { category: 'civic', icon: '🤝', title: `Alliance with ${a}`, detail: clean });
      } else {
        this.add('diplomacy', `${title}: ${a} ↔ ${b}.`, { icon: '📜', milestone: false });
      }
    });
    bus.on('WARBAND_MOBILIZED', (d) => {
      this.add('war', `${d.settlementName || 'A town'} mobilized a warband of ${d.size || '?'} (${d.role || 'attack'}).`, { milestone: false });
      this._cityHistory(d.settlementId, {
        category: 'war',
        icon: '⚔️',
        title: `Warband Mobilized (${d.size || '?'})`,
        detail: `${d.settlementName || 'City'} mustered forces for ${d.role || 'campaign'}.`,
      });
    });
    bus.on('SETTLEMENT_PLUNDERED', (d) => {
      if (d.mode === 'capture') {
        this.add('war', `🏛️ ${d.attackerName || 'Victors'} captured ${d.defenderName || 'a town'} intact and requisitioned ${Math.round(d.food || 0)} food, ${Math.round(d.wood || 0)} wood.`);
        return;
      }
      this.add('war', `${d.attackerName || 'Raiders'} plundered ${d.defenderName || 'a town'} — ${Math.round(d.food || 0)} food, ${Math.round(d.wood || 0)} wood seized.`);
      this._cityHistory(d.defenderId, {
        category: 'war',
        icon: '💰',
        title: `Plundered by ${d.attackerName || 'Raiders'}`,
        detail: `${Math.round(d.food || 0)} food and ${Math.round(d.wood || 0)} wood carried off.`,
      });
    });
    bus.on('SETTLEMENT_BURNED', (d) => {
      this.add('fire', `${d.defenderName || 'A town'} was set ablaze by ${d.attackerName || 'raiders'}. Flames spread across the rooftops.`);
      this._cityHistory(d.defenderId, {
        category: 'crisis',
        icon: '🔥',
        title: `Torched by ${d.attackerName || 'Raiders'}`,
        detail: `Hostile raiders set rooftops ablaze across ${d.defenderName || 'the town'}.`,
      });
    });
    bus.on('SETTLEMENT_RAZED', (d) => {
      this.add('ruin', `🔥 The city of ${d.name || 'a settlement'} was utterly razed to ruins by ${d.razer || 'conquerors'}. Only ashes and scorched earth remain.`);
    });
    bus.on('BUILDING_PILLAGED', (d) => {
      this.add('ruin', `A ${d.buildingType || 'building'} was battered and pillaged by ${d.attacker || 'invaders'}, leaving behind broken ruins.`);
    });
    // Phase 3b Step 3: combat-depth chronicle entries (rout / wounds).
    bus.on('WARBAND_ROUTED', (d) => {
      this.add('war', `🏳️ ${d.settlementName || 'A warband'} broke and routed from the field.`);
    });
    bus.on('COMBAT_KILL', (d) => {
      const killerStr = d.killerName ? `${d.killerName}${d.killerEpithet ? ` "${d.killerEpithet}"` : ''}` : 'A warrior';
      const victimStr = d.victimName || 'an enemy';
      const locus = d.battleName ? `in the ${d.battleName}` : 'in mortal combat';
      this.add('war', `⚔️ ${killerStr} struck down ${victimStr} ${locus}.`, {
        icon: '⚔️',
        agentId: d.killerId ?? d.victimId ?? null,
        killerId: d.killerId,
        victimId: d.victimId,
        x: d.x,
        y: d.y
      });
    });
    bus.on('SUCCESSION_CRISIS_STARTED', (d) => {
      this.add('war', `👑 Succession Crisis in ${d.settlementName || 'a realm'}! ${d.claimantName || 'A pretender'} raised banners against ${d.monarchName || 'the crown'} (${d.reason || 'Disputed Legitimacy'}).`, {
        icon: '⚔️',
        agentId: d.claimantId ?? null,
        settlementId: d.settlementId
      });
      this._cityHistory(d.settlementId, {
        category: 'war',
        icon: '👑',
        title: `Succession Crisis`,
        detail: `${d.claimantName || 'A pretender'} challenged ${d.monarchName || 'the throne'} (${d.reason || 'Disputed Claim'}).`,
      });
    });
    bus.on('CROWN_USURPED', (d) => {
      this.add('dynasty', `👑 Usurpation! ${d.usurperName || 'A claimant'} seized the throne of ${d.settlementName || 'the realm'} (${d.dynastyName || 'Royal House'}).`, {
        icon: '👑',
        milestone: true,
        agentId: d.usurperId ?? null,
        settlementId: d.settlementId
      });
      this._cityHistory(d.settlementId, {
        category: 'war',
        icon: '👑',
        title: `Crown Usurped by ${d.usurperName || 'Claimant'}`,
        detail: `${d.dynastyName || 'Royal House'} changed hands in ${d.settlementName || 'the capital'}.`,
      });
    });
    bus.on('DYNASTY_FOUNDED', (d) => {
      if (!d) return;
      this.add('dynasty', `👑 ${d.dynastyName || 'A royal house'} was founded in ${d.settlementName || 'the realm'} by ${d.founderName || 'a sovereign'}.`, {
        icon: '👑',
        milestone: true,
        agentId: d.founderId ?? null,
        settlementId: d.settlementId ?? null
      });
      this._cityHistory(d.settlementId, {
        category: 'civic',
        icon: '👑',
        title: `Founded ${d.dynastyName || 'Royal House'}`,
        detail: `${d.founderName || 'Founder'} established a hereditary dynasty.`,
      });
    });
    bus.on('CORONATION', (d) => {
      if (!d) return;
      this.add('dynasty', `👑 ${d.monarchTitle || 'Sovereign'} ${d.monarchName || 'a ruler'} ascended the throne of ${d.settlementName || 'the realm'} (${d.dynastyName || 'Royal House'}).`, {
        icon: '👑',
        milestone: true,
        agentId: d.monarchId ?? null,
        settlementId: d.settlementId ?? null
      });
    });
    bus.on('ROYAL_MARRIAGE', (d) => {
      if (!d) return;
      this.add('dynasty', `💍 Royal Union: ${d.dynastyA || 'House A'} wed ${d.dynastyB || 'House B'}, binding both crowns in kinship.`, {
        icon: '💍',
        milestone: true,
        settlementIds: [d.settlementAId, d.settlementBId].filter((id) => id != null)
      });
    });
    bus.on('GREAT_FIGURE_EMERGED', (d) => {
      if (!d) return;
      this.add('figure', `⭐ Great ${d.discipline || 'Figure'}: ${d.name || 'A legend'} of ${d.settlementName || 'the realm'} achieved renown (${d.greatWork || d.title || 'Immortal Deed'}).`, {
        icon: '⭐',
        milestone: true,
        agentId: d.agentId ?? null,
        settlementId: d.settlementId ?? null,
        discipline: d.discipline ?? null,
        x: d.x,
        y: d.y
      });
      this._cityHistory(d.settlementId, {
        category: 'culture',
        icon: '⭐',
        title: `Great ${d.discipline || 'Figure'}: ${d.name}`,
        detail: d.greatWork || d.title || 'Immortalized in world archives.',
        x: d.x,
        y: d.y,
      });
    });
    bus.on('REBELLION_CRUSHED', (d) => {
      this.add('peace', `🛡️ Loyalist forces of ${d.dynastyName || 'the crown'} crushed the claimant uprising in ${d.settlementName || 'the realm'}.`, {
        icon: '🛡️',
        settlementId: d.settlementId
      });
      this._cityHistory(d.settlementId, {
        category: 'war',
        icon: '🛡️',
        title: `Uprising Crushed`,
        detail: `Loyalists restored royal order for ${d.dynastyName || 'the crown'}.`,
      });
    });
    bus.on('GOVERNMENT_CHANGED', (d) => {
      if (!d) return;
      if (!d.organicRegime) {
        this.add('era', `${d.icon || '⚖️'} ${d.settlementName || 'A realm'} adopted ${d.governmentName || 'new governance'}.`, {
          icon: d.icon || '⚖️',
          settlementId: d.settlementId,
        });
        this._cityHistory(d.settlementId, {
          category: 'war',
          icon: d.icon || '⚖️',
          title: `Chartered ${d.governmentName}`,
          detail: `Reorganized state governance under ${d.governmentName}.`,
          tick: d.tick,
        });
      }
    });
    bus.on('ELECTION_HELD', (d) => {
      if (!d) return;
      const margin = d.runnerUpName ? ` defeating ${d.runnerUpName} (${d.runnerUpShare || 0}%)` : '';
      const upsetTag = d.isUpset ? ' in a dramatic upset' : '';
      this.add('politics', `🗳️ ${d.settlementName} Ballot (Term #${d.termNumber || 1}): ${d.winnerTitle || 'Leader'} ${d.winnerName} (${d.winnerParty || 'Civic'}) won ${d.voteShare || 50}% of votes${upsetTag}${margin}.`, {
        icon: '🗳️',
        milestone: Boolean(d.isUpset || d.firstElection),
        settlementId: d.settlementId,
        agentId: d.winnerId ?? null,
        x: d.x,
        y: d.y,
      });
      this._cityHistory(d.settlementId, {
        category: 'civic',
        icon: '🗳️',
        title: `Election #${d.termNumber || 1}: ${d.winnerName}`,
        detail: `Won ${d.voteShare || 50}% for ${d.winnerParty || 'Civic'}${margin}.`,
        tick: d.tick,
      });
    });
    bus.on('REGIME_COUP', (d) => {
      if (!d) return;
      this.add('politics', `🦅 COUP D'ETAT! ${d.title || 'Supreme Commander'} ${d.coupLeaderName} overthrew ${d.deposedName || 'the ruling council'} in ${d.settlementName} and proclaimed a Dictatorship (${d.reason || 'Military Coup'}).`, {
        icon: '🦅',
        milestone: true,
        settlementId: d.settlementId,
        agentId: d.coupLeaderId ?? null,
        x: d.x,
        y: d.y,
      });
      this._cityHistory(d.settlementId, {
        category: 'war',
        icon: '🦅',
        title: `Dictatorship Coup by ${d.coupLeaderName}`,
        detail: `Ousted ${d.deposedName || 'prior regime'}; ${d.reason || 'seized emergency rule'}.`,
        tick: d.tick,
      });
    });
    bus.on('REVOLUTION_OCCURRED', (d) => {
      if (!d) return;
      const icon = d.kind === 'monarchy' ? '👑' : d.kind === 'democracy' ? '🗳️' : '🏛️';
      const verb = d.kind === 'monarchy' ? 'restored the Monarchy' : `proclaimed a ${d.newGovernmentName || d.kind}`;
      this.add('politics', `${icon} REVOLUTION! Led by ${d.leaderName}, citizens of ${d.settlementName} toppled ${d.deposedName || 'the old regime'} and ${verb} (${d.reason || 'civic upheaval'}).`, {
        icon,
        milestone: true,
        settlementId: d.settlementId,
        agentId: d.leaderId ?? null,
        x: d.x,
        y: d.y,
      });
      this._cityHistory(d.settlementId, {
        category: 'civic',
        icon,
        title: `${d.newGovernmentName || 'New Regime'} Proclaimed`,
        detail: `${d.leaderName} toppled ${d.deposedName || 'the prior regime'} (${d.reason || 'revolution'}).`,
        tick: d.tick,
      });
    });
    bus.on('VASSAL_OATH_SWORN', (d) => {
      if (!d) return;
      const gift = d.foodGift ?? d.grainTribute ?? 0;
      const tribute = gift > 0 ? ` and sent ${gift} grain tribute` : '';
      this.add('politics', `🏰 ${d.vassalTitle || 'Vassal Lord'} ${d.lordName || 'of ' + d.vassalName} reaffirmed fealty from ${d.vassalName} to ${d.overlordName}${tribute}.`, {
        icon: '🏰',
        milestone: false,
        settlementId: d.vassalId,
        settlementIds: [d.vassalId, d.overlordId].filter((id) => id != null),
        agentId: d.lordId ?? null,
        x: d.x,
        y: d.y,
      });
      this._cityHistory(d.vassalId, {
        category: 'civic',
        icon: '🏰',
        title: `Swore Fealty to ${d.overlordName}`,
        detail: `${d.vassalTitle || 'Vassal Lord'} ${d.lordName || ''} rendered${tribute || ' homage'}.`,
        tick: d.tick,
      });
      this._cityHistory(d.overlordId, {
        category: 'civic',
        icon: '👑',
        title: `Tribute from ${d.vassalName}`,
        detail: `${d.vassalTitle || 'Vassal'} ${d.lordName || d.vassalName} reaffirmed vassalage${tribute}.`,
        tick: d.tick,
      });
    });
    bus.on('VASSAL_REBELLION', (d) => {
      if (!d) return;
      this.add('war', `🔥 VASSAL REBELLION! ${d.vassalTitle || 'Vassal Lord'} ${d.lordName || ''} renounced ${d.overlordName}'s rule and declared ${d.vassalName}'s War of Independence!`, {
        icon: '🔥',
        milestone: true,
        settlementId: d.vassalId,
        attackerId: d.vassalId,
        defenderId: d.overlordId,
        settlementIds: [d.vassalId, d.overlordId].filter((id) => id != null),
        agentId: d.lordId ?? null,
        x: d.x,
        y: d.y,
      });
      this._cityHistory(d.vassalId, {
        category: 'war',
        icon: '🔥',
        title: `Declared Independence from ${d.overlordName}`,
        detail: d.reason || `${d.vassalTitle || 'Lord'} ${d.lordName} broke oaths of fealty.`,
        tick: d.tick,
      });
      this._cityHistory(d.overlordId, {
        category: 'war',
        icon: '🔥',
        title: `Vassal Uprising: ${d.vassalName}`,
        detail: `${d.vassalTitle || 'Vassal'} ${d.lordName} rose in rebellion.`,
        tick: d.tick,
      });
    });
    bus.on('COURT_INTRIGUE', (d) => {
      if (!d) return;
      this.add('politics', `🎭 ${d.settlementName}: ${d.title} — ${d.detail}`, {
        icon: '🎭',
        milestone: Boolean(d.milestone),
        settlementId: d.settlementId,
        agentId: d.actorId ?? null,
        x: d.x,
        y: d.y,
      });
      this._cityHistory(d.settlementId, {
        category: d.intrigueKind === 'border_claim' || d.intrigueKind === 'court_purge' ? 'war' : 'civic',
        icon: '🎭',
        title: d.title,
        detail: d.detail,
        tick: d.tick,
      });
    });
    bus.on('COUNCIL_SESSION', (d) => {
      if (!d) return;
      const tally = `${d.ayes ?? 0}-${d.nays ?? 0}`;
      const outcome = d.passed ? `passed ${d.decreeTitle}` : `rejected ${d.decreeTitle}`;
      const isSpecial = d.kind === 'no_confidence' || (d.reason && d.reason !== 'Regular Council Session');
      this.add('politics', `${d.councilIcon || '⚖️'} ${d.settlementName} ${d.councilName || 'Council'} (${tally}): ${outcome} — ${d.summary || ''}`.trim(), {
        icon: d.icon || d.councilIcon || '⚖️',
        milestone: Boolean(isSpecial && d.passed),
        settlementId: d.settlementId,
        x: d.x,
        y: d.y,
      });
      this._cityHistory(d.settlementId, {
        category: d.kind === 'military' ? 'war' : 'civic',
        icon: d.icon || d.councilIcon || '⚖️',
        title: `${d.councilName || 'Council'}: ${d.decreeTitle} (${tally})`,
        detail: d.summary || (d.passed ? 'Decree enacted.' : 'Motion defeated.'),
        tick: d.tick,
      });
    });
    bus.on('LAW_ENACTED', (d) => {
      if (!d) return;
      if (d.byPlayer) {
        this.add('era', `📜 ${d.settlementName || 'A realm'} enacted ${d.lawName || 'a new statute'}.`, {
          icon: '📜',
          settlementId: d.settlementId,
        });
      }
      this._cityHistory(d.settlementId, {
        category: 'civic',
        icon: '📜',
        title: `Statute Enacted: ${d.lawName}`,
        detail: `Adopted ${d.lawName} under ${d.slotKey || 'state'} policy.`,
        tick: d.tick,
      });
    });
    bus.on('CRISIS_STARTED', (d) => {
      if (!d) return;
      this.add('plague', `${d.icon || '⚠️'} Era Crisis: ${d.name || 'Cataclysm'} struck ${d.settlementName || 'the world'}!`, {
        icon: d.icon || '⚠️',
        settlementId: d.settlementId,
      });
      if (d.settlementId != null) {
        this._cityHistory(d.settlementId, {
          category: 'crisis',
          icon: d.icon || '⚠️',
          title: `Crisis: ${d.name}`,
          detail: `${d.name} tested city reserves and civic order.`,
          tick: d.tick,
        });
      }
    });
    bus.on('CRISIS_COUNTERMEASURE', (d) => {
      if (!d) return;
      this.add('era', `🛡️ ${d.settlementName || 'A city'} mobilized relief countermeasures against ${d.name || 'the crisis'}.`, {
        icon: '🛡️',
        settlementId: d.settlementId,
      });
      this._cityHistory(d.settlementId, {
        category: 'crisis',
        icon: '🛡️',
        title: `Countered ${d.name}`,
        detail: `${d.settlementName} deployed public emergency relief.`,
        tick: d.tick,
      });
    });
    bus.on('CRISIS_RESOLVED', (d) => {
      if (!d) return;
      this.add('peace', `🕊️ Crisis Overcome: ${d.name || 'The emergency'} subsided${d.countermeasured ? ' thanks to swift civic countermeasures' : ''}.`, {
        icon: '🕊️',
      });
    });
    bus.on('AMPHIBIOUS_RAID_LAUNCHED', (d) => {
      this.add('war', `⛵ ${d.settlementName || 'A warband'} embarked ${d.size || '?'} raiders on longboats toward ${d.targetSettlementName || 'enemy shores'}.`, {
        icon: '⛵',
        x: d.x,
        y: d.y
      });
    });
    bus.on('AMPHIBIOUS_LANDING', (d) => {
      this.add('war', `⚔️ Amphibious raiders from ${d.settlementName || 'across the waters'} stormed ashore at (${Math.round(d.x || 0)}, ${Math.round(d.y || 0)}).`, {
        icon: '⛵',
        x: d.x,
        y: d.y
      });
    });
    bus.on('BARGE_TRADE_COMPLETED', (d) => {
      this.add('trade', `⛴️ River barge delivered ${d.amount || 0} ${d.resource || 'goods'} from ${d.from || 'port'} to ${d.to || 'market'}.`, {
        icon: '⛴️',
        milestone: false
      });
    });
    bus.on('WARSHIP_COMMISSIONED', (d) => {
      if (!d) return;
      this.add('war', `⚓ ${d.settlementName || 'A harbor'} commissioned ${d.name || d.vesselClass || 'a warship'} at (${Math.round(d.x || 0)}, ${Math.round(d.y || 0)}).`, {
        icon: '⚓',
        milestone: false,
        settlementId: d.settlementId ?? null,
        eraId: d.eraId,
        x: d.x,
        y: d.y
      });
      this._cityHistory(d.settlementId, {
        category: 'war',
        icon: '⚓',
        title: `Commissioned ${d.vesselClass || 'Warship'}`,
        detail: `Launched ${d.name || 'fleet vessel'} from harbor dockyard.`,
        eraId: d.eraId,
        x: d.x,
        y: d.y,
      });
    });
    bus.on('NAVAL_BATTLE', (d) => {
      if (!d) return;
      this.add('war', `⛵ Naval Clash! ${d.attackerName || 'Warship'} engaged ${d.defenderName || 'enemy vessel'} off ${d.settlementBName || 'the coast'}.`, {
        icon: '⚓',
        milestone: false,
        settlementIds: [d.settlementAId, d.settlementBId].filter((id) => id != null),
        x: d.x,
        y: d.y
      });
    });
    bus.on('VESSEL_SUNK', (d) => {
      if (!d) return;
      const isWarship = d.victimKind === 'warship';
      const lootNote = d.cargoLost > 0 ? ` (${d.cargoLost} cargo seized)` : '';
      this.add('war', `💥 Naval Victory! ${d.killerName || 'Warship'} sank ${d.victimName || 'an enemy ship'}${lootNote}.`, {
        icon: '💥',
        milestone: isWarship,
        settlementIds: [d.killerSettlementId, d.victimSettlementId].filter((id) => id != null),
        x: d.x,
        y: d.y
      });
      if (isWarship) {
        this._cityHistory(d.killerSettlementId, {
          category: 'war',
          icon: '💥',
          title: `Sank ${d.victimName || 'Enemy Warship'}`,
          detail: `${d.killerName || 'Fleet'} prevailed in battle at sea.`,
          x: d.x,
          y: d.y,
        });
      }
    });
    bus.on('CONSTRUCTION_COMPLETED', (d) => {
      const bt = d?.buildingType || '';
      const builderBit = d?.builderName ? ` led by ${d.builderName}` : '';
      const bObj = d?.buildingId != null ? this.sim?.buildings?.find?.(b => b && b.id === d.buildingId) : null;
      const sid = d?.settlementId ?? bObj?.settlementId ?? null;
      if (bt === 'dock') {
        this.add('founding', `⚓ A harbor dock${builderBit} was completed at (${Math.round(d.x || 0)}, ${Math.round(d.y || 0)}), opening the waters to fishing and trade.`, {
          icon: '⚓',
          agentId: d.builderId ?? null,
          buildingId: d.buildingId ?? null,
          x: d.x,
          y: d.y
        });
        this._cityHistory(sid, {
          category: 'civic',
          icon: '⚓',
          title: 'Harbor Dock Built',
          detail: `Completed coastal dock${builderBit}.`,
          x: d.x,
          y: d.y,
        });
      } else if (String(bt).startsWith('monument_') || bt === 'castle' || bt === 'nuclear_plant' || bt === 'missile_silo' || bt === 'research_lab' || bt === 'academy' || bt === 'fusion_lab' || bt === 'data_hub' || bt === 'library') {
        const label = d.customName || bt.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
        const isLandmark = String(bt).startsWith('monument_') || bt === 'castle' || bt === 'nuclear_plant' || bt === 'missile_silo' || bt === 'fusion_lab';
        if (isLandmark) {
          this.add('wonder', `🏛️ ${label}${builderBit} was completed at (${Math.round(d.x || 0)}, ${Math.round(d.y || 0)}).`, {
            icon: '🏛️',
            agentId: d.builderId ?? null,
            buildingId: d.buildingId ?? null,
            x: d.x,
            y: d.y
          });
        }
        this._cityHistory(sid, {
          category: String(bt).startsWith('monument_') ? 'wonder' : 'civic',
          icon: bt === 'missile_silo' || bt === 'nuclear_plant' ? '☢️' : bt === 'library' || bt === 'academy' ? '📚' : '🏛️',
          title: `Completed ${label}`,
          detail: `${label}${builderBit} opened at (${Math.round(d.x || 0)}, ${Math.round(d.y || 0)}).`,
          x: d.x,
          y: d.y,
        });
      }
    });
    bus.on('infrastructure:bridge_built', (d) => {
      this.add('founding', `🌉 Engineers of ${d?.faction || 'the realm'} spanned a ${d?.span || ''}-tile bridge across the waters.`, {
        icon: '🌉',
        x: d?.x,
        y: d?.y
      });
    });
    bus.on('SOLDIER_WOUNDED', () => {
      this.woundCount = (this.woundCount ?? 0) + 1;
    });
    bus.on('building_destroyed', (d) => {
      const b = d.building;
      if (b && (b.buildingType === 'castle' || b.buildingType === 'tower')) {
        this.add('ruin', `The great ${b.buildingType} fell to ${d.cause || 'war'}. Only smoldering stones remain.`);
      }
    });
    bus.on('EVENT_OCCURRED', (ev) => {
      if (!ev) return;
      const kindMap = { plague: 'plague', famine: 'famine', earthquake: 'ruin', golden_harvest: 'culture' };
      const kind = kindMap[ev.type] || 'culture';
      this.add(kind, `${ev.name}: ${ev.description || ''}`.trim(), {
        x: ev.x,
        y: ev.y,
        settlementId: ev.settlementId,
      });
    });
    bus.on('CASTLE_BUILT', (d) => {
      this.add('era', `${d.settlementName || 'A lord'} raised a castle — an age of stone begins.`);
      this._cityHistory(d.settlementId, {
        category: 'wonder',
        icon: '🏰',
        title: 'Fortress Castle Raised',
        detail: `${d.settlementName || 'The realm'} completed a stone keep.`,
      });
    });
    bus.on('SETTLEMENT_ABANDONED', (d) => {
      this.add('ruin', `${d.name || 'A settlement'} stands abandoned. Nature reclaims its roads.`);
      this._cityHistory(d.id, {
        category: 'crisis',
        icon: '🏚️',
        title: `${d.name || 'Settlement'} Abandoned`,
        detail: `No citizens remained; rooftops fell silent.`,
      });
    });
    bus.on('SETTLEMENT_REFUNDED', (d) => {
      this.add('founding', `${d.name || 'Ancient ruins'} was resettled — its halls echo with new voices.`);
      this._cityHistory(d.id, {
        category: 'civic',
        icon: '🏡',
        title: `${d.name || 'Settlement'} Resettled`,
        detail: `Pioneers reclaimed the ancient site and relit the hearth.`,
      });
    });
    bus.on('BUILDING_COLLAPSED', (d) => {
      this.add('ruin', `Another roof at ${d.name || 'the ruins'} collapsed into dust (${d.buildingType || 'structure'}).`);
    });
    bus.on('SETTLEMENT_FORGOTTEN', (d) => {
      this.add('ruin', `${d.name || 'A forgotten hold'} has crumbled beyond memory. Its name passes from the chronicle.`);
    });
    bus.on('ANIMAL_KILLED', (d) => {
      if (d.by === 'wolf') this.add('death', `A ${d.species} was torn apart by wolves in the wild.`);
    });
    bus.on('NUCLEAR_STRIKE', (d) => {
      const att = d.attackerName || (d.isGodPower ? 'Divine Wrath' : 'An atomic power');
      const tgt = d.targetName || `(${Math.round(d.x || 0)}, ${Math.round(d.y || 0)})`;
      const why = d.reason ? ` Why: ${d.reason}.` : '';
      this.add('ruin', `☢️ NUCLEAR STRIKE! ${att} detonated an atomic warhead on ${tgt} (${d.deaths || d.casualties || 0} dead, ${d.buildingsRuined || 0} ruined).${why}`, {
        icon: '☢️',
        milestone: true,
        settlementId: d.targetId ?? d.attackerId ?? null,
        x: d.x,
        y: d.y
      });
      this._cityHistory(d.targetId, {
        category: 'crisis',
        icon: '☢️',
        title: `Struck by Atomic Warhead`,
        detail: `${att} detonated a warhead (${d.casualties || d.deaths || 0} killed, ${d.buildingsRuined || 0} structures ruined).`,
        tick: d.tick,
        x: d.x,
        y: d.y,
      });
      this._cityHistory(d.attackerId, {
        category: 'war',
        icon: '☢️',
        title: `Launched Atomic Strike on ${tgt}`,
        detail: d.reason || `Detonated nuclear weapon over ${tgt}.`,
        tick: d.tick,
        x: d.x,
        y: d.y,
      });
    });
    bus.on('RADAR_INTERCEPT', (d) => {
      if (!d) return;
      if (d.kind === 'warhead') {
        this.add('war', `📡 SAM INTERCEPTION! ${d.settlementName || 'Air Defense'}'s radar battery shot down an incoming ${d.attackerName || 'hostile'} nuclear warhead mid-flight!`, {
          icon: '📡',
          milestone: true,
          settlementId: d.settlementId,
          x: d.x,
          y: d.y,
        });
        this._cityHistory(d.settlementId, {
          category: 'war',
          icon: '📡',
          title: `Warhead Intercepted Mid-Flight`,
          detail: `Radar SAM defense neutralized an atomic warhead from ${d.attackerName || 'a hostile power'}.`,
          tick: d.tick,
          x: d.x,
          y: d.y,
        });
      }
    });
    bus.on('RAIL_CONVOY_RAIDED', (d) => {
      if (!d) return;
      this.add('war', `🚂 Freight Raid! Hostile forces ambushed ${d.name || 'a rail convoy'} bound from ${d.originName || 'the depot'}.`, {
        icon: '🚂',
        settlementId: d.originId,
        x: d.x,
        y: d.y,
      });
    });
    bus.on('NUCLEAR_WARHEAD_BUILT', (d) => {
      this.add('era', `☢️ ${d.settlementName || 'A modern power'} completed Nuclear Warhead #${d.warheads || 1} — atomic deterrence has arrived.`, {
        icon: '☢️',
        settlementId: d.settlementId
      });
      this._cityHistory(d.settlementId, {
        category: 'era',
        icon: '☢️',
        title: `Armed Nuclear Warhead #${d.warheads || 1}`,
        detail: `Completed strategic atomic warhead assembly.`,
      });
    });
    bus.on('NUCLEAR_DETERRENCE_SABOTAGED', (d) => {
      if (!d) return;
      const bLabel = d.destroyedBuildingType ? d.destroyedBuildingType.replace(/_/g, ' ') : 'nuclear launch bunker';
      this.add('espionage', `☢️ Sabotage! Covert charges destroyed ${d.settlementName || 'a nuclear power'}'s ${bLabel} (${d.warheadsLost || 0} warheads lost, deterrence offline).`, {
        icon: '💣',
        settlementId: d.settlementId,
      });
      this._cityHistory(d.settlementId, {
        category: 'crisis',
        icon: '💣',
        title: `Nuclear Deterrence Sabotaged`,
        detail: `Enemy saboteurs destroyed ${bLabel}, neutralizing ${d.warheadsLost || 0} warhead(s) & knocking MAD offline.`,
        tick: d.tick,
      });
    });
    bus.on('WONDER_SABOTAGED', (d) => {
      if (!d) return;
      this.add('espionage', `💥 Monument Sabotaged! Infiltrators demolished ${d.settlementName || 'a realm'}'s ${d.wonderName || 'Great Wonder'} into ruins!`, {
        icon: '💥',
        settlementId: d.settlementId,
        x: d.x,
        y: d.y,
      });
      this._cityHistory(d.settlementId, {
        category: 'crisis',
        icon: '💥',
        title: `Great Wonder Sabotaged: ${d.wonderName || 'Monument'}`,
        detail: `Saboteurs demolished ${d.wonderName || 'the monument'}, shattering its regional buff.`,
        tick: d.tick,
        x: d.x,
        y: d.y,
      });
    });
    bus.on('URBAN_REBELLION', (d) => {
      const reason = d.reason ? ` (${d.reason})` : '';
      this.add('war', `🔥 Urban Uprising! Rebels rose up inside ${d.settlementName || 'a besieged city'}${reason}.`, {
        icon: '🔥',
        settlementId: d.settlementId,
        x: d.x,
        y: d.y
      });
      this._cityHistory(d.settlementId, {
        category: 'war',
        icon: '🔥',
        title: `Urban Uprising`,
        detail: `Armed insurgents fought inside ${d.settlementName || 'city streets'}${reason}.`,
        x: d.x,
        y: d.y,
      });
    });
    bus.on('SETTLEMENT_COLLAPSED', (d) => {
      this.add('ruin', `🏚️ TOTAL COLLAPSE! ${d.name || 'A once-great city'} fell to complete ruin (${d.reason || 'devastation'}).`, {
        icon: '🏚️',
        settlementId: d.settlementId,
        x: d.x,
        y: d.y
      });
    });
    bus.on('SANCTIONS_IMPOSED', (d) => {
      this.add('diplomacy', `🚫 Embargo! ${d.fromName || d.issuerName || 'A realm'} imposed trade sanctions on ${d.targetName || 'a rival'}${d.reason ? ` — ${d.reason}` : ''}.`, {
        icon: '🚫',
        milestone: false,
        x: d.x,
        y: d.y
      });
    });
    bus.on('ULTIMATUM_ISSUED', (d) => {
      const demandLabel = String(d.demand || d.kind || 'tribute').replace(/_/g, ' ');
      this.add('war', `📜 Ultimatum! ${d.fromName || d.issuerName || 'A power'} issued a ${demandLabel} ultimatum to ${d.targetName || 'a neighbor'}: ${d.outcome || 'rejected'}.`, {
        icon: '📜',
        x: d.x,
        y: d.y
      });
    });
    bus.on('ESPIONAGE_OPERATION', (d) => {
      if (!d) return;
      this.add('espionage', `${d.title || 'Covert Operation'}: ${d.what || ''}`.trim(), {
        icon: d.success ? '🕵️' : '🚨',
        x: d.x,
        y: d.y
      });
      if (d.targetId != null && d.opType !== 'counter_espionage') {
        this._cityHistory(d.targetId, {
          category: 'crisis',
          icon: d.success ? '🕵️' : '🚨',
          title: d.title || 'Espionage Strike',
          detail: d.what || '',
          tick: d.tick,
          x: d.x,
          y: d.y,
        });
      }
    });
    bus.on('GUILD_FOUNDED', (d) => {
      if (!d) return;
      this.add('culture', `⚖️ ${d.settlementName || 'A settlement'} chartered the ${d.guildName || 'Guild'}.`, {
        icon: '⚖️',
        milestone: false,
        settlementId: d.settlementId
      });
      this._cityHistory(d.settlementId, {
        category: 'culture',
        icon: '⚖️',
        title: `Chartered ${d.guildName || 'Guild'}`,
        detail: `${d.settlementName} unlocked formal guild influence.`,
      });
    });
    bus.on('FESTIVAL_CELEBRATED', (d) => {
      if (!d) return;
      this._cityHistory(d.settlementId, {
        category: 'culture',
        icon: d.icon || '🎉',
        title: d.title || 'Seasonal Festival',
        detail: `Celebrated ${d.title || 'a civic festival'} (Renown ${d.culturalRenown || 10}).`,
        tick: d.tick,
      });
    });
    bus.on('GOLDEN_AGE_STARTED', (d) => {
      if (!d) return;
      this._cityHistory(d.settlementId, {
        category: 'culture',
        icon: '✨',
        title: `Cultural Golden Age`,
        detail: `${d.settlementName} entered a Golden Age (${d.prestigeTier || 'Illustrious'} Renown ${d.culturalRenown}).`,
        tick: d.tick,
      });
    });
    bus.on('CULTURE_EVOLVED', (d) => {
      if (!d) return;
      this._cityHistory(d.settlementId, {
        category: 'culture',
        icon: '📜',
        title: d.title || 'Civic Tradition Adopted',
        detail: `${d.settlementName} embraced a lasting cultural custom.`,
      });
    });
    bus.on('WONDER_SURVEYED', (d) => {
      if (!d) return;
      this._cityHistory(d.settlementId, {
        category: 'wonder',
        icon: '🏗️',
        title: `Surveyed ${d.wonderName || 'Great Wonder'}`,
        detail: `Broke ground on Stage 1/3 (${d.buffLabel || 'Great Monument'}).`,
        tick: d.tick,
      });
    });
    bus.on('WONDER_STAGE_COMPLETED', (d) => {
      if (!d) return;
      this.add('wonder', `🏛️ ${d.settlementName || 'A realm'} raised Stage ${d.stage}/${d.maxStage || 3} of ${d.wonderName || 'a Great Wonder'}.`, {
        icon: '🏛️',
        settlementId: d.settlementId
      });
      this._cityHistory(d.settlementId, {
        category: 'wonder',
        icon: '🏛️',
        title: `${d.wonderName} — Stage ${d.stage}/${d.maxStage || 3}`,
        detail: `Completed construction stage ${d.stage} of ${d.wonderName}.`,
        tick: d.tick,
      });
    });
    bus.on('WONDER_COMPLETED', (d) => {
      if (!d) return;
      this.add('wonder', `🏛️ GREAT WONDER COMPLETED! ${d.settlementName || 'A realm'} unveiled ${d.wonderName || 'a Monument'} (${d.buffLabel || 'regional mastery'}).`, {
        icon: '🏛️',
        settlementId: d.settlementId
      });
      this._cityHistory(d.settlementId, {
        category: 'wonder',
        icon: '🏛️',
        title: `Unveiled ${d.wonderName}`,
        detail: `Finished Stage 3/3 — granted ${d.buffLabel || 'Wonder mastery'}.`,
        tick: d.tick,
      });
    });
    bus.on('FORTIFICATIONS_BUILT', (d) => {
      if (!d) return;
      this.add('founding', `🧱 ${d.settlementName || 'A city'} raised ${d.tierName || 'perimeter fortifications'} (${d.segmentsCount || 0} wall segments, ${d.towersCount || 0} watchtowers).`, {
        icon: '🧱',
        settlementId: d.settlementId,
        x: d.x,
        y: d.y
      });
      this._cityHistory(d.settlementId, {
        category: 'war',
        icon: '🧱',
        title: `Raised ${d.tierName || 'Walls'}`,
        detail: `Fortified perimeter with ${d.segmentsCount || 0} wall segments and ${d.towersCount || 0} towers.`,
        x: d.x,
        y: d.y,
      });
    });
    bus.on('WALL_BREACHED', (d) => {
      if (!d) return;
      const targetPart = d.wasGate ? 'gatehouse' : 'perimeter wall';
      this.add('war', `💥 ${d.attackerName || 'Besiegers'} smashed a physical breach through ${d.settlementName || 'a city'}'s ${targetPart} at (${d.x}, ${d.y})!`, {
        icon: '💥',
        settlementId: d.settlementId,
        x: d.x,
        y: d.y
      });
      this._cityHistory(d.settlementId, {
        category: 'war',
        icon: '💥',
        title: `Walls Breached by ${d.attackerName || 'Besiegers'}`,
        detail: `Enemy rams shattered the ${targetPart} at (${d.x}, ${d.y}).`,
        x: d.x,
        y: d.y,
      });
    });
  }

  serialize() {
    return {
      nextEntryId: this._nextEntryId,
      entries: this.entries.map(e => ({ ...e })),
      milestones: this.milestones.map(m => ({ ...m }))
    };
  }

  static deserialize(data, sim) {
    const system = new ChronicleSystem(sim);
    if (data) {
      system.entries = Array.isArray(data.entries) ? data.entries.slice(-MAX_ENTRIES) : [];
      if (Array.isArray(data.milestones)) {
        system.milestones = data.milestones.slice(-MAX_MILESTONES).map((m) => ({
          ...m,
          year: m.year ?? (Math.floor((m.tick ?? 0) / 400) + 1)
        }));
      } else {
        // Backfill legacy saves seamlessly from entries
        system.milestones = system.entries
          .filter((e) => e && MILESTONE_KINDS.has(e.kind))
          .slice(-MAX_MILESTONES)
          .map((e) => ({
            ...e,
            year: e.year ?? (Math.floor((e.tick ?? 0) / 400) + 1),
            milestone: true
          }));
      }
      system._nextEntryId = data.nextEntryId || (system.entries.length + 1);
    }
    return system;
  }
}
