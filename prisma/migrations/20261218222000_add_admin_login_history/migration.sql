-- CreateTable
CREATE TABLE "admin_login_events" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID,
    "session_code" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "ip_address" TEXT,
    "country" TEXT,
    "country_code" TEXT,
    "city" TEXT,
    "user_agent" TEXT,
    "browser" TEXT,
    "os" TEXT,
    "device_name" TEXT,
    "device_type" TEXT NOT NULL DEFAULT 'DESKTOP',
    "is_new_location" BOOLEAN NOT NULL DEFAULT false,
    "is_suspicious" BOOLEAN NOT NULL DEFAULT false,
    "mfa_method" TEXT,
    "mfa_verified" BOOLEAN NOT NULL DEFAULT true,
    "risk_score" INTEGER NOT NULL DEFAULT 12,
    "login_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "logout_at" TIMESTAMPTZ(6),
    "ended_reason" TEXT,
    "ended_by_id" UUID,
    "ended_note" TEXT,
    "flagged" BOOLEAN NOT NULL DEFAULT false,
    "flag_reason" TEXT,
    "flag_note" TEXT,
    "flagged_by_id" UUID,
    "flagged_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "admin_login_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blocked_ips" (
    "id" UUID NOT NULL,
    "ip_address" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'EXACT_IP',
    "duration" TEXT NOT NULL DEFAULT '24H',
    "expires_at" TIMESTAMPTZ(6),
    "reason" TEXT NOT NULL,
    "blocked_by_id" UUID NOT NULL,
    "unblocked_at" TIMESTAMPTZ(6),
    "unblocked_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "blocked_ips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_login_events_session_id_key" ON "admin_login_events"("session_id");

-- CreateIndex
CREATE INDEX "admin_login_events_user_id_login_at_idx" ON "admin_login_events"("user_id", "login_at" DESC);

-- CreateIndex
CREATE INDEX "admin_login_events_status_login_at_idx" ON "admin_login_events"("status", "login_at" DESC);

-- CreateIndex
CREATE INDEX "admin_login_events_ip_address_idx" ON "admin_login_events"("ip_address");

-- CreateIndex
CREATE INDEX "blocked_ips_ip_address_idx" ON "blocked_ips"("ip_address");

-- CreateIndex
CREATE INDEX "blocked_ips_unblocked_at_expires_at_idx" ON "blocked_ips"("unblocked_at", "expires_at");

-- AddForeignKey
ALTER TABLE "admin_login_events" ADD CONSTRAINT "admin_login_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
