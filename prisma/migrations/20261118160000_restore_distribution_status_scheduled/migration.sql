-- Repair: the (since removed) migration 20261118110759_git_status rewrote the
-- DistributionStatus enum without SCHEDULED and committed that part before failing.
-- Environments that ran it are missing the value; environments that didn't already have it.
-- IF NOT EXISTS makes this a no-op where the value is present.
ALTER TYPE "DistributionStatus" ADD VALUE IF NOT EXISTS 'SCHEDULED';
