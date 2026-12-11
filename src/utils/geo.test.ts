import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleMapsUrl,
  haversineDistanceKm,
  roundCoord,
  toPostGISPointWKT,
} from './geo';
import { computeOptimisticRsvp } from './rsvpOptimistic';
import { ALGERIA_YOUTH_HOUSES, filterYouthHouses } from '../data/youthHouses';
import { shouldShowSearchAreaButton, clusterPointsByZoom } from './mapCluster';
import { buildRealisticSeedSlot, formatArabicDateTime } from './categories';

test('roundCoord rounds coordinates to 6 decimal places', () => {
  assert.equal(roundCoord(36.75381289), 36.753813);
  assert.equal(roundCoord(3.05880041), 3.0588);
});

test('toPostGISPointWKT enforces longitude-then-latitude order', () => {
  const wkt = toPostGISPointWKT(36.7538, 3.0588);
  assert.equal(wkt, 'SRID=4326;POINT(3.0588 36.7538)');
});

test('buildGoogleMapsUrl formats lat,lng query parameter', () => {
  assert.equal(
    buildGoogleMapsUrl(36.7538123, 3.0588456),
    'https://www.google.com/maps?q=36.753812,3.058846'
  );
});

test('haversineDistanceKm calculates realistic distance between Algiers points', () => {
  const dist = haversineDistanceKm(36.7538, 3.0588, 36.7406, 3.0954);
  assert.ok(dist > 2.5 && dist < 4.5, `Expected ~3.6km, got ${dist}`);
});

test('computeOptimisticRsvp updates count and attendees immediately and supports rollback snapshot', () => {
  const user = {
    id: 'usr_99',
    displayName: 'أحمد المالكي',
    avatarInitials: 'أم',
    city: 'ميلة',
    interests: ['focus_study' as const],
    availableSlots: ['fri_afternoon' as const],
    prefersBuddyOnFirstVisit: false,
    quietMode: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  };

  const initial = {
    goingCount: 2,
    userRsvpStatus: null,
    attendees: [
      { id: 'usr_1', displayName: 'فيصل', avatarInitials: 'ف', rsvpAt: '2026-01-01T00:00:00.000Z' },
    ],
  };

  const goingRes = computeOptimisticRsvp(initial, 'going', 3, user);
  assert.equal(goingRes.ok, true);
  assert.equal(goingRes.nextState.goingCount, 3);
  assert.equal(goingRes.nextState.userRsvpStatus, 'going');
  assert.equal(goingRes.nextState.attendees[0].id, 'usr_99');
  assert.equal(goingRes.snapshot.goingCount, 2);

  // Full event rejects non-going user
  const fullRes = computeOptimisticRsvp(
    { goingCount: 3, userRsvpStatus: null, attendees: goingRes.nextState.attendees },
    'going',
    3,
    { ...user, id: 'usr_100' }
  );
  assert.equal(fullRes.ok, false);
  assert.ok(fullRes.errorMessage);

  // Declining removes user immediately
  const declineRes = computeOptimisticRsvp(goingRes.nextState, 'declined', 3, user);
  assert.equal(declineRes.ok, true);
  assert.equal(declineRes.nextState.goingCount, 2);
  assert.equal(declineRes.nextState.userRsvpStatus, 'declined');
  assert.equal(
    declineRes.nextState.attendees.some((a) => a.id === 'usr_99'),
    false
  );
});

test('ALGERIA_YOUTH_HOUSES covers all 69 wilayas with valid Algerian coordinates', () => {
  assert.equal(ALGERIA_YOUTH_HOUSES.length, 69);
  const codes = new Set(ALGERIA_YOUTH_HOUSES.map((h) => h.wilayaCode));
  assert.equal(codes.size, 69);
  for (let i = 1; i <= 69; i++) {
    const code = String(i).padStart(2, '0');
    assert.ok(codes.has(code), `Missing wilaya ${code}`);
  }
  for (const house of ALGERIA_YOUTH_HOUSES) {
    assert.ok(
      house.latitude >= 18.9 && house.latitude <= 37.3,
      `Latitude out of Algeria bounds for ${house.wilayaName}: ${house.latitude}`
    );
    assert.ok(
      house.longitude >= -9.0 && house.longitude <= 12.1,
      `Longitude out of Algeria bounds for ${house.wilayaName}: ${house.longitude}`
    );
  }
});

test('filterYouthHouses filters by wilaya, region, query, and sorts by distance', () => {
  const oran = filterYouthHouses({ wilayaCode: '31' });
  assert.equal(oran.length, 1);
  assert.equal(oran[0].wilayaName, 'وهران');

  const boussaada = filterYouthHouses({ wilayaCode: '68' });
  assert.equal(boussaada.length, 1);
  assert.equal(boussaada[0].wilayaName, 'بوسعادة');

  const searchAflou = filterYouthHouses({ query: 'أفلو' });
  assert.equal(searchAflou.length, 1);
  assert.equal(searchAflou[0].wilayaCode, '59');

  const south = filterYouthHouses({ region: 'south' });
  assert.ok(south.length >= 10);
  assert.ok(south.every((h) => h.region === 'south'));

  const sortedFromAlgiers = filterYouthHouses({ centerLat: 36.7538, centerLng: 3.0588 });
  assert.equal(sortedFromAlgiers[0].wilayaCode, '16');
  assert.ok((sortedFromAlgiers[0].distanceKm ?? 999) < 5);
});

test('clusterPointsByZoom aggregates dense markers at national zoom and splits at city zoom', () => {
  const nationalNodes = clusterPointsByZoom(ALGERIA_YOUTH_HOUSES, 5);
  assert.ok(nationalNodes.length < ALGERIA_YOUTH_HOUSES.length);
  const totalCount = nationalNodes.reduce(
    (sum, n) => sum + (n.type === 'cluster' ? n.count : 1),
    0
  );
  assert.equal(totalCount, 69);

  const cityNodes = clusterPointsByZoom(ALGERIA_YOUTH_HOUSES, 10);
  assert.equal(cityNodes.length, 69);
  assert.ok(cityNodes.every((n) => n.type === 'single'));
});

test('shouldShowSearchAreaButton detects meaningful pan distance beyond threshold', () => {
  const algiers = { latitude: 36.7538, longitude: 3.0588 };
  const nearby = { latitude: 36.758, longitude: 3.061 };
  const blida = { latitude: 36.47, longitude: 2.8277 };

  assert.equal(shouldShowSearchAreaButton(nearby, algiers, 3), false);
  assert.equal(shouldShowSearchAreaButton(blida, algiers, 3), true);
});

test('buildRealisticSeedSlot generates clean half-hour future slots in Algeria time', () => {
  // 2026-12-10 14:15 Algeria (UTC+1) = 13:15 UTC
  const nowAfternoon = Date.UTC(2026, 11, 10, 13, 15, 0);
  const slotToday = buildRealisticSeedSlot(0, 17, 30, nowAfternoon);
  assert.equal(slotToday, '2026-12-10T16:30:00.000Z');

  // If today's 17:30 Algeria has already passed (e.g. 20:00 Algeria = 19:00 UTC), rolls forward 24h
  const nowLate = Date.UTC(2026, 11, 10, 19, 0, 0);
  const rolledSlot = buildRealisticSeedSlot(0, 17, 30, nowLate);
  assert.equal(rolledSlot, '2026-12-11T16:30:00.000Z');
  assert.ok(Date.parse(rolledSlot) > nowLate);

  // Minute is strictly 00 or 30, seconds strictly 00
  const tomorrowMorning = new Date(buildRealisticSeedSlot(1, 10, 0, nowLate));
  assert.ok(tomorrowMorning.getUTCMinutes() === 0 || tomorrowMorning.getUTCMinutes() === 30);
  assert.equal(tomorrowMorning.getUTCSeconds(), 0);
});

test('formatArabicDateTime formats today, tomorrow, and future dates in Algeria time', () => {
  const nowMs = Date.UTC(2026, 11, 10, 11, 0, 0); // 12:00 Algeria on Dec 10
  const todayEvening = '2026-12-10T16:30:00.000Z'; // 17:30 Algeria
  const tomorrowEvening = '2026-12-11T17:00:00.000Z'; // 18:00 Algeria
  const threeDaysOut = '2026-12-13T15:30:00.000Z'; // 16:30 Algeria

  const todayFormatted = formatArabicDateTime(todayEvening, nowMs);
  assert.ok(todayFormatted.startsWith('اليوم · '), `Expected اليوم prefix, got ${todayFormatted}`);
  assert.ok(todayFormatted.includes(':30'), `Expected :30 in ${todayFormatted}`);

  const tomorrowFormatted = formatArabicDateTime(tomorrowEvening, nowMs);
  assert.ok(tomorrowFormatted.startsWith('غداً · '), `Expected غداً prefix, got ${tomorrowFormatted}`);
  assert.ok(tomorrowFormatted.includes(':00'), `Expected :00 in ${tomorrowFormatted}`);

  const futureFormatted = formatArabicDateTime(threeDaysOut, nowMs);
  assert.ok(!futureFormatted.startsWith('اليوم') && !futureFormatted.startsWith('غداً'));
  assert.ok(futureFormatted.includes('·'));
});

test('doesMeetupFitSlots and buildCalmNotificationsFeed enforce quiet mode and weekly 1/week cap', async () => {
  const { doesMeetupFitSlots, buildCalmNotificationsFeed } = await import('./calmNotifications');
  const { MEETUP_FORMAT_MAP } = await import('./categories');
  const { MILA_VENUES, ALL_VENUES, filterVenues, partitionVenuesByCity } = await import('../data/milaVenues');

  assert.ok(MILA_VENUES.length >= 6);
  const milaFiltered = filterVenues({ city: 'ميلة' });
  assert.ok(milaFiltered.every((v) => v.city.includes('ميلة')));

  const partitioned = partitionVenuesByCity(ALL_VENUES, 'ميلة');
  assert.equal(partitioned.cityLabel, 'ميلة');
  assert.equal(partitioned.localVenues.length, MILA_VENUES.length);
  assert.equal(partitioned.localVenues[0].name, 'دار الشباب علي بن نوار — ميلة');
  assert.ok(partitioned.otherVenues.length >= 68);
  assert.ok(partitioned.otherVenues.every((v) => !v.city.includes('ميلة')));

  // 2026-12-11 is Friday; 16:00 Algeria (UTC+1) = 15:00 UTC -> matches 'fri_afternoon' (14..18)
  const fridayAfternoonUtc = '2026-12-11T15:00:00.000Z';
  assert.equal(doesMeetupFitSlots(fridayAfternoonUtc, ['fri_afternoon']), true);
  assert.equal(doesMeetupFitSlots(fridayAfternoonUtc, ['sat_morning']), false);

  const tpl = MEETUP_FORMAT_MAP.coffee_focus;
  const userBase = {
    id: 'usr_calm_1',
    displayName: 'مختبر الهدوء',
    avatarInitials: 'م',
    city: 'ميلة',
    interests: ['focus_study' as const],
    availableSlots: ['fri_afternoon' as const],
    prefersBuddyOnFirstVisit: false,
    quietMode: false,
    createdAt: '2026-12-01T10:00:00.000Z',
  };

  const meetup = {
    id: 'mtp_calm_1',
    slug: 'calm-test',
    venueId: MILA_VENUES[0].id,
    venueName: MILA_VENUES[0].name,
    venueType: MILA_VENUES[0].venueType,
    city: 'ميلة',
    quietLevel: 5,
    singleTopic: 'قراءة مركّزة في مقهى هادئ',
    title: 'قراءة مركّزة في مقهى هادئ',
    description: tpl.defaultWelcomeNote,
    formatType: 'coffee_focus' as const,
    vibeTag: 'quiet_focus' as const,
    category: 'coffee' as const,
    seriesId: null,
    seriesTitle: null,
    seriesWeek: null,
    learnActionSplit: false,
    agenda: tpl.agenda,
    latitude: 36.4503,
    longitude: 6.2644,
    locationLabel: 'ميلة',
    startsAt: fridayAfternoonUtc,
    durationMinutes: 90,
    maxCapacity: 10,
    maxAttendees: 10,
    goingCount: 2,
    spotsLeft: 8,
    welcomeNote: tpl.defaultWelcomeNote,
    focusPrompt: tpl.focusPrompt,
    status: 'upcoming' as const,
    reportCount: 0,
    isHidden: false,
    hostId: 'usr_other',
    hostName: 'أمين',
    createdAt: '2026-12-10T10:00:00.000Z',
    userRsvpStatus: null,
  };

  const nowMs = Date.UTC(2026, 11, 10, 12, 0, 0);

  // Quiet mode = false -> emits strictly 1 weekly smart match inside slot
  const activeFeed = buildCalmNotificationsFeed({
    user: userBase,
    meetups: [meetup],
    persistedNotifications: [],
    nowMs,
  });
  assert.equal(activeFeed.filter((n) => n.type === 'weekly_smart_match').length, 1);

  // Quiet mode = true -> suppresses weekly smart match completely
  const quietFeed = buildCalmNotificationsFeed({
    user: { ...userBase, quietMode: true },
    meetups: [meetup],
    persistedNotifications: [],
    nowMs,
  });
  assert.equal(quietFeed.filter((n) => n.type === 'weekly_smart_match').length, 0);

  // Recent match within 7 days -> suppresses additional weekly smart match
  const cappedFeed = buildCalmNotificationsFeed({
    user: userBase,
    meetups: [meetup],
    persistedNotifications: [],
    lastSmartMatchAt: new Date(nowMs - 2 * 86_400_000).toISOString(),
    nowMs,
  });
  assert.equal(cappedFeed.filter((n) => n.type === 'weekly_smart_match').length, 0);
});
