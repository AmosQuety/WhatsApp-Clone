#!/usr/bin/env bash
# End-to-end check of the web app:
#   Firebase emulators + real backend + mock AuthHub + the exported web app,
#   driven by two browser users (see web.spec.js).
#
# Needs: Java (for the emulators), Node 20+, and `npm install` in backend/, frontend/ and e2e/.
# Set CHROME_PATH to use a specific Chrome; otherwise Playwright's own Chromium is used
# (install it once with `npx playwright install chromium`).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
LOGS=${E2E_LOGS:-/tmp/prism-e2e}
mkdir -p "$LOGS"

export FIREBASE_PROJECT_ID=demo-prism
export GCLOUD_PROJECT=demo-prism
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
export AUTH_HUB_URL=http://127.0.0.1:3000
export AUTH_HUB_JWKS_URL=http://127.0.0.1:3000/api/v1/oidc/.well-known/jwks.json
export PUSH_DISABLED=true
# Photos are kept in the backend's memory instead of Cloudinary for this test.
export MEDIA_STORE=local
export PUBLIC_URL=http://127.0.0.1:5000

PIDS=()
cleanup() {
  # Each service runs in its own process group (setsid), so this also stops
  # what it started (the emulators' Java processes, Metro, etc).
  for p in "${PIDS[@]}"; do kill -- "-$p" 2>/dev/null || kill "$p" 2>/dev/null || true; done
  sleep 2
}
trap cleanup EXIT

for port in 3000 5000 8080 8081 9099 9199; do
  if curl -s -o /dev/null "http://127.0.0.1:$port"; then
    echo "Port $port is already in use. Stop whatever is running there first."; exit 1
  fi
done

wait_for() { # url, name
  for _ in $(seq 1 120); do curl -s -o /dev/null "$1" && return 0; sleep 1; done
  echo "Timed out waiting for $2 ($1)"; exit 1
}

echo "Starting Firebase emulators..."
setsid bash -c 'cd backend && exec npx firebase emulators:start --only firestore,auth --project demo-prism' > "$LOGS/emulators.log" 2>&1 &
PIDS+=($!)
wait_for http://127.0.0.1:8080 "Firestore emulator"
wait_for http://127.0.0.1:9099 "Auth emulator"

echo "Starting mock AuthHub..."
setsid node e2e/mock-authhub.js > "$LOGS/authhub.log" 2>&1 &
PIDS+=($!)
wait_for http://127.0.0.1:3000/api/v1/oidc/.well-known/jwks.json "mock AuthHub"

echo "Starting backend..."
setsid bash -c 'cd backend && npm run build > "$0/backend-build.log" 2>&1 && PORT=5000 TRUST_PROXY= exec node dist/index.js > "$0/backend.log" 2>&1' "$LOGS" &
PIDS+=($!)
wait_for http://127.0.0.1:5000/health "backend"

echo "Building and serving the web app..."
setsid bash -c '
  cd frontend
  export EXPO_PUBLIC_AUTH_HUB_URL=http://127.0.0.1:3000
  export EXPO_PUBLIC_BACKEND_URL=http://127.0.0.1:5000
  export EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=127.0.0.1
  export EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-prism
  rm -rf dist
  npx expo export --platform web --clear > "$0/web-build.log" 2>&1
  exec npx expo serve --port 8081 > "$0/web.log" 2>&1
' "$LOGS" &
PIDS+=($!)
wait_for http://127.0.0.1:8081 "web app"

if [ -n "${E2E_SERVE_ONLY:-}" ]; then echo "Stack is up. Ctrl+C to stop."; wait; fi
echo "Running browser checks..."
APP_URL=http://127.0.0.1:8081 node e2e/web.spec.js
