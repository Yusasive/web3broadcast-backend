import { applyDecorators, UseGuards } from "@nestjs/common";
import { ApiBearerAuth } from "@nestjs/swagger";
import { JwtAuthGuard } from "../guards/jwt-auth.guard";
import { RolesGuard } from "../guards/roles.guard";
import { Roles, UserRole } from "./roles.decorator";

// RolesGuard returns true when no @Roles() metadata is present, so it's safe
// to always include it — endpoints without @Roles() are accessible by any role.
export function Auth(...roles: UserRole[]) {
  return applyDecorators(
    UseGuards(JwtAuthGuard, RolesGuard),
    ...(roles.length > 0 ? [Roles(...roles)] : []),
    ApiBearerAuth("access-token"),
  );
}
