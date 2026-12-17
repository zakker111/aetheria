/**
 * Weather & Environmental Cataclysm System
 * Governs dynamic seasonal weather cycles (Clear, Rain, Thunderstorm, Drought, Snow, Blizzard),
 * physical environmental interactions, lightning strikes, wildfire dousing, and disasters.
 */

export const WEATHER_TYPES = {
  CLEAR: { id: 'clear', name: 'Clear Skies', icon: '☀️', ambientLight: 1.0, description: 'Gentle breeze and fertile clear skies' },
  RAIN: { id: 'rain', name: 'Rainstorm', icon: '🌧️', ambientLight: 0.85, description: 'Precipitation douses wildfires & enriches soil' },
  STORM: { id: 'storm', name: 'Thunderstorm', icon: '⛈️', ambientLight: 0.65, description: 'Severe thunder, dark tempest & lightning strikes' },
  DROUGHT: { id: 'drought', name: 'Solar Drought', icon: '🔥', ambientLight: 1.15, description: 'Intense sun increases wildfire hazards' },
  SNOW: { id: 'snow', name: 'Snowfall', icon: '❄️', ambientLight: 0.92, description: 'Crisp winter snowfall freezing inland lakes while rivers stay flowing' },
  BLIZZARD: { id: 'blizzard', name: 'Blizzard', icon: '🌨️', ambientLight: 0.72, description: 'Gale-force snowstorm freezing lakes solid and straining town firewood' },
};

const WEATHER_BY_ID = Object.create(null);
for (const cfg of Object.values(WEATHER_TYPES)) {
  WEATHER_BY_ID[cfg.id] = cfg;
}

const SEASON_WEATHER_POOLS = {
  spring: ['clear', 'rain', 'clear', 'rain', 'storm', 'clear'],
  summer: ['clear', 'clear', 'drought', 'clear', 'storm', 'drought'],
  autumn: ['clear', 'rain', 'clear', 'storm', 'rain', 'clear'],
  winter: ['snow', 'clear', 'snow', 'blizzard', 'snow', 'rain'],
};

export class WeatherSystem {
  constructor(simulation) {
    this.sim = simulation;
    this.currentWeather = 'clear';
    this.weatherDuration = 500;
    this.weatherStartTick = 0;
    this.recentLightning = null; // { x, y, tick, expiresTick }
    this.recentDisaster = null; // { kind, x, y, radius, tick, expiresTick }
    this.lastDisasterTick = -999;
    this.disastersEnabled = simulation?.worldConfig?.disastersEnabled !== false;
  }

  getWeatherInfo() {
    const wConfig = WEATHER_BY_ID[this.currentWeather] || WEATHER_TYPES.CLEAR;
    return {
      type: this.currentWeather,
      name: wConfig.name,
      icon: wConfig.icon,
      description: wConfig.description,
      ambientLight: wConfig.ambientLight,
    };
  }

  setWeather(type, duration = 600) {
    const wConfig = WEATHER_TYPES[type.toUpperCase()] || WEATHER_BY_ID[type];
    if (!wConfig) return;
    this.currentWeather = type;
    this.weatherDuration = duration;
    this.weatherStartTick = this.sim.clock.tick;

    const season = this.sim?.clock?.getSeason?.() || 'spring';
    this.sim?.world?.updateSeasonalIce?.(season, type);

    this.sim.eventBus.emit('WEATHER_CHANGED', {
      weather: type,
      name: wConfig.name,
      icon: wConfig.icon,
      tick: this.sim.clock.tick,
    });
  }

  update(tick) {
    // Natural weather cycles every weatherDuration ticks
    if (tick - this.weatherStartTick >= this.weatherDuration) {
      this.cycleNaturalWeather(tick);
    }

    const world = this.sim.world;
    if (!world) return;

    // Rain & Storm environmental effects
    if (this.currentWeather === 'rain' || this.currentWeather === 'storm') {
      // 1. Douse burning fires naturally (bounded by active fire box)
      if (world.fireTiles && this.sim._fireActive) {
        const ft = world.fireTiles;
        const w = world.width, h = world.height;
        const minX = world._fireMinX !== undefined ? Math.max(0, world._fireMinX) : 0;
        const maxX = world._fireMaxX !== undefined ? Math.min(w - 1, world._fireMaxX) : w - 1;
        const minY = world._fireMinY !== undefined ? Math.max(0, world._fireMinY) : 0;
        const maxY = world._fireMaxY !== undefined ? Math.min(h - 1, world._fireMaxY) : h - 1;
        for (let y = minY; y <= maxY; y++) {
          const row = y * w;
          for (let x = minX; x <= maxX; x++) {
            const v = ft[row + x];
            if (v > 0) ft[row + x] = v > 2 ? v - 2 : 0;
          }
        }
      }

      // 2. Replenish water nodes periodically
      if (tick % 60 === 0 && this.sim.resources) {
        for (const res of this.sim.resources) {
          if (res.resourceType === 'water' && !res.destroyed) {
            res.amount = Math.min(res.maxAmount || 100, res.amount + 4);
          }
        }
      }
    } else if (this.currentWeather === 'snow' || this.currentWeather === 'blizzard') {
      // Snow gently dampens open wildfires (bounded by active fire box)
      if (world.fireTiles && this.sim._fireActive) {
        const ft = world.fireTiles;
        const w = world.width, h = world.height;
        const minX = world._fireMinX !== undefined ? Math.max(0, world._fireMinX) : 0;
        const maxX = world._fireMaxX !== undefined ? Math.min(w - 1, world._fireMaxX) : w - 1;
        const minY = world._fireMinY !== undefined ? Math.max(0, world._fireMinY) : 0;
        const maxY = world._fireMaxY !== undefined ? Math.min(h - 1, world._fireMaxY) : h - 1;
        for (let y = minY; y <= maxY; y++) {
          const row = y * w;
          for (let x = minX; x <= maxX; x++) {
            const v = ft[row + x];
            if (v > 0) ft[row + x] = v - 1;
          }
        }
      }
    }

    // Storm lightning strikes
    if (this.currentWeather === 'storm' && tick % 45 === 0) {
      // Deterministic lightning strike
      const rng = this.sim._rng();
      if (rng.next() < 0.45) {
        const lx = Math.floor(rng.next() * (world.width - 8)) + 4;
        const ly = Math.floor(rng.next() * (world.height - 8)) + 4;
        this.strikeLightning(lx, ly, false);
      }
    }

    // Drought effects: increase fire spread sensitivity and dry shallow springs
    if (this.currentWeather === 'drought' && tick % 80 === 0) {
      if (this.sim.resources) {
        for (const res of this.sim.resources) {
          if (res.resourceType === 'water' && !res.destroyed && res.amount > 10) {
            res.amount = Math.max(5, res.amount - 2);
          }
        }
      }
    }

    // Deterministic seasonal environmental disasters (when enabled in WorldConfig)
    const disastersOn = this.disastersEnabled && this.sim?.worldConfig?.disastersEnabled !== false;
    if (disastersOn && tick >= 240 && tick % 200 === 0 && (tick - (this.lastDisasterTick ?? -999)) >= 480) {
      const settlements = Array.from(this.sim.settlementSystem?.settlements?.values() || [])
        .filter((s) => s && !s.ruined && s.center);
      if (settlements.length > 0) {
        const rng = this.sim._rng();
        if (rng.next() < 0.22) {
          const season = this.sim?.clock?.getSeason?.() || 'spring';
          const kind = season === 'winter'
            ? 'blizzard'
            : (season === 'spring' || season === 'autumn')
              ? (rng.next() < 0.55 ? 'flood' : 'earthquake')
              : 'earthquake';
          const target = settlements[Math.floor(rng.next() * settlements.length)];
          const ox = Math.floor((rng.next() - 0.5) * 14);
          const oy = Math.floor((rng.next() - 0.5) * 14);
          const dx = Math.max(6, Math.min(world.width - 6, Math.floor(target.center.x + ox)));
          const dy = Math.max(6, Math.min(world.height - 6, Math.floor(target.center.y + oy)));
          this.triggerDisaster(kind, dx, dy, false);
        }
      }
    }
  }

  cycleNaturalWeather(_tick) {
    const season = this.sim?.clock?.getSeason?.() || 'spring';
    const types = SEASON_WEATHER_POOLS[season] || SEASON_WEATHER_POOLS.spring;
    const rng = this.sim._rng();
    const nextType = types[Math.floor(rng.next() * types.length)];
    this.setWeather(nextType, 450 + Math.floor(rng.next() * 350));
  }

  /**
   * Trigger a deterministic environmental disaster ('flood', 'earthquake', 'blizzard')
   * centered near (cx, cy). Returns impact telemetry for HUD/tests.
   */
  triggerDisaster(kind, cx, cy, manual = false) {
    const world = this.sim?.world;
    if (!world) return null;
    const tick = this.sim.clock?.tick ?? 0;
    const tx = Math.max(2, Math.min(world.width - 3, Math.floor(cx)));
    const ty = Math.max(2, Math.min(world.height - 3, Math.floor(cy)));
    const radius = kind === 'blizzard' ? 18 : (kind === 'flood' ? 9 : 8);

    this.lastDisasterTick = tick;
    this.recentDisaster = {
      kind,
      x: tx,
      y: ty,
      radius,
      tick,
      expiresTick: tick + 24,
    };

    let damagedBuildings = 0;
    let dousedFires = 0;
    let affectedAgents = 0;

    if (kind === 'blizzard') {
      this.setWeather('blizzard', 280);
      for (const a of (this.sim.agents || [])) {
        if (!a || !a.alive) continue;
        if (Math.hypot(a.x - tx, a.y - ty) <= radius) {
          affectedAgents++;
          if (a.needs) a.needs.rest = Math.max(0, (a.needs.rest ?? 80) - 8);
        }
      }
      this.sim.chronicleSystem?.add?.(
        'disaster',
        `🌨️ A howling Winter Blizzard swept across the realm!`,
        { icon: '🌨️', x: tx, y: ty }
      );
    } else if (kind === 'flood') {
      if (this.currentWeather === 'clear' || this.currentWeather === 'drought') {
        this.setWeather('rain', 300);
      }
      dousedFires = this.douseFireArea(tx, ty, radius);
      const r2 = radius * radius;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          const gx = tx + dx;
          const gy = ty + dy;
          if (gx < 1 || gy < 1 || gx >= world.width - 1 || gy >= world.height - 1) continue;
          const idx = gy * world.width + gx;
          if (world.moisture) world.moisture[idx] = Math.min(1, (world.moisture[idx] || 0.5) + 0.25);
          // Floodwaters wash away fragile un-paved dirt roads at the core
          if (dx * dx + dy * dy <= 16 && world.roadTiles && world.roadTiles[idx] === 1) {
            world.roadTiles[idx] = 0;
          }
        }
      }
      for (const b of (this.sim.buildings || [])) {
        if (!b || b.isRuined) continue;
        const dist = Math.hypot(b.x - tx, b.y - ty);
        if (dist <= radius) {
          const isMonument = Boolean(b.isHeritage || String(b.buildingType || '').startsWith('monument_'));
          const dmg = isMonument ? 3 : (b.buildingType === 'dock' ? 4 : 12);
          if (typeof b.applyDamage === 'function') {
            b.applyDamage(dmg, { cause: 'flood', tick });
          } else {
            b.health = Math.max(0, (b.health || 100) - dmg);
            if (b.health <= 0) { b.isRuined = true; b.ruinedAtTick = tick; }
          }
          if (b.isRuined) this.sim._invalidateBuildingCache?.();
          damagedBuildings++;
        }
      }
      this.sim.chronicleSystem?.add?.(
        'disaster',
        `🌊 Heavy River Floods inundated the valley at (${tx}, ${ty})!`,
        { icon: '🌊', x: tx, y: ty }
      );
    } else if (kind === 'earthquake') {
      const r2 = radius * radius;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          const gx = tx + dx;
          const gy = ty + dy;
          if (gx < 1 || gy < 1 || gx >= world.width - 1 || gy >= world.height - 1) continue;
          const idx = gy * world.width + gx;
          if (world.craterTiles && (dx * dx + dy * dy <= 9)) {
            world.craterTiles[idx] = Math.min(200, (world.craterTiles[idx] || 0) + 55);
            world._craterActive = true;
          }
        }
      }
      for (const b of (this.sim.buildings || [])) {
        if (!b || b.isRuined) continue;
        const dist = Math.hypot(b.x - tx, b.y - ty);
        if (dist <= radius) {
          const isMonument = Boolean(b.isHeritage || String(b.buildingType || '').startsWith('monument_'));
          const dmg = isMonument ? 4 : Math.max(8, Math.round(22 - dist * 1.4));
          if (typeof b.applyDamage === 'function') {
            b.applyDamage(dmg, { cause: 'earthquake', tick });
          } else {
            b.health = Math.max(0, (b.health || 100) - dmg);
            if (b.health <= 0) { b.isRuined = true; b.ruinedAtTick = tick; }
          }
          if (b.isRuined) this.sim._invalidateBuildingCache?.();
          damagedBuildings++;
        }
      }
      for (const a of (this.sim.agents || [])) {
        if (!a || !a.alive) continue;
        if (Math.hypot(a.x - tx, a.y - ty) <= radius) {
          affectedAgents++;
          a.health = Math.max(8, (a.health ?? 100) - 6);
          if (a.needs) a.needs.health = a.health;
          a.path = null;
        }
      }
      this.sim.chronicleSystem?.add?.(
        'disaster',
        `🌋 An Earthquake shook the earth near (${tx}, ${ty}) (${damagedBuildings} structures shaken)!`,
        { icon: '🌋', x: tx, y: ty }
      );
    }

    const struckSettlementIds = [];
    if (this.sim.settlementSystem?.settlements) {
      const settlements = Array.from(this.sim.settlementSystem.settlements.values())
        .filter((s) => s && !s.ruined && s.center)
        .sort((a, b) => a.id - b.id);
      const hitRange = radius + 10;
      for (const s of settlements) {
        if (Math.hypot(s.center.x - tx, s.center.y - ty) <= hitRange) {
          s.lastDisasterStruckTick = tick;
          s.lastDisasterKind = kind;
          const pop = s.population || s.agentIds?.size || 0;
          if (pop <= 7 || damagedBuildings >= 2) {
            s.refugeeCooldownUntil = Math.min(s.refugeeCooldownUntil ?? tick, tick);
          }
          struckSettlementIds.push(s.id);
        }
      }
    }

    this.sim.eventBus.emit('DISASTER_STRUCK', {
      kind,
      x: tx,
      y: ty,
      radius,
      manual,
      damagedBuildings,
      dousedFires,
      affectedAgents,
      struckSettlementIds,
      tick,
    });

    return { kind, x: tx, y: ty, radius, damagedBuildings, dousedFires, affectedAgents, struckSettlementIds };
  }

  strikeLightning(x, y, manual = false) {
    const world = this.sim.world;
    if (!world) return;

    const tickNow = this.sim.clock?.tick ?? 0;
    this.recentLightning = {
      x,
      y,
      tick: tickNow,
      expiresTick: tickNow + 6,
    };

    // Lightning scorches the impact point and ignites flammable biomes
    const fx = Math.max(0, Math.min(world.width - 1, Math.floor(x)));
    const fy = Math.max(0, Math.min(world.height - 1, Math.floor(y)));
    const idx = fy * world.width + fx;
    if (world.scorchTile) world.scorchTile(fx, fy, 255);
    const biome = world.biome ? world.biome[idx] : 'grassland';
    if (biome === 'forest' || biome === 'jungle' || biome === 'savanna' || biome === 'grassland') {
      world.startFire(fx, fy, 45);
    }

    this.sim.eventBus.emit('LIGHTNING_STRIKE', {
      x,
      y,
      manual,
      tick: this.sim.clock.tick,
    });
  }

  douseFireArea(cx, cy, radius = 8) {
    const world = this.sim.world;
    if (!world || !world.fireTiles) return 0;

    let doused = 0;
    const r2 = radius * radius;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy <= r2) {
          const tx = Math.floor(cx + dx);
          const ty = Math.floor(cy + dy);
          if (tx >= 0 && tx < world.width && ty >= 0 && ty < world.height) {
            const idx = ty * world.width + tx;
            if (world.fireTiles[idx] > 0) {
              world.fireTiles[idx] = 0;
              doused++;
            }
            if (world.scorchedTiles && world.scorchedTiles[idx] > 0) {
              world.scorchedTiles[idx] = Math.max(0, world.scorchedTiles[idx] - 70);
            }
          }
        }
      }
    }
    return doused;
  }

  serialize() {
    return {
      currentWeather: this.currentWeather,
      weatherDuration: this.weatherDuration,
      weatherStartTick: this.weatherStartTick,
      lastDisasterTick: this.lastDisasterTick ?? -999,
      disastersEnabled: this.disastersEnabled !== false,
      recentDisaster: this.recentDisaster ? { ...this.recentDisaster } : null,
    };
  }

  static deserialize(data, sim) {
    const sys = new WeatherSystem(sim);
    if (data) {
      sys.currentWeather = data.currentWeather || 'clear';
      sys.weatherDuration = data.weatherDuration || 600;
      sys.weatherStartTick = data.weatherStartTick || 0;
      sys.lastDisasterTick = data.lastDisasterTick ?? -999;
      sys.disastersEnabled = data.disastersEnabled !== undefined
        ? Boolean(data.disastersEnabled)
        : (sim?.worldConfig?.disastersEnabled !== false);
      if (data.recentDisaster) {
        const rd = { ...data.recentDisaster };
        if (rd.expiresTick === undefined && typeof rd.tick === 'number') {
          rd.expiresTick = rd.tick + 24;
        }
        delete rd.expires;
        sys.recentDisaster = rd;
      } else {
        sys.recentDisaster = null;
      }
    }
    return sys;
  }
}

