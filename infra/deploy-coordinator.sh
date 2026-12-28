#!/usr/bin/env bash
# Deploys the Coordinator (API + built frontend) to its Sprite and lets it, and only it,
# call the Runner. The Sprite's URL stays private; making it public is a separate decision:
#   fly sprites config update tovu-coordinator --url-auth public
#
#   RUNNER_SHARED_SECRET=... infra/deploy-coordinator.sh
set -euo pipefail
cd "$(dirname "$0")/.."
: "${RUNNER_SHARED_SECRET:?set RUNNER_SHARED_SECRET (same value as the Runner)}"
ORG=${FLY_ORG:-jibril-raji-qasim}
SPRITE=${COORDINATOR_SPRITE:-tovu-coordinator}
RUNNER=${RUNNER_SPRITE:-tovu-runner-base}
T=(-o "$ORG" -s "$SPRITE")
NODE=/usr/local/share/mise/installs/node/26.10.0/bin/node
BUILD=$(mktemp -d); trap 'rm -rf "$BUILD"' EXIT

echo "1/4 build"
npx esbuild coordinator/server.ts --bundle --platform=node --target=node24 --format=esm --log-level=warning \
  --banner:js='import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' \
  --outfile="$BUILD/coordinator/server.mjs" &
npx vite build --outDir "$BUILD/dist/web" --logLevel warn &
wait %1; wait %2

echo "2/4 upload"
tar -C "$BUILD" -cz . | fly sprites exec "${T[@]}" --stdin -- sudo sh -c \
  'rm -rf /opt/tovu && mkdir -p /opt/tovu && tar -xzf - --no-same-owner -C /opt/tovu && chmod -R a+rX /opt/tovu && install -d -o sprite -g sprite /var/lib/tovu'

echo "3/4 grant: $SPRITE may call $RUNNER/http"
fly sprites grants get -o "$ORG" coordinator-to-runner >/dev/null 2>&1 ||
  fly sprites grants create -o "$ORG" coordinator-to-runner --source "$SPRITE" --target "$RUNNER/http" \
    --description "Coordinator dispatches approved jobs to the isolated Runner"

echo "4/4 service"
# Jobs outlive the request that starts them, so do not idle out in the middle of one.
fly sprites config update "$SPRITE" -o "$ORG" --idle-timeout 5m >/dev/null
RUNNER=$RUNNER NODE=$NODE node -e '
  const { RUNNER_SHARED_SECRET, RUNNER, NODE } = process.env;
  console.log(JSON.stringify({
    process: {
      argv: [NODE, "/opt/tovu/coordinator/server.mjs"],
      cwd: "/opt/tovu",
      env: {
        NODE_ENV: "production", HOST: "0.0.0.0", PORT: "8080",
        TOVU_DB_PATH: "/var/lib/tovu/tovu.sqlite",
        RUNNER_URL: `http://http--${RUNNER}--default.sprite.internal`, RUNNER_SHARED_SECRET,
      },
    },
    endpoint: { port: 8080, protocol: "http" },
    desired_state: "running", restart: "always", description: "TOVU Coordinator API and web UI",
  }));' | fly sprites services register "${T[@]}" http -f -
fly sprites exec "${T[@]}" --no-port-forward -- curl -sS --retry 20 --retry-connrefused --retry-delay 1 http://127.0.0.1:8080/api/health; echo
