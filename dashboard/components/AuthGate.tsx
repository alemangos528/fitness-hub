"use client";
// Shows the login form until you're signed in. In demo mode, skips login entirely.
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { DEMO, supabase } from "@/lib/supabase";

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(DEMO ? null : undefined);
  const [configError, setConfigError] = useState<string | null>(null);

  useEffect(() => {
    if (DEMO) return;
    try {
      const sb = supabase();
      sb.auth.getSession().then(({ data }) => setSession(data.session));
      const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
      return () => sub.subscription.unsubscribe();
    } catch (e) {
      setConfigError((e as Error).message);
    }
  }, []);

  if (DEMO) {
    return (
      <>
        <div className="demo-banner" role="note">Sample data: not your real numbers</div>
        {children}
      </>
    );
  }
  if (configError) return <main className="center-page"><p className="error">{configError}</p></main>;
  if (session === undefined) return <main className="center-page"><p className="muted">Loading…</p></main>;
  if (!session) return <LoginForm />;
  return <>{children}</>;
}

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.signInWithPassword({ email, password });
    if (error) setError(error.message);
    setBusy(false);
  }

  return (
    <main className="center-page">
      <form className="card login" onSubmit={submit}>
        <h1>Fitness Hub</h1>
        <label>
          Email
          <input type="email" autoComplete="username" required value={email}
            onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input type="password" autoComplete="current-password" required value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}

export async function signOut() {
  if (!DEMO) await supabase().auth.signOut();
}
