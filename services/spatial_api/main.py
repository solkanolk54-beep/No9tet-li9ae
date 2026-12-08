"""
FastAPI Spatial Search Service for Nuqtat Liqa (Production Microservice Spec).
Queries PostgreSQL + PostGIS using ST_MakePoint(longitude, latitude) and caches
responses in Redis keyed by events:nearby:version.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Callable, Optional


def build_nearby_cache_key(
    version: int,
    latitude: float,
    longitude: float,
    radius_km: float,
    category: str = "all",
) -> str:
    return (
        f"events:nearby:v{version}:"
        f"lat={latitude:.4f}:lng={longitude:.4f}:"
        f"r={radius_km:.1f}:cat={category}"
    )


def build_postgis_nearby_sql() -> str:
    return """
    SELECT
        e.id,
        e.slug,
        e.title,
        e.description,
        e.category,
        e.latitude,
        e.longitude,
        e.location_label,
        e.starts_at,
        e.max_attendees,
        e.going_count,
        e.report_count,
        e.is_hidden,
        e.host_id,
        u.display_name AS host_name,
        ROUND((ST_Distance(e.location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) / 1000.0)::numeric, 2) AS distance_km
    FROM events e
    JOIN users u ON u.id = e.host_id
    WHERE e.is_hidden = FALSE
      AND ST_DWithin(
            e.location,
            ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
            $3 * 1000.0
          )
      AND ($4 = 'all' OR e.category = $4)
    ORDER BY distance_km ASC;
    """


@dataclass
class SpatialQueryResult:
    events: list[dict[str, Any]]
    cache_status: str
    cache_version: int


class SpatialSearchService:
    def __init__(self, redis_client: Any, db_fetcher: Callable[..., list[dict[str, Any]]], ttl_seconds: int = 60):
        self.redis = redis_client
        self.db_fetcher = db_fetcher
        self.ttl_seconds = ttl_seconds

    def get_version(self) -> int:
        raw = self.redis.get("events:nearby:version")
        if raw is None:
            self.redis.set("events:nearby:version", "1")
            return 1
        return int(raw)

    def invalidate_cache(self) -> int:
        return int(self.redis.incr("events:nearby:version"))

    def query_nearby(
        self,
        latitude: float,
        longitude: float,
        radius_km: float = 25.0,
        category: str = "all",
    ) -> SpatialQueryResult:
        version = self.get_version()
        key = build_nearby_cache_key(version, latitude, longitude, radius_km, category)
        cached = self.redis.get(key)
        if cached is not None:
            return SpatialQueryResult(
                events=json.loads(cached),
                cache_status="HIT",
                cache_version=version,
            )

        events = self.db_fetcher(
            longitude=round(longitude, 6),
            latitude=round(latitude, 6),
            radius_km=radius_km,
            category=category,
        )
        self.redis.setex(key, self.ttl_seconds, json.dumps(events))
        return SpatialQueryResult(
            events=events,
            cache_status="MISS",
            cache_version=version,
        )
