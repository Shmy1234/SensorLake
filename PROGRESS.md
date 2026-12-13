# SensorLake progress

## Current state, 13 December 2026

- Built the companion Next.js 16 site in `site/` on branch `redesign/site`: Better Auth (email/password, guest demo, optional GitHub/Google OAuth), Drizzle Postgres schema (Neon, Postgres, local PGlite), Drive-like library with workspace-validated folders and undo, lake ripples and fog scenery, and domain AI copilot with atomic daily quotas.
- Generated pre-computed run-library data in `site/data/runs/` from the real Rust `sensorlake` CLI across four seeded MCAP recordings (seeds 7, 11, 19, 42) plus the measured benchmark suite.
- Built the Tauri 2 desktop app in `desktop/` wrapping the SensorLake UI, invoking the local Rust `sensorlake` CLI, and adding device-code sign-in plus explicit Push to Library (with persisted desktop run detail pages).
- Addressed all Sol 6.1 review findings (server-side auth rate-limit and Turnstile enforcement, Turnstile UI widget, atomic quota/rate-limit upserts, `withGlobalTauri`, pushed-run detail rendering, folder ownership validation/reparenting, and concurrent/isolation tests).
- Verified locally: ESLint, TypeScript strict, Vitest (8/8), Next.js production build, Playwright E2E + axe (3/3, zero serious issues), Lighthouse on home (Performance 100, Accessibility 100), four screenshots in `site/docs/screenshots/`, and `./verify --fast`.

## Next

- Owner batch review of hero copy and screenshots on draft PR #15, add `protected-change` label, merge, and supply Neon/OpenAI/OAuth/Turnstile secrets at deploy time.
