import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AccountStatus, Role } from "@prisma/client";
import { AdminPermissionGuard } from "../src/common/guards/admin-permission.guard";
import { IpBlocklistService } from "../src/common/security/ip-blocklist.service";

function makeContext(user: any): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
    getHandler: () => (() => undefined) as any,
    getClass: () => class {} as any,
  } as unknown as ExecutionContext;
}

describe("AdminPermissionGuard", () => {
  it("rejects frozen or suspended admins immediately", async () => {
    const reflector = { getAllAndOverride: () => [] } as unknown as Reflector;
    const prisma = {
      user: {
        findUnique: async () => ({
          id: "adm-1",
          status: AccountStatus.FROZEN,
          deletedAt: null,
          role: Role.ADMIN,
          adminAccessProfile: {
            isSuperAdmin: true,
            permissions: [],
            suspendedAt: null,
          },
        }),
      },
    } as any;

    const guard = new AdminPermissionGuard(reflector, prisma);
    await assert.rejects(
      () => guard.canActivate(makeContext({ sub: "adm-1", role: Role.ADMIN })),
      ForbiddenException,
    );
  });

  it("blocks non-Super Admin from @SuperAdminOnly routes", async () => {
    const reflector = {
      getAllAndOverride: (key: string) =>
        key === "admin_super_admin_only" ? true : [],
    } as unknown as Reflector;
    const prisma = {
      user: {
        findUnique: async () => ({
          id: "adm-2",
          status: AccountStatus.ACTIVE,
          deletedAt: null,
          role: Role.ADMIN,
          adminAccessProfile: {
            isSuperAdmin: false,
            permissions: ["analytics.view"],
            suspendedAt: null,
          },
        }),
      },
    } as any;

    const guard = new AdminPermissionGuard(reflector, prisma);
    await assert.rejects(
      () => guard.canActivate(makeContext({ sub: "adm-2", role: Role.ADMIN })),
      ForbiddenException,
    );
  });

  it("enforces granular permissions and allows Super Admins", async () => {
    const reflector = {
      getAllAndOverride: (key: string) =>
        key === "admin_required_permissions" ? ["content.delete"] : false,
    } as unknown as Reflector;

    const restrictedPrisma = {
      user: {
        findUnique: async () => ({
          id: "adm-3",
          status: AccountStatus.ACTIVE,
          deletedAt: null,
          role: Role.ADMIN,
          adminAccessProfile: {
            isSuperAdmin: false,
            permissions: ["analytics.view"],
            suspendedAt: null,
          },
        }),
      },
    } as any;

    const allowedPrisma = {
      user: {
        findUnique: async () => ({
          id: "adm-4",
          status: AccountStatus.ACTIVE,
          deletedAt: null,
          role: Role.ADMIN,
          adminAccessProfile: {
            isSuperAdmin: false,
            permissions: ["content.delete"],
            suspendedAt: null,
          },
        }),
      },
    } as any;

    const guardDenied = new AdminPermissionGuard(reflector, restrictedPrisma);
    await assert.rejects(
      () =>
        guardDenied.canActivate(
          makeContext({ sub: "adm-3", role: Role.ADMIN }),
        ),
      ForbiddenException,
    );

    const guardAllowed = new AdminPermissionGuard(reflector, allowedPrisma);
    const ok = await guardAllowed.canActivate(
      makeContext({ sub: "adm-4", role: Role.ADMIN }),
    );
    assert.equal(ok, true);
  });
});

describe("IpBlocklistService", () => {
  it("matches exact IPs, IPv4-mapped IPv6, and /24 subnets while ignoring expired rules", async () => {
    const future = new Date(Date.now() + 3600_000).toISOString();
    const past = new Date(Date.now() - 3600_000).toISOString();

    const redis = {
      get: async () =>
        JSON.stringify([
          { ipAddress: "41.184.21.10", scope: "EXACT_IP", expiresAt: future },
          {
            ipAddress: "185.220.101.0/24",
            scope: "SUBNET_24",
            expiresAt: null,
          },
          { ipAddress: "9.9.9.9", scope: "EXACT_IP", expiresAt: past },
        ]),
      set: async () => undefined,
      del: async () => undefined,
    } as any;

    const service = new IpBlocklistService({} as any, redis);

    assert.equal(await service.isIpBlocked("41.184.21.10"), true);
    assert.equal(await service.isIpBlocked("::ffff:41.184.21.10"), true);
    assert.equal(await service.isIpBlocked("185.220.101.47"), true);
    assert.equal(await service.isIpBlocked("185.220.102.47"), false);
    assert.equal(await service.isIpBlocked("9.9.9.9"), false);
  });
});
