import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Container } from "@/components/AppShell";
import { Button } from "@/components/ui/button";

const DESC = "Sam's sign in for Halloran Appliance Repair.";

export const Route = createFileRoute("/owner/login")({
  validateSearch: z.object({ next: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Sign in | Halloran Appliance Repair" },
      { name: "description", content: DESC },
      { property: "og:title", content: "Sign in | Halloran Appliance Repair" },
      { property: "og:description", content: DESC },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LoginPage,
});

function safeNext(next?: string) {
  return next && next.startsWith("/owner") && !next.startsWith("//") ? next : "/owner";
}

function friendly(message: string, status?: number) {
  const m = message.toLowerCase();
  if (status === 429 || m.includes("rate") || m.includes("too many")) {
    return "Too many tries. Wait a minute and try again.";
  }
  if (m.includes("invalid login") || m.includes("invalid credentials")) {
    return "That email and password don't match.";
  }
  if (m.includes("fetch") || m.includes("network")) {
    return "We can't connect right now. Check your signal and try again.";
  }
  return "That didn't work. Check your email and password and try again.";
}

const fieldCls =
  "mt-1 h-11 w-full rounded-[12px] border border-divider bg-white px-3 text-ink outline-none focus-visible:outline-2 focus-visible:outline-ink";

function LoginPage() {
  const { next } = Route.useSearch();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setError(friendly(error.message, error.status));
        return;
      }
      navigate({ href: safeNext(next) });
    } catch {
      setError("We can't connect right now. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function onForgot() {
    setError(null);
    setNotice(null);
    if (!email) {
      setError("Type your email first, then tap Forgot password.");
      return;
    }
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/owner/login`,
      });
      if (error) setError(friendly(error.message, error.status));
      else setNotice("If that email has an account, a reset link is on its way.");
    } catch {
      setError("We can't connect right now. Check your signal and try again.");
    }
  }

  return (
    <Container>
      <div className="mx-auto max-w-sm py-12">
        <h1 className="text-heading">Sign in</h1>
        <form onSubmit={onSubmit} className="mt-8 space-y-4">
          <label className="block text-[15px] font-medium">
            Email
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={fieldCls}
            />
          </label>
          <label className="block text-[15px] font-medium">
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={fieldCls}
            />
          </label>
          {error && (
            <p role="alert" className="text-baba-red">
              {error}
            </p>
          )}
          {notice && <p className="text-soft-ink">{notice}</p>}
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Signing in" : "Sign in"}
          </Button>
          <button
            type="button"
            onClick={onForgot}
            className="text-[15px] text-warm-gray underline underline-offset-4"
          >
            Forgot password?
          </button>
        </form>
      </div>
    </Container>
  );
}
