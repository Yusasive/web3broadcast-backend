-- CreateTable
CREATE TABLE "admin_access_profiles" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "role_template" TEXT NOT NULL DEFAULT 'SUPER_ADMIN',
  "is_super_admin" BOOLEAN NOT NULL DEFAULT false,
  "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "suspended_reason" TEXT,
  "suspended_note" TEXT,
  "suspended_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "admin_access_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "admin_invites" (
  "id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "role_template" TEXT NOT NULL DEFAULT 'CONTENT_MANAGER',
  "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "token" TEXT NOT NULL,
  "invited_by_id" UUID NOT NULL,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "accepted_at" TIMESTAMPTZ(6),
  "revoked_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_invites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_access_profiles_user_id_key" ON "admin_access_profiles"("user_id");
CREATE INDEX "admin_access_profiles_role_template_idx" ON "admin_access_profiles"("role_template");
CREATE UNIQUE INDEX "admin_invites_token_key" ON "admin_invites"("token");
CREATE INDEX "admin_invites_email_idx" ON "admin_invites"("email");
CREATE INDEX "admin_invites_token_idx" ON "admin_invites"("token");

-- AddForeignKey
ALTER TABLE "admin_access_profiles"
  ADD CONSTRAINT "admin_access_profiles_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
