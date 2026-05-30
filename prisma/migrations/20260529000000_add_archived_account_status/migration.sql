-- Add ARCHIVED value to AccountStatus enum
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'ARCHIVED';
