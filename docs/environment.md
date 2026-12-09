# SensorLake: environment

## Toolchains
Installed by `.devcontainer/devcontainer.json` and `.devcontainer/post-create.sh`: rust, python. Python 3.11 is always present because `./verify` and the guard need it.

## Start
1. Open the repository in a GitHub Codespace (Code, Codespaces, Create) or any devcontainer host. The free monthly Codespaces quota covers a 2-core machine.
2. The post-create step installs the toolchains, creates `.venv`, installs pinned dependencies once manifests exist, and copies `.env.example` to `.env`.
3. Run `./verify --fast`.

Local development on the laptop is optional; CI and the devcontainer are the reference environments.

## Variables
Every deploy-varying setting comes from these variables. Real values go in the git-ignored `.env` or in Codespaces/GitHub secrets, never in the repository. The application validates them at startup into one typed configuration object.

| Name | Status | Example | Purpose |
|---|---|---|---|
| `APP_ENV` | required | `development` | Select the execution environment. |
| `LOG_LEVEL` | required | `info` | Control ingestion and query diagnostics. |
| `RANDOM_SEED` | required | `1234` | Reproduce dataset samples and generated fixtures. |
