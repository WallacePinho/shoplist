
#!/usr/bin/env bash

set -euo pipefail

export FIREBASE_PROJECT_ID=shoplist-local
export GCLOUD_PROJECT=shoplist-local
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099

unset DEBUG

# Prevent accidental connections to production
if [[ "${VITE_USE_FIREBASE_EMULATORS:-}" != "true" ]] ||
   [[ "${VITE_FIREBASE_PROJECT_ID:-}" != "$FIREBASE_PROJECT_ID" ]]; then
    echo "Invalid local Firebase configuration."
    exit 1
fi

echo "Starting Firebase emulators..."

npx --no-install firebase emulators:start \
    --project "$FIREBASE_PROJECT_ID" \
    --only auth,firestore &

FIREBASE_PID=$!
VITE_PID=""

cleanup() {
    if [[ -n "$VITE_PID" ]]; then
        kill "$VITE_PID" 2>/dev/null || true
    fi

    kill "$FIREBASE_PID" 2>/dev/null || true
    wait 2>/dev/null || true
}

trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

echo "Waiting for Firebase emulators..."

READY=false

for ((i=0; i<120; i++)); do
    if ! kill -0 "$FIREBASE_PID" 2>/dev/null; then
        echo "Firebase emulators exited unexpectedly."
        exit 1
    fi

    if curl -fsS http://127.0.0.1:4400/emulators \
        2>/dev/null | node -e '
        let data = "";

        process.stdin.on("data", chunk => data += chunk);

        process.stdin.on("end", () => {
            try {
                const emulators = JSON.parse(data);
                process.exit(
                    emulators.auth && emulators.firestore ? 0 : 1
                );
            } catch {
                process.exit(1);
            }
        });
    ' &&
       curl -sS --max-time 2 http://127.0.0.1:9099/ \
           > /dev/null 2>&1 &&
       curl -sS --max-time 2 http://127.0.0.1:8080/ \
           > /dev/null 2>&1; then
        READY=true
        break
    fi

    sleep 1
done

if [[ "$READY" != "true" ]]; then
    echo "Firebase emulators failed to become ready."
    exit 1
fi

echo "Firebase emulators are ready."

echo "Running database seed..."

npm run seed
npm run seed:verify

echo "Starting Junto Lista..."

npm run dev -- --host 0.0.0.0 --port 5173 --strictPort &

VITE_PID=$!

echo "Junto Lista is starting at http://localhost:5173"

wait -n "$FIREBASE_PID" "$VITE_PID"
