#!/usr/bin/env bash
# Deploys the Runner to its Sprite and snapshots the clean checkpoint it restores after
# every job. Safe to re-run: it starts from the current baseline and makes a new checkpoint.
#
#   RUNNER_SHARED_SECRET=... infra/deploy-runner.sh
set -euo pipefail
cd "$(dirname "$0")/.."
: "${RUNNER_SHARED_SECRET:?set RUNNER_SHARED_SECRET (same value as the Coordinator)}"
ORG=${FLY_ORG:-jibril-raji-qasim}
SPRITE=${RUNNER_SPRITE:-tovu-runner-base}
T=(-o "$ORG" -s "$SPRITE")
NODE=/usr/local/share/mise/installs/node/26.10.0/bin/node
BUILD=$(mktemp -d); trap 'rm -rf "$BUILD"' EXIT

in_sprite() { fly sprites exec "${T[@]}" --no-port-forward -- "$@"; }
register() { # $1 = checkpoint id
  CHECKPOINT=$1 NODE=$NODE node -e '
    const { RUNNER_SHARED_SECRET, CHECKPOINT, NODE } = process.env;
    const env = {
      NODE_ENV: "production", RUNNER_HOST: "0.0.0.0", RUNNER_PORT: "8080",
      RUNNER_ISOLATION: "namespace", RUNNER_WORK_DIR: "/var/lib/tovu/work",
      RUNNER_CHECKPOINT_ID: CHECKPOINT, RUNNER_SHARED_SECRET,
    };
    const keep = Object.keys(env).join(",");
    console.log(JSON.stringify({
      process: {
        argv: ["/usr/bin/sudo", "-n", `--preserve-env=${keep}`, NODE, "/opt/tovu-runner/server.mjs"],
        cwd: "/opt/tovu-runner",
        env,
      },
      endpoint: { port: 8080, protocol: "http" },
      desired_state: "running", restart: "always", description: "TOVU isolated Runner",
    }));' | fly sprites services register "${T[@]}" http -f -
}

echo "1/5 egress policy"
fly sprites network-policy set "${T[@]}" --yes --file infra/runner-network-policy.json

echo "2/5 bundle and upload"
npx esbuild runner/server.ts --bundle --platform=node --target=node24 --format=esm --log-level=warning \
  --banner:js='import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' \
  --outfile="$BUILD/server.mjs"
cp runner/net-guard.cjs "$BUILD/"
tar -C "$BUILD" -cz . | fly sprites exec "${T[@]}" --stdin -- sudo sh -c \
  'rm -rf /opt/tovu-runner && mkdir -p /opt/tovu-runner /var/lib/tovu/work && tar -xzf - --no-same-owner -C /opt/tovu-runner && chmod -R a+rX /opt/tovu-runner && rm -f /var/lib/tovu/job-in-progress'

# A checkpoint captures the service definition as well as the disk, and the Runner must
# restore the checkpoint it was started from. So: register with the next ID, snapshot, and
# insist the snapshot got that ID.
latest_checkpoint() {
  fly sprites api "${T[@]}" /checkpoints 2>/dev/null | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      const j = JSON.parse(s); const l = Array.isArray(j) ? j : j.checkpoints;
      console.log(Math.max(0, ...l.map((c) => +(/v(\d+)$/.exec(c.local_id ?? c.id)?.[1] ?? 0))));
    });'
}
health() { in_sprite curl -sS --retry 20 --retry-connrefused --retry-delay 1 http://127.0.0.1:8080/health; }
ID="v$(($(latest_checkpoint) + 1))"

echo "3/5 service (will restore $ID)"
register "$ID"
health >/dev/null

echo "4/5 checkpoint $ID"
fly sprites checkpoint create "${T[@]}" --comment "runner-$(git rev-parse --short HEAD)-clean-baseline"
GOT="v$(latest_checkpoint)"
[ "$GOT" = "$ID" ] || { echo "expected checkpoint $ID but got $GOT; re-run this script" >&2; exit 1; }

echo "5/5 restore $ID once and check what comes back"
fly sprites restore "${T[@]}" --yes "$ID"
fly sprites exec "${T[@]}" --stdin -- node --input-type=module - < infra/probe-runner-egress.mjs | grep -E '"(reachable|secretLikeEnv)"'
H=$(health); echo "$H"
grep -q "\"checkpointId\":\"$ID\"" <<<"$H" || { echo "restored Runner does not point at $ID" >&2; exit 1; }
