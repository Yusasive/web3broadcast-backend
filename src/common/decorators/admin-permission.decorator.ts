import { SetMetadata } from "@nestjs/common";

export const ADMIN_PERMISSIONS_KEY = "admin_required_permissions";
export const SUPER_ADMIN_ONLY_KEY = "admin_super_admin_only";

/**
 * Requires the authenticated admin to hold the specified granular permission(s)
 * in AdminAccessProfile (Super Admins always pass).
 */
export const RequireAdminPermission = (...permissions: string[]) =>
  SetMetadata(ADMIN_PERMISSIONS_KEY, permissions);

/**
 * Restricts an admin route exclusively to Super Admins (AdminAccessProfile.isSuperAdmin).
 */
export const SuperAdminOnly = () => SetMetadata(SUPER_ADMIN_ONLY_KEY, true);
