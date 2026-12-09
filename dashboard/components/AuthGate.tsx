"use client";
// Shows the sign-in screen until you're signed in. In demo mode, skips sign-in entirely.
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { DEMO, supabase } from "@/lib/supabase";
import { Button, Skeleton } from "./ui";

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

  if (DEMO) return <>{children}</>;
  if (configError) {
    return (
      <main className="signin">
        <div className="state-box error" role="alert">
          <span className="state-icon" aria-hidden="true">!</span>
          <h3>The app isn&apos;t connected to Supabase</h3>
          <p className="muted small">{configError}</p>
        </div>
      </main>
    );
  }
  if (session === undefined) {
    return (
      <main className="signin" aria-busy="true">
        <div className="card signin-card"><Skeleton h={32} w="60%" /><Skeleton h={48} /><Skeleton h={48} /><Skeleton h={52} /></div>
      </main>
    );
  }
  if (!session) return <SignIn />;
  return <>{children}</>;
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error } = await supabase().auth.signInWithPassword({ email, password });
      if (error) setError(error.message === "Invalid login credentials" ? "Wrong email or password." : error.message);
    } catch {
      setError("Can't reach the server. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <main className="signin">
      <form className="card signin-card form" onSubmit={submit} noValidate={false}>
        <svg width="44" height="44" viewBox="0 0 512 512" aria-hidden="true">
          <rect width="512" height="512" rx="112" fill="var(--text)" />
          <path d="M96 300 L176 300 L214 196 L268 372 L314 240 L338 300 L416 300" fill="none"
            stroke="var(--effort)" strokeWidth="40" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h1>Fitness Hub</h1>
        <label className="field">
          <span>Email</span>
          <input type="email" autoComplete="username" required value={email}
            aria-invalid={error ? true : undefined} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>Password</span>
          <input type="password" autoComplete="current-password" required value={password}
            aria-invalid={error ? true : undefined} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="form-msg bad" role="alert">{error}</p>}
        <Button type="submit" variant="primary" block loading={busy}>{busy ? "Signing in" : "Sign in"}</Button>
      </form>
    </main>
  );
}

export async function signOut() {
  if (!DEMO) await supabase().auth.signOut();
}
