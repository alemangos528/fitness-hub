import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";

export const WHOOP_AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
export const WHOOP_TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
export const WHOOP_API = "https://api.prod.whoop.com/developer";
export const WHOOP_SCOPES =
  "offline read:recovery read:cycles read:sleep read:workout read:profile read:body_measurement";

export function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}

export function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
}

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
};

export async function saveTokens(db: SupabaseClient, t: TokenResponse) {
  const { error } = await db.from("oauth_tokens").upsert({
    provider: "whoop",
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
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

/** Returns a valid access token, refreshing (and saving the rotated refresh token) if needed. */
export async function getAccessToken(db: SupabaseClient): Promise<string> {
  const { data, error } = await db
    .from("oauth_tokens").select("*").eq("provider", "whoop").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Whoop is not connected yet — open the whoop-oauth link first.");

  const msLeft = new Date(data.expires_at).getTime() - Date.now();
  if (msLeft > 5 * 60 * 1000) return data.access_token;

  const t = await tokenRequest({
    grant_type: "refresh_token",
    refresh_token: data.refresh_token,
    scope: "offline",
  });
  await saveTokens(db, t);
  return t.access_token;
}

/** GETs every page of a WHOOP collection endpoint since `start`. */
export async function fetchAll(
  path: string,
  token: string,
  start: string,
): Promise<any[]> {
  const out: any[] = [];
  let next: string | undefined;
  let retries = 0;
  do {
    const url = new URL(WHOOP_API + path);
    url.searchParams.set("limit", "25");
    url.searchParams.set("start", start);
    if (next) url.searchParams.set("nextToken", next);

    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 429 && retries < 5) {
      retries++;
      await new Promise((r) => setTimeout(r, 2000 * retries));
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

export function checkSecret(req: Request): boolean {
  return req.headers.get("x-hub-secret") === env("HUB_SECRET");
}
