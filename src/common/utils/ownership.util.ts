import { ForbiddenException } from "@nestjs/common";

export function assertOwner(
  ownerId: string,
  requesterId: string,
  userRole: string,
): void {
  if (ownerId !== requesterId && userRole !== "ADMIN") {
    throw new ForbiddenException("Insufficient permissions");
  }
}
