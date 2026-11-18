#!/bin/sh

# prisma/deploy.sh - Robust Prisma migration script with retries

MAX_RETRIES=5
DELAY=5
ATTEMPT=1

echo "Starting Prisma migration process..."

# One-time recovery: migration 20261118110759_git_status was deployed by mistake, failed, and was removed.
# Prisma keeps it recorded as failed, which blocks every later migration (P3009). Mark it rolled back.
# Harmless on databases where it never ran (resolve errors out and is ignored).
npx prisma migrate resolve --rolled-back 20261118110759_git_status >/dev/null 2>&1 \
  && echo "Cleared failed migration record 20261118110759_git_status" || true

while [ $ATTEMPT -le $MAX_RETRIES ]; do
  echo "Attempting to run Prisma migrations (Attempt $ATTEMPT/$MAX_RETRIES)..."
  
  if npx prisma migrate deploy; then
    echo "Prisma migrations applied successfully!"
    exit 0
  else
    echo "Migration failed."
    if [ $ATTEMPT -lt $MAX_RETRIES ]; then
      echo "Retrying in $DELAY seconds..."
      sleep $DELAY
      ATTEMPT=$((ATTEMPT + 1))
    else
      echo " Max retries reached. Migration process failed."
      exit 1
    fi
  fi
done
