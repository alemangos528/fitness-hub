import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";

export const WHOOP_AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
export const WHOOP_TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
export const WHOOP_API = "https://api.prod.whoop.com/developer";
export const WHOOP_SCOPES =
  "offline read:recovery read:cycles read:sleep read:workout read:profile read:body_measurement";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}

export function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
}

// ---------- secrets ----------

/** Constant-time string comparison. */
function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/**
 * True if `provided` matches the secret stored in env var `secretName`.
 * Each function has its own secret (SYNC_SECRET, INGEST_SECRET, CONNECT_SECRET),
 * so one leaking doesn't unlock the others. An unset secret always fails.
 */
export function secretMatches(provided: string | null, secretName: string): boolean {
  const expected = Deno.env.get(secretName);
  if (!expected || !provided) return false;
  return safeEqual(provided, expected);
}

/** Checks the x-hub-secret header against env var `secretName`. */
export function checkSecret(req: Request, secretName: string): boolean {
  return secretMatches(req.headers.get("x-hub-secret"), secretName);
}

// ---------- run log (shows on the dashboard as "last synced") ----------

export async function logRun(
  db: SupabaseClient,
  fn: string,
  ok: boolean,
  details: Record<string, unknown>,
) {
  // Logging must never break the actual work.
  try {
    await db.from("sync_runs").insert({ function: fn, ok, details });
  } catch (_) { /* ignore */ }
}

// ---------- OAuth tokens ----------

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
};

export async function saveTokens(db: SupabaseClient, t: TokenResponse, previousRefresh?: string) {
  const refresh = t.refresh_token ?? previousRefresh;
  if (!refresh) throw new Error("WHOOP returned no refresh token — reconnect WHOOP.");
  const { error } = await db.from("oauth_tokens").upsert({
    provider: "whoop",
    access_token: t.access_token,
    refresh_token: refresh,
    expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
    refresh_lock_until: null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(WHOOP_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("WHOOP_CLIENT_ID"),
      client_secret: env("WHOOP_CLIENT_SECRET"),
      ...params,
    }),
  });
  if (!res.ok) throw new Error(`Whoop token error ${res.status}: ${await res.text()}`);
  return await res.json();
}

export function exchangeCode(code: string) {
  return tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: env("WHOOP_REDIRECT_URI"),
  });
}

/**
 * Returns a valid access token, refreshing it if needed.
 *
 * WHOOP rotates the refresh token on every refresh, so two syncs refreshing at the
 * same moment would leave one holding a dead token (and WHOOP disconnected).
 * To avoid that, a run must first claim `refresh_lock_until` in one atomic UPDATE;
 * any other run waits and re-reads the token the winner saved.
 */
export async function getAccessToken(db: SupabaseClient): Promise<string> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const { data, error } = await db
      .from("oauth_tokens").select("*").eq("provider", "whoop").maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Whoop is not connected yet — open the whoop-oauth link first.");

    const msLeft = new Date(data.expires_at).getTime() - Date.now();
    if (msLeft > 5 * 60 * 1000) return data.access_token;

    const nowIso = new Date().toISOString();
    const { data: claimed, error: claimErr } = await db
      .from("oauth_tokens")
      .update({ refresh_lock_until: new Date(Date.now() + 30_000).toISOString() })
      .eq("provider", "whoop")
      .or(`refresh_lock_until.is.null,refresh_lock_until.lt."${nowIso}"`)
      .select("refresh_token");
    if (claimErr) throw claimErr;

    if (claimed && claimed.length) {
      const oldRefresh = claimed[0].refresh_token as string;
      try {
        const t = await tokenRequest({
          grant_type: "refresh_token",
          refresh_token: oldRefresh,
          scope: "offline",
        });
        await saveTokens(db, t, oldRefresh);
        return t.access_token;
      } catch (e) {
        await db.from("oauth_tokens").update({ refresh_lock_until: null }).eq("provider", "whoop");
        throw e;
      }
    }
    // Someone else is refreshing right now: wait, then read their new token.
    await sleep(2500);
  }
  throw new Error("Timed out waiting for another WHOOP token refresh.");
}

// ---------- paging + rate limits ----------

// WHOOP allows roughly 100 requests/minute. Space requests ~650 ms apart (≈92/min)
// and fetch collections one after another, never in parallel.
const MIN_GAP_MS = 650;
let lastRequestAt = 0;

async function paced(url: URL, token: string): Promise<Response> {
  const wait = lastRequestAt + MIN_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  return fetch(url, { headers: { Authorization: `Bearer ${token}` } });
}

/** GETs every page of a WHOOP collection endpoint between `start` and optional `end`. */
export async function fetchAll(
  path: string,
  token: string,
  start: string,
  end?: string,
): Promise<any[]> {
  const out: any[] = [];
  let next: string | undefined;
  let retries = 0;
  do {
    const url = new URL(WHOOP_API + path);
    url.searchParams.set("limit", "25");
    url.searchParams.set("start", start);
    if (end) url.searchParams.set("end", end);
    if (next) url.searchParams.set("nextToken", next);

    const res = await paced(url, token);
    if (res.status === 429 && retries < 4) {
      retries++;
      const retryAfter = Number(res.headers.get("retry-after"));
      const seconds = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter, 30)
        : 10 * retries;
      await res.body?.cancel();
      await sleep(seconds * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`Whoop ${path} ${res.status}: ${await res.text()}`);
    const body = await res.json();
    out.push(...(body.records ?? []));
    next = body.next_token ?? undefined;
    retries = 0;
  } while (next);
  return out;
}
