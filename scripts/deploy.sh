#!/usr/bin/env bash
# Deploy Vibe Tribe to breezedeploy (project vibe-tribe, app vibetribe).
#
#   bash scripts/deploy.sh            # deploy the working tree (tracked + new, never .gitignored files)
#   bash scripts/deploy.sh --head     # deploy exactly the last commit
#
# Why not `breezedeploy-mcp up --dir .` straight from the repo: its uploader does not read
# .gitignore, so it would ship .data/ (local PGlite DB), *.pem, tsbuildinfo, etc.
# This script stages only what git would track, then uploads that.
#
# Key: uses $CONTROL_PLANE_API_KEY, else the key saved in the `breezedeploy` MCP config
# (~/.claude.json). The key is never printed.
#
# Platform facts (plan `dvc`, checked 2026-12-05):
#   - 1 app max, size shared-1x only (0.5 vCPU, 512 MiB), mode autoscale = scale-to-zero.
#   - Node 22 + Nixpacks, glibc 2.40, Postgres 16 injected as DATABASE_URL.
#   - SSE streams unbuffered for 150 s+; 30 MB request bodies accepted.
#   - New deploys lock 2026-12-06 02:30; apps stop 2026-12-12 23:59.
set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash would turn /api/health into a Windows path

PROJECT="${BREEZE_PROJECT:-vibe-tribe}"
APP="${BREEZE_APP:-vibetribe}"
READINESS="/api/health"
URL="https://${APP}.apps.breezedeploy.dev"
MODE="worktree"
[ "${1:-}" = "--head" ] && MODE="head"

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

# Deploy-lock warning (local time).
if [ "$(date +%Y%m%d%H%M)" -ge 202612060230 ]; then
  echo "WARNING: past the 2026-12-06 02:30 deploy lock; the upload will probably be refused." >&2
fi

if [ -z "${CONTROL_PLANE_API_KEY:-}" ]; then
  CONTROL_PLANE_API_KEY="$(node -e '
    const fs=require("fs"),p=require("path"),os=require("os");
    try{const c=JSON.parse(fs.readFileSync(p.join(os.homedir(),".claude.json"),"utf8"));
      const s=(c.mcpServers||{}).breezedeploy;process.stdout.write((s&&s.env&&s.env.CONTROL_PLANE_API_KEY)||"")}catch{}')"
fi
[ -n "$CONTROL_PLANE_API_KEY" ] || { echo "No CONTROL_PLANE_API_KEY found (env or breezedeploy MCP config)." >&2; exit 1; }
export CONTROL_PLANE_API_KEY
export CONTROL_PLANE_URL="${CONTROL_PLANE_URL:-https://panel.breezedeploy.dev}"

STAGE="$(mktemp -d)"
# With MSYS_NO_PATHCONV set, hand Windows tools (node, npx) a C:/... path, not /tmp/...
command -v cygpath >/dev/null 2>&1 && STAGE="$(cygpath -m "$STAGE")"
trap 'rm -rf "$STAGE"' EXIT

if [ "$MODE" = "head" ]; then
  git archive --format=tar HEAD | tar -xf - -C "$STAGE"
  echo "→ staged commit $(git rev-parse --short HEAD)"
else
  # Tracked + untracked-but-not-ignored files that exist on disk.
  git ls-files -z --cached --others --exclude-standard \
    | while IFS= read -r -d '' f; do [ -f "$f" ] && printf '%s\0' "$f"; done \
    | tar --null -T - -cf - | tar -xf - -C "$STAGE"
  dirty="$(git status --porcelain | wc -l | tr -d ' ')"
  echo "→ staged working tree at $(git rev-parse --short HEAD) (+${dirty} uncommitted changes)"
fi

# Not needed at runtime: docs/screenshots, art sources, e2e tooling. Keeps uploads small and fast.
rm -rf "$STAGE/docs" "$STAGE/art" "$STAGE/e2e"

# Next 16 needs Node >= 20.9; pin Nixpacks to Node 22 if package.json does not say.
node -e '
  const f=process.argv[1],fs=require("fs");const p=JSON.parse(fs.readFileSync(f,"utf8"));
  if(!p.engines||!p.engines.node){p.engines={...(p.engines||{}),node:"22.x"};fs.writeFileSync(f,JSON.stringify(p,null,2));console.log("→ added engines.node=22.x to the staged package.json")}
' "$STAGE/package.json"

echo "→ $(find "$STAGE" -type f | wc -l | tr -d ' ') files, $(du -sh "$STAGE" | cut -f1) → $PROJECT/$APP"

npx -y breezedeploy-mcp up \
  --app "$APP" --project "$PROJECT" --dir "$STAGE" \
  --port 8080 --readiness-path "$READINESS" \
  --env NODE_OPTIONS=--max-old-space-size=384 \
  --env NEXT_TELEMETRY_DISABLED=1 \
  2>&1 | sed 's/hk_[A-Za-z0-9_-]*/[redacted]/g'

echo "→ smoke test"
fail=0
for path in "$READINESS" / /api/world; do
  out="$(curl -s -o /dev/null -w '%{http_code} %{time_total}s' "$URL$path" || true)"
  echo "   $path  $out"
  case "$out" in 2*|3*) ;; *) fail=1 ;; esac
done
[ "$fail" = 0 ] && echo "✅ $URL" || { echo "❌ smoke test failed for $URL" >&2; exit 1; }
