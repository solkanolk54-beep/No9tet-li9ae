import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApiApp } from './app';
import { DomainError, EventPlatformStore } from './store';

test('VersionedSpatialCache transitions MISS -> HIT -> invalidated MISS', () => {
  const store = new EventPlatformStore();

  const first = store.getNearbyEvents({
    latitude: 36.7538,
    longitude: 3.0588,
    radiusKm: 25,
    category: 'all',
  });
  assert.equal(first.cacheStatus, 'MISS');
  assert.equal(first.cacheVersion, 1);

  const second = store.getNearbyEvents({
    latitude: 36.7538,
    longitude: 3.0588,
    radiusKm: 25,
    category: 'all',
  });
  assert.equal(second.cacheStatus, 'HIT');
  assert.equal(second.cacheVersion, 1);

  // Different radius isolates key -> MISS
  const diffRadius = store.getNearbyEvents({
    latitude: 36.7538,
    longitude: 3.0588,
    radiusKm: 10,
    category: 'all',
  });
  assert.equal(diffRadius.cacheStatus, 'MISS');

  // Creating an event bumps cache version
  const host = store.findOrCreateUser('host@example.com', 'خالد');
  store.createEvent(
    {
      title: 'لقاء تجريبي بالكاش',
      description: 'اختبار إبطال الكاش',
      category: 'tech',
      latitude: 36.755,
      longitude: 3.059,
      locationLabel: 'الجزائر الوسطى',
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
      maxAttendees: 5,
    },
    host
  );

  const afterCreate = store.getNearbyEvents({
    latitude: 36.7538,
    longitude: 3.0588,
    radiusKm: 25,
    category: 'all',
  });
  assert.equal(afterCreate.cacheStatus, 'MISS');
  assert.equal(afterCreate.cacheVersion, 2);
});

test('Concurrent RSVP requests respect maxAttendees Capacity Guard without race overflow', async () => {
  const store = new EventPlatformStore();
  const host = store.findOrCreateUser('cap-host@example.com', 'المضيف');
  const created = store.createEvent(
    {
      title: 'لقاء بسعة محدودة',
      description: 'اختبار التزامن',
      category: 'coffee',
      latitude: 36.7538,
      longitude: 3.0588,
      locationLabel: 'الجزائر',
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
      maxAttendees: 3, // host takes 1 spot, only 2 spots left!
    },
    host
  );

  const contenders = [1, 2, 3, 4, 5].map((i) =>
    store.findOrCreateUser(`contender${i}@example.com`, `مشارك ${i}`)
  );

  const settled = await Promise.allSettled(
    contenders.map((user) => store.setRsvp(created.id, user, 'going'))
  );

  const fulfilled = settled.filter((s) => s.status === 'fulfilled');
  const rejected = settled.filter((s) => s.status === 'rejected');

  assert.equal(fulfilled.length, 2);
  assert.equal(rejected.length, 3);
  for (const r of rejected) {
    assert.ok(r.reason instanceof DomainError);
    assert.equal(r.reason.status, 409);
    assert.equal(r.reason.code, 'CAPACITY_REACHED');
  }

  const detail = store.getEventBySlug(created.slug);
  assert.ok(detail);
  assert.equal(detail.goingCount, 3);
  assert.equal(detail.attendees.length, 3);
});

test('Event reports reject duplicates with 409 and auto-hide at 5 reports', async () => {
  const store = new EventPlatformStore();
  const host = store.findOrCreateUser('rep-host@example.com', 'منظم');
  const created = store.createEvent(
    {
      title: 'فعالية للبلاغات',
      description: 'اختبار البلاغات',
      category: 'culture',
      latitude: 36.7538,
      longitude: 3.0588,
      locationLabel: 'الجزائر',
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
      maxAttendees: 10,
    },
    host
  );

  // Prime cache
  store.getNearbyEvents({ latitude: 36.7538, longitude: 3.0588, radiusKm: 25, category: 'all' });
  const versionBeforeHide = store.spatialCache.getVersion();

  const reporters = [1, 2, 3, 4, 5].map((i) =>
    store.findOrCreateUser(`rep${i}@example.com`, `مبلغ ${i}`)
  );

  // First report succeeds, duplicate from same user returns 409
  await store.reportEvent({ eventId: created.id, user: reporters[0], reason: 'spam' });
  await assert.rejects(
    () => store.reportEvent({ eventId: created.id, user: reporters[0], reason: 'spam' }),
    (err: unknown) => err instanceof DomainError && err.status === 409
  );

  // Reports 2..4 keep event visible
  for (let i = 1; i < 4; i++) {
    const res = await store.reportEvent({
      eventId: created.id,
      user: reporters[i],
      reason: 'misleading_location',
    });
    assert.equal(res.isHidden, false);
  }

  // 5th report auto-hides and bumps spatial cache version
  const fifth = await store.reportEvent({
    eventId: created.id,
    user: reporters[4],
    reason: 'safety',
  });
  assert.equal(fifth.reportCount, 5);
  assert.equal(fifth.isHidden, true);
  assert.equal(store.spatialCache.getVersion(), versionBeforeHide + 1);
  assert.equal(store.getEventBySlug(created.slug), null);
});

test('Express API enforces HttpOnly OTP auth, ignores spoofed user_id, and protects attendee privacy', async () => {
  const store = new EventPlatformStore();
  const { app } = createApiApp({ store, exposeDevOtpHint: true });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    // Unauthenticated mutation fails with 401
    const unauthRes = await fetch(`${baseUrl}/api/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ title: 'اختبار' }),
    });
    assert.equal(unauthRes.status, 401);

    // Request OTP + Verify OTP
    const reqOtp = await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ identifier: '0550001122', displayName: 'سلمان الحربي' }),
    });
    assert.equal(reqOtp.status, 200);
    const otpBody = (await reqOtp.json()) as { devOtpHint: string };
    assert.match(otpBody.devOtpHint, /^\d{6}$/);

    const verifyOtp = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ identifier: '0550001122', code: otpBody.devOtpHint }),
    });
    assert.equal(verifyOtp.status, 200);
    const setCookieHeader = verifyOtp.headers.get('set-cookie') || '';
    assert.ok(setCookieHeader.includes('HttpOnly'));
    const cookiePair = setCookieHeader.split(';')[0];

    // Spoofed hostId/user_id in body is ignored; session user is enforced
    const createRes = await fetch(`${baseUrl}/api/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Cookie: cookiePair,
      },
      body: JSON.stringify({
        user_id: 'usr_spoofed_attacker',
        hostId: 'usr_spoofed_attacker',
        title: 'قهوة بعد العصر',
        description: 'لقاء سريع',
        category: 'coffee',
        latitude: 36.754,
        longitude: 3.059,
        locationLabel: 'حي حيدرة',
        startsAt: new Date(Date.now() + 7200_000).toISOString(),
        maxAttendees: 6,
      }),
    });
    assert.equal(createRes.status, 201);
    const createdJson = (await createRes.json()) as {
      event: { slug: string; hostName: string; hostId: string };
    };
    assert.equal(createdJson.event.hostName, 'سلمان الحربي');
    assert.notEqual(createdJson.event.hostId, 'usr_spoofed_attacker');

    // Verify /api/events/by-slug/:slug omits sensitive identifier
    const slugRes = await fetch(`${baseUrl}/api/events/by-slug/${createdJson.event.slug}`);
    assert.equal(slugRes.status, 200);
    const slugBody = (await slugRes.json()) as {
      event: { attendees: Array<Record<string, unknown>> };
    };
    assert.equal(slugBody.event.attendees.length, 1);
    assert.equal('identifier' in slugBody.event.attendees[0], false);

    // Verify /api/youth-houses returns all 69 wilayas and supports filtering
    const yhAll = await fetch(`${baseUrl}/api/youth-houses`);
    assert.equal(yhAll.status, 200);
    const yhAllBody = (await yhAll.json()) as { total: number };
    assert.equal(yhAllBody.total, 69);

    const yhConstantine = await fetch(`${baseUrl}/api/youth-houses?wilaya=25`);
    assert.equal(yhConstantine.status, 200);
    const yhConstantineBody = (await yhConstantine.json()) as {
      youthHouses: Array<{ wilayaName: string }>;
    };
    assert.equal(yhConstantineBody.youthHouses.length, 1);
    assert.equal(yhConstantineBody.youthHouses[0].wilayaName, 'قسنطينة');

    const yhAbiodh = await fetch(`${baseUrl}/api/youth-houses?wilaya=69`);
    assert.equal(yhAbiodh.status, 200);
    const yhAbiodhBody = (await yhAbiodh.json()) as {
      youthHouses: Array<{ wilayaName: string }>;
    };
    assert.equal(yhAbiodhBody.youthHouses.length, 1);
    assert.equal(yhAbiodhBody.youthHouses[0].wilayaName, 'الأبيض سيدي الشيخ');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
