// One-time "Connect Whoop" flow. Only works while the CONNECT_SECRET secret is set:
// remove it (`supabase secrets unset CONNECT_SECRET`) once WHOOP is connected.
// 1) Open:  https://<project>.supabase.co/functions/v1/whoop-oauth?key=<CONNECT_SECRET>
// 2) Approve in Whoop; it redirects back here with ?code=... and tokens get saved.
import {
  adminClient, env, exchangeCode, logRun, saveTokens, secretMatches,
  WHOOP_AUTH_URL, WHOOP_SCOPES,
} from "../_shared/whoop.ts";

const text = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

function getCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.get("cookie") ?? "";
  return raw.split(";").map((c) => c.trim().split("="))
    .find(([k]) => k === name)?.[1];
}

Deno.serve(async (req) => {
  if (!Deno.env.get("CONNECT_SECRET")) {
    return text("Connecting WHOOP is turned off. Set CONNECT_SECRET to connect again.", 403);
  }

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const whoopError = url.searchParams.get("error");

  // WHOOP sent you back without a code (you declined, or WHOOP had a problem)
  if (whoopError) {
    const desc = url.searchParams.get("error_description") ?? "";
    return text(`WHOOP did not connect: ${whoopError}. ${desc}\nStart again from the connect link.`, 400);
  }

  // Step 1: send you to Whoop's consent screen
  if (!code) {
    if (!secretMatches(url.searchParams.get("key"), "CONNECT_SECRET")) {
      return text("Forbidden", 403);
    }
    const newState = crypto.randomUUID().replaceAll("-", "");
    const auth = new URL(WHOOP_AUTH_URL);
    auth.search = new URLSearchParams({
      response_type: "code",
      client_id: env("WHOOP_CLIENT_ID"),
      redirect_uri: env("WHOOP_REDIRECT_URI"),
      scope: WHOOP_SCOPES,
      state: newState,
    }).toString();
    return new Response(null, {
      status: 302,
      headers: {
        Location: auth.toString(),
        "Set-Cookie": `whoop_state=${newState}; Max-Age=600; Path=/; HttpOnly; Secure; SameSite=Lax`,
        "Referrer-Policy": "no-referrer",
      },
    });
  }

  // Step 2: Whoop sent you back — verify state, swap code for tokens
  if (!state || state !== getCookie(req, "whoop_state")) {
    return text("State mismatch — start again from the connect link.", 400);
  }
  try {
    const db = adminClient();
    await saveTokens(db, await exchangeCode(code));
    await logRun(db, "whoop-oauth", true, {});
    return new Response("✅ Whoop connected. Now turn off connecting: supabase secrets unset CONNECT_SECRET", {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Set-Cookie": "whoop_state=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax",
      },
    });
  } catch (e) {
    return text(`Error: ${(e as Error).message}`, 500);
  }
});
