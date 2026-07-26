import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const source = await readFile(new URL("../.env", import.meta.url), "utf8");
const env = {};
for (const line of source.split(/\r?\n/)) {
  const separator = line.indexOf("=");
  if (separator <= 0 || line.trimStart().startsWith("#")) continue;
  const key = line.slice(0, separator).trim();
  const value = line.slice(separator + 1).trim().replace(/^['"]|['"]$/g, "");
  env[key] = value;
}

const client = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY);
const auth = await client.auth.signInWithPassword({ email: env.DEMO_VICTIM_EMAIL, password: env.DEMO_VICTIM_PASSWORD });
if (auth.error || !auth.data.user) throw auth.error ?? new Error("Demo victim login failed");

const before = await client.from("profiles").select("*").eq("id", auth.data.user.id).single();
if (before.error) throw before.error;
const profile = before.data;

const saved = await client.rpc("update_my_profile", {
  p_display_name: profile.display_name,
  p_phone_number: profile.phone_number,
  p_preferred_language: profile.preferred_language,
  p_voice_assistance_enabled: profile.voice_assistance_enabled
});
if (saved.error) throw saved.error;

const after = await client.from("profiles").select("*").eq("id", auth.data.user.id).single();
if (after.error) throw after.error;
const fields = ["display_name", "phone_number", "preferred_language", "voice_assistance_enabled"];
if (!fields.every(field => after.data[field] === profile[field])) throw new Error("Saved profile does not match the submitted values");

console.log("PROFILE_SAVE_RPC_VERIFIED");
