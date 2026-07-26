import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migrationUrl = new URL("../supabase/migrations/202607180002_victim_only_alertstream.sql", import.meta.url);
const profileMigrationUrl = new URL("../supabase/migrations/202607180003_profile_settings.sql", import.meta.url);
const latencyMigrationUrl = new URL("../supabase/migrations/202607190001_sms_latency_optimization.sql", import.meta.url);

test("victim-only migration removes admin RPCs and protects receiver numbers", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.match(sql, /create table if not exists public\.emergency_receivers/);
  assert.match(sql, /revoke all on public\.emergency_receivers from anon, authenticated/);
  assert.match(sql, /drop function if exists public\.get_nearby_incidents/);
  assert.match(sql, /drop column if exists role/);
  assert.doesNotMatch(sql, /using\s*\(true\)/i);
  assert.doesNotMatch(sql, /with check\s*\(true\)/i);
});

test("migration preserves longitude-first PostGIS point construction", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.match(sql, /st_makepoint\(p_longitude, p_latitude\)/i);
  assert.match(sql, /unique \(incident_id, receiver_id\)/i);
  assert.match(sql, /client_request_id/);
});

test("profile settings migration validates and returns the saved profile", async () => {
  const sql = await readFile(profileMigrationUrl, "utf8");
  assert.match(sql, /create or replace function public\.update_my_profile/);
  assert.match(sql, /return to_jsonb\(saved_profile\)/);
  assert.match(sql, /grant execute on function public\.update_my_profile/);
});

test("SMS latency migration preserves truthful delivery states and safe late area updates", async () => {
  const sql = await readFile(latencyMigrationUrl, "utf8");
  assert.match(sql, /provider_request_started_at/);
  assert.match(sql, /webhook_received_at/);
  assert.match(sql, /failure_category/);
  assert.match(sql, /'undelivered'/);
  assert.match(sql, /create or replace function public\.update_incident_area_name/);
  assert.match(sql, /reporter_id = auth\.uid\(\)/);
  assert.doesNotMatch(sql, /send-emergency-sms/i);
});
