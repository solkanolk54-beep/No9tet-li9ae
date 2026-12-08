import type { EventCategory, EventItem } from '../src/shared/types';
import { roundCoord } from '../src/utils/geo';

interface CacheEntry {
  events: EventItem[];
  expiresAt: number;
}

export interface SpatialQueryParams {
  latitude: number;
  longitude: number;
  radiusKm: number;
  category?: EventCategory | 'all';
}

export class VersionedSpatialCache {
  private version = 1;
  private store = new Map<string, CacheEntry>();
  private hits = 0;
  private misses = 0;
  private readonly defaultTtlMs: number;

  constructor(defaultTtlMs = 60_000) {
    this.defaultTtlMs = defaultTtlMs;
  }

  getVersion(): number {
    return this.version;
  }

  buildKey(params: SpatialQueryParams): string {
    const lat = roundCoord(params.latitude).toFixed(4);
    const lng = roundCoord(params.longitude).toFixed(4);
    const rad = params.radiusKm.toFixed(1);
    const cat = params.category || 'all';
    return `events:nearby:v${this.version}:lat=${lat}:lng=${lng}:r=${rad}:cat=${cat}`;
  }

  get(params: SpatialQueryParams): { hit: boolean; events: EventItem[] | null; version: number } {
    const key = this.buildKey(params);
    const entry = this.store.get(key);
    if (!entry || Date.now() > entry.expiresAt) {
      if (entry) this.store.delete(key);
      this.misses += 1;
      return { hit: false, events: null, version: this.version };
    }
    this.hits += 1;
    return { hit: true, events: entry.events, version: this.version };
  }

  set(params: SpatialQueryParams, events: EventItem[], ttlMs = this.defaultTtlMs): void {
    const key = this.buildKey(params);
    this.store.set(key, {
      events,
      expiresAt: Date.now() + ttlMs,
    });
  }

  /**
   * Equivalent to Redis: INCR events:nearby:version
   */
  invalidate(): number {
    this.version += 1;
    // Prune stale previous-version entries to prevent unbounded memory growth
    const currentPrefix = `events:nearby:v${this.version}:`;
    for (const key of this.store.keys()) {
      if (!key.startsWith(currentPrefix)) {
        this.store.delete(key);
      }
    }
    return this.version;
  }

  getStats() {
    return {
      version: this.version,
      hits: this.hits,
      misses: this.misses,
      size: this.store.size,
    };
  }
}
