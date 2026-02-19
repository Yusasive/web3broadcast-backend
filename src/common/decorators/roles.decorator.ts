import { SetMetadata } from '@nestjs/common';

export enum UserRole {
    GUEST = 'guest',
    INDIVIDUAL = 'individual',
    PUBLISHER = 'publisher',
    PROJECT_OWNER = 'project_owner',
    RESEARCHER = 'researcher',
    ADMIN = 'admin',
}

export const ROLES_KEY = 'roles';

/**
 * Restrict an endpoint to specific roles.
 * Usage: @Roles(UserRole.ADMIN, UserRole.PROJECT_OWNER)
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
