#!/bin/sh

set -e

echo "Running database migrations..."

# One-time recovery: migration 20261118110759_git_status was deployed by mistake, failed, and was
# removed from the repo. Prisma still records it as failed, which blocks every later migration (P3009).
# Mark it rolled back. Harmless where it never ran: the command errors and is ignored.
node_modules/.bin/prisma migrate resolve --rolled-back 20261118110759_git_status >/dev/null 2>&1 \
  && echo "Cleared failed migration record 20261118110759_git_status" || true

node_modules/.bin/prisma migrate deploy

echo "Starting application..."
exec node dist/main.js
