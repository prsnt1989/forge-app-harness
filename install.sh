#!/usr/bin/env bash
#
# install.sh — one-time global install of the Agent Harness onto opencode.
#
# Idempotent: safe to re-run (e.g. after upgrading opencode). It:
#   1. checks prerequisites (opencode, python3, node/npm)
#   2. installs the repo-local @opencode-ai/plugin, pinned to the opencode binary version
#   3. symlinks .opencode/{tools,agents,plugins} into ~/.config/opencode (global install)
#   4. writes ~/.config/opencode/opencode.json (model pin + provider timeouts + AGENTS.md path)
#   5. exports HARNESS_ROOT in your shell rc so the global tools can find this repo
#
# After this, build apps from ANY directory:  cd <app-dir> && opencode run --agent orchestrator "…"
# See README.md → "Build a new application".
#
# Usage:
#   ./install.sh                 # install using this repo as HARNESS_ROOT
#   MODEL=openai/gpt-5.4-mini ./install.sh   # override the build-brain model

set -euo pipefail

# --- resolve paths ----------------------------------------------------------
HARNESS_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GLOBAL_DIR="${OPENCODE_CONFIG_DIR:-$HOME/.config/opencode}"
MODEL="${MODEL:-openai/gpt-5.4-mini}"

say()  { printf "\033[1;36m==>\033[0m %s\n" "$1"; }
warn() { printf "\033[1;33m[!]\033[0m %s\n" "$1"; }
die()  { printf "\033[1;31m[x]\033[0m %s\n" "$1" >&2; exit 1; }

# --- 1. prerequisites -------------------------------------------------------
say "Checking prerequisites…"
command -v opencode >/dev/null 2>&1 || die "opencode not found. Install it first: https://opencode.ai/docs"
command -v python3  >/dev/null 2>&1 || warn "python3 not found — needed for scaffold + backend boot + journey test."
command -v node     >/dev/null 2>&1 || warn "node not found — needed for the frontend build."
command -v npm      >/dev/null 2>&1 || die "npm not found (ships with node)."

OC_VERSION="$(opencode --version | tr -d '[:space:]')"
say "opencode version: $OC_VERSION"

# --- 2. repo-local plugin, pinned to the binary version --------------------
say "Installing @opencode-ai/plugin@$OC_VERSION in $HARNESS_ROOT/.opencode …"
( cd "$HARNESS_ROOT/.opencode" && npm install --save-exact "@opencode-ai/plugin@$OC_VERSION" >/dev/null 2>&1 ) \
  || warn "Could not pin plugin to $OC_VERSION exactly; leaving existing install. (Version MUST match the binary — see .opencode/package.json note.)"

# --- 3. global symlinks -----------------------------------------------------
say "Linking harness extensions into $GLOBAL_DIR …"
mkdir -p "$GLOBAL_DIR"
for d in tools agents plugins; do
  ln -sfn "$HARNESS_ROOT/.opencode/$d" "$GLOBAL_DIR/$d"
  printf "    %s -> %s\n" "$GLOBAL_DIR/$d" "$HARNESS_ROOT/.opencode/$d"
done
say "Installing @opencode-ai/plugin@$OC_VERSION in $GLOBAL_DIR …"
( cd "$GLOBAL_DIR" && npm install --save-exact "@opencode-ai/plugin@$OC_VERSION" "@opencode-ai/sdk@$OC_VERSION" >/dev/null 2>&1 ) \
  || warn "Global plugin install had issues — verify $GLOBAL_DIR/node_modules/@opencode-ai/plugin matches $OC_VERSION."

# --- 4. global opencode.json ------------------------------------------------
# Back up any existing config, then write ours with an ABSOLUTE AGENTS.md path
# (builds run from an external app dir, so a relative path would not resolve).
if [ -f "$GLOBAL_DIR/opencode.json" ]; then
  cp "$GLOBAL_DIR/opencode.json" "$GLOBAL_DIR/opencode.json.bak.$(date +%s 2>/dev/null || echo prev)" 2>/dev/null || true
  warn "Backed up existing $GLOBAL_DIR/opencode.json"
fi
say "Writing $GLOBAL_DIR/opencode.json (model=$MODEL) …"
cat > "$GLOBAL_DIR/opencode.json" <<JSON
{
  "\$schema": "https://opencode.ai/config.json",
  "model": "$MODEL",
  "instructions": ["$HARNESS_ROOT/AGENTS.md"],
  "provider": {
    "openai": {
      "options": { "chunkTimeout": 90000, "headerTimeout": 60000, "timeout": 600000 }
    }
  }
}
JSON

# --- 5. HARNESS_ROOT in shell rc -------------------------------------------
RC="$HOME/.zshrc"; [ -n "${BASH_VERSION:-}" ] && [ -f "$HOME/.bashrc" ] && RC="$HOME/.bashrc"
if ! grep -q "export HARNESS_ROOT=" "$RC" 2>/dev/null; then
  printf '\n# app-harness: let the global opencode tools find the harness repo\nexport HARNESS_ROOT="%s"\n' "$HARNESS_ROOT" >> "$RC"
  say "Added HARNESS_ROOT to $RC"
else
  warn "HARNESS_ROOT already set in $RC — leaving it (edit manually if the path changed)."
fi
export HARNESS_ROOT

# --- verify -----------------------------------------------------------------
say "Verifying agent registration from a scratch dir…"
if ( cd "${TMPDIR:-/tmp}" && HARNESS_ROOT="$HARNESS_ROOT" opencode agent list 2>/dev/null | grep -q orchestrator ); then
  say "✅ Install OK — orchestrator/builder/discovery/synthesizer are registered globally."
else
  warn "Could not confirm agents via 'opencode agent list'. Open a NEW shell (so HARNESS_ROOT is set) and retry:"
  warn "    cd /tmp && opencode agent list"
fi

cat <<EOF

Next steps (see README.md → "Build a new application"):
  1. mkdir -p ~/apps/my_app/.harness && cd ~/apps/my_app
  2. create .env with your Azure OpenAI creds (the GENERATED app calls an LLM at runtime)
  3. write .harness/discovery.json  (or run interactively and let @discovery interview you)
  4. cp $HARNESS_ROOT/examples/rwa-finance-auth.choices.json choices.json   # edit modules/stack
  5. opencode run --agent orchestrator "Workspace = current dir. Run synthesize_plan, scaffold_app
     with configPath choices.json outDir \$(pwd), walk the DAG (@builder per ready task) until done,
     then verify_app + journey_test."
  6. After it finishes, run POST_BUILD_CHECKLIST.md before trusting the app.

Open a NEW terminal (or 'source $RC') so HARNESS_ROOT is set.
EOF
