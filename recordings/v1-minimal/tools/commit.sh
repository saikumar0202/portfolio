#!/usr/bin/env bash
# Commit paths in the sandbox repo (retrying on a busy index) and log the commit.
# Usage: recordings/v1-minimal/tools/commit.sh <agent> <task-id> "<message>" <path> [path...]
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; SB="$HERE/../sandbox"
agent=$1; task=$2; msg=$3; shift 3
cd "$SB" || exit 1
for i in $(seq 1 30); do
  if git add -- "$@" 2>/dev/null && git -c user.name="$agent-agent" -c user.email="$agent@agents.local" commit -q -m "$msg" -- "$@" 2>/tmp/commit-err-$$; then
    sha=$(git rev-parse --short=7 HEAD)
    node "$HERE/log.mjs" "$(node -e 'console.log(JSON.stringify({type:"commit",agent:process.argv[1],task:process.argv[2],sha:process.argv[3],message:process.argv[4]}))' "$agent" "$task" "$sha" "$msg")" >/dev/null
    echo "committed $sha $msg"; exit 0
  fi
  grep -q "index.lock" /tmp/commit-err-$$ 2>/dev/null || { cat /tmp/commit-err-$$; }
  sleep 0.$((RANDOM % 9 + 1))
done
echo "commit failed"; exit 1
