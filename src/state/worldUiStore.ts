import { useCallback, useRef, useSyncExternalStore } from 'react';
import type { WorldHudSnapshot } from '../simulation/worldSnapshot';
import type { InspectedEntityData, LensSummaryTelemetry } from '../types';

export interface GodEffectEvent {
  type: 'bless' | 'bounty' | 'smite' | 'nuke' | 'blizzard' | 'flood' | 'earthquake';
  x: number;
  y: number;
  duration?: number;
}

export interface WorldClickEvent {
  x: number;
  y: number;
}

export interface HoverPreviewData {
  kind: 'agent' | 'warband' | 'building' | 'settlement' | 'resource' | 'vessel';
  title: string;
  subtitle?: string;
  meta?: string;
  badgeColor?: string;
  screenX: number;
  screenY: number;
}

type Listener<T> = (payload: T) => void;

export const EMPTY_HUD_SNAPSHOT: WorldHudSnapshot = {
  time: { days: 0, hours: 0, tick: 0 },
  season: { id: 'spring', name: 'Spring', icon: '🌸', year: 1 },
  worldSeed: '',
  agentCount: 0,
  births: 0,
  deaths: 0,
  avgDeathAge: 0,
  speed: 1,
  isPaused: false,
  lodStats: null,
  weather: null,
  dominantAge: null,
  resources: { food: 0, wood: 0, ore: 0, water: 0, total: 0 },
  societiesCount: 0,
  societies: null,
  wars: [],
  treaties: [],
  relations: [],
  diplomaticHistory: [],
  chronicleEntries: [],
  activeCrises: [],
  dramaHeadlines: [],
  activeClashCount: 0,
};

export const EMPTY_LENS_TELEMETRY: LensSummaryTelemetry = {
  mode: 'standard',
  tick: 0,
  paused: false,
  totalPop: 0,
  activeRealms: 0,
  activeWars: 0,
  alliances: 0,
  topEpochName: 'Stone Age',
  topEpochIcon: '🪨',
  tradeRoutes: 0,
  vesselsCount: 0,
  denseClusters: 0,
  prosperousCount: 0,
  strainedCount: 0,
  famineCount: 0,
  goldenAgeCount: 0,
  creedCount: 0,
  schismCount: 0,
  dominantCreedName: 'Solar Creed',
  dominantCreedIcon: '☀️',
  dominantCreedColor: '#f59e0b',
  badgeCount: 0,
};

let currentHudSnapshot: WorldHudSnapshot = EMPTY_HUD_SNAPSHOT;
let currentHoverPreview: HoverPreviewData | null = null;
let currentLensTelemetry: LensSummaryTelemetry = EMPTY_LENS_TELEMETRY;
const hudListeners = new Set<() => void>();
const hoverPreviewListeners = new Set<() => void>();
const lensTelemetryListeners = new Set<() => void>();
const godEffectListeners = new Set<Listener<GodEffectEvent>>();
const notificationListeners = new Set<Listener<string>>();
const inspectListeners = new Set<Listener<InspectedEntityData | null>>();
const worldClickListeners = new Set<Listener<WorldClickEvent>>();

export function publishWorldHudSnapshot(next: WorldHudSnapshot): void {
  currentHudSnapshot = next;
  for (const listener of hudListeners) {
    listener();
  }
}

export function resetWorldHudSnapshot(): void {
  currentHudSnapshot = EMPTY_HUD_SNAPSHOT;
  currentLensTelemetry = EMPTY_LENS_TELEMETRY;
  if (currentHoverPreview !== null) {
    currentHoverPreview = null;
    for (const listener of hoverPreviewListeners) {
      listener();
    }
  }
  for (const listener of lensTelemetryListeners) {
    listener();
  }
  for (const listener of hudListeners) {
    listener();
  }
}

export function getWorldHudSnapshot(): WorldHudSnapshot {
  return currentHudSnapshot;
}

export function subscribeWorldHudSnapshot(listener: () => void): () => void {
  hudListeners.add(listener);
  return () => {
    hudListeners.delete(listener);
  };
}

export function useWorldHudSelector<T>(
  selector: (snap: WorldHudSnapshot) => T,
  isEqual: (a: T, b: T) => boolean = Object.is
): T {
  const cacheRef = useRef<{
    initialized: boolean;
    value: T;
  }>({
    initialized: false,
    value: undefined as unknown as T,
  });

  const getSelected = useCallback((): T => {
    const cache = cacheRef.current;
    const nextValue = selector(currentHudSnapshot);
    if (cache.initialized && isEqual(cache.value, nextValue)) {
      return cache.value;
    }
    cache.initialized = true;
    cache.value = nextValue;
    return nextValue;
  }, [selector, isEqual]);

  return useSyncExternalStore(subscribeWorldHudSnapshot, getSelected, getSelected);
}

export function emitHoverPreview(preview: HoverPreviewData | null): void {
  if (preview === null && currentHoverPreview === null) return;
  currentHoverPreview = preview;
  for (const listener of hoverPreviewListeners) {
    listener();
  }
}

export function getHoverPreview(): HoverPreviewData | null {
  return currentHoverPreview;
}

export function subscribeHoverPreview(listener: () => void): () => void {
  hoverPreviewListeners.add(listener);
  return () => {
    hoverPreviewListeners.delete(listener);
  };
}

export function useHoverPreview(): HoverPreviewData | null {
  return useSyncExternalStore(subscribeHoverPreview, getHoverPreview, getHoverPreview);
}

export function emitLensTelemetry(next: LensSummaryTelemetry): void {
  const prev = currentLensTelemetry;
  if (
    prev.mode === next.mode &&
    prev.paused === next.paused &&
    prev.totalPop === next.totalPop &&
    prev.activeRealms === next.activeRealms &&
    prev.activeWars === next.activeWars &&
    prev.alliances === next.alliances &&
    prev.topEpochName === next.topEpochName &&
    prev.tradeRoutes === next.tradeRoutes &&
    prev.vesselsCount === next.vesselsCount &&
    prev.denseClusters === next.denseClusters &&
    prev.prosperousCount === next.prosperousCount &&
    prev.strainedCount === next.strainedCount &&
    prev.famineCount === next.famineCount &&
    prev.goldenAgeCount === next.goldenAgeCount &&
    prev.creedCount === next.creedCount &&
    prev.schismCount === next.schismCount &&
    prev.dominantCreedName === next.dominantCreedName &&
    prev.badgeCount === next.badgeCount
  ) {
    return;
  }
  currentLensTelemetry = next;
  for (const listener of lensTelemetryListeners) {
    listener();
  }
}

export function getLensTelemetry(): LensSummaryTelemetry {
  return currentLensTelemetry;
}

export function subscribeLensTelemetry(listener: () => void): () => void {
  lensTelemetryListeners.add(listener);
  return () => {
    lensTelemetryListeners.delete(listener);
  };
}

export function useLensTelemetry(): LensSummaryTelemetry {
  return useSyncExternalStore(subscribeLensTelemetry, getLensTelemetry, getLensTelemetry);
}

export function emitGodEffect(effect: GodEffectEvent): void {
  for (const listener of godEffectListeners) {
    listener(effect);
  }
}

export function subscribeGodEffects(listener: Listener<GodEffectEvent>): () => void {
  godEffectListeners.add(listener);
  return () => {
    godEffectListeners.delete(listener);
  };
}

export function emitNotification(message: string): void {
  for (const listener of notificationListeners) {
    listener(message);
  }
}

export function subscribeNotifications(listener: Listener<string>): () => void {
  notificationListeners.add(listener);
  return () => {
    notificationListeners.delete(listener);
  };
}

export function emitInspectEntity(entity: InspectedEntityData | null): void {
  for (const listener of inspectListeners) {
    listener(entity);
  }
}

export function subscribeEntityInspect(
  listener: Listener<InspectedEntityData | null>
): () => void {
  inspectListeners.add(listener);
  return () => {
    inspectListeners.delete(listener);
  };
}

export function emitWorldClick(pos: WorldClickEvent): void {
  for (const listener of worldClickListeners) {
    listener(pos);
  }
}

export function subscribeWorldClick(listener: Listener<WorldClickEvent>): () => void {
  worldClickListeners.add(listener);
  return () => {
    worldClickListeners.delete(listener);
  };
}
