import unittest
from services.spatial_api.main import SpatialSearchService, build_postgis_nearby_sql


class FakeRedis:
    def __init__(self) -> None:
        self.store: dict[str, str] = {}

    def get(self, key: str):
        return self.store.get(key)

    def set(self, key: str, value: str) -> None:
        self.store[key] = str(value)

    def setex(self, key: str, _ttl: int, value: str) -> None:
        self.store[key] = str(value)

    def incr(self, key: str) -> int:
        next_val = int(self.store.get(key, "0")) + 1
        self.store[key] = str(next_val)
        return next_val


class TestSpatialCache(unittest.TestCase):
    def setUp(self) -> None:
        self.redis = FakeRedis()
        self.db_calls = 0
        self.dataset = [{"id": "evt_1", "title": "لقاء الجزائر الوسطى", "latitude": 36.7538, "longitude": 3.0588}]

        def fetcher(**_kwargs):
            self.db_calls += 1
            return list(self.dataset)

        self.service = SpatialSearchService(self.redis, fetcher, ttl_seconds=60)

    def test_cache_miss_then_hit(self) -> None:
        first = self.service.query_nearby(36.7538, 3.0588, 25.0, "all")
        self.assertEqual(first.cache_status, "MISS")
        self.assertEqual(self.db_calls, 1)

        second = self.service.query_nearby(36.7538, 3.0588, 25.0, "all")
        self.assertEqual(second.cache_status, "HIT")
        self.assertEqual(self.db_calls, 1)

    def test_invalidation_bumps_version_and_forces_miss(self) -> None:
        self.service.query_nearby(36.7538, 3.0588, 25.0, "all")
        self.dataset.append({"id": "evt_2", "title": "فعالية جديدة"})
        new_version = self.service.invalidate_cache()
        self.assertEqual(new_version, 2)

        after = self.service.query_nearby(36.7538, 3.0588, 25.0, "all")
        self.assertEqual(after.cache_status, "MISS")
        self.assertEqual(after.cache_version, 2)
        self.assertEqual(len(after.events), 2)

    def test_key_isolation_by_params(self) -> None:
        r1 = self.service.query_nearby(36.7538, 3.0588, 10.0, "coffee")
        r2 = self.service.query_nearby(36.7538, 3.0588, 25.0, "coffee")
        r3 = self.service.query_nearby(36.7538, 3.0588, 10.0, "sports")
        self.assertEqual(r1.cache_status, "MISS")
        self.assertEqual(r2.cache_status, "MISS")
        self.assertEqual(r3.cache_status, "MISS")
        self.assertEqual(self.db_calls, 3)

    def test_postgis_uses_longitude_then_latitude(self) -> None:
        sql = build_postgis_nearby_sql()
        self.assertIn("ST_MakePoint($1, $2)", sql)


if __name__ == "__main__":
    unittest.main()
