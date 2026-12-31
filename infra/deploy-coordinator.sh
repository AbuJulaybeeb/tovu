#!/usr/bin/env bash
# Deploys the Coordinator (API + built frontend) to its Sprite and lets it, and only it,
# call the Runner. The Sprite's URL stays private; making it public is a separate decision:
#   fly sprites config update tovu-coordinator --url-auth public
#
#   RUNNER_SHARED_SECRET=... infra/deploy-coordinator.sh
#
# Connectors are looked up by provider, so any that are not set up yet are simply left out.
# Sign-in: CLERK_PUBLISHABLE_KEY (public; without it the deployment is read-only) and
# TOVU_OPERATOR_TOKEN (lets infra/verify-*.ts act without an account).
# Optional: USAGE_LIMIT_PER_USER, USAGE_LIMIT_TOTAL, AUTH_ALLOWED_ORIGINS, AI_MODEL, PINECONE_INDEX (64 dimensions, cosine), BOX_FOLDER_ID, BOX_QUARANTINE_FOLDER_ID.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${RUNNER_SHARED_SECRET:?set RUNNER_SHARED_SECRET (same value as the Runner)}"
ORG=${FLY_ORG:-jibril-raji-qasim}
SPRITE=${COORDINATOR_SPRITE:-tovu-coordinator}
RUNNER=${RUNNER_SPRITE:-tovu-runner-base}
T=(-o "$ORG" -s "$SPRITE")
NODE=/usr/local/share/mise/installs/node/26.10.0/bin/node
BUILD=$(mktemp -d); trap 'rm -rf "$BUILD"' EXIT

echo "1/5 build"
npx esbuild coordinator/server.ts --bundle --platform=node --target=node24 --format=esm --log-level=warning \
  --banner:js='import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' \
  --outfile="$BUILD/coordinator/server.mjs" &
npx vite build --outDir "$BUILD/dist/web" --logLevel warn &
wait %1; wait %2

echo "2/5 upload"
tar -C "$BUILD" -cz . | fly sprites exec "${T[@]}" --stdin -- sudo sh -c \
  'rm -rf /opt/tovu && mkdir -p /opt/tovu && tar -xzf - --no-same-owner -C /opt/tovu && chmod -R a+rX /opt/tovu && install -d -o sprite -g sprite /var/lib/tovu'

echo "3/5 grant: $SPRITE may call $RUNNER/http"
fly sprites grants get -o "$ORG" coordinator-to-runner >/dev/null 2>&1 ||
  fly sprites grants create -o "$ORG" coordinator-to-runner --source "$SPRITE" --target "$RUNNER/http" \
    --description "Coordinator dispatches approved jobs to the isolated Runner"

echo "4/5 connectors"
gateway() { # <provider> <path the app expects its base URL to include>
  local out; out=$(fly sprites connectors find "$1" "${T[@]}" --json)
  jq -r --arg path "$2" 'if .match == "connected" then .connector.gateway_base_url + $path else "" end' <<<"$out"
}
GITHUB_CONNECTOR_URL=$(gateway github "")
AI_CONNECTOR_URL=$(gateway openai /v1)
BOX_CONNECTOR_URL=$(gateway box "")
PINECONE_CONNECTOR_URL=$(gateway pinecone "/indexes/${PINECONE_INDEX:-tovu}")
for p in github openai box pinecone; do
  match=$(fly sprites connectors find "$p" -o "$ORG" -s "$RUNNER" --json | jq -r .match)
  echo "  $p: $RUNNER is '$match'"
  # The Runner executes untrusted code, so it must never be able to use a connector.
  [[ $match == restricted || $match == available ]] || { echo "refusing to deploy: $RUNNER may use the $p connector" >&2; exit 1; }
done
# Accept only sessions created on this site (or through a local `fly sprites proxy` on 18100).
SITE=$(fly sprites info "$SPRITE" -o "$ORG" | awk '$1 == "URL:" { print $2 }')
export AUTH_ALLOWED_ORIGINS=${AUTH_ALLOWED_ORIGINS:-$SITE,http://localhost:18100}
[[ -n ${CLERK_PUBLISHABLE_KEY:-} ]] || echo "  warning: no CLERK_PUBLISHABLE_KEY, so only the operator token can start investigations" >&2
export GITHUB_CONNECTOR_URL AI_CONNECTOR_URL BOX_CONNECTOR_URL PINECONE_CONNECTOR_URL

echo "5/5 service"
# Jobs outlive the request that starts them, so do not idle out in the middle of one.
fly sprites config update "$SPRITE" -o "$ORG" --idle-timeout 5m >/dev/null
RUNNER=$RUNNER NODE=$NODE node -e '
  const { RUNNER_SHARED_SECRET, RUNNER, NODE } = process.env;
  const optional = Object.fromEntries(
    ["GITHUB_CONNECTOR_URL", "AI_CONNECTOR_URL", "AI_MODEL", "BOX_CONNECTOR_URL", "BOX_FOLDER_ID",
      "BOX_QUARANTINE_FOLDER_ID", "PINECONE_CONNECTOR_URL", "CLERK_PUBLISHABLE_KEY", "AUTH_ALLOWED_ORIGINS",
      "TOVU_OPERATOR_TOKEN", "USAGE_LIMIT_PER_USER", "USAGE_LIMIT_TOTAL"].map((k) => [k, process.env[k]]).filter(([, v]) => v));
  console.log(JSON.stringify({
    process: {
      argv: [NODE, "/opt/tovu/coordinator/server.mjs"],
      cwd: "/opt/tovu",
      env: {
        NODE_ENV: "production", HOST: "0.0.0.0", PORT: "8080",
        TOVU_DB_PATH: "/var/lib/tovu/tovu.sqlite",
        RUNNER_URL: `http://http--${RUNNER}--default.sprite.internal`, RUNNER_SHARED_SECRET,
        ...optional,
      },
    },
    endpoint: { port: 8080, protocol: "http" },
    desired_state: "running", restart: "always", description: "TOVU Coordinator API and web UI",
  }));' | fly sprites services register "${T[@]}" http -f -
fly sprites exec "${T[@]}" --no-port-forward -- curl -sS --retry 20 --retry-connrefused --retry-delay 1 http://127.0.0.1:8080/api/health; echo
