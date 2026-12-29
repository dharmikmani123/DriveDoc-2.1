-- Fresh project only. Run this entire file in one SQL Editor query.
BEGIN;
CREATE SCHEMA drivedoc;
REVOKE ALL ON SCHEMA drivedoc FROM PUBLIC;
CREATE TABLE drivedoc.schema_version (
  version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE drivedoc.users (
  username text PRIMARY KEY, hash text, role text NOT NULL CHECK (role IN ('driver','operator','responder')),
  demo boolean NOT NULL DEFAULT false, available boolean NOT NULL DEFAULT false,
  area text, skills text[] NOT NULL DEFAULT '{}', lat double precision, lng double precision,
  CHECK (demo OR (role='driver' AND hash IS NOT NULL)),
  CHECK (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)
);
CREATE TABLE drivedoc.sessions (
  sid varchar PRIMARY KEY, sess json NOT NULL, expire timestamptz NOT NULL
);
CREATE INDEX session_expiry ON drivedoc.sessions(expire);
CREATE TABLE drivedoc.vehicles (
  _id text PRIMARY KEY, driver text REFERENCES drivedoc.users NOT NULL,
  name text NOT NULL, fuel text NOT NULL CHECK(fuel IN ('Petrol','Diesel','Electric'))
);
CREATE INDEX vehicle_owner ON drivedoc.vehicles(driver);
-- Keep the bounded incident aggregate in one row, including its ordered timeline.
CREATE TABLE drivedoc.incidents (
  id uuid PRIMARY KEY, driver text NOT NULL REFERENCES drivedoc.users,
  request_key uuid NOT NULL, payload text NOT NULL,
  state jsonb NOT NULL, share text UNIQUE, share_until bigint,
  version integer GENERATED ALWAYS AS ((state->>'version')::integer) STORED NOT NULL,
  status text GENERATED ALWAYS AS (state->>'status') STORED NOT NULL,
  updated bigint GENERATED ALWAYS AS ((state->>'updated')::bigint) STORED NOT NULL,
  UNIQUE(driver,request_key),
  CHECK (version >= 0 AND state->>'driver'=driver AND (state->>'_id')::uuid=id),
  CHECK (status IN ('received','review','offered','accepted','travel','arrived','resolved','cancelled','unavailable')),
  CHECK (jsonb_typeof(state->'history')='array' AND jsonb_array_length(state->'history') BETWEEN 1 AND 100),
  CHECK (share IS NULL OR length(share)=64)
);
CREATE INDEX incident_order ON drivedoc.incidents(updated DESC);
CREATE INDEX incident_driver ON drivedoc.incidents(driver,updated DESC);
CREATE TABLE drivedoc.messages (
  case_id uuid REFERENCES drivedoc.incidents NOT NULL,
  mid uuid NOT NULL, seq integer NOT NULL CHECK(seq>0), sender text NOT NULL REFERENCES drivedoc.users,
  text text NOT NULL, at bigint NOT NULL, attachment uuid, filename text,
  PRIMARY KEY(case_id,seq), UNIQUE(case_id,mid)
);
CREATE TABLE drivedoc.files (
  _id uuid PRIMARY KEY, driver text NOT NULL REFERENCES drivedoc.users,
  case_id uuid REFERENCES drivedoc.incidents, filename text NOT NULL, expiry date,
  done boolean NOT NULL DEFAULT false, quarantine boolean NOT NULL DEFAULT true,
  object_key uuid UNIQUE NOT NULL, mime text NOT NULL CHECK(mime IN ('application/pdf','image/jpeg','image/png')),
  CHECK ((case_id IS NULL) <> (expiry IS NULL))
);
CREATE INDEX file_owner ON drivedoc.files(driver);
-- Persist cleanup intent before writing bytes or removing metadata.
CREATE TABLE drivedoc.cleanup (
  object_key uuid PRIMARY KEY, due timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON ALL TABLES IN SCHEMA drivedoc FROM PUBLIC;
INSERT INTO drivedoc.schema_version(version) VALUES (1);
COMMIT;
