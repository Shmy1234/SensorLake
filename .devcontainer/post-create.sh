#!/usr/bin/env bash
set -euo pipefail
python3 -m venv .venv
if [ -f requirements-dev.txt ]; then .venv/bin/python -m pip install -r requirements-dev.txt; fi
if [ -f pyproject.toml ]; then .venv/bin/python -m pip install --no-deps -e .; fi
rustup component add rustfmt clippy
if [ ! -f .env ]; then cp .env.example .env; fi
