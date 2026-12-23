// Read-only deployment preflight. Never prints keys or changes the database.
import nextEnv from "@next/env";
const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd(), true);

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
const bad = /your[-_ ]?(?:actual[-_ ]?)?(?:project|anon|supabase|publishable)|paste[-_ ]?your/i;
const fail = (message) => { console.error(message); process.exitCode = 1; };
let parsed;
try { parsed = new URL(url); } catch { /* config validation below */ }
let anon = false;
if (key?.startsWith("sb_publishable_")) anon = true;
else {
  try { anon = JSON.parse(Buffer.from(key.split(".")[1], "base64url")).role === "anon"; } catch { /* not a public JWT */ }
}
if (!parsed || parsed.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(parsed.hostname) || !anon || bad.test(url + key)) {
  fail("Missing or invalid public Supabase configuration. Copy your project's URL and publishable (or legacy anon) key into .env.local. Never use a secret or service-role key.");
} else {
  try {
    const headers = { apikey: key, "Content-Type": "application/json", ...(key.startsWith("eyJ") ? { Authorization: "Bearer " + key } : {}) };
    const categories = await fetch(url + "/rest/v1/asset_categories?select=slug&limit=1", { headers, signal: AbortSignal.timeout(15000) });
    if (!categories.ok && (await categories.clone().json().catch(() => ({}))).code === "42501") {
      fail("Supabase key accepted, but catalogue permissions are missing. Use the targeted supabase/repair_existing_permissions.sql transaction in the project SQL Editor; never reset the database.");
    } else if (categories.status === 401 || categories.status === 403) {
      fail("Supabase rejected this URL/key pair (" + categories.status + "). Copy the CURRENT publishable key from that exact project.");
    } else if (!categories.ok) {
      fail("Catalogue table check failed (HTTP " + categories.status + "). Verify Phase 2 is installed; do not reset the database.");
    } else {
      const search = await fetch(url + "/rest/v1/rpc/search_assets", {
        method: "POST", headers, signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ p_q: null, p_media: null, p_category: null, p_orientation: null, p_min_width: null, p_max_duration: null, p_contributor: null, p_sort: "newest", p_limit: 1, p_offset: 0 })
      });
      if (!search.ok) {
        const error = await search.json().catch(() => ({}));
        fail("Search RPC check failed (HTTP " + search.status + ", code " + (error.code ?? "unknown") + "). Verify the Phase 2 search_assets function and its privileges; do not reset the database.");
      } else {
        console.log("PASS: public Supabase credentials, catalogue table and search RPC.");
      }
    }
  } catch {
    fail("Could not connect to Supabase. Check internet access and the project URL.");
  }
}
