// 2.5D Isometric & Top-Down Canvas Renderer Orchestrator.
// Coordinates camera, input, coordinate projection, Spatial LOD bounds, and delegates
// rendering passes to focused modules under ./passes/.
// Conforms to Aetheria architecture (renderer receives state snapshots, zero side-effects).
import { RNG } from "../core/rng.js";
import {
  lerpColor,
  renderSkyAndBackdrop,
  getBiomeColor,
  getCliffColor,
  render25DTerrain,
  render25DWaterAndRivers,
  render25DRoadsAndBridges
} from "./passes/terrainPass.js";
import {
  render25DFortification,
  render25DGroundItem,
  render25DResource,
  render25DBuilding,
  render25DSettlementCenter
} from "./passes/structuresPass.js";
import {
  render25DAnimal,
  render25DVessel,
  render25DAgent,
  render25DTrain,
  drawThoughtIcon,
  createCrowdBatchPool,
  resetCrowdBatchPool,
  pushCrowdBatchPip,
  flushCrowdBatch,
  getCrowdBucketFromFlags,
  getCrowdBucketFromAgent
} from "./passes/entitiesPass.js";
import { fillScratchAgentFromPacked, SPECIES_ENUM } from "../worker/frameBuffer";
import {
  hexToRgba,
  renderSettlementTerritories,
  renderDiplomacyLines,
  renderMapLensOverlay,
  renderKingdomActionBadges,
  renderWarbandMarkers,
  renderSkullMonuments,
  renderCombatEffects,
  renderBattleClashBeacons,
  renderCombatSpeechBubbles,
  renderClouds,
  renderWeather,
  renderDayNightLighting,
  renderVisualEffects,
  renderSpectralSpirits
} from "./passes/overlaysPass.js";
import { updateMapLensCache } from "./passes/mapLensEngine.js";
import { render2DScene } from "./passes/topDownPass.js";
import { buildWarsPanelRows, renderHUD, renderSelectionReticle } from "./passes/hudPass.js";
import { emitHoverPreview, emitNotification, emitWorldClick, subscribeGodEffects } from "../state/worldUiStore";

// Decorative-only visual randomness. Uses a fixed-seed stream instead of
// Math.random so cloud shapes and lightning jitter are reproducible across
// reloads and test runs (determinism guard: never Math.random).
const _visualRng = new RNG(0xAE712);

export class CanvasRenderer {
  constructor(canvas, world, simulation) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.world = world;
    this.simulation = simulation;

    // Camera state
    const initX = world ? world.width / 2 : 80;
    const initY = world ? world.height / 2 : 80;
    this.camera = {
      x: initX,
      y: initY,
      targetX: initX,
      targetY: initY,
      zoom: 12,
      targetZoom: 12,
      is25D: true,        // 2.5D Isometric Mode enabled by default!
      heightScale: 0.38,  // Vertical terrain elevation accentuation factor
      tilt: 0.52          // Isometric tilt ratio (y compression)
    };

    this.selectedEntity = null;
    this.followAgentId = null;
    this.followTarget = null;
    this._pressedKeys = new Set();
    this.hudTopOffset = 12;
    this._battleCycleIdx = 0;
    this.mapOverlayMode = "standard";

    // Clouds drifting across the sky
    this.clouds = [];
    this.initClouds();

    // God power FX animations
    this.visualEffects = [];

    // Precomputed color lookups for 60fps rendering
    this._biomeColorCache = {};
    this._frameAgeCache = new Map();

    // Memory pools for garbage-collection-free 60fps rendering
    this._renderList = [];
    this._renderItemPool = [];
    this._poolIndex = 0;
    this._seenBuildingIds = new Set();
    this._crowdBatchPool = createCrowdBatchPool();
    this._scratchAgent = {};
    this._hoverScratchAgent = {};
    this._scratchAnimal = { id: 0, species: "deer", x: 0, y: 0, _fromX: 0, _fromY: 0, alive: true, _facing: 1, _animCycle: 0, _movingHoldUntil: 0 };
    this._detailedAnimCache = new Map();
    this._packedCoordBuf = { x: 0, y: 0 };
    this._pN = { x: 0, y: 0 };
    this._pE = { x: 0, y: 0 };
    this._pS = { x: 0, y: 0 };
    this._pW = { x: 0, y: 0 };
    this._pTmp = { x: 0, y: 0 };

    // Frame timing & sub-tick interpolation state
    this._tickAlpha = 1;
    this._lastActiveAlpha = 1;
    this._frameDtMs = 16.67;
    this._frameDtSec = 0.01667;
    this._simSpeed = 1;
    this._frameNow = Date.now();
    this._currentSimTick = 0;
    this._isFrozen = false;

    // Camera shake (trauma-based) and hover tooltip throttling
    this._shakeTrauma = 0;
    this._shakePhase = 0;
    this._shakeEnabled = true;
    try {
      if (typeof window !== "undefined") {
        const savedShake = window.localStorage?.getItem("aetheria_shake");
        if (savedShake === "false") {
          this._shakeEnabled = false;
        } else if (savedShake === "true") {
          this._shakeEnabled = true;
        } else if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
          this._shakeEnabled = false;
        }
      }
    } catch {
      this._shakeEnabled = true;
    }
    this._reducedMotion = Boolean(
      typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    );
    this._lastBattleShakeTick = -1;
    this._lastHoverHitAt = 0;

    this.setupInput();
    this.setupEventListeners();
  }

  isShakeEnabled() {
    return this._shakeEnabled;
  }

  setShakeEnabled(enabled) {
    this._shakeEnabled = Boolean(enabled);
    if (!this._shakeEnabled) {
      this._shakeTrauma = 0;
    }
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem("aetheria_shake", String(this._shakeEnabled));
      }
    } catch {
      // Ignore storage restrictions
    }
    return this._shakeEnabled;
  }

  triggerScreenShake(intensity = 0.4) {
    if (!this._shakeEnabled) return;
    const clamped = Math.max(0, Math.min(1, intensity));
    this._shakeTrauma = Math.min(1, this._shakeTrauma + clamped);
  }

  setMapOverlayMode(mode = "standard") {
    this.mapOverlayMode = mode;
    updateMapLensCache(this, true);
    return this.mapOverlayMode;
  }

  cycleMapOverlayMode() {
    const modes = ["standard", "diplomacy", "epochs", "trade_naval", "density", "prosperity", "creed"];
    const idx = modes.indexOf(this.mapOverlayMode || "standard");
    this.mapOverlayMode = modes[(idx + 1) % modes.length];
    updateMapLensCache(this, true);
    return this.mapOverlayMode;
  }

  setFrameTiming(tickAlpha, frameDtMs, speed) {
    const clampedAlpha = tickAlpha < 0 ? 0 : tickAlpha > 1 ? 1 : tickAlpha;
    this._tickAlpha = clampedAlpha;
    if (speed > 0) this._lastActiveAlpha = clampedAlpha;
    this._isFrozen = frameDtMs <= 0 && (speed ?? 0) === 0;
    const dt = this._isFrozen ? 0 : (frameDtMs > 0 ? Math.min(100, frameDtMs) : 16.67);
    this._frameDtMs = dt;
    this._frameDtSec = dt * 0.001;
    this._simSpeed = speed ?? 1;
  }

  getSettlementAgeId(settlementId) {
    if (!settlementId) return 1;
    let ageId = this._frameAgeCache.get(settlementId);
    if (ageId !== undefined) return ageId;
    ageId = this.simulation?.civilizationAgeSystem?.getSettlementAge?.(settlementId)?.ageId || 1;
    this._frameAgeCache.set(settlementId, ageId);
    return ageId;
  }

  getRenderItem(kind, entity, x, y, depth) {
    let item = this._renderItemPool[this._poolIndex];
    if (!item) {
      item = { kind, entity, x, y, depth };
      this._renderItemPool.push(item);
    } else {
      item.kind = kind;
      item.entity = entity;
      item.x = x;
      item.y = y;
      item.depth = depth;
    }
    this._poolIndex++;
    return item;
  }

  get is25D() {
    return this.camera.is25D;
  }

  set is25D(val) {
    this.camera.is25D = Boolean(val);
  }

  initClouds() {
    this.clouds = [];
    const count = 14;
    const w = this.world?.width || 160;
    const h = this.world?.height || 160;
    for (let i = 0; i < count; i++) {
      this.clouds.push({
        x: _visualRng.next() * (w + 40) - 20,
        y: _visualRng.next() * (h + 40) - 20,
        speed: 0.02 + _visualRng.next() * 0.03,
        size: 8 + _visualRng.next() * 14,
        opacity: 0.22 + _visualRng.next() * 0.22,
        seed: _visualRng.next() * 100
      });
    }
  }

  setupEventListeners() {
    this._unsubGodEffects = subscribeGodEffects((effect) => {
      if (effect) {
        this.addVisualEffect(effect.type, effect.x, effect.y, effect);
        if (effect.type === "nuke") {
          this.triggerScreenShake(0.95);
        } else if (effect.type === "earthquake") {
          this.triggerScreenShake(0.72);
        } else if (effect.type === "smite") {
          this.triggerScreenShake(0.32);
        } else if (effect.type === "flood") {
          this.triggerScreenShake(0.24);
        }
      }
    });
  }

  addVisualEffect(type, x, y, data = {}) {
    this.visualEffects.push({
      type,
      x,
      y,
      data,
      start: Date.now(),
      duration: data.duration || 1200
    });
  }

  toggle25D() {
    this.camera.is25D = !this.camera.is25D;
    const modeName = this.camera.is25D ? "2.5D Isometric Mode" : "2D Top-Down Mode";
    emitNotification(`Camera: switched to ${modeName}`);
    return this.camera.is25D;
  }

  zoomBy(factor = 1.15) {
    if (!Number.isFinite(factor) || factor <= 0) return this.camera.targetZoom;
    const baseZoom = this.camera.targetZoom ?? this.camera.zoom ?? 12;
    this.camera.targetZoom = Math.max(3.5, Math.min(36, baseZoom * factor));
    return this.camera.targetZoom;
  }

  setFollowTarget(target) {
    if (!target || target.id == null) {
      this.followTarget = null;
      this.followAgentId = null;
      return;
    }
    this.followTarget = { kind: target.kind, id: target.id };
    this.followAgentId = target.kind === "agent" ? target.id : null;
  }

  cycleHeightScale() {
    const scales = [0.22, 0.38, 0.58, 0.08];
    const currIdx = scales.indexOf(this.camera.heightScale);
    this.camera.heightScale = scales[(currIdx + 1) % scales.length];
    const label = this.camera.heightScale === 0.08 ? "Low Relief" :
                  this.camera.heightScale === 0.22 ? "Gentle Hills" :
                  this.camera.heightScale === 0.38 ? "Standard 3D Heights" : "Dramatic Peaks";
    emitNotification(`Terrain: ${label}`);
  }

  setupInput() {
    if (!this.canvas) return;
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;
    let dragDistance = 0;
    let touchDistance = 0;
    let lastTouchClickAt = 0;

    this._onMouseDown = (e) => {
      e.preventDefault();
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      dragDistance = 0;
    };

    this._onMouseMove = (e) => {
      if (isDragging) {
        e.preventDefault();
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        dragDistance += Math.hypot(dx, dy);

        if (this.camera.is25D) {
          const tileW = this.camera.zoom * 2.8;
          const tileH = tileW * this.camera.tilt;
          const du = dx / (tileW * 0.5);
          const dv = dy / (tileH * 0.5);
          const worldDx = (du + dv) * 0.5;
          const worldDy = (dv - du) * 0.5;

          this.camera.x -= worldDx;
          this.camera.y -= worldDy;
        } else {
          this.camera.x -= dx / this.camera.zoom;
          this.camera.y -= dy / this.camera.zoom;
        }

        const maxW = (this.world?.width ?? 160) + 5;
        const maxH = (this.world?.height ?? 160) + 5;
        this.camera.x = Math.max(-5, Math.min(maxW, this.camera.x));
        this.camera.y = Math.max(-5, Math.min(maxH, this.camera.y));
        this.camera.targetX = this.camera.x;
        this.camera.targetY = this.camera.y;
        this.followAgentId = null;
        this.followTarget = null;
        lastX = e.clientX;
        lastY = e.clientY;
        emitHoverPreview(null);
      } else {
        this._updateHoverPreview(e);
      }
    };

    this._onMouseUp = (e) => {
      e.preventDefault();
      isDragging = false;
    };

    this._onMouseLeave = () => {
      isDragging = false;
      emitHoverPreview(null);
    };

    this._onWheel = (e) => {
      e.preventDefault();
      emitHoverPreview(null);
      const zoomFactor = e.deltaY > 0 ? 0.88 : 1.14;
      const baseZoom = this.camera.targetZoom ?? this.camera.zoom;
      this.camera.targetZoom = Math.max(3.5, Math.min(36, baseZoom * zoomFactor));
    };

    this._onClick = (e) => {
      e.preventDefault();
      if (Date.now() - lastTouchClickAt < 450) {
        return;
      }
      if (dragDistance > 6) {
        return;
      }
      const rect = this.canvas.getBoundingClientRect();
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;

      const banner = this._warBannerRect;
      if (banner && screenX >= banner.x && screenX <= banner.x + banner.w &&
          screenY >= banner.y && screenY <= banner.y + banner.h && banner.frontLine) {
        this.centerOn(banner.frontLine.x, banner.frontLine.y, Math.max(this.camera.zoom, 14));
        return;
      }

      const tog = this._warsToggleRect;
      if (tog && screenX >= tog.x && screenX <= tog.x + tog.w &&
          screenY >= tog.y && screenY <= tog.y + tog.h) {
        this._warsPanel = !this._warsPanel;
        return;
      }

      for (const row of (this._warsPanelRows || [])) {
        if (screenX >= row.x && screenX <= row.x + row.w &&
            screenY >= row.y && screenY <= row.y + row.h && row.frontLine) {
          this.centerOn(row.frontLine.x, row.frontLine.y, Math.max(this.camera.zoom, 14));
          return;
        }
      }

      const worldPos = this.screenToWorld(screenX, screenY);

      emitWorldClick({ x: worldPos.x, y: worldPos.y });
    };

    this._onTouchStart = (e) => {
      if (e.touches.length === 1) {
        isDragging = true;
        lastX = e.touches[0].clientX;
        lastY = e.touches[0].clientY;
        touchDistance = 0;
      }
    };

    this._onTouchMove = (e) => {
      if (isDragging && e.touches.length === 1) {
        const cx = e.touches[0].clientX;
        const cy = e.touches[0].clientY;
        const dx = cx - lastX;
        const dy = cy - lastY;
        touchDistance += Math.hypot(dx, dy);

        if (this.camera.is25D) {
          const tileW = this.camera.zoom * 2.8;
          const tileH = tileW * this.camera.tilt;
          const du = dx / (tileW * 0.5);
          const dv = dy / (tileH * 0.5);
          const worldDx = (du + dv) * 0.5;
          const worldDy = (dv - du) * 0.5;

          this.camera.x -= worldDx;
          this.camera.y -= worldDy;
        } else {
          this.camera.x -= dx / this.camera.zoom;
          this.camera.y -= dy / this.camera.zoom;
        }

        const maxW = (this.world?.width ?? 160) + 5;
        const maxH = (this.world?.height ?? 160) + 5;
        this.camera.x = Math.max(-5, Math.min(maxW, this.camera.x));
        this.camera.y = Math.max(-5, Math.min(maxH, this.camera.y));
        this.camera.targetX = this.camera.x;
        this.camera.targetY = this.camera.y;
        this.followAgentId = null;
        this.followTarget = null;
        lastX = cx;
        lastY = cy;
      }
    };

    this._onTouchEnd = (e) => {
      isDragging = false;
      if (touchDistance < 8 && e.changedTouches.length === 1) {
        lastTouchClickAt = Date.now();
        const rect = this.canvas.getBoundingClientRect();
        const screenX = e.changedTouches[0].clientX - rect.left;
        const screenY = e.changedTouches[0].clientY - rect.top;
        const worldPos = this.screenToWorld(screenX, screenY);
        emitWorldClick({ x: worldPos.x, y: worldPos.y });
      }
    };

    this._onKeyDown = (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Shift") {
        this._pressedKeys.add(e.key);
      }
    };

    this._onKeyUp = (e) => {
      this._pressedKeys.delete(e.key);
    };

    this._onWindowBlur = () => {
      this._pressedKeys.clear();
    };

    this.canvas.addEventListener("mousedown", this._onMouseDown);
    this.canvas.addEventListener("mousemove", this._onMouseMove);
    this.canvas.addEventListener("mouseup", this._onMouseUp);
    this.canvas.addEventListener("mouseleave", this._onMouseLeave);
    this.canvas.addEventListener("wheel", this._onWheel, { passive: false });
    this.canvas.addEventListener("click", this._onClick);
    this.canvas.addEventListener("touchstart", this._onTouchStart, { passive: true });
    this.canvas.addEventListener("touchmove", this._onTouchMove, { passive: true });
    this.canvas.addEventListener("touchend", this._onTouchEnd, { passive: true });
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", this._onKeyDown);
      window.addEventListener("keyup", this._onKeyUp);
      window.addEventListener("blur", this._onWindowBlur);
    }
  }

  setWorldAndSimulation(world, simulation) {
    this.world = world;
    this.simulation = simulation;
    this.selectedEntity = null;
    this.followAgentId = null;
    this.followTarget = null;
    this._pressedKeys.clear();
    this.visualEffects = [];
    if (this._terrainChunks) {
      this._terrainChunks.clear();
    }
    if (this._terrainChunksLatest) {
      this._terrainChunksLatest.clear();
    }
    this._terrainCacheBytes = 0;
    this._topDownTerrainCanvas = null;
    emitHoverPreview(null);
    this.initClouds();
  }

  /**
   * Targeted offscreen terrain chunk cache invalidation after divine terraforming.
   */
  invalidateTerrainAt(x, y, radius = 3) {
    const pad = Math.max(2, Math.ceil(radius) + 2);
    const minCX = Math.max(0, Math.floor(x - pad) >> 4);
    const maxCX = Math.max(minCX, Math.floor(x + pad) >> 4);
    const minCY = Math.max(0, Math.floor(y - pad) >> 4);
    const maxCY = Math.max(minCY, Math.floor(y + pad) >> 4);

    if (this._terrainChunksLatest) {
      for (let cy = minCY; cy <= maxCY; cy++) {
        for (let cx = minCX; cx <= maxCX; cx++) {
          this._terrainChunksLatest.delete(cy * 1024 + cx);
        }
      }
    }
    if (this._terrainChunks) {
      for (const [exactKey, entry] of this._terrainChunks.entries()) {
        if (entry && entry.cx >= minCX && entry.cx <= maxCX && entry.cy >= minCY && entry.cy <= maxCY) {
          this._terrainCacheBytes = Math.max(0, (this._terrainCacheBytes || 0) - (entry.bytes || 0));
          this._terrainChunks.delete(exactKey);
        }
      }
    }
    this._topDownTerrainCanvas = null;
    this._terrainSculptEpoch = (this._terrainSculptEpoch || 0) + 1;
  }

  _updateHoverPreview(e) {
    const sim = this.simulation;
    const world = this.world;
    if (!sim || !world || !this.canvas) return;
    if (typeof document !== "undefined" && document.body?.dataset?.screen === "title") {
      emitHoverPreview(null);
      return;
    }
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now - this._lastHoverHitAt < 45) return;
    this._lastHoverHitAt = now;

    const rect = this.canvas.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    if (screenX < 0 || screenY < 0 || screenX > rect.width || screenY > rect.height) {
      emitHoverPreview(null);
      return;
    }

    const worldPos = this.screenToWorld(screenX, screenY);
    const wx = worldPos.x;
    const wy = worldPos.y;
    if (wx < 0 || wy < 0 || wx >= world.width || wy >= world.height) {
      emitHoverPreview(null);
      return;
    }

    const entities = typeof world.getEntitiesNear === "function"
      ? world.getEntitiesNear(Math.floor(wx), Math.floor(wy), 2)
      : [];

    let bestAgent = null;
    let bestAgentDist = 1.45;
    let bestBuilding = null;
    let bestBuildingDist = 1.65;
    let bestResource = null;
    let bestResourceDist = 1.35;

    for (let i = 0; i < entities.length; i++) {
      const ent = entities[i];
      if (!ent) continue;
      const d = Math.hypot((ent.x ?? 0) - wx, (ent.y ?? 0) - wy);
      if (ent.type === "agent" && ent.alive !== false) {
        if (d < bestAgentDist) {
          bestAgentDist = d;
          bestAgent = ent;
        }
      } else if (ent.type === "building" && !ent.isRuined && !ent.destroyed) {
        if (d < bestBuildingDist) {
          bestBuildingDist = d;
          bestBuilding = ent;
        }
      } else if (ent.type === "resource" && !ent.destroyed && (ent.amount ?? 0) > 0) {
        if (d < bestResourceDist) {
          bestResourceDist = d;
          bestResource = ent;
        }
      }
    }

    // Worker proxy path: world.getEntitiesNear() returns [] so scan packed SoA agents + mirrored buildings/resources
    if (entities.length === 0 && (sim.agentsFrame || sim.isWorkerProxy)) {
      const af = sim.agentsFrame;
      if (af && af.count > 0) {
        let bestSlot = -1;
        let bestDistSq = bestAgentDist * bestAgentDist;
        for (let i = 0; i < af.count; i++) {
          if ((af.flags0[i] & 1) === 0) continue;
          const dx = af.x[i] - wx;
          const dy = af.y[i] - wy;
          const dSq = dx * dx + dy * dy;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestSlot = i;
          }
        }
        if (bestSlot >= 0) {
          bestAgentDist = Math.sqrt(bestDistSq);
          bestAgent = fillScratchAgentFromPacked(af, bestSlot, sim.palette || [], this._hoverScratchAgent);
          const hint = sim.getHoverHint?.(bestAgent.id);
          if (hint) {
            bestAgent.fullName = hint.fullName;
            bestAgent.name = hint.name || hint.fullName;
            bestAgent.jobTitle = hint.jobTitle;
            bestAgent.greatFigure = hint.greatFigure || (hint.greatFigureTitle ? { title: hint.greatFigureTitle } : null);
            bestAgent.kills = hint.kills;
          }
        }
      }
      const bList = sim.buildings;
      if (bList) {
        for (let i = 0; i < bList.length; i++) {
          const b = bList[i];
          if (!b || b.isRuined || b.destroyed) continue;
          const d = Math.hypot((b.x ?? 0) - wx, (b.y ?? 0) - wy);
          if (d < bestBuildingDist) {
            bestBuildingDist = d;
            bestBuilding = b;
          }
        }
      }
      const rList = sim.resources;
      if (rList) {
        for (let i = 0; i < rList.length; i++) {
          const rItem = rList[i];
          if (!rItem || rItem.destroyed || (rItem.amount ?? 0) <= 0) continue;
          const d = Math.hypot((rItem.x ?? 0) - wx, (rItem.y ?? 0) - wy);
          if (d < bestResourceDist) {
            bestResourceDist = d;
            bestResource = rItem;
          }
        }
      }
    }

    if (bestAgent) {
      const st = bestAgent.settlementId ? sim.settlementSystem?.settlements?.get(bestAgent.settlementId) : null;
      const wType = bestAgent.combat?.weaponType;
      const isFlying = bestAgent.combatRole === "plane" || bestAgent.combat?.isFlying || wType === "plane" || wType === "drone" || wType === "orbital_striker";
      const unitIcon = wType === "orbital_striker" ? "🛰️ " : wType === "drone" ? "🛸 " : isFlying ? "✈️ " : (bestAgent.isMonarch ? "👑 " : "");
      const job = wType === "orbital_striker"
        ? "Orbital Gunship"
        : wType === "drone"
          ? "Stealth Drone"
          : isFlying
            ? "Strike Fighter"
            : (bestAgent.jobTitle || bestAgent.job || "Citizen");
      const age = Math.floor(bestAgent.age || 0);
      const hp = Math.round(bestAgent.combat?.health ?? bestAgent.health ?? bestAgent.hp ?? 100);
      const maxHp = Math.round(bestAgent.combat?.maxHealth ?? bestAgent.maxHealth ?? bestAgent.maxHp ?? 100);
      const figureLabel = bestAgent.greatFigure?.title ? ` · ⭐ ${bestAgent.greatFigure.title}` : (isFlying && (bestAgent.kills || 0) > 0 ? ` · ${bestAgent.kills} kills` : "");
      emitHoverPreview({
        kind: "agent",
        title: `${unitIcon}${bestAgent.fullName || bestAgent.name || `Citizen #${bestAgent.id}`}`,
        subtitle: `${job} · Age ${age}${st ? ` · ${st.name}` : ""}`,
        meta: `HP ${hp}/${maxHp}${figureLabel}`,
        badgeColor: isFlying ? "#38bdf8" : (st?.color || "#38bdf8"),
        screenX: e.clientX,
        screenY: e.clientY,
      });
      return;
    }

    if (sim.infrastructureSystem?.railConvoys?.length > 0) {
      let bestTrain = null;
      let bestTDist = 1.9;
      const convoys = sim.infrastructureSystem.railConvoys;
      for (let i = 0; i < convoys.length; i++) {
        const c = convoys[i];
        if (!c || c.state === "wrecked") continue;
        const d = Math.hypot((c.x ?? 0) - wx, (c.y ?? 0) - wy);
        if (d < bestTDist) {
          bestTDist = d;
          bestTrain = c;
        }
      }
      if (bestTrain) {
        const isElec = (bestTrain.eraId || 7) >= 9;
        emitHoverPreview({
          kind: "train",
          title: `🚂 ${bestTrain.name || "Freight Train"}`,
          subtitle: `${isElec ? "Electric Maglev" : "Steam Freight"} · ${bestTrain.originName} → ${bestTrain.targetName}`,
          meta: `Cargo: ${bestTrain.cargoAmount} ${bestTrain.cargoType} · HP ${Math.round(bestTrain.hp)}/${Math.round(bestTrain.maxHp)}`,
          badgeColor: bestTrain.factionColor || "#f59e0b",
          screenX: e.clientX,
          screenY: e.clientY,
        });
        return;
      }
    }

    if (sim.warfareSystem?.warbands) {
      let bestWb = null;
      let bestWbDist = 2.2;
      for (const wb of sim.warfareSystem.warbands.values()) {
        if (!wb?.active) continue;
        const d = Math.hypot((wb.x ?? 0) - wx, (wb.y ?? 0) - wy);
        if (d < bestWbDist) {
          bestWbDist = d;
          bestWb = wb;
        }
      }
      if (bestWb) {
        const st = bestWb.settlementId ? sim.settlementSystem?.settlements?.get(bestWb.settlementId) : null;
        emitHoverPreview({
          kind: "warband",
          title: `${bestWb.settlementName || st?.name || "Realm"} Warband`,
          subtitle: `${bestWb.role || "army"} · ${bestWb.soldiers?.length || 0} troops`,
          meta: `Status: ${bestWb.state || "marching"}`,
          badgeColor: "#ef4444",
          screenX: e.clientX,
          screenY: e.clientY,
        });
        return;
      }
    }

    if (sim.navalSystem?.vessels?.length > 0) {
      let bestVessel = null;
      let bestVDist = 1.85;
      const vessels = sim.navalSystem.vessels;
      for (let i = 0; i < vessels.length; i++) {
        const v = vessels[i];
        if (!v) continue;
        const d = Math.hypot((v.x ?? 0) - wx, (v.y ?? 0) - wy);
        if (d < bestVDist) {
          bestVDist = d;
          bestVessel = v;
        }
      }
      if (bestVessel) {
        const st = bestVessel.settlementId ? sim.settlementSystem?.settlements?.get(bestVessel.settlementId) : null;
        const kindLabel = bestVessel.kind === "warship"
          ? `${bestVessel.vesselClass || "Warship"}`
          : bestVessel.kind === "barge"
            ? "Trade Barge"
            : bestVessel.kind === "raid"
              ? "Amphibious Longboat"
              : "Fishing Boat";
        const cargoMeta = bestVessel.kind === "warship"
          ? `HP ${Math.round(bestVessel.hp ?? 100)}/${Math.round(bestVessel.maxHp ?? 100)} · ${bestVessel.kills || 0} sunk · ${bestVessel.state || "patrolling"}`
          : bestVessel.cargo?.amount > 0
            ? `Cargo: ${bestVessel.cargo.amount} ${bestVessel.cargo.resource} · ${bestVessel.state || "sailing"}`
            : `State: ${bestVessel.state || "sailing"}`;
        emitHoverPreview({
          kind: "vessel",
          title: bestVessel.name || kindLabel,
          subtitle: `${kindLabel}${st ? ` · ${st.name}` : ""}`,
          meta: cargoMeta,
          badgeColor: bestVessel.bannerColor || "#38bdf8",
          screenX: e.clientX,
          screenY: e.clientY,
        });
        return;
      }
    }

    const anf = sim.animalsFrame;
    if (anf && anf.count > 0) {
      let bestSlot = -1;
      let bestADistSq = 1.65 * 1.65;
      for (let i = 0; i < anf.count; i++) {
        const dx = anf.x[i] - wx;
        const dy = anf.y[i] - wy;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestADistSq) {
          bestADistSq = dSq;
          bestSlot = i;
        }
      }
      if (bestSlot >= 0) {
        const f = anf.flags[bestSlot];
        const sp = SPECIES_ENUM[f & 0x7] || "deer";
        const fleeing = (f & 8) !== 0;
        const age = (f >>> 4) & 0x1ff;
        const spLabels = { deer: "Forest Deer", boar: "Wild Boar", wolf: "Timber Wolf" };
        const stateTxt = fleeing ? "Fleeing" : sp === "wolf" ? "Hunting" : "Foraging";
        emitHoverPreview({
          kind: "animal",
          title: `${sp === "wolf" ? "🐺" : sp === "boar" ? "🐗" : "🦌"} ${spLabels[sp] || "Wildlife"}`,
          subtitle: `${sp === "wolf" ? "Apex Predator" : "Wild Herd"} · ${stateTxt}`,
          meta: `HP ${Math.round(anf.hp[bestSlot] ?? 40)} · Age ${age}`,
          badgeColor: sp === "wolf" ? "#f97316" : "#34d399",
          screenX: e.clientX,
          screenY: e.clientY,
        });
        return;
      }
    } else if (sim.animalSystem?.animals?.length > 0) {
      let bestAnimal = null;
      let bestADist = 1.65;
      const animals = sim.animalSystem.animals;
      for (let i = 0; i < animals.length; i++) {
        const a = animals[i];
        if (!a || a.alive === false) continue;
        const d = Math.hypot((a.x ?? 0) - wx, (a.y ?? 0) - wy);
        if (d < bestADist) {
          bestADist = d;
          bestAnimal = a;
        }
      }
      if (bestAnimal) {
        const spLabels = { deer: "Forest Deer", boar: "Wild Boar", wolf: "Timber Wolf" };
        const stateTxt =
          (bestAnimal.fleeingTicks || 0) > 0
            ? "Fleeing"
            : (bestAnimal.migrateTicks || 0) > 0
              ? "Migrating"
              : bestAnimal.species === "wolf"
                ? "Hunting"
                : "Foraging";
        emitHoverPreview({
          kind: "animal",
          title: `${bestAnimal.species === "wolf" ? "🐺" : bestAnimal.species === "boar" ? "🐗" : "🦌"} ${spLabels[bestAnimal.species] || "Wildlife"}`,
          subtitle: `${bestAnimal.species === "wolf" ? "Apex Predator" : "Wild Herd"} · ${stateTxt}`,
          meta: `HP ${Math.round(bestAnimal.health ?? 40)} · Age ${Math.floor(bestAnimal.age || 0)}`,
          badgeColor: bestAnimal.species === "wolf" ? "#f97316" : "#34d399",
          screenX: e.clientX,
          screenY: e.clientY,
        });
        return;
      }
    }

    if (bestBuilding) {
      const st = bestBuilding.settlementId ? sim.settlementSystem?.settlements?.get(bestBuilding.settlementId) : null;
      const bType = bestBuilding.levelTitle || String(bestBuilding.buildingType || "Building").replace(/_/g, " ");
      const bLabel = bType.charAt(0).toUpperCase() + bType.slice(1);
      const hp = Math.round(bestBuilding.health ?? 100);
      const maxHp = Math.round(bestBuilding.maxHealth ?? 100);
      emitHoverPreview({
        kind: "building",
        title: bLabel,
        subtitle: `${st ? `${st.name} · ` : ""}Lv ${bestBuilding.level || 1}`,
        meta: bestBuilding.complete ? `HP ${hp}/${maxHp}` : `Under Construction (${Math.round(bestBuilding.constructionProgress || 0)}%)`,
        badgeColor: st?.color || "#f59e0b",
        screenX: e.clientX,
        screenY: e.clientY,
      });
      return;
    }

    if (bestResource) {
      const rKind = String(bestResource.resourceType || "resource").replace(/_/g, " ");
      const rTitle = rKind.charAt(0).toUpperCase() + rKind.slice(1);
      emitHoverPreview({
        kind: "resource",
        title: rTitle,
        subtitle: "Natural Deposit",
        meta: `${Math.round(bestResource.amount || 0)} units remaining`,
        badgeColor: "#34d399",
        screenX: e.clientX,
        screenY: e.clientY,
      });
      return;
    }

    if (sim.settlementSystem?.settlements) {
      let bestSet = null;
      let bestSetDist = 4.8;
      for (const s of sim.settlementSystem.settlements.values()) {
        if (!s?.center || s.ruined) continue;
        const d = Math.hypot(s.center.x - wx, s.center.y - wy);
        if (d < bestSetDist) {
          bestSetDist = d;
          bestSet = s;
        }
      }
      if (bestSet) {
        const ageInfo = sim.civilizationAgeSystem?.getSettlementAge?.(bestSet.id);
        const lensMeta = this._lensCache?.settlementMeta?.get(bestSet.id);
        const baseMeta = ageInfo ? `${ageInfo.icon || ""} Epoch ${ageInfo.ageId} · ${ageInfo.name}` : "";
        let lensLine = "";
        if (lensMeta) {
          const actTxt = `${lensMeta.action.icon} ${lensMeta.action.label}`;
          if (this.mapOverlayMode === "prosperity") {
            lensLine = `${actTxt} · 🌾 ${lensMeta.foodPerCapita.toFixed(1)}f/pop (${lensMeta.prosperityTier})`;
          } else if (this.mapOverlayMode === "creed") {
            lensLine = `${actTxt} · ${lensMeta.creed.icon} ${lensMeta.creed.name} (${lensMeta.creed.sharePct}%)`;
          } else if (this.mapOverlayMode === "density") {
            lensLine = `${actTxt} · 👥 ${lensMeta.pop} citizens`;
          } else {
            lensLine = actTxt;
          }
        }
        const combinedMeta = [baseMeta, lensLine].filter(Boolean).join(" · ");
        emitHoverPreview({
          kind: "settlement",
          title: bestSet.name || "Settlement",
          subtitle: `${bestSet.tier || "Settlement"} · Pop ${bestSet.population ?? bestSet.agentIds?.size ?? 0}`,
          meta: combinedMeta || undefined,
          badgeColor: lensMeta?.action?.color || bestSet.color || "#fbbf24",
          screenX: e.clientX,
          screenY: e.clientY,
        });
        return;
      }
    }

    emitHoverPreview(null);
  }

  destroy() {
    if (this._terrainChunks) {
      this._terrainChunks.clear();
      this._terrainChunks = null;
    }
    if (this._terrainChunksLatest) {
      this._terrainChunksLatest.clear();
      this._terrainChunksLatest = null;
    }
    this._terrainCacheBytes = 0;
    this._cloudSprite = null;
    this._lensCache = null;
    this._badgeWidthCache = null;
    emitHoverPreview(null);
    if (this._unsubGodEffects) {
      this._unsubGodEffects();
      this._unsubGodEffects = null;
    }
    if (this.canvas) {
      if (this._onMouseDown) this.canvas.removeEventListener("mousedown", this._onMouseDown);
      if (this._onMouseMove) this.canvas.removeEventListener("mousemove", this._onMouseMove);
      if (this._onMouseUp) this.canvas.removeEventListener("mouseup", this._onMouseUp);
      if (this._onMouseLeave) this.canvas.removeEventListener("mouseleave", this._onMouseLeave);
      if (this._onWheel) this.canvas.removeEventListener("wheel", this._onWheel);
      if (this._onClick) this.canvas.removeEventListener("click", this._onClick);
      if (this._onTouchStart) this.canvas.removeEventListener("touchstart", this._onTouchStart);
      if (this._onTouchMove) this.canvas.removeEventListener("touchmove", this._onTouchMove);
      if (this._onTouchEnd) this.canvas.removeEventListener("touchend", this._onTouchEnd);
    }
    if (typeof window !== "undefined") {
      if (this._onKeyDown) window.removeEventListener("keydown", this._onKeyDown);
      if (this._onKeyUp) window.removeEventListener("keyup", this._onKeyUp);
      if (this._onWindowBlur) window.removeEventListener("blur", this._onWindowBlur);
    }
    this._pressedKeys.clear();
  }

  getTileElevation(x, y) {
    if (!this.world || !this.world.elevation) return 30;
    const w = this.world.width;
    const h = this.world.height;
    const cx = x < 0 ? 0 : x >= w ? w - 1 : (x | 0);
    const cy = y < 0 ? 0 : y >= h ? h - 1 : (y | 0);
    const idx = cy * w + cx;

    if (this.world.biome && this.world.biome[idx] === "water") {
      return 14;
    }
    return this.world.elevation[idx];
  }

  getInterpolatedElevation(wx, wy) {
    if (!this.world || !this.world.elevation) return 30;
    const w = this.world.width;
    const h = this.world.height;

    let x0 = wx | 0;
    let y0 = wy | 0;
    if (x0 < 0) x0 = 0; else if (x0 >= w) x0 = w - 1;
    if (y0 < 0) y0 = 0; else if (y0 >= h) y0 = h - 1;
    const x1 = x0 + 1 < w ? x0 + 1 : x0;
    const y1 = y0 + 1 < h ? y0 + 1 : y0;

    const fx = wx - x0;
    const fy = wy - y0;

    const idx0 = y0 * w;
    const idx1 = y1 * w;
    const isWater0 = this.world.biome && this.world.biome[idx0 + x0] === "water";
    const isWater1 = this.world.biome && this.world.biome[idx0 + x1] === "water";
    const isWater2 = this.world.biome && this.world.biome[idx1 + x0] === "water";
    const isWater3 = this.world.biome && this.world.biome[idx1 + x1] === "water";
    const elev = this.world.elevation;

    const e00 = isWater0 ? 14 : elev[idx0 + x0];
    const e10 = isWater1 ? 14 : elev[idx0 + x1];
    const e01 = isWater2 ? 14 : elev[idx1 + x0];
    const e11 = isWater3 ? 14 : elev[idx1 + x1];

    const top = e00 + (e10 - e00) * fx;
    const btm = e01 + (e11 - e01) * fx;
    return top + (btm - top) * fy;
  }

  worldToScreen(worldX, worldY, worldZ = null) {
    const centerX = this.canvas.width / 2;
    const centerY = this.canvas.height / 2;

    if (!this.camera.is25D) {
      return {
        x: centerX + (worldX - this.camera.x) * this.camera.zoom,
        y: centerY + (worldY - this.camera.y) * this.camera.zoom
      };
    }

    const zoom = this.camera.zoom;
    const tileW = zoom * 2.8;
    const tileH = tileW * this.camera.tilt;
    const hScale = this.camera.heightScale;

    const elev = worldZ !== null ? worldZ : this.getInterpolatedElevation(worldX, worldY);
    const dx = worldX - this.camera.x;
    const dy = worldY - this.camera.y;

    const screenX = centerX + (dx - dy) * (tileW * 0.5);
    const screenY = centerY + (dx + dy) * (tileH * 0.5) - (elev - 20) * zoom * hScale * 0.22;

    return { x: screenX, y: screenY };
  }

  worldToScreenFast(worldX, worldY, worldZ, out) {
    const centerX = this.canvas.width * 0.5;
    const centerY = this.canvas.height * 0.5;

    if (!this.camera.is25D) {
      out.x = centerX + (worldX - this.camera.x) * this.camera.zoom;
      out.y = centerY + (worldY - this.camera.y) * this.camera.zoom;
      return out;
    }

    const zoom = this.camera.zoom;
    const tileW = zoom * 2.8;
    const tileH = tileW * this.camera.tilt;
    const hScale = this.camera.heightScale;

    const elev = worldZ !== null ? worldZ : this.getInterpolatedElevation(worldX, worldY);
    const dx = worldX - this.camera.x;
    const dy = worldY - this.camera.y;

    out.x = centerX + (dx - dy) * (tileW * 0.5);
    out.y = centerY + (dx + dy) * (tileH * 0.5) - (elev - 20) * zoom * hScale * 0.22;
    return out;
  }

  screenToWorld(screenX, screenY) {
    const centerX = this.canvas.width / 2;
    const centerY = this.canvas.height / 2;

    if (!this.camera.is25D) {
      return {
        x: this.camera.x + (screenX - centerX) / this.camera.zoom,
        y: this.camera.y + (screenY - centerY) / this.camera.zoom
      };
    }

    const zoom = this.camera.zoom;
    const tileW = zoom * 2.8;
    const tileH = tileW * this.camera.tilt;
    const hScale = this.camera.heightScale;

    let estElev = 30;
    let wx = this.camera.x;
    let wy = this.camera.y;

    for (let iter = 0; iter < 3; iter++) {
      const rx = screenX - centerX;
      const ry = screenY - centerY + (estElev - 20) * zoom * hScale * 0.22;
      const u = rx / (tileW * 0.5);
      const v = ry / (tileH * 0.5);

      wx = this.camera.x + (u + v) * 0.5;
      wy = this.camera.y + (v - u) * 0.5;
      wx = Math.max(0, Math.min((this.world?.width ?? 160) - 0.01, wx));
      wy = Math.max(0, Math.min((this.world?.height ?? 160) - 0.01, wy));
      estElev = this.getInterpolatedElevation(wx, wy);
    }

    return { x: wx, y: wy };
  }

  updateCameraSmoothly() {
    if (this.camera.targetX === undefined) this.camera.targetX = this.camera.x;
    if (this.camera.targetY === undefined) this.camera.targetY = this.camera.y;
    if (this.camera.targetZoom === undefined) this.camera.targetZoom = this.camera.zoom;

    const activeTag = typeof document !== "undefined" ? (document.activeElement?.tagName || "") : "";
    const canKeyPan =
      typeof document === "undefined" ||
      ((document.body?.dataset?.screen || "playing") === "playing" &&
        document.body?.dataset?.modalOpen !== "true" &&
        !/^(INPUT|TEXTAREA|SELECT)$/.test(activeTag));

    if (canKeyPan && this._pressedKeys && this._pressedKeys.size > 0) {
      let sx = 0;
      let sy = 0;
      if (this._pressedKeys.has("ArrowLeft")) sx -= 1;
      if (this._pressedKeys.has("ArrowRight")) sx += 1;
      if (this._pressedKeys.has("ArrowUp")) sy -= 1;
      if (this._pressedKeys.has("ArrowDown")) sy += 1;
      if (sx !== 0 || sy !== 0) {
        const len = Math.hypot(sx, sy);
        const speedMult = this._pressedKeys.has("Shift") ? 2.0 : 1.0;
        const dtSec = Math.min(0.08, this._frameDtSec > 0 ? this._frameDtSec : 0.01667);
        const pxMove = (440 * speedMult * dtSec) / len;
        const dx = sx * pxMove;
        const dy = sy * pxMove;
        let worldDx = 0;
        let worldDy = 0;
        if (this.camera.is25D) {
          const tileW = this.camera.zoom * 2.8;
          const tileH = tileW * this.camera.tilt;
          const du = dx / (tileW * 0.5);
          const dv = dy / (tileH * 0.5);
          worldDx = (du + dv) * 0.5;
          worldDy = (dv - du) * 0.5;
        } else {
          worldDx = dx / this.camera.zoom;
          worldDy = dy / this.camera.zoom;
        }
        const maxW = (this.world?.width ?? 160) + 5;
        const maxH = (this.world?.height ?? 160) + 5;
        this.camera.targetX = Math.max(-5, Math.min(maxW, this.camera.targetX + worldDx));
        this.camera.targetY = Math.max(-5, Math.min(maxH, this.camera.targetY + worldDy));
        this.followAgentId = null;
        this.followTarget = null;
      }
    }

    const dtFactor = Math.min(3, (this._frameDtSec > 0 ? this._frameDtSec : 0.01667) * 60);
    const camEase = 1 - Math.pow(0.84, dtFactor);
    const zoomEase = 1 - Math.pow(0.82, dtFactor);

    const dx = this.camera.targetX - this.camera.x;
    const dy = this.camera.targetY - this.camera.y;
    const dz = this.camera.targetZoom - this.camera.zoom;

    if (Math.abs(dx) > 0.0005) this.camera.x += dx * camEase;
    else this.camera.x = this.camera.targetX;

    if (Math.abs(dy) > 0.0005) this.camera.y += dy * camEase;
    else this.camera.y = this.camera.targetY;

    if (Math.abs(dz) > 0.001) this.camera.zoom += dz * zoomEase;
    else this.camera.zoom = this.camera.targetZoom;
  }

  getEntityRenderCoords(entity) {
    if (!entity) return { x: 0, y: 0 };
    const tx = entity.x !== undefined ? entity.x : entity.centroidX;
    const ty = entity.y !== undefined ? entity.y : entity.centroidY;
    if (tx === undefined || ty === undefined) return { x: 0, y: 0 };

    let rc = entity._renderCoords;
    if (!rc) {
      rc = entity._renderCoords = { x: tx, y: ty };
    }

    const simTick = this._currentSimTick;
    if (entity._rx === undefined || entity._ry === undefined) {
      entity._rx = tx;
      entity._ry = ty;
      entity._fromX = tx;
      entity._fromY = ty;
      entity._animTick = simTick;
      rc.x = tx;
      rc.y = ty;
      return rc;
    }

    if (entity._animTick !== simTick) {
      const ddx = tx - entity._rx;
      const ddy = ty - entity._ry;
      if (ddx * ddx + ddy * ddy > 12.25) {
        entity._fromX = tx;
        entity._fromY = ty;
        entity._rx = tx;
        entity._ry = ty;
      } else {
        entity._fromX = entity._rx;
        entity._fromY = entity._ry;
      }
      entity._animTick = simTick;
    } else if (this._simSpeed === 0) {
      const ddx = tx - entity._rx;
      const ddy = ty - entity._ry;
      if (ddx * ddx + ddy * ddy > 12.25) {
        entity._fromX = tx;
        entity._fromY = ty;
        entity._rx = tx;
        entity._ry = ty;
      }
    }

    const fx = entity._fromX;
    const fy = entity._fromY;
    if (fx !== tx || fy !== ty) {
      const alpha = this._simSpeed > 0 ? this._tickAlpha : this._lastActiveAlpha;
      entity._rx = fx + (tx - fx) * alpha;
      entity._ry = fy + (ty - fy) * alpha;
    } else {
      entity._rx = tx;
      entity._ry = ty;
    }

    rc.x = entity._rx;
    rc.y = entity._ry;
    return rc;
  }

  /**
   * Main Render Pipeline
   */
  render() {
    if (!this._isFrozen) {
      this._frameNow = Date.now();
    }
    this._currentSimTick = this.simulation?.clock?.tick ?? 0;
    this._frameAgeCache.clear();

    const activeFollow = this.followTarget || (this.followAgentId != null ? { kind: "agent", id: this.followAgentId } : null);
    if (activeFollow && this.simulation) {
      let tracked = false;
      if (activeFollow.kind === "agent") {
        const ag = this.simulation._agentById
          ? this.simulation._agentById(activeFollow.id)
          : this.simulation.agents?.find(a => a.id === activeFollow.id);
        if (ag && ag.alive) {
          const coords = this.getEntityRenderCoords(ag);
          this.camera.targetX = coords.x;
          this.camera.targetY = coords.y;
          tracked = true;
        }
      } else if (activeFollow.kind === "vessel") {
        const v = (this.simulation.navalSystem?.vessels || []).find(item => item && item.id === activeFollow.id && !item._sunk);
        if (v) {
          const coords = this.getEntityRenderCoords(v);
          this.camera.targetX = coords.x;
          this.camera.targetY = coords.y;
          tracked = true;
        }
      } else if (activeFollow.kind === "warband") {
        const wb = this.simulation.warfareSystem?.warbands?.get?.(activeFollow.id);
        if (wb && wb.active && wb.state !== "destroyed") {
          let sx = 0, sy = 0, cnt = 0;
          if (Array.isArray(wb.soldiers)) {
            for (let i = 0; i < wb.soldiers.length; i++) {
              const sid = wb.soldiers[i];
              const ag = this.simulation._agentById?.(sid) || this.simulation.agents?.find(a => a && a.id === sid);
              if (ag && ag.alive) {
                sx += ag.x;
                sy += ag.y;
                cnt++;
              }
            }
          }
          const cx = cnt > 0 ? sx / cnt : (wb.centroidX ?? wb.x);
          const cy = cnt > 0 ? sy / cnt : (wb.centroidY ?? wb.y);
          if (Number.isFinite(cx) && Number.isFinite(cy)) {
            this.camera.targetX = cx;
            this.camera.targetY = cy;
            tracked = true;
          }
        }
      } else if (activeFollow.kind === "animal") {
        const anf = this.simulation.animalsFrame;
        if (anf && anf.count > 0) {
          for (let i = 0; i < anf.count; i++) {
            if (anf.id[i] === activeFollow.id) {
              const coords = this.getPackedCoords(anf.x[i], anf.y[i], anf.prevX[i], anf.prevY[i]);
              this.camera.targetX = coords.x;
              this.camera.targetY = coords.y;
              tracked = true;
              break;
            }
          }
        } else {
          const an = (this.simulation.animalSystem?.animals || []).find(item => item && item.id === activeFollow.id && item.alive !== false);
          if (an) {
            const coords = this.getEntityRenderCoords(an);
            this.camera.targetX = coords.x;
            this.camera.targetY = coords.y;
            tracked = true;
          }
        }
      } else if (activeFollow.kind === "train") {
        const tr = (this.simulation.infrastructureSystem?.railConvoys || []).find(item => item && item.id === activeFollow.id && item.state !== "wrecked");
        if (tr) {
          const coords = this.getEntityRenderCoords(tr);
          this.camera.targetX = coords.x;
          this.camera.targetY = coords.y;
          tracked = true;
        }
      }
      if (!tracked) {
        this.followAgentId = null;
        this.followTarget = null;
      }
    }
    this.updateCameraSmoothly();

    if (this._shakeTrauma > 0) {
      this._shakeTrauma = Math.max(0, this._shakeTrauma - (this._frameDtSec || 0.01667) * 1.85);
      this._shakePhase += (this._frameDtSec || 0.01667) * 44;
    }
    const shakeMag = this._shakeEnabled ? this._shakeTrauma * this._shakeTrauma * 14 : 0;
    const shakeDx = shakeMag > 0.15 ? Math.sin(this._shakePhase * 1.3) * shakeMag : 0;
    const shakeDy = shakeMag > 0.15 ? Math.cos(this._shakePhase * 1.7 + 0.8) * shakeMag * 0.8 : 0;

    renderSkyAndBackdrop(this);
    if (!this.world) return;

    const hasShake = shakeDx !== 0 || shakeDy !== 0;
    if (hasShake) {
      this.ctx.save();
      this.ctx.translate(shakeDx, shakeDy);
    }

    if (this.camera.is25D) {
      this.render25DScene();
    } else {
      render2DScene(this);
    }

    renderClouds(this);
    renderWeather(this);
    renderDayNightLighting(this);
    renderVisualEffects(this, _visualRng);

    if (hasShake) {
      this.ctx.restore();
    }
    renderSelectionReticle(this);
  }

  render25DScene() {
    const world = this.world;
    if (!world) return;

    const margin = 4;
    const minScreen = this.screenToWorld(0, 0);
    const maxScreen = this.screenToWorld(this.canvas.width, this.canvas.height);
    const cornerTR = this.screenToWorld(this.canvas.width, 0);
    const cornerBL = this.screenToWorld(0, this.canvas.height);

    const minX = Math.max(0, Math.floor(Math.min(minScreen.x, maxScreen.x, cornerTR.x, cornerBL.x) - margin));
    const maxX = Math.min(world.width - 1, Math.ceil(Math.max(minScreen.x, maxScreen.x, cornerTR.x, cornerBL.x) + margin));
    const minY = Math.max(0, Math.floor(Math.min(minScreen.y, maxScreen.y, cornerTR.y, cornerBL.y) - margin));
    const maxY = Math.min(world.height - 1, Math.ceil(Math.max(minScreen.y, maxScreen.y, cornerTR.y, cornerBL.y) + margin));
    this._lastMinX = minX;
    this._lastMaxX = maxX;
    this._lastMinY = minY;
    this._lastMaxY = maxY;

    if (this.simulation) {
      if (typeof this.simulation.setViewportBounds === "function") {
        this.simulation.setViewportBounds({ minX, maxX, minY, maxY, zoom: this.camera.zoom });
      }
      this.simulation.selectedEntityId = this.selectedEntity ? this.selectedEntity.id : null;
    }

    render25DTerrain(this, minX, maxX, minY, maxY);
    render25DWaterAndRivers(this, minX, maxX, minY, maxY);
    render25DRoadsAndBridges(this, minX, maxX, minY, maxY);
    renderSettlementTerritories(this);
    renderDiplomacyLines(this);
    renderMapLensOverlay(this);
    this.render25DDepthSortedEntities(minX, maxX, minY, maxY);
  }

  getPackedCoords(x, y, prevX, prevY) {
    const buf = this._packedCoordBuf;
    const dx = x - prevX;
    const dy = y - prevY;
    if (dx === 0 && dy === 0) {
      buf.x = x;
      buf.y = y;
      return buf;
    }
    if (dx * dx + dy * dy > 12.25) {
      buf.x = x;
      buf.y = y;
      return buf;
    }
    const alpha = this._simSpeed > 0 ? this._tickAlpha : this._lastActiveAlpha;
    buf.x = prevX + dx * alpha;
    buf.y = prevY + dy * alpha;
    return buf;
  }

  render25DDepthSortedEntities(minX, maxX, minY, maxY) {
    this._poolIndex = 0;
    this._renderList.length = 0;
    const list = this._renderList;
    const zoom = this.camera.zoom;
    const crowdPool = this._crowdBatchPool;
    resetCrowdBatchPool(crowdPool);

    const resources = this.simulation.resources;
    if (resources) {
      const rLen = resources.length;
      for (let i = 0; i < rLen; i++) {
        const res = resources[i];
        if (res.destroyed) continue;
        if (res.x >= minX - 1 && res.x <= maxX + 1 && res.y >= minY - 1 && res.y <= maxY + 1) {
          list.push(this.getRenderItem("resource", res, res.x, res.y, res.x + res.y));
        }
      }
    }

    if (zoom >= 5.5) {
      const loot = this.simulation.groundItems;
      if (loot && loot.length > 0) {
        const lLen = loot.length;
        for (let i = 0; i < lLen; i++) {
          const it = loot[i];
          if (it.destroyed || it.total() <= 0) continue;
          if (it.x >= minX - 1 && it.x <= maxX + 1 && it.y >= minY - 1 && it.y <= maxY + 1) {
            list.push(this.getRenderItem("ground_item", it, it.x, it.y, it.x + it.y - 0.02));
          }
        }
      }
    }

    this._seenBuildingIds.clear();
    const buildings = this.simulation.buildings;
    if (buildings) {
      const bLen = buildings.length;
      for (let i = 0; i < bLen; i++) {
        const b = buildings[i];
        const bid = b.id !== undefined ? b.id : ((b.x * 1000) + b.y);
        this._seenBuildingIds.add(bid);
        if (b.x >= minX - 1 && b.x <= maxX + 1 && b.y >= minY - 1 && b.y <= maxY + 1) {
          list.push(this.getRenderItem("building", b, b.x, b.y, b.x + b.y + 0.1));
        }
      }
    }
    if (this.simulation.settlementSystem) {
      for (const set of this.simulation.settlementSystem.settlements.values()) {
        if (set.center && set.center.x >= minX - 2 && set.center.x <= maxX + 2 && set.center.y >= minY - 2 && set.center.y <= maxY + 2) {
          const cid = `sc_${set.id}`;
          if (!this._seenBuildingIds.has(cid)) {
            this._seenBuildingIds.add(cid);
            list.push(this.getRenderItem("settlement_center", set, set.center.x, set.center.y, set.center.x + set.center.y - 0.05));
          }
        }
        if (set.buildings) {
          const sBLen = set.buildings.length;
          for (let i = 0; i < sBLen; i++) {
            const b = set.buildings[i];
            const bid = b.id !== undefined ? b.id : ((b.x * 1000) + b.y);
            if (!this._seenBuildingIds.has(bid)) {
              this._seenBuildingIds.add(bid);
              if (b.x >= minX - 1 && b.x <= maxX + 1 && b.y >= minY - 1 && b.y <= maxY + 1) {
                list.push(this.getRenderItem("building", b, b.x, b.y, b.x + b.y + 0.1));
              }
            }
          }
        }
      }
    }
    if (this.simulation.craftingSystem?.workshops) {
      for (const ws of this.simulation.craftingSystem.workshops.values()) {
        const bid = ws.id !== undefined ? ws.id : ((ws.x * 1000) + ws.y);
        if (!this._seenBuildingIds.has(bid)) {
          this._seenBuildingIds.add(bid);
          if (ws.x >= minX - 1 && ws.x <= maxX + 1 && ws.y >= minY - 1 && ws.y <= maxY + 1) {
            list.push(this.getRenderItem("building", ws, ws.x, ws.y, ws.x + ws.y + 0.1));
          }
        }
      }
    }

    const fortSegments = this.simulation.fortificationSystem?.segments;
    if (fortSegments && fortSegments.size > 0) {
      for (const seg of fortSegments.values()) {
        if (seg.x >= minX - 1 && seg.x <= maxX + 1 && seg.y >= minY - 1 && seg.y <= maxY + 1) {
          list.push(this.getRenderItem("wall_segment", seg, seg.x + 0.5, seg.y + 0.5, seg.x + seg.y + 0.15));
        }
      }
    }

    const animalsFrame = this.simulation.animalsFrame;
    if (animalsFrame) {
      const anCount = animalsFrame.count;
      for (let i = 0; i < anCount; i++) {
        const ax = animalsFrame.x[i];
        const ay = animalsFrame.y[i];
        if (ax < minX - 3 || ax > maxX + 3 || ay < minY - 3 || ay > maxY + 3) continue;
        const coords = this.getPackedCoords(ax, ay, animalsFrame.prevX[i], animalsFrame.prevY[i]);
        if (coords.x >= minX - 1 && coords.x <= maxX + 1 && coords.y >= minY - 1 && coords.y <= maxY + 1) {
          list.push(this.getRenderItem("packed_animal", i, coords.x, coords.y, coords.x + coords.y + 0.2));
        }
      }
    } else {
      const animals = this.simulation.animalSystem?.animals;
      if (animals) {
        const aLen = animals.length;
        for (let i = 0; i < aLen; i++) {
          const a = animals[i];
          if (a.alive === false) continue;
          if (a.x < minX - 3 || a.x > maxX + 3 || a.y < minY - 3 || a.y > maxY + 3) {
            if (a._rx !== undefined) {
              a._rx = a.x; a._ry = a.y;
              a._fromX = a.x; a._fromY = a.y;
              a._animTick = this._currentSimTick;
            }
            continue;
          }
          const coords = this.getEntityRenderCoords(a);
          if (coords.x >= minX - 1 && coords.x <= maxX + 1 && coords.y >= minY - 1 && coords.y <= maxY + 1) {
            list.push(this.getRenderItem("animal", a, coords.x, coords.y, coords.x + coords.y + 0.2));
          }
        }
      }
    }

    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const padX = Math.max(48, zoom * 3.5);
    const padTop = Math.max(64, zoom * 4.5);
    const padBtm = Math.max(96, zoom * 6.5);
    const screen = this._renderScreenBuf || (this._renderScreenBuf = { x: 0, y: 0 });
    const selectedId = this.selectedEntity ? (this.selectedEntity.id ?? this.selectedEntity.entity?.id ?? null) : null;
    const batchHeads = zoom >= 4.2;

    const agentsFrame = this.simulation.agentsFrame;
    let useCrowdBatching = false;

    if (agentsFrame) {
      const agCount = agentsFrame.count;
      let visibleCount = 0;
      if (zoom >= 8.0 && agCount > 0) {
        for (let i = 0; i < agCount; i++) {
          if ((agentsFrame.flags0[i] & 1) === 0) continue;
          const ax = agentsFrame.x[i];
          const ay = agentsFrame.y[i];
          if (ax >= minX - 1 && ax <= maxX + 1 && ay >= minY - 1 && ay <= maxY + 1) {
            visibleCount++;
            if (visibleCount > 350) break;
          }
        }
      }
      useCrowdBatching = zoom < 8.0 || visibleCount > 350;

      for (let i = 0; i < agCount; i++) {
        const f0 = agentsFrame.flags0[i];
        if ((f0 & 1) === 0) continue;
        const ax = agentsFrame.x[i];
        const ay = agentsFrame.y[i];
        if (ax < minX - 3 || ax > maxX + 3 || ay < minY - 3 || ay > maxY + 3) continue;
        const coords = this.getPackedCoords(ax, ay, agentsFrame.prevX[i], agentsFrame.prevY[i]);
        const cx = coords.x;
        const cy = coords.y;
        if (cx < minX - 1 || cx > maxX + 1 || cy < minY - 1 || cy > maxY + 1) continue;

        const isFlying = (f0 & (1 << 11)) !== 0;
        const isTank = (f0 & (1 << 10)) !== 0;
        const isMonarch = (f0 & (1 << 1)) !== 0;
        const isMilitary = (f0 & (1 << 2)) !== 0;
        const isRaider = (f0 & (1 << 3)) !== 0;
        const jobIdx = (f0 >>> 16) & 0x1f;
        const isSelected = selectedId != null && agentsFrame.id[i] === selectedId;

        if (!useCrowdBatching || isMonarch || isMilitary || isRaider || isTank || isFlying || jobIdx === 8 || isSelected) {
          list.push(this.getRenderItem("packed_agent", i, cx, cy, cx + cy + (isFlying ? 4.5 : 0.3)));
        } else {
          const elev = this.getInterpolatedElevation(cx, cy);
          this.worldToScreenFast(cx, cy, elev, screen);
          if (screen.x >= -padX && screen.x <= cw + padX && screen.y >= -padTop && screen.y <= ch + padBtm) {
            pushCrowdBatchPip(crowdPool, getCrowdBucketFromFlags(f0), screen.x, screen.y, batchHeads);
          }
        }
      }
    } else {
      const agents = this.simulation.agents;
      if (agents) {
        const agLen = agents.length;
        let visibleCount = 0;
        if (zoom >= 8.0 && agLen > 0) {
          for (let i = 0; i < agLen; i++) {
            const ag = agents[i];
            if (!ag.alive) continue;
            if (ag.x >= minX - 1 && ag.x <= maxX + 1 && ag.y >= minY - 1 && ag.y <= maxY + 1) {
              visibleCount++;
              if (visibleCount > 350) break;
            }
          }
        }
        useCrowdBatching = zoom < 8.0 || visibleCount > 350;

        for (let i = 0; i < agLen; i++) {
          const ag = agents[i];
          if (!ag.alive) continue;
          if (ag.x < minX - 3 || ag.x > maxX + 3 || ag.y < minY - 3 || ag.y > maxY + 3) {
            if (ag._rx !== undefined) {
              ag._rx = ag.x; ag._ry = ag.y;
              ag._fromX = ag.x; ag._fromY = ag.y;
              ag._animTick = this._currentSimTick;
            }
            continue;
          }
          const coords = this.getEntityRenderCoords(ag);
          const cx = coords.x;
          const cy = coords.y;
          if (cx >= minX - 1 && cx <= maxX + 1 && cy >= minY - 1 && cy <= maxY + 1) {
            const combatRole = ag.combatRole || ag.combat?.weaponType;
            const isFlying = combatRole === "plane" || ag.combat?.isFlying;
            const isPriority =
              ag.isMonarch ||
              ag.militaryDuty ||
              ag.job === "soldier" ||
              ag.isExternalRaider ||
              combatRole === "tank" ||
              isFlying ||
              (selectedId != null && ag.id === selectedId);
            if (!useCrowdBatching || isPriority) {
              list.push(this.getRenderItem("agent", ag, cx, cy, cx + cy + (isFlying ? 4.5 : 0.3)));
            } else {
              const elev = this.getInterpolatedElevation(cx, cy);
              this.worldToScreenFast(cx, cy, elev, screen);
              if (screen.x >= -padX && screen.x <= cw + padX && screen.y >= -padTop && screen.y <= ch + padBtm) {
                pushCrowdBatchPip(crowdPool, getCrowdBucketFromAgent(ag), screen.x, screen.y, batchHeads);
              }
            }
          }
        }
      }
    }

    const vessels = this.simulation.navalSystem?.vessels;
    if (vessels && vessels.length > 0) {
      for (let i = 0; i < vessels.length; i++) {
        const v = vessels[i];
        if (v.x < minX - 3 || v.x > maxX + 3 || v.y < minY - 3 || v.y > maxY + 3) {
          if (v._rx !== undefined) {
            v._rx = v.x; v._ry = v.y;
            v._fromX = v.x; v._fromY = v.y;
            v._animTick = this._currentSimTick;
          }
          continue;
        }
        const coords = this.getEntityRenderCoords(v);
        if (coords.x >= minX - 1 && coords.x <= maxX + 1 && coords.y >= minY - 1 && coords.y <= maxY + 1) {
          list.push(this.getRenderItem("vessel", v, coords.x, coords.y, coords.x + coords.y + 0.25));
        }
      }
    }

    const trains = this.simulation.infrastructureSystem?.railConvoys;
    if (trains && trains.length > 0) {
      for (let i = 0; i < trains.length; i++) {
        const tr = trains[i];
        if (!tr || tr.state === "wrecked") continue;
        if (tr.x < minX - 3 || tr.x > maxX + 3 || tr.y < minY - 3 || tr.y > maxY + 3) {
          if (tr._rx !== undefined) {
            tr._rx = tr.x; tr._ry = tr.y;
            tr._fromX = tr.x; tr._fromY = tr.y;
            tr._animTick = this._currentSimTick;
          }
          continue;
        }
        const coords = this.getEntityRenderCoords(tr);
        if (coords.x >= minX - 1 && coords.x <= maxX + 1 && coords.y >= minY - 1 && coords.y <= maxY + 1) {
          list.push(this.getRenderItem("train", tr, coords.x, coords.y, coords.x + coords.y + 0.28));
        }
      }
    }

    list.sort((a, b) => a.depth - b.depth);

    const len = list.length;
    const sculptEpoch = this._terrainSculptEpoch || 0;
    const palette = this.simulation.palette || [];
    const scratchAgent = this._scratchAgent;
    const scratchAnimal = this._scratchAnimal;
    const animCache = this._detailedAnimCache;
    if (animCache.size > 1200) animCache.clear();

    for (let i = 0; i < len; i++) {
      const item = list[i];
      const kind = item.kind;
      let elev;
      if (kind === "building" || kind === "resource") {
        const ent = item.entity;
        if (ent._elevEpoch === sculptEpoch && ent._elevX === item.x && ent._elevY === item.y) {
          elev = ent._elevVal;
        } else {
          elev = this.getInterpolatedElevation(item.x, item.y);
          ent._elevEpoch = sculptEpoch;
          ent._elevX = item.x;
          ent._elevY = item.y;
          ent._elevVal = elev;
        }
      } else {
        elev = this.getInterpolatedElevation(item.x, item.y);
      }
      this.worldToScreenFast(item.x, item.y, elev, screen);
      if (screen.x < -padX || screen.x > cw + padX || screen.y < -padTop || screen.y > ch + padBtm) {
        continue;
      }

      switch (item.kind) {
        case "resource":
          render25DResource(this, item.entity, screen, elev);
          break;
        case "ground_item":
          render25DGroundItem(this, item.entity, screen);
          break;
        case "building":
          render25DBuilding(this, item.entity, screen, elev);
          break;
        case "wall_segment":
          render25DFortification(this, item.entity, screen);
          break;
        case "settlement_center":
          render25DSettlementCenter(this, item.entity, screen, elev);
          break;
        case "animal":
          render25DAnimal(this, item.entity, screen, elev);
          break;
        case "packed_animal": {
          const slot = item.entity;
          const af = animalsFrame;
          const f = af.flags[slot];
          scratchAnimal.id = af.id[slot];
          scratchAnimal.x = af.x[slot];
          scratchAnimal.y = af.y[slot];
          scratchAnimal._fromX = af.prevX[slot];
          scratchAnimal._fromY = af.prevY[slot];
          scratchAnimal.species = SPECIES_ENUM[f & 0x7] || "deer";
          let anim = animCache.get(-scratchAnimal.id - 1);
          if (!anim) {
            anim = { walkCycle: 0, facing: 1, movingHoldUntil: 0 };
            animCache.set(-scratchAnimal.id - 1, anim);
          }
          scratchAnimal._animCycle = anim.walkCycle;
          scratchAnimal._facing = anim.facing;
          scratchAnimal._movingHoldUntil = anim.movingHoldUntil;
          render25DAnimal(this, scratchAnimal, screen, elev);
          anim.walkCycle = scratchAnimal._animCycle;
          anim.facing = scratchAnimal._facing;
          anim.movingHoldUntil = scratchAnimal._movingHoldUntil;
          break;
        }
        case "vessel":
          render25DVessel(this, item.entity, screen, elev);
          break;
        case "train":
          render25DTrain(this, item.entity, screen, elev);
          break;
        case "agent":
          render25DAgent(this, item.entity, screen, elev);
          break;
        case "packed_agent": {
          const slot = item.entity;
          fillScratchAgentFromPacked(agentsFrame, slot, palette, scratchAgent);
          let anim = animCache.get(scratchAgent.id);
          if (!anim) {
            anim = { walkCycle: 0, facing: 1, movingHoldUntil: 0 };
            animCache.set(scratchAgent.id, anim);
          }
          scratchAgent._walkCycle = anim.walkCycle;
          scratchAgent._facing = anim.facing;
          scratchAgent._movingHoldUntil = anim.movingHoldUntil;
          render25DAgent(this, scratchAgent, screen, elev);
          anim.walkCycle = scratchAgent._walkCycle;
          anim.facing = scratchAgent._facing;
          anim.movingHoldUntil = scratchAgent._movingHoldUntil;
          break;
        }
      }
    }

    flushCrowdBatch(this.ctx, crowdPool, zoom, true);

    renderSpectralSpirits(this);
    renderSkullMonuments(this, minX, maxX, minY, maxY);
    renderWarbandMarkers(this);
    renderCombatEffects(this);
    renderBattleClashBeacons(this);
    renderCombatSpeechBubbles(this);
    renderKingdomActionBadges(this);
  }

  focusNextBattle() {
    const sim = this.simulation;
    if (!sim) return null;
    const targets = [];
    const pushDedup = (x, y, label, priority) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if ((t.x - x) * (t.x - x) + (t.y - y) * (t.y - y) < 49) {
          if (priority > t.priority) {
            t.x = x;
            t.y = y;
            t.label = label;
            t.priority = priority;
          }
          return;
        }
      }
      targets.push({ x, y, label, priority });
    };

    const warbands = sim.warfareSystem?.warbands ? [...sim.warfareSystem.warbands.values()] : [];
    for (const wb of warbands) {
      if (!wb || !wb.active) continue;
      if (wb.state === "engaging" || wb.state === "sieging" || wb.state === "clashing" || wb.state === "breaching") {
        const tx = wb.centroidX ?? wb.x;
        const ty = wb.centroidY ?? wb.y;
        const prio = (wb.state === "breaching" || wb.state === "sieging") ? 5 : 4;
        pushDedup(tx, ty, `${wb.settlementName || "Warband"} (${wb.state})`, prio);
      }
    }

    if (Array.isArray(sim.warfareSystem?.combatEffects)) {
      for (const eff of sim.warfareSystem.combatEffects) {
        if (!eff) continue;
        if (eff.type === "nuke") pushDedup(eff.x, eff.y, "Atomic Blast", 6);
        else if (eff.type === "bomb_blast") pushDedup(eff.x, eff.y, "Air Bombardment", 5);
        else if (eff.type === "crit_slash" || eff.type === "blood_hit") pushDedup(eff.x, eff.y, "Active Brawl", 3);
        else if (eff.type === "explosion") pushDedup(eff.x, eff.y, "Artillery Clash", 3);
      }
    }

    const vessels = sim.navalSystem?.vessels || [];
    for (let i = 0; i < vessels.length; i++) {
      const v = vessels[i];
      if (v && v.kind === "warship" && (v.state === "engaging" || v.state === "bombarding")) {
        pushDedup(v.x, v.y, `${v.name || "Warship"} (${v.state})`, 3);
      }
    }

    if (targets.length === 0 && sim.diplomacySystem?.activeWars) {
      for (const w of sim.diplomacySystem.activeWars) {
        if (w.active && w.frontLine) {
          pushDedup(w.frontLine.x, w.frontLine.y, `${w.attackerName} vs ${w.defenderName}`, 2);
        }
      }
    }

    if (targets.length === 0 && this.world?.skullMonuments?.length > 0) {
      const mons = this.world.skullMonuments;
      for (let i = mons.length - 1; i >= Math.max(0, mons.length - 6); i--) {
        const m = mons[i];
        pushDedup(m.x, m.y, m.label || "Battlefield Scar", 1);
      }
    }
    if (targets.length === 0) return null;

    targets.sort((a, b) => b.priority - a.priority);
    const idx = this._battleCycleIdx % targets.length;
    this._battleCycleIdx = (this._battleCycleIdx + 1) % targets.length;
    const pt = targets[idx];
    this.centerOn(pt.x, pt.y, Math.max(this.camera.zoom, 15.5));
    return pt;
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number | null} [zoom]
   * @param {boolean} [immediate]
   * @param {boolean} [keepFollow]
   */
  centerOn(x, y, zoom = null, immediate = false, keepFollow = false) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (!keepFollow) {
      this.followAgentId = null;
      this.followTarget = null;
    }
    const targetX = Math.max(-5, Math.min((this.world?.width ?? 160) + 5, x));
    const targetY = Math.max(-5, Math.min((this.world?.height ?? 160) + 5, y));
    this.camera.targetX = targetX;
    this.camera.targetY = targetY;
    if (zoom != null) {
      this.camera.targetZoom = Math.max(3.5, Math.min(36, zoom));
    }
    if (immediate) {
      this.camera.x = targetX;
      this.camera.y = targetY;
      if (zoom != null) this.camera.zoom = this.camera.targetZoom;
    }
  }

  // Backward-compatible method wrappers delegating to modular passes
  _lerpColor(c1, c2, t) { return lerpColor(c1, c2, t); }
  renderSkyAndBackdrop() { renderSkyAndBackdrop(this); }
  render25DTerrain(minX, maxX, minY, maxY) { render25DTerrain(this, minX, maxX, minY, maxY); }
  render25DWaterAndRivers(minX, maxX, minY, maxY) { render25DWaterAndRivers(this, minX, maxX, minY, maxY); }
  render25DRoadsAndBridges(minX, maxX, minY, maxY) { render25DRoadsAndBridges(this, minX, maxX, minY, maxY); }
  render25DFortification(seg, screen) { render25DFortification(this, seg, screen); }
  render25DGroundItem(item, screen) { render25DGroundItem(this, item, screen); }
  render25DResource(res, screen, elev) { render25DResource(this, res, screen, elev); }
  render25DBuilding(b, screen, elev) { render25DBuilding(this, b, screen, elev); }
  render25DSettlementCenter(s, screen, elev) { render25DSettlementCenter(this, s, screen, elev); }
  render25DAnimal(a, screen, elev) { render25DAnimal(this, a, screen, elev); }
  render25DVessel(v, screen, elev) { render25DVessel(this, v, screen, elev); }
  render25DTrain(c, screen, elev) { render25DTrain(this, c, screen, elev); }
  render25DAgent(agent, screen, elev) { render25DAgent(this, agent, screen, elev); }
  drawThoughtIcon(x, y, icon, facing = 1) { drawThoughtIcon(this, x, y, icon, facing); }
  getBiomeColor(biome, elevation, sunFactor) { return getBiomeColor(this, biome, elevation, sunFactor); }
  getCliffColor(biome, factor) { return getCliffColor(this, biome, factor); }
  renderClouds() { renderClouds(this); }
  renderWeather() { renderWeather(this); }
  renderDayNightLighting() { renderDayNightLighting(this); }
  renderVisualEffects() { renderVisualEffects(this, _visualRng); }
  render2DScene() { render2DScene(this); }
  renderSettlementTerritories() { renderSettlementTerritories(this); }
  renderDiplomacyLines() { renderDiplomacyLines(this); }
  renderWarbandMarkers() { renderWarbandMarkers(this); }
  hexToRgba(hex, alpha) { return hexToRgba(hex, alpha); }
  renderSkullMonuments(minX = 0, maxX = Infinity, minY = 0, maxY = Infinity) { renderSkullMonuments(this, minX, maxX, minY, maxY); }
  renderCombatEffects() { renderCombatEffects(this); }
  renderHUD() { renderHUD(this); }
  _buildWarsPanel(sim) { return buildWarsPanelRows(sim); }
  renderUI() { renderSelectionReticle(this); }
}
