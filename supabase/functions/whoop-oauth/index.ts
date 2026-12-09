// One-time "Connect Whoop" flow.
// 1) Open:  https://<project>.supabase.co/functions/v1/whoop-oauth?key=<HUB_SECRET>
// 2) Approve in Whoop; it redirects back here with ?code=... and tokens get saved.
import {
  adminClient, env, exchangeCode, saveTokens, WHOOP_AUTH_URL, WHOOP_SCOPES,
} from "../_shared/whoop.ts";

function getCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.get("cookie") ?? "";
  return raw.split(";").map((c) => c.trim().split("="))
    .find(([k]) => k === name)?.[1];
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");

  // Step 1: send you to Whoop's consent screen
  if (!code) {
    if (url.searchParams.get("key") !== env("HUB_SECRET")) {
      return new Response("Forbidden", { status: 403 });
    }
    const state = crypto.randomUUID().replaceAll("-", "");
    const auth = new URL(WHOOP_AUTH_URL);
    auth.search = new URLSearchParams({
      response_type: "code",
      client_id: env("WHOOP_CLIENT_ID"),
      redirect_uri: env("WHOOP_REDIRECT_URI"),
      scope: WHOOP_SCOPES,
      state,
    }).toString();
    return new Response(null, {
      status: 302,
      headers: {
        Location: auth.toString(),
        "Set-Cookie": `whoop_state=${state}; Max-Age=600; Path=/; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }

  // Step 2: Whoop sent you back — verify state, swap code for tokens
  const state = url.searchParams.get("state");
  if (!state || state !== getCookie(req, "whoop_state")) {
    return new Response("State mismatch — start again from the connect link.", { status: 400 });
  }
  try {
    const tokens = await exchangeCode(code);
    await saveTokens(adminClient(), tokens);
    return new Response("✅ Whoop connected. You can close this tab.", {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  } catch (e) {
    return new Response(`Error: ${(e as Error).message}`, { status: 500 });
  }
});
