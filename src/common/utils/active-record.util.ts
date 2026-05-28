import { NotFoundException } from "@nestjs/common";

export function requireActive<T extends { deletedAt?: Date | null }>(
  record: T | null | undefined,
  label: string,
): T {
  if (!record || record.deletedAt) {
    throw new NotFoundException(`${label} not found`);
  }
  return record;
}

export function requireExists<T>(
  record: T | null | undefined,
  label: string,
): T {
  if (!record) {
    throw new NotFoundException(`${label} not found`);
  }
  return record;
}
