#!/usr/bin/env bash
# Builds the site and uploads it to AWS Amplify Hosting (manual deploy, no Git).
# Usage: npm run deploy
#   AWS_PROFILE    defaults to your-aws-profile
#   AMPLIFY_APP_ID defaults to the example.com app
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_PROFILE="${AWS_PROFILE:-your-aws-profile}"
APP="${AMPLIFY_APP_ID:-your-amplify-app-id}"
BRANCH="${AMPLIFY_BRANCH:-main}"

node scripts/build.mjs
read -r JOB URL < <(aws amplify create-deployment --app-id "$APP" --branch-name "$BRANCH" --query '[jobId,zipUploadUrl]' --output text)
curl -sf -X PUT -H "Content-Type: application/zip" --upload-file build/possupeli-amplify.zip "$URL"
aws amplify start-deployment --app-id "$APP" --branch-name "$BRANCH" --job-id "$JOB" > /dev/null
echo "Deploying job $JOB…"
while :; do
  S=$(aws amplify get-job --app-id "$APP" --branch-name "$BRANCH" --job-id "$JOB" --query 'job.summary.status' --output text)
  case "$S" in SUCCEED) echo "Done: https://example.com"; break ;; FAILED|CANCELLED) echo "Deployment $S" >&2; exit 1 ;; esac
  sleep 4
done
