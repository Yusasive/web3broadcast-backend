-- New values must be committed before they can be used, so the data move is in the next migration.
ALTER TYPE "AirdropParticipantStatus" ADD VALUE IF NOT EXISTS 'ELIGIBLE';
ALTER TYPE "AirdropParticipantStatus" ADD VALUE IF NOT EXISTS 'UNDER_REVIEW';
ALTER TYPE "AirdropParticipantStatus" ADD VALUE IF NOT EXISTS 'CLAIMED';
ALTER TYPE "AirdropParticipantStatus" ADD VALUE IF NOT EXISTS 'DISQUALIFIED';
