-- Nuqtat Liqa (نقطة لقاء) — Anti-Distraction & Incubation PostgreSQL + PostGIS Schema
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users & Calm Anti-Distraction Preferences
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  avatar_initials TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'ميلة',
  interests TEXT[] NOT NULL DEFAULT ARRAY['focus_study', 'projects_skills']::TEXT[],
  available_slots JSONB NOT NULL DEFAULT '["fri_afternoon", "sat_morning"]'::JSONB,
  prefers_buddy_on_first_visit BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_mode BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Physical Venues (Youth Centers, Quiet Cafes, Open Spaces, Cultural Halls)
CREATE TABLE IF NOT EXISTS venues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'ميلة',
  venue_type TEXT NOT NULL CHECK (venue_type IN ('youth_center', 'cafe', 'open_space', 'cultural_hall')),
  address_label TEXT NOT NULL,
  location GEOGRAPHY(Point, 4326) NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  quiet_level INT NOT NULL DEFAULT 3 CHECK (quiet_level BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_venues_location_gist ON venues USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_venues_city_type ON venues (city, venue_type);

-- 3. Focused Single-Topic Meetups & 4-Week Incubation Tracks
CREATE TABLE IF NOT EXISTS meetups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  venue_id UUID NOT NULL REFERENCES venues(id) ON DELETE RESTRICT,
  host_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  series_id UUID NULL,
  series_title TEXT NULL,
  series_week INT NULL CHECK (series_week IS NULL OR series_week BETWEEN 1 AND 4),
  learn_action_split BOOLEAN NOT NULL DEFAULT FALSE,
  single_topic VARCHAR(90) NOT NULL CHECK (char_length(trim(single_topic)) BETWEEN 3 AND 90),
  format_type TEXT NOT NULL CHECK (format_type IN ('coffee_focus', 'evening_coffee', 'tech_talk', 'build_dev', 'idea_to_step', 'memory_place', 'sports_activity', 'open_talk')),
  vibe_tag TEXT NOT NULL CHECK (vibe_tag IN ('quiet_focus', 'active_discussion', 'hands_on')),
  starts_at TIMESTAMPTZ NOT NULL,
  duration_minutes INT NOT NULL DEFAULT 90 CHECK (duration_minutes BETWEEN 30 AND 180),
  max_capacity INT NOT NULL DEFAULT 12 CHECK (max_capacity BETWEEN 4 AND 50),
  going_count INT NOT NULL DEFAULT 1 CHECK (going_count >= 0),
  welcome_note TEXT NOT NULL DEFAULT '',
  focus_prompt TEXT NOT NULL DEFAULT 'ما الهدف الصغير الذي تريد الخروج به اليوم؟',
  agenda JSONB NOT NULL DEFAULT '[]'::JSONB,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'ongoing', 'completed', 'cancelled')),
  report_count INT NOT NULL DEFAULT 0 CHECK (report_count >= 0),
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meetups_starts_status ON meetups (status, is_hidden, starts_at);
CREATE INDEX IF NOT EXISTS idx_meetups_venue ON meetups (venue_id);
CREATE INDEX IF NOT EXISTS idx_meetups_series ON meetups (series_id) WHERE series_id IS NOT NULL;

-- 4. Meetup RSVPs, Welcome Buddy Requests & Weekly Micro-Commitments
CREATE TABLE IF NOT EXISTS meetup_rsvps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meetup_id UUID NOT NULL REFERENCES meetups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'going' CHECK (status IN ('going', 'declined')),
  needs_welcome_buddy BOOLEAN NOT NULL DEFAULT FALSE,
  pre_session_goal TEXT NOT NULL DEFAULT '',
  post_session_step TEXT NOT NULL DEFAULT '',
  vibe_rating INT NULL CHECK (vibe_rating IS NULL OR vibe_rating BETWEEN 1 AND 5),
  attended BOOLEAN NOT NULL DEFAULT FALSE,
  rsvp_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  commitment_logged_at TIMESTAMPTZ NULL,
  UNIQUE (meetup_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_rsvps_user_status ON meetup_rsvps (user_id, status);

-- 5. Session Summaries (Anti-Clutter Takeaway & Resource Sharing)
CREATE TABLE IF NOT EXISTS session_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meetup_id UUID NOT NULL REFERENCES meetups(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_takeaway TEXT NOT NULL,
  recommended_resource TEXT NOT NULL DEFAULT '',
  approved_photo_url TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Calm Notification Queue (Max 1 Smart Match/Week, Zero Spam)
CREATE TABLE IF NOT EXISTS calm_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('weekly_smart_match', 'pre_meetup_focus', 'weekly_step_checkin', 'host_buddy_alert')),
  meetup_id UUID NOT NULL REFERENCES meetups(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  scheduled_for TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_calm_notif_user_sched ON calm_notifications (user_id, scheduled_for DESC);

-- ============================================================================
-- REFERENCE TRANSACTIONAL RSVP & PROXIMITY QUERY (Express / PostgreSQL)
-- ============================================================================
-- 1) Proximity + spots_left query:
-- SELECT m.*, v.name AS venue_name, v.venue_type, v.address_label, v.quiet_level,
--        GREATEST(0, m.max_capacity - COUNT(r.id) FILTER (WHERE r.status = 'going')) AS spots_left,
--        ST_Distance(v.location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) / 1000.0 AS distance_km
-- FROM meetups m
-- JOIN venues v ON v.id = m.venue_id
-- LEFT JOIN meetup_rsvps r ON r.meetup_id = m.id
-- WHERE m.is_hidden = FALSE AND m.status = 'upcoming'
--   AND ST_DWithin(v.location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3 * 1000)
-- GROUP BY m.id, v.id
-- ORDER BY distance_km ASC, m.starts_at ASC;
--
-- 2) Transactional RSVP lock preventing overbooking:
-- BEGIN;
-- SELECT max_capacity, status FROM meetups WHERE id = $1 FOR UPDATE;
-- SELECT COUNT(*) AS going_count FROM meetup_rsvps WHERE meetup_id = $1 AND status = 'going';
-- INSERT INTO meetup_rsvps (meetup_id, user_id, status, needs_welcome_buddy, pre_session_goal)
-- VALUES ($1, $2, 'going', $3, $4)
-- ON CONFLICT (meetup_id, user_id) DO UPDATE
--   SET status = 'going', needs_welcome_buddy = EXCLUDED.needs_welcome_buddy,
--       pre_session_goal = EXCLUDED.pre_session_goal, rsvp_at = NOW();
-- COMMIT;
