# SensorLake progress

## Current state, 13 December 2026

- Built the companion Next.js 16 site in `site/` on branch `redesign/site`: Better Auth (email/password, guest demo, optional GitHub/Google OAuth), Drizzle Postgres schema with Neon/postgres/PGlite support, Drive-like library with folders/star/rename/move/undo, lake ripples and fog scenery, and the domain AI copilot with daily quotas.
- Generated pre-computed run-library data in `site/data/runs/` from the real Rust `sensorlake` CLI across four seeded MCAP recordings (seeds 7, 11, 19, 42) plus the measured benchmark suite.
- Built the Tauri 2 desktop app in `desktop/` wrapping the SensorLake UI, invoking the local Rust `sensorlake` CLI, and adding device-code sign-in plus explicit Push to Library.
- Verified locally: ESLint, TypeScript strict, Vitest (7/7), Next.js production build, Playwright E2E + axe (3/3, zero serious issues), Lighthouse on home (Performance 100, Accessibility 100), four theme/viewport screenshots in `site/docs/screenshots/`, and `./verify --fast`.

## Next

- Complete Sol 6.1 review on the draft PR, fix any findings, and wait for owner batch copy/screenshot review and deployment secrets.
