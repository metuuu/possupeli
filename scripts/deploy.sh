#!/usr/bin/env bash
# Builds the site and uploads it to AWS Amplify Hosting (manual deploy, no Git).
# Usage: npm run deploy
# Settings come from the environment or from .env (see .env.example):
#   SITE_URL, AWS_PROFILE, AMPLIFY_APP_ID, AMPLIFY_BRANCH (default main)
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -f .env ]; then
  while IFS='=' read -r k v; do
    case "$k" in ''|\#*) continue ;; esac
    [ -z "${!k:-}" ] && export "$k=$v"
  done < .env
fi
: "${SITE_URL:?Set SITE_URL in .env}"
: "${AWS_PROFILE:?Set AWS_PROFILE in .env}"
: "${AMPLIFY_APP_ID:?Set AMPLIFY_APP_ID in .env}"
export AWS_PROFILE SITE_URL
APP="$AMPLIFY_APP_ID"
BRANCH="${AMPLIFY_BRANCH:-main}"

node scripts/build.mjs
read -r JOB URL < <(aws amplify create-deployment --app-id "$APP" --branch-name "$BRANCH" --query '[jobId,zipUploadUrl]' --output text)
curl -sf -X PUT -H "Content-Type: application/zip" --upload-file build/possupeli-amplify.zip "$URL"
aws amplify start-deployment --app-id "$APP" --branch-name "$BRANCH" --job-id "$JOB" > /dev/null
echo "Deploying job $JOB…"
while :; do
  S=$(aws amplify get-job --app-id "$APP" --branch-name "$BRANCH" --job-id "$JOB" --query 'job.summary.status' --output text)
  case "$S" in SUCCEED) echo "Done: $SITE_URL"; break ;; FAILED|CANCELLED) echo "Deployment $S" >&2; exit 1 ;; esac
  sleep 4
done
