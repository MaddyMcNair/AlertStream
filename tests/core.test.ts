import assert from "node:assert/strict";
import test from "node:test";
import { DANGER_SUBTYPES, MEDICAL_SUBTYPES, SUPPLIES_SUBTYPES } from "../src/types/incidents";
import { translate } from "../src/i18n";
import { humanRequestId } from "../src/utils/formatters";
import { incidentSchema, latitudeSchema, longitudeSchema, normalizeCallbackPhone, profileSchema, queueSchema } from "../src/utils/validation";
import { coordinatesToTile } from "../src/utils/mapTiles";
import { buildDirectEmergencyMessage, estimateSmsSegments } from "../src/utils/emergencySms";

test("profile validation accepts PostgreSQL timezone offsets", () => {
  const parsed = profileSchema.safeParse({
    id: "00000000-0000-4000-8000-000000000001",
    display_name: "Demo Victim",
    phone_number: null,
    preferred_language: "en",
    voice_assistance_enabled: false,
    created_at: "2026-07-18T14:22:33.784828+00:00",
    updated_at: "2026-07-18T14:23:34.517344+00:00"
  });
  assert.equal(parsed.success, true);
});

test("category subtype enums match the requested stable values", () => {
  assert.equal(MEDICAL_SUBTYPES.length, 6);
  assert.equal(SUPPLIES_SUBTYPES.length, 12);
  assert.equal(DANGER_SUBTYPES.length, 11);
  assert.ok(SUPPLIES_SUBTYPES.includes("drinking_water"));
  assert.ok(SUPPLIES_SUBTYPES.includes("baby_food"));
  assert.ok(DANGER_SUBTYPES.includes("collapse_risk"));
  assert.ok(DANGER_SUBTYPES.includes("trapped_person"));
});

test("coordinate validation rejects swapped or out-of-range values", () => {
  assert.equal(latitudeSchema.safeParse(10.0159).success, true);
  assert.equal(longitudeSchema.safeParse(76.3419).success, true);
  assert.equal(latitudeSchema.safeParse(100).success, false);
  assert.equal(longitudeSchema.safeParse(181).success, false);
});

test("callback phone normalization accepts common Indian formats", () => {
  assert.equal(normalizeCallbackPhone("98765 43210"), "+919876543210");
  assert.equal(normalizeCallbackPhone("91-98765-43210"), "+919876543210");
  assert.equal(normalizeCallbackPhone("+44 (0) 7700 900123"), "+4407700900123");
});

test("mini map tile coordinates are finite and stable", () => {
  const tile = coordinatesToTile(10.0159, 76.3419);
  assert.equal(Number.isFinite(tile.x), true);
  assert.equal(Number.isFinite(tile.y), true);
  assert.equal(Math.floor(tile.x), 23332);
  assert.equal(Math.floor(tile.y), 15467);
});

test("Malayalam changes visible labels without changing internal enums", () => {
  assert.equal(translate("en", "medical"), "Medical Emergency");
  assert.equal(translate("ml", "medical"), "മെഡിക്കൽ അടിയന്തരാവസ്ഥ");
  assert.equal(MEDICAL_SUBTYPES[0], "serious_injury");
});

test("human request IDs are stable and concise", () => {
  assert.equal(humanRequestId("8f29c100-0000-4000-8000-000000000000"), "AS-8F29C1");
});

test("corrupt queue data is rejected at runtime", () => {
  assert.equal(queueSchema.safeParse([{ category: "medical" }]).success, false);
  assert.equal(queueSchema.safeParse("not-an-array").success, false);
});

test("incident validation enforces complete authoritative data", () => {
  const parsed = incidentSchema.safeParse({ id: "not-a-uuid" });
  assert.equal(parsed.success, false);
});

test("direct emergency SMS contains only concise dispatch essentials", () => {
  const message = buildDirectEmergencyMessage({
    clientRequestId: "8f29c100-0000-4000-8000-000000000000",
    category: "supplies",
    subtypes: ["temporary_shelter", "drinking_water"],
    latitude: -89.9999,
    longitude: -179.9999,
    areaName: "A deliberately long emergency area name",
    locationCapturedAt: "2026-07-19T00:00:00.000Z"
  }, {
    id: "00000000-0000-4000-8000-000000000001",
    display_name: "A deliberately long victim name",
    phone_number: "+919876543210",
    preferred_language: "en",
    voice_assistance_enabled: false,
    created_at: "2026-07-19T00:00:00.000+00:00",
    updated_at: "2026-07-19T00:00:00.000+00:00"
  });
  assert.match(message, /^ALERTSTREAM SOS/m);
  assert.match(message, /SUPPLIES:/);
  assert.match(message, /MAP: https:\/\/maps\.google\.com\/\?q=-89\.9999,-179\.9999/);
  assert.match(message, /\+919876543210/);
  assert.match(message, /https:\/\/maps\.google\.com\/\?q=/);
  assert.match(message, /AS-8F29C1/);
  assert.doesNotMatch(message, /victim|priority|accuracy|time:/i);
  assert.equal(estimateSmsSegments(message).segmentCount, 1);
});

test("SMS segment estimator distinguishes GSM-7 and Unicode", () => {
  assert.deepEqual(estimateSmsSegments("A".repeat(160)), { encoding: "GSM-7", units: 160, segmentCount: 1 });
  assert.equal(estimateSmsSegments("A".repeat(161)).segmentCount, 2);
  const unicode = estimateSmsSegments("അടിയന്തര സഹായം".repeat(10));
  assert.equal(unicode.encoding, "Unicode");
  assert.ok(unicode.segmentCount >= 2);
});

test("Malayalam emergency SMS preserves combining vowel marks", () => {
  const message = buildDirectEmergencyMessage({
    clientRequestId: "8f29c100-0000-4000-8000-000000000000",
    category: "medical",
    subtypes: ["serious_injury"],
    latitude: 10.0159,
    longitude: 76.3419,
    areaName: "കാക്കനാട്",
    locationCapturedAt: "2026-07-19T00:00:00.000Z"
  }, {
    id: "00000000-0000-4000-8000-000000000001",
    display_name: "മാധവ്",
    phone_number: "+919876543210",
    preferred_language: "ml",
    voice_assistance_enabled: false,
    created_at: "2026-07-19T00:00:00.000+00:00",
    updated_at: "2026-07-19T00:00:00.000+00:00"
  }, "ml");
  assert.match(message, /ഗുരുതര പരിക്ക്/);
  assert.match(message, /കാക്കനാട്/);
});
