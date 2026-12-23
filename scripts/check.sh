#!/bin/bash
# Runs ./scripts/verify on a machine that has nothing but a fresh clone of this repo.
# CI and the Stop hook call this file. In a Claude Code cloud session it first installs the Node and
# Java that verify needs. Everything that gets checked is still in ./scripts/verify, which also starts
# and stops the Firebase emulators and Chrome.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${CLAUDE_CODE_REMOTE:-}" = true ]; then
  bash scripts/cloud-setup.sh
fi
./scripts/verify
