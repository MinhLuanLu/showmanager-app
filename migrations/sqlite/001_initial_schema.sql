-- 001: initial ShowManager schema (SQLite)
-- Applied automatically by server/db.js when the app starts.
-- Keep migrations/postgres/001_initial_schema.sql in step with this file.

-- Show settings: always exactly one row (id = 1)
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  show_name TEXT DEFAULT '',
  show_dates TEXT DEFAULT '',
  entry_fee REAL DEFAULT 0,        -- per exhibitor (Access: INFO.UtsGebyr)
  price_senior REAL DEFAULT 0,     -- per animal, senior (PrisSen)
  price_junior REAL DEFAULT 0,     -- per animal, junior (PrisJr)
  price_catalog REAL DEFAULT 0,    -- per catalogue (Priskatalog)
  postage REAL DEFAULT 0,          -- if the catalogue is posted (Porto)
  price_collection REAL DEFAULT 0, -- per collection (PrisKolleksjon)
  young_year TEXT DEFAULT '',      -- year of young animals (ÅrsDyr)
  catalog_start INTEGER DEFAULT 1,
  cash_card_text TEXT DEFAULT '',
  payment_info TEXT DEFAULT '',
  vaccination_text TEXT DEFAULT '',
  email_subject TEXT DEFAULT '',   -- cash card email
  email_text TEXT DEFAULT '',
  email_subject2 TEXT DEFAULT '',  -- registration confirmation email
  email_text2 TEXT DEFAULT '',
  email_subject3 TEXT DEFAULT '',  -- judge catalogue email
  email_text3 TEXT DEFAULT '',
  currency TEXT DEFAULT 'kr'
);
INSERT OR IGNORE INTO settings (id) VALUES (1);

-- Reference data
CREATE TABLE IF NOT EXISTS groups (       -- Access: GRUPPE
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  name2 TEXT DEFAULT '',
  active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS breeds (       -- Access: RASE
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  name2 TEXT DEFAULT '',
  group_id INTEGER,                       -- groups.id (not enforced: old data has gaps)
  judging_note TEXT DEFAULT '',
  color_from INTEGER,                     -- allowed colour numbers for this breed
  color_to INTEGER
);
CREATE TABLE IF NOT EXISTS colors (       -- Access: FARGE
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  name2 TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS variants (     -- Access: KJENNETEGN
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  name2 TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS clubs (        -- Access: FORENING
  code TEXT PRIMARY KEY,
  name TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS judges (       -- Access: DOMMER
  id INTEGER PRIMARY KEY,
  last_name TEXT DEFAULT '',
  first_name TEXT DEFAULT '',
  address TEXT DEFAULT '',
  postcode TEXT DEFAULT '',
  city TEXT DEFAULT '',
  country TEXT DEFAULT '',
  club TEXT DEFAULT '',
  email TEXT DEFAULT '',
  phone TEXT DEFAULT ''
);

-- Show data
CREATE TABLE IF NOT EXISTS exhibitors (   -- Access: UTSTILLER
  id INTEGER PRIMARY KEY,                 -- exhibitor / member number
  last_name TEXT DEFAULT '',
  first_name TEXT DEFAULT '',
  address TEXT DEFAULT '',
  postcode TEXT DEFAULT '',
  city TEXT DEFAULT '',
  country TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  club TEXT DEFAULT '',                   -- clubs.code
  class TEXT DEFAULT 'SR',                -- SR (senior) / JR (junior)
  catalogs INTEGER DEFAULT 0,
  send_catalog INTEGER DEFAULT 0,
  boxes INTEGER DEFAULT 1,
  transport TEXT DEFAULT '',
  transport_out INTEGER DEFAULT 0,
  transport_back INTEGER DEFAULT 0,
  extra_fee REAL DEFAULT 0,               -- manual adjustment (+/-)
  paid REAL DEFAULT 0,
  vaccination_received INTEGER DEFAULT 0,
  cash_card_sent INTEGER DEFAULT 0,
  notes TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS animals (      -- Access: DYR
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  catalog_no INTEGER,
  sub_no TEXT DEFAULT '',
  exhibitor_id INTEGER NOT NULL REFERENCES exhibitors(id) ON DELETE CASCADE,
  ring_no TEXT DEFAULT '',
  breed_id INTEGER NOT NULL,              -- breeds.id
  color_id INTEGER,                       -- colors.id
  variant_id INTEGER,                     -- variants.id (0 = none)
  sex TEXT NOT NULL DEFAULT '1,0' CHECK (sex IN ('1,0','0,1')),  -- 1,0 male / 0,1 female
  young INTEGER DEFAULT 0,
  own_breed INTEGER DEFAULT 0,
  collection TEXT DEFAULT '',
  aviary TEXT DEFAULT '',
  price REAL,                             -- sales price, NULL = not for sale
  note TEXT DEFAULT '',
  points TEXT DEFAULT '',                 -- text: can be '95', '0', 'IM' ...
  certificate INTEGER DEFAULT 0,
  group_winner TEXT DEFAULT '',
  winner TEXT DEFAULT '',
  prize1 TEXT DEFAULT '',
  prize2 TEXT DEFAULT '',
  collection_points TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_animals_exhibitor ON animals(exhibitor_id);
CREATE INDEX IF NOT EXISTS idx_animals_catalog ON animals(catalog_no);
CREATE INDEX IF NOT EXISTS idx_animals_breed ON animals(breed_id);

CREATE TABLE IF NOT EXISTS judge_assignments (  -- Access: DØMMER
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  judge_id INTEGER NOT NULL REFERENCES judges(id) ON DELETE CASCADE,
  breed_id INTEGER NOT NULL,
  from_no INTEGER,                        -- catalogue range, NULL = open-ended
  to_no INTEGER
);
