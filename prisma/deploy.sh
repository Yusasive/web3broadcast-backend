#!/bin/sh

# prisma/deploy.sh - Robust Prisma migration script with retries

MAX_RETRIES=5
DELAY=5
ATTEMPT=1

echo "🚀 Starting Prisma migration process..."

while [ $ATTEMPT -le $MAX_RETRIES ]; do
  echo "📡 Attempting to run Prisma migrations (Attempt $ATTEMPT/$MAX_RETRIES)..."
  
  if npx prisma migrate deploy; then
    echo "✅ Prisma migrations applied successfully!"
    exit 0
  else
    echo "❌ Migration failed."
    if [ $ATTEMPT -lt $MAX_RETRIES ]; then
      echo "⏳ Retrying in $DELAY seconds..."
      sleep $DELAY
      ATTEMPT=$((ATTEMPT + 1))
    else
      echo "🛑 Max retries reached. Migration process failed."
      exit 1
    fi
  fi
done
