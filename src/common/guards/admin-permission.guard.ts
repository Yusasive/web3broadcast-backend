import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AccountStatus, Role } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  ADMIN_PERMISSIONS_KEY,
  SUPER_ADMIN_ONLY_KEY,
} from "../decorators/admin-permission.decorator";

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";

@Injectable()
export class AdminPermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as { sub?: string; role?: string } | undefined;

    if (!user?.sub) {
      throw new UnauthorizedException("Authentication required");
    }

    if (user.role?.toUpperCase() !== Role.ADMIN) {
      throw new ForbiddenException("Admin role required");
    }

    const dbUser = await this.prisma.user.findUnique({
      where: { id: user.sub },
      select: {
        id: true,
        status: true,
        deletedAt: true,
        role: true,
        adminAccessProfile: {
          select: {
            isSuperAdmin: true,
            permissions: true,
            suspendedAt: true,
          },
        },
      },
    });

    if (
      !dbUser ||
      dbUser.deletedAt ||
      dbUser.role !== Role.ADMIN ||
      dbUser.status !== AccountStatus.ACTIVE ||
      dbUser.adminAccessProfile?.suspendedAt
    ) {
      throw new ForbiddenException(
        "Admin account is inactive, frozen, or suspended",
      );
    }

    const superAdminOnly = this.reflector.getAllAndOverride<boolean>(
      SUPER_ADMIN_ONLY_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requiredPermissions =
      this.reflector.getAllAndOverride<string[]>(ADMIN_PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    let isSuperAdmin = dbUser.adminAccessProfile?.isSuperAdmin ?? false;

    // Backwards-compatible fallback for bootstrapped root admin without an AdminAccessProfile row yet
    if (!dbUser.adminAccessProfile) {
      const earliestAdmin = await this.prisma.user.findFirst({
        where: {
          role: Role.ADMIN,
          deletedAt: null,
          id: { not: SYSTEM_USER_ID },
        },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      isSuperAdmin = earliestAdmin?.id === dbUser.id;
    }

    if (isSuperAdmin) {
      return true;
    }

    if (superAdminOnly) {
      throw new ForbiddenException(
        "This action is restricted to Super Administrators",
      );
    }

    if (requiredPermissions.length === 0) {
      return true;
    }

    const granted = new Set(dbUser.adminAccessProfile?.permissions ?? []);
    const missing = requiredPermissions.filter((perm) => !granted.has(perm));
    if (missing.length > 0) {
      throw new ForbiddenException(
        `Missing required admin permission(s): ${missing.join(", ")}`,
      );
    }

    return true;
  }
}
