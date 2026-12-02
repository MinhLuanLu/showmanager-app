# Database migrations

Every table of the ShowManager database is defined here as plain SQL, one numbered file per change.

```
migrations/
  sqlite/     used by the app today (applied automatically on start)
  postgres/   the same schema for PostgreSQL, ready for a future server database
```

| Migration | What it does |
|---|---|
| `001_initial_schema` | Creates all tables |
| `002_default_data` | Default data from the old Access database: 16 groups, 347 breeds, 830 colours, variants, 97 clubs, and default show settings and texts. Existing rows are never overwritten; settings are only filled in while the show name is empty. **Judges, exhibitors and animals are not included** (personal data). Add them in the app or with `npm run import`. |

## How it works (SQLite)

When the server starts, `server/db.js` runs every `migrations/sqlite/NNN_name.sql` file that is not yet listed in
the `schema_migrations` table, in number order, each in its own transaction. Nothing else is needed: copy a new
version of the app over the old one, start it, and the database is upgraded.

Check what has been applied:

```sql
SELECT * FROM schema_migrations;
```

## Changing the database

1. Never edit a migration that has already been released: people's databases have already run it.
2. Add the next number, in **both** folders:
   ```
   migrations/sqlite/002_add_exhibitor_mobile.sql
   migrations/postgres/002_add_exhibitor_mobile.sql
   ```
   ```sql
   -- sqlite
   ALTER TABLE exhibitors ADD COLUMN mobile TEXT DEFAULT '';
   ```
   ```sql
   -- postgres
   BEGIN;
   ALTER TABLE exhibitors ADD COLUMN IF NOT EXISTS mobile TEXT DEFAULT '';
   INSERT INTO schema_migrations (version) VALUES ('002_add_exhibitor_mobile') ON CONFLICT DO NOTHING;
   COMMIT;
   ```
3. Run `npm test`. It applies all SQLite migrations to a fresh database and checks that the SQLite and PostgreSQL
   files define the same tables and columns.

## Tables

| Table | Contents | Old Access table |
|---|---|---|
| `settings` | one row: show name, dates, prices, texts | INFO, Tekst |
| `groups` | breed groups (large fowl, bantams, pigeons…) | GRUPPE |
| `breeds` | breeds, their group and allowed colour range | RASE |
| `colors` | colours | FARGE |
| `variants` | variants / markings | KJENNETEGN |
| `clubs` | clubs (code + name) | FORENING |
| `judges` | judges | DOMMER |
| `exhibitors` | exhibitors, fees, payment, vaccination | UTSTILLER |
| `animals` | registered animals, catalogue number, results | DYR |
| `judge_assignments` | judge ↔ breed ↔ catalogue range | DØMMER |
| `schema_migrations` | which migrations have run | – |

## Moving to a server database (PostgreSQL) later

1. Create the database and the tables:
   ```bash
   createdb showmanager
   for f in migrations/postgres/*.sql; do psql showmanager -f "$f"; done
   ```
2. Copy the data from `data/showmanager.db`, for example with [pgloader](https://pgloader.io):
   ```bash
   pgloader --with "data only" --with "truncate" data/showmanager.db postgresql:///showmanager
   ```
   SQLite stores yes/no flags as `0/1` and money as `REAL`. The PostgreSQL schema uses `BOOLEAN` and
   `NUMERIC(10,2)`, and pgloader converts these. After copying, reset the id counters:
   ```sql
   SELECT setval(pg_get_serial_sequence('animals','id'), COALESCE(MAX(id),1)) FROM animals;
   SELECT setval(pg_get_serial_sequence('judge_assignments','id'), COALESCE(MAX(id),1)) FROM judge_assignments;
   ```
3. The app code still talks to SQLite (`server/db.js`). Switching it to PostgreSQL means replacing the helpers there
   (`all`, `get`, `run`, `tx`) with a PostgreSQL client such as `pg`, and a few SQLite-only details in queries:
   `IFNULL` → `COALESCE`, `COLLATE NOCASE` → `ILIKE` / `lower()`, `abs(random())` → `random()`,
   `VACUUM INTO` (backup) → `pg_dump`.
4. A server database reachable over a network needs a login in the app first, because the data contains names,
   addresses and emails.
