import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApiApp } from './app';
import { DomainError, EventPlatformStore } from './store';

const MILA_LAT = 36.4503;
const MILA_LNG = 6.2644;

test('VersionedSpatialCache transitions MISS -> HIT -> invalidated MISS around Mila', () => {
  const store = new EventPlatformStore();

  const first = store.getNearbyEvents({
    latitude: MILA_LAT,
    longitude: MILA_LNG,
    radiusKm: 25,
    category: 'all',
  });
  assert.equal(first.cacheStatus, 'MISS');
  assert.equal(first.cacheVersion, 1);
  assert.equal(first.events.length, 9);

  // Legacy category=tech returns tech_talk, build_dev, and idea_to_step
  const techEvents = store.getNearbyEvents({
    latitude: MILA_LAT,
    longitude: MILA_LNG,
    radiusKm: 25,
    category: 'tech',
  });
  assert.equal(techEvents.events.length, 3);
  assert.ok(techEvents.events.some((e) => e.formatType === 'tech_talk'));
  assert.ok(techEvents.events.some((e) => e.formatType === 'build_dev'));
  assert.ok(techEvents.events.some((e) => e.formatType === 'idea_to_step'));

  // Direct format filtering supports evening_coffee and sports_activity
  const eveningCoffee = store.getMeetups({
    nearLat: MILA_LAT,
    nearLng: MILA_LNG,
    radiusKm: 25,
    format: 'evening_coffee',
  });
  assert.equal(eveningCoffee.meetups.length, 1);
  assert.ok(eveningCoffee.meetups[0].singleTopic.includes('قهوة مسائية'));

  const second = store.getNearbyEvents({
    latitude: MILA_LAT,
    longitude: MILA_LNG,
    radiusKm: 25,
    category: 'all',
  });
  assert.equal(second.cacheStatus, 'HIT');
  assert.equal(second.cacheVersion, 1);

  // Different radius isolates key -> MISS
  const diffRadius = store.getNearbyEvents({
    latitude: MILA_LAT,
    longitude: MILA_LNG,
    radiusKm: 10,
    category: 'all',
  });
  assert.equal(diffRadius.cacheStatus, 'MISS');

  // Creating a meetup bumps cache version
  const host = store.findOrCreateUser('host@example.com', 'خالد');
  store.createMeetup(
    {
      singleTopic: 'لقاء تجريبي بالكاش في ميلة',
      formatType: 'coffee_focus',
      latitude: MILA_LAT,
      longitude: MILA_LNG,
      locationLabel: 'ميلة الوسطى',
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
      durationMinutes: 90,
      maxCapacity: 8,
    },
    host
  );

  const afterCreate = store.getNearbyEvents({
    latitude: MILA_LAT,
    longitude: MILA_LNG,
    radiusKm: 25,
    category: 'all',
  });
  assert.equal(afterCreate.cacheStatus, 'MISS');
  assert.equal(afterCreate.cacheVersion, 2);
});

test('Meetup creation enforces Single-Topic (<=90 chars), future date, duration (30..180), and capacity (4..50)', () => {
  const store = new EventPlatformStore();
  const host = store.findOrCreateUser('rules-host@example.com', 'أمين');
  const validFuture = new Date(Date.now() + 7200_000).toISOString();

  // > 90 chars rejected
  assert.throws(
    () =>
      store.createMeetup(
        {
          singleTopic: 'أ'.repeat(91),
          formatType: 'coffee_focus',
          latitude: MILA_LAT,
          longitude: MILA_LNG,
          locationLabel: 'ميلة',
          startsAt: validFuture,
          durationMinutes: 90,
          maxCapacity: 8,
        },
        host
      ),
    (err: unknown) => err instanceof DomainError && err.status === 400 && err.code === 'INVALID_TOPIC'
  );

  // Past date rejected
  assert.throws(
    () =>
      store.createMeetup(
        {
          singleTopic: 'موضوع صالح لكن بموعد قديم',
          formatType: 'coffee_focus',
          latitude: MILA_LAT,
          longitude: MILA_LNG,
          locationLabel: 'ميلة',
          startsAt: new Date(Date.now() - 60_000).toISOString(),
          durationMinutes: 90,
          maxCapacity: 8,
        },
        host
      ),
    (err: unknown) => err instanceof DomainError && err.status === 400 && err.code === 'PAST_DATE'
  );

  // Capacity < 4 or > 50 rejected
  assert.throws(
    () =>
      store.createMeetup(
        {
          singleTopic: 'مجموعة أقل من 4',
          formatType: 'coffee_focus',
          latitude: MILA_LAT,
          longitude: MILA_LNG,
          locationLabel: 'ميلة',
          startsAt: validFuture,
          durationMinutes: 90,
          maxCapacity: 3,
        },
        host
      ),
    (err: unknown) => err instanceof DomainError && err.status === 400 && err.code === 'INVALID_CAPACITY'
  );

  assert.throws(
    () =>
      store.createMeetup(
        {
          singleTopic: 'مجموعة أكبر من 50',
          formatType: 'coffee_focus',
          latitude: MILA_LAT,
          longitude: MILA_LNG,
          locationLabel: 'ميلة',
          startsAt: validFuture,
          durationMinutes: 90,
          maxCapacity: 51,
        },
        host
      ),
    (err: unknown) => err instanceof DomainError && err.status === 400 && err.code === 'INVALID_CAPACITY'
  );

  // Duration < 30 or > 180 rejected
  assert.throws(
    () =>
      store.createMeetup(
        {
          singleTopic: 'مدة غير صالحة',
          formatType: 'coffee_focus',
          latitude: MILA_LAT,
          longitude: MILA_LNG,
          locationLabel: 'ميلة',
          startsAt: validFuture,
          durationMinutes: 15,
          maxCapacity: 8,
        },
        host
      ),
    (err: unknown) => err instanceof DomainError && err.status === 400 && err.code === 'INVALID_DURATION'
  );
});

test('Concurrent RSVP requests respect maxCapacity Capacity Guard, welcome buddy alert, and commitment logging', async () => {
  const store = new EventPlatformStore();
  const host = store.findOrCreateUser('cap-host@example.com', 'المضيف');
  const created = store.createMeetup(
    {
      singleTopic: 'لقاء بسعة محدودة (4 مقاعد)',
      formatType: 'idea_to_step',
      latitude: MILA_LAT,
      longitude: MILA_LNG,
      locationLabel: 'دار الشباب علي بن نوار — ميلة',
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
      durationMinutes: 90,
      maxCapacity: 4, // host takes 1 spot, strictly 3 spots left!
      learnActionSplit: true,
    },
    host
  );

  const contenders = [1, 2, 3, 4, 5].map((i) =>
    store.findOrCreateUser(`contender${i}@example.com`, `مشارك ${i}`)
  );

  const settled = await Promise.allSettled(
    contenders.map((user, idx) =>
      store.setRsvp(created.id, user, {
        status: 'going',
        needsWelcomeBuddy: idx === 0,
        preSessionGoal: idx === 0 ? 'تحديد الفئة المستهدفة للمشروع' : '',
      })
    )
  );

  const fulfilled = settled.filter((s) => s.status === 'fulfilled');
  const rejected = settled.filter((s) => s.status === 'rejected');

  assert.equal(fulfilled.length, 3);
  assert.equal(rejected.length, 2);
  for (const r of rejected) {
    assert.ok(r.reason instanceof DomainError);
    assert.equal(r.reason.status, 409);
    assert.equal(r.reason.code, 'CAPACITY_REACHED');
  }

  const detail = store.getMeetupBySlug(created.slug);
  assert.ok(detail);
  assert.equal(detail.goingCount, 4);
  assert.equal(detail.spotsLeft, 0);
  assert.equal(detail.attendees.length, 4);

  // Verify host received welcome buddy notification
  const hostNotifications = store.getCalmNotifications(host.id);
  const buddyNotif = hostNotifications.notifications.find((n) => n.type === 'host_buddy_alert');
  assert.ok(buddyNotif);
  assert.equal(buddyNotif.meetupId, created.id);

  // Verify commitment saving + summary + 4-day check-in scheduling
  const winnerUser = contenders.find((c) =>
    detail.attendees.some((a) => a.id === c.id)
  );
  assert.ok(winnerUser);
  const commitmentRes = await store.saveCommitment(created.id, winnerUser, {
    postSessionStep: 'بناء نموذج أولي بصفحة واحدة قبل الجمعة القادمة',
    vibeRating: 5,
    keyTakeaway: 'التركيز على مشكلة حقيقية واحدة أسرع من توسيع الميزات.',
    recommendedResource: 'دليل الانطلاق السريع لرواد الأعمال',
  });
  assert.equal(commitmentRes.vibeRating, 5);
  assert.ok(commitmentRes.summary);
  assert.ok(Date.parse(commitmentRes.checkinScheduledFor) > Date.now() + 3 * 86_400_000);

  const winnerNotifs = store.getCalmNotifications(winnerUser.id);
  assert.ok(winnerNotifs.notifications.some((n) => n.type === 'weekly_step_checkin'));
});

test('Event reports reject duplicates with 409 and auto-hide at 5 reports', async () => {
  const store = new EventPlatformStore();
  const host = store.findOrCreateUser('rep-host@example.com', 'منظم');
  const created = store.createMeetup(
    {
      singleTopic: 'فعالية للبلاغات في ميلة',
      formatType: 'memory_place',
      latitude: MILA_LAT,
      longitude: MILA_LNG,
      locationLabel: 'ميلة',
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
      durationMinutes: 90,
      maxCapacity: 10,
    },
    host
  );

  store.getMeetups({ nearLat: MILA_LAT, nearLng: MILA_LNG, radiusKm: 25 });
  const versionBeforeHide = store.spatialCache.getVersion();

  const reporters = [1, 2, 3, 4, 5].map((i) =>
    store.findOrCreateUser(`rep${i}@example.com`, `مبلغ ${i}`)
  );

  await store.reportEvent({ eventId: created.id, user: reporters[0], reason: 'spam' });
  await assert.rejects(
    () => store.reportEvent({ eventId: created.id, user: reporters[0], reason: 'spam' }),
    (err: unknown) => err instanceof DomainError && err.status === 409
  );

  for (let i = 1; i < 4; i++) {
    const res = await store.reportEvent({
      eventId: created.id,
      user: reporters[i],
      reason: 'misleading_location',
    });
    assert.equal(res.isHidden, false);
  }

  const fifth = await store.reportEvent({
    eventId: created.id,
    user: reporters[4],
    reason: 'safety',
  });
  assert.equal(fifth.reportCount, 5);
  assert.equal(fifth.isHidden, true);
  assert.equal(store.spatialCache.getVersion(), versionBeforeHide + 1);
  assert.equal(store.getMeetupBySlug(created.slug), null);
});

test('Express REST API covers /api/meetups, /api/venues, commitment, calm preferences, and attendee privacy', async () => {
  const store = new EventPlatformStore();
  const { app } = createApiApp({ store, exposeDevOtpHint: true });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    // Unauthenticated mutation fails with 401
    const unauthRes = await fetch(`${baseUrl}/api/meetups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ singleTopic: 'اختبار' }),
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

    // Update calm preferences (quietMode toggle + interests + availableSlots)
    const prefRes = await fetch(`${baseUrl}/api/users/me/calm-preferences`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Cookie: cookiePair,
      },
      body: JSON.stringify({
        city: 'ميلة',
        interests: ['focus_study', 'projects_skills'],
        availableSlots: ['fri_afternoon', 'sat_morning'],
        prefersBuddyOnFirstVisit: true,
        quietMode: true,
      }),
    });
    assert.equal(prefRes.status, 200);
    const prefBody = (await prefRes.json()) as { user: { quietMode: boolean; prefersBuddyOnFirstVisit: boolean } };
    assert.equal(prefBody.user.quietMode, true);
    assert.equal(prefBody.user.prefersBuddyOnFirstVisit, true);

    // Quiet mode suppresses weekly smart match in /api/notifications/calm
    const notifRes = await fetch(`${baseUrl}/api/notifications/calm`, {
      headers: { Cookie: cookiePair },
    });
    assert.equal(notifRes.status, 200);
    const notifBody = (await notifRes.json()) as {
      quietMode: boolean;
      notifications: Array<{ type: string }>;
    };
    assert.equal(notifBody.quietMode, true);
    assert.equal(
      notifBody.notifications.some((n) => n.type === 'weekly_smart_match'),
      false
    );

    // Spoofed hostId/user_id is ignored on POST /api/meetups
    const createRes = await fetch(`${baseUrl}/api/meetups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Cookie: cookiePair,
      },
      body: JSON.stringify({
        user_id: 'usr_spoofed_attacker',
        hostId: 'usr_spoofed_attacker',
        singleTopic: 'مراجعة كتاب العادات الذرية بدون هاتف',
        formatType: 'coffee_focus',
        latitude: MILA_LAT,
        longitude: MILA_LNG,
        locationLabel: 'مقهى السور الهادئ — ميلة',
        startsAt: new Date(Date.now() + 7200_000).toISOString(),
        durationMinutes: 90,
        maxCapacity: 8,
      }),
    });
    assert.equal(createRes.status, 201);
    const createdJson = (await createRes.json()) as {
      meetup: { id: string; slug: string; hostName: string; hostId: string; spotsLeft: number };
    };
    assert.equal(createdJson.meetup.hostName, 'سلمان الحربي');
    assert.notEqual(createdJson.meetup.hostId, 'usr_spoofed_attacker');
    assert.equal(createdJson.meetup.spotsLeft, 7);

    // Save weekly micro-commitment on created meetup
    const commitRes = await fetch(`${baseUrl}/api/meetups/${createdJson.meetup.id}/commitment`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Cookie: cookiePair,
      },
      body: JSON.stringify({
        postSessionStep: 'قراءة 15 صفحة يومياً قبل النوم بدون هاتف',
        vibeRating: 5,
        keyTakeaway: 'تغيير البيئة أسهل من الاعتماد على الإرادة.',
      }),
    });
    assert.equal(commitRes.status, 200);

    // Verify /api/meetups/by-slug/:slug omits sensitive identifier & preserves summary
    const slugRes = await fetch(`${baseUrl}/api/meetups/by-slug/${createdJson.meetup.slug}`);
    assert.equal(slugRes.status, 200);
    const slugBody = (await slugRes.json()) as {
      meetup: {
        attendees: Array<Record<string, unknown>>;
        summaries: Array<{ keyTakeaway: string }>;
      };
    };
    assert.equal(slugBody.meetup.attendees.length, 1);
    assert.equal('identifier' in slugBody.meetup.attendees[0], false);
    assert.equal(slugBody.meetup.summaries.length, 1);

    // Verify /api/venues returns curated Mila venues + youth houses
    const venuesMila = await fetch(`${baseUrl}/api/venues?city=%D9%85%D9%8A%D9%84%D8%A9`);
    assert.equal(venuesMila.status, 200);
    const venuesMilaBody = (await venuesMila.json()) as { total: number };
    assert.ok(venuesMilaBody.total >= 6);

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
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Auth works in NODE_ENV=production, adapts cookies for HTTPS proxies, normalizes Arabic digits, and always returns JSON errors', async () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const store = new EventPlatformStore('/dev/null/invalid-nuqtat-dir/test-store.json');
  const { app } = createApiApp({ store });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const regReq = await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        identifier: 'solkanolk54@gmail.com',
        displayName: 'صلاح الدين',
      }),
    });
    assert.equal(regReq.status, 200);
    const regOtp = (await regReq.json()) as { devOtpHint?: string };
    assert.match(regOtp.devOtpHint || '', /^\d{6}$/);

    const verifyRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Forwarded-Proto': 'https',
      },
      body: JSON.stringify({
        identifier: 'solkanolk54@gmail.com',
        code: regOtp.devOtpHint,
        displayName: 'صلاح الدين',
      }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyJson = (await verifyRes.json()) as { user: { displayName: string } };
    assert.equal(verifyJson.user.displayName, 'صلاح الدين');
    const httpsCookie = verifyRes.headers.get('set-cookie') || '';
    assert.ok(httpsCookie.includes('HttpOnly'));
    assert.ok(httpsCookie.includes('Secure'));
    assert.ok(httpsCookie.includes('SameSite=None'));

    const cookiePair = httpsCookie.split(';')[0];

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookiePair },
    });
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as { authenticated: boolean; user: { displayName: string } };
    assert.equal(meJson.authenticated, true);
    assert.equal(meJson.user.displayName, 'صلاح الدين');

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest', Cookie: cookiePair },
    });
    assert.equal(logoutRes.status, 200);

    const arReq = await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ identifier: '٠٥٥٠ ١٢ ٣٤ ٥٦' }),
    });
    assert.equal(arReq.status, 200);
    const arJson = (await arReq.json()) as { identifier: string; devOtpHint: string };
    assert.equal(arJson.identifier, '0550123456');

    const badJsonRes = await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: '{bad json',
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = (await badJsonRes.json()) as { error: string; message: string };
    assert.equal(badJsonBody.error, 'BAD_REQUEST');

    const notFoundRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(notFoundRes.status, 404);
    const notFoundBody = (await notFoundRes.json()) as { error: string };
    assert.equal(notFoundBody.error, 'API_NOT_FOUND');
  } finally {
    process.env.NODE_ENV = prevEnv;
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Stateless challengeToken and session cookie work across separate serverless Lambda instances', async () => {
  const prevDeployment = process.env.VERCEL_DEPLOYMENT_ID;
  const prevProject = process.env.VERCEL_PROJECT_ID;
  process.env.VERCEL_DEPLOYMENT_ID = 'dpl_test_12345';
  process.env.VERCEL_PROJECT_ID = 'prj_test_67890';

  const appA = createApiApp({ store: new EventPlatformStore() }).app;
  const appB = createApiApp({ store: new EventPlatformStore() }).app;
  const appC = createApiApp({ store: new EventPlatformStore() }).app;

  const sA = await new Promise<ReturnType<typeof appA.listen>>((r) => {
    const s = appA.listen(0, '127.0.0.1', () => r(s));
  });
  const sB = await new Promise<ReturnType<typeof appB.listen>>((r) => {
    const s = appB.listen(0, '127.0.0.1', () => r(s));
  });
  const sC = await new Promise<ReturnType<typeof appC.listen>>((r) => {
    const s = appC.listen(0, '127.0.0.1', () => r(s));
  });

  try {
    const urlA = `http://127.0.0.1:${(sA.address() as AddressInfo).port}`;
    const urlB = `http://127.0.0.1:${(sB.address() as AddressInfo).port}`;
    const urlC = `http://127.0.0.1:${(sC.address() as AddressInfo).port}`;

    const otpRes = await fetch(`${urlA}/api/auth/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ identifier: 'solkanolk54@gmail.com', displayName: 'صلاح الدين' }),
    });
    assert.equal(otpRes.status, 200);
    const otpJson = (await otpRes.json()) as { devOtpHint: string; challengeToken: string };
    assert.ok(otpJson.challengeToken);

    const verifyRes = await fetch(`${urlB}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        identifier: 'solkanolk54@gmail.com',
        code: otpJson.devOtpHint,
        displayName: 'صلاح الدين',
        challengeToken: otpJson.challengeToken,
      }),
    });
    assert.equal(verifyRes.status, 200);
    const cookiePair = (verifyRes.headers.get('set-cookie') || '').split(';')[0];

    const meRes = await fetch(`${urlC}/api/auth/me`, {
      headers: { Cookie: cookiePair },
    });
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as { authenticated: boolean; user: { displayName: string } };
    assert.equal(meJson.authenticated, true);
    assert.equal(meJson.user.displayName, 'صلاح الدين');
  } finally {
    process.env.VERCEL_DEPLOYMENT_ID = prevDeployment;
    process.env.VERCEL_PROJECT_ID = prevProject;
    sA.closeAllConnections?.();
    sB.closeAllConnections?.();
    sC.closeAllConnections?.();
    await Promise.all([
      new Promise<void>((r) => sA.close(() => r())),
      new Promise<void>((r) => sB.close(() => r())),
      new Promise<void>((r) => sC.close(() => r())),
    ]);
  }
});

test('localFallbackApi handles static-hosting auth, Mila nearby search, and logout cleanly', async () => {
  const { localFallbackApi } = await import('../src/utils/localFallback');
  const otp = localFallbackApi.requestOtp('solkanolk54@gmail.com', 'صلاح الدين');
  assert.match(otp.devOtpHint, /^\d{6}$/);

  const verified = localFallbackApi.verifyOtp('solkanolk54@gmail.com', otp.devOtpHint, 'صلاح الدين');
  assert.equal(verified.user.displayName, 'صلاح الدين');
  assert.equal(localFallbackApi.getMe().user?.displayName, 'صلاح الدين');

  const nearby = localFallbackApi.getNearbyEvents({
    latitude: MILA_LAT,
    longitude: MILA_LNG,
    radiusKm: 25,
    category: 'all',
  });
  assert.equal(nearby.events.length, 9);

  const techFallback = localFallbackApi.getNearbyEvents({
    latitude: MILA_LAT,
    longitude: MILA_LNG,
    radiusKm: 25,
    category: 'tech',
  });
  assert.equal(techFallback.events.length, 3);

  localFallbackApi.logout();
  assert.equal(localFallbackApi.getMe().user, null);
});

test('Featured wilayas (Algiers, Oran, Annaba, Constantine, Biskra, Ouargla, Tamanrasset) have curated venues and meetups', async () => {
  const { ALL_VENUES, partitionVenuesByCity, WILAYA_HUBS } = await import('../src/data/milaVenues');
  const { localFallbackApi } = await import('../src/utils/localFallback');
  const store = new EventPlatformStore();

  const expectedCities = [
    'ميلة',
    'الجزائر',
    'وهران',
    'عنابة',
    'قسنطينة',
    'بسكرة',
    'ورقلة',
    'تمنراست',
  ];

  // Ensure city alias normalization partitions Algiers & Tamanrasset cleanly
  const algiersPartition = partitionVenuesByCity(ALL_VENUES, 'الجزائر العاصمة');
  assert.equal(algiersPartition.cityLabel, 'الجزائر العاصمة');
  assert.ok(algiersPartition.localVenues.length >= 4);

  const tamanrassetPartition = partitionVenuesByCity(ALL_VENUES, 'تامنراست');
  assert.equal(tamanrassetPartition.cityLabel, 'تامنراست');
  assert.ok(tamanrassetPartition.localVenues.length >= 4);

  // Every hub city returns local meetups in both EventPlatformStore and localFallbackApi
  for (const city of expectedCities) {
    const hub = WILAYA_HUBS.find((h) => h.city === city);
    assert.ok(hub, `Missing hub for ${city}`);

    const storeRes = store.getMeetups({
      nearLat: hub.latitude,
      nearLng: hub.longitude,
      radiusKm: 25,
    });
    assert.ok(storeRes.meetups.some((m) => m.city === city), `Store missing meetup in ${city}`);

    const fallbackRes = localFallbackApi.getMeetups({
      nearLat: hub.latitude,
      nearLng: hub.longitude,
      radiusKm: 25,
    });
    assert.ok(fallbackRes.meetups.some((m) => m.city === city), `Fallback missing meetup in ${city}`);
  }

  // Nationwide radius (2500 km) surfaces all 30 seeded meetups across Algeria
  const allAlgeria = store.getMeetups({
    nearLat: MILA_LAT,
    nearLng: MILA_LNG,
    radiusKm: 2500,
  });
  assert.equal(allAlgeria.meetups.length, 30);
});

