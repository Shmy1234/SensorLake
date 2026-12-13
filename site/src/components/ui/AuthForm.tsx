"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/server/auth/client";
import { GuestDemoButton } from "@/components/ui/GuestDemoButton";
import { MotionButton } from "@/components/ui/MotionButton";
import { TurnstileField } from "@/components/ui/TurnstileField";

export function AuthForm({
  mode,
  providers,
}: {
  mode: "sign-in" | "sign-up";
  providers: { github: boolean; google: boolean; turnstileSiteKey: string };
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === "sign-up") {
        if (providers.turnstileSiteKey && !turnstileToken) {
          setError("Please complete the verification check first.");
          setSubmitting(false);
          return;
        }
        const res = await authClient.signUp.email(
          {
            email,
            password,
            name: name.trim() || email.split("@")[0] || "Engineer",
          },
          {
            headers: turnstileToken ? { "x-turnstile-token": turnstileToken } : undefined,
          },
        );
        if (res.error) {
          setError(res.error.message ?? "Sign-up failed.");
          setSubmitting(false);
          return;
        }
      } else {
        const res = await authClient.signIn.email({
          email,
          password,
        });
        if (res.error) {
          setError(res.error.message ?? "Invalid email or password.");
          setSubmitting(false);
          return;
        }
      }
      router.push("/app");
      router.refresh();
    } catch {
      setError("Authentication request failed. Please try again.");
      setSubmitting(false);
    }
  }

  async function socialSignIn(provider: "github" | "google"): Promise<void> {
    setError(null);
    await authClient.signIn.social({
      provider,
      callbackURL: "/app",
    });
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold text-[var(--text)]">
        {mode === "sign-in" ? "Sign in to SensorLake" : "Create your SensorLake account"}
      </h1>
      <p className="mt-2 text-sm text-[var(--secondary)]">
        {mode === "sign-in"
          ? "Open your saved recordings, query specs, and benchmark library."
          : "New accounts start with a Getting started folder containing three measured runs."}
      </p>

      <div className="mt-6">
        <GuestDemoButton
          label="Try the demo as guest"
          targetPath="/app"
          variant="secondary"
          className="w-full"
        />
      </div>

      <div className="my-6 flex items-center gap-3">
        <div className="h-px flex-1 bg-[var(--divider)]" />
        <span className="text-xs text-[var(--secondary)]">or continue with email</span>
        <div className="h-px flex-1 bg-[var(--divider)]" />
      </div>

      {(providers.github || providers.google) && (
        <div className="mb-5 grid gap-2 sm:grid-cols-2">
          {providers.github ? (
            <MotionButton
              variant="secondary"
              onClick={() => socialSignIn("github")}
              className="w-full"
            >
              GitHub
            </MotionButton>
          ) : null}
          {providers.google ? (
            <MotionButton
              variant="secondary"
              onClick={() => socialSignIn("google")}
              className="w-full"
            >
              Google
            </MotionButton>
          ) : null}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        {mode === "sign-up" ? (
          <div>
            <label htmlFor="auth-name" className="block text-sm font-medium text-[var(--text)]">
              Name
            </label>
            <input
              id="auth-name"
              name="name"
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[var(--divider)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--text)]"
              placeholder="Ada Lovelace"
            />
          </div>
        ) : null}

        <div>
          <label htmlFor="auth-email" className="block text-sm font-medium text-[var(--text)]">
            Email
          </label>
          <input
            id="auth-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[var(--divider)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--text)]"
            placeholder="you@example.com"
          />
        </div>

        <div>
          <label htmlFor="auth-password" className="block text-sm font-medium text-[var(--text)]">
            Password
          </label>
          <input
            id="auth-password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[var(--divider)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--text)]"
            placeholder="At least 8 characters"
          />
        </div>

        {mode === "sign-up" && providers.turnstileSiteKey ? (
          <TurnstileField
            siteKey={providers.turnstileSiteKey}
            onToken={setTurnstileToken}
          />
        ) : null}

        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-[var(--danger)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--danger)]"
          >
            {error}
          </p>
        ) : null}

        <MotionButton type="submit" disabled={submitting} className="w-full">
          {submitting
            ? mode === "sign-in"
              ? "Signing in..."
              : "Creating account..."
            : mode === "sign-in"
              ? "Sign in"
              : "Create account"}
        </MotionButton>
      </form>

      <p className="mt-6 text-sm text-[var(--secondary)]">
        {mode === "sign-in" ? (
          <>
            Need an account?{" "}
            <Link href="/sign-up" className="font-medium text-[var(--accent)] underline">
              Sign up
            </Link>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <Link href="/sign-in" className="font-medium text-[var(--accent)] underline">
              Sign in
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
