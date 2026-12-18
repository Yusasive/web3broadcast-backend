import { randomBytes } from "crypto";
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AccountStatus, Role } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { EmailService } from "../email/email.service";
import { revokeAllSessions } from "../../common/auth/session-revocation";
import {
  AdminRoleTemplate,
  AdminTeamQueryDto,
  AdminTeamRoleTab,
  ChangeAdminRoleDto,
  InviteAdminDto,
  SuspendAdminDto,
  UpdateAdminPermissionsDto,
} from "./dto/admin-management.dto";

const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000001";

export interface PermissionDefinition {
  key: string;
  label: string;
  description: string;
}

export interface PermissionSection {
  id: string;
  title: string;
  permissions: PermissionDefinition[];
}

export const ADMIN_PERMISSION_SECTIONS: PermissionSection[] = [
  {
    id: "user_management",
    title: "User Management",
    permissions: [
      {
        key: "users.view",
        label: "View & search users",
        description: "Inspect user directory, profiles, and account history",
      },
      {
        key: "users.manage_status",
        label: "Freeze, hide & recover accounts",
        description: "Freeze, unfreeze, hide, and manage account recovery",
      },
      {
        key: "users.verify_badges",
        label: "Manage verified badges",
        description:
          "Approve, deny, manually grant, and revoke verified badges",
      },
      {
        key: "users.delete",
        label: "Delete user accounts",
        description: "Permanently remove user accounts from the platform",
      },
    ],
  },
  {
    id: "content_management",
    title: "Content Management",
    permissions: [
      {
        key: "content.view_all",
        label: "View all content",
        description: "Access articles, jobs, events, airdrops, bounties",
      },
      {
        key: "content.approve_publish",
        label: "Approve & publish content",
        description: "Publish submitted content to the live platform",
      },
      {
        key: "content.reject",
        label: "Reject content submissions",
        description: "Reject with reason — author can resubmit",
      },
      {
        key: "content.delete_published",
        label: "Delete published content",
        description: "Permanently remove live content from platform",
      },
    ],
  },
  {
    id: "smart_sync",
    title: "Smart Sync",
    permissions: [
      {
        key: "smart_sync.manage_sources",
        label: "Manage external sources",
        description: "Connect, configure, pause, and sync external feeds",
      },
      {
        key: "smart_sync.review_queue",
        label: "Review synced queue",
        description: "Preview, edit fields, check duplicates, and ignore items",
      },
      {
        key: "smart_sync.publish",
        label: "Publish synced content",
        description: "Publish and unpublish Smart Sync content on the platform",
      },
    ],
  },
  {
    id: "messaging_broadcasts",
    title: "Messaging & Broadcasts",
    permissions: [
      {
        key: "messaging.direct_message",
        label: "Message users directly",
        description: "Send official admin messages and warnings to users",
      },
      {
        key: "messaging.broadcast",
        label: "Send platform broadcasts",
        description: "Deliver platform-wide announcements to user inboxes",
      },
      {
        key: "messaging.abuse_reports",
        label: "Resolve message abuse reports",
        description: "Review and resolve reported messages and user flags",
      },
    ],
  },
  {
    id: "analytics_reports",
    title: "Analytics & Reports",
    permissions: [
      {
        key: "analytics.view",
        label: "View platform analytics",
        description: "Access all dashboards, charts, and audit logs",
      },
      {
        key: "analytics.export",
        label: "Export reports & data",
        description: "Download analytics reports in CSV or PDF format",
      },
    ],
  },
  {
    id: "site_settings",
    title: "Site Settings",
    permissions: [
      {
        key: "settings.feature_flags",
        label: "Manage feature flags",
        description: "Toggle platform modules and experimental features",
      },
      {
        key: "settings.banners_pages",
        label: "Manage banners & static pages",
        description: "Edit homepage banners, landing content, and static pages",
      },
      {
        key: "settings.recovery_policies",
        label: "Configure moderation & recovery policies",
        description:
          "Edit auto-moderation rules, content policy, and recovery templates",
      },
    ],
  },
  {
    id: "admin_management",
    title: "Admin Management",
    permissions: [
      {
        key: "admins.view",
        label: "View admin team",
        description: "Inspect administrator roster and assigned roles",
      },
      {
        key: "admins.invite_manage",
        label: "Invite & suspend admins",
        description:
          "Send admin invitations and suspend or restore admin access",
      },
      {
        key: "admins.permissions",
        label: "Edit admin permissions",
        description: "Modify role templates and granular permission toggles",
      },
    ],
  },
];

const ALL_PERMISSION_KEYS = ADMIN_PERMISSION_SECTIONS.flatMap((s) =>
  s.permissions.map((p) => p.key),
);
const ALL_PERMISSION_SET = new Set(ALL_PERMISSION_KEYS);

export const ADMIN_ROLE_PRESETS: Record<
  AdminRoleTemplate,
  {
    key: AdminRoleTemplate;
    label: string;
    tab: AdminTeamRoleTab;
    description: string;
    permissions: string[];
  }
> = {
  SUPER_ADMIN: {
    key: "SUPER_ADMIN",
    label: "Super Administrator",
    tab: "SUPER_ADMIN",
    description: "Root access — all permissions permanently granted",
    permissions: ALL_PERMISSION_KEYS,
  },
  CONTENT_MANAGER: {
    key: "CONTENT_MANAGER",
    label: "Content Manager",
    tab: "CONTENT",
    description: "Approve, reject & manage all content submissions",
    permissions: [
      "users.view",
      "content.view_all",
      "content.approve_publish",
      "content.reject",
      "smart_sync.review_queue",
      "smart_sync.publish",
      "analytics.view",
    ],
  },
  MODERATOR: {
    key: "MODERATOR",
    label: "Moderator",
    tab: "MODERATION",
    description: "Handle reports, user flags & community actions",
    permissions: [
      "users.view",
      "users.manage_status",
      "content.view_all",
      "content.reject",
      "content.delete_published",
      "messaging.direct_message",
      "messaging.abuse_reports",
    ],
  },
  SUPPORT_ADMIN: {
    key: "SUPPORT_ADMIN",
    label: "Support Admin",
    tab: "SUPPORT",
    description: "Respond to user messages & handle account issues",
    permissions: [
      "users.view",
      "users.manage_status",
      "users.verify_badges",
      "messaging.direct_message",
      "messaging.abuse_reports",
    ],
  },
  ANALYTICS_VIEWER: {
    key: "ANALYTICS_VIEWER",
    label: "Analytics Viewer",
    tab: "ANALYTICS",
    description: "Read-only access to reports and platform data",
    permissions: [
      "users.view",
      "content.view_all",
      "analytics.view",
      "analytics.export",
    ],
  },
  SYNC_MANAGER: {
    key: "SYNC_MANAGER",
    label: "Sync Manager",
    tab: "SYNC",
    description: "Manage Smart Sync sources and queued content",
    permissions: [
      "content.view_all",
      "smart_sync.manage_sources",
      "smart_sync.review_queue",
      "smart_sync.publish",
      "analytics.view",
    ],
  },
  CUSTOM: {
    key: "CUSTOM",
    label: "Custom Role",
    tab: "ALL",
    description: "Start with no permissions and configure manually",
    permissions: [],
  },
};

@Injectable()
export class AdminManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly emailService: EmailService,
  ) {}

  getCatalog() {
    return {
      sections: ADMIN_PERMISSION_SECTIONS,
      totalPermissions: ALL_PERMISSION_KEYS.length,
      rolePresets: Object.values(ADMIN_ROLE_PRESETS),
    };
  }

  async listTeam(query: AdminTeamQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const now = new Date();
    const activeWindow = new Date(now.getTime() - 15 * 60 * 1000);

    const [adminUsers, pendingInvites] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          role: Role.ADMIN,
          deletedAt: null,
          id: { not: SYSTEM_USER_ID },
        },
        include: {
          profile: {
            select: {
              firstName: true,
              lastName: true,
              displayName: true,
              username: true,
              avatarKey: true,
              avatarColor: true,
            },
          },
          adminAccessProfile: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.adminInvite.findMany({
        where: {
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const userEntries = adminUsers.map((u, idx) => {
      const access = u.adminAccessProfile;
      const isSuperAdmin = access ? access.isSuperAdmin : idx === 0;
      const roleTemplate = (access?.roleTemplate ??
        (isSuperAdmin
          ? "SUPER_ADMIN"
          : "CONTENT_MANAGER")) as AdminRoleTemplate;
      const preset =
        ADMIN_ROLE_PRESETS[roleTemplate] ?? ADMIN_ROLE_PRESETS.CUSTOM;
      const isSuspended = u.status === AccountStatus.FROZEN;
      const effectivePermissions = isSuspended
        ? []
        : isSuperAdmin
          ? ALL_PERMISSION_KEYS
          : access
            ? access.permissions
            : preset.permissions;

      const name = this._resolveName(u);
      return {
        id: u.id,
        kind: "ADMIN" as const,
        name,
        initials: this._computeInitials(name),
        email: u.email,
        roleTemplate,
        roleLabel: preset.label,
        roleTab: preset.tab,
        isSuperAdmin,
        status: isSuspended ? ("SUSPENDED" as const) : ("ACTIVE" as const),
        isOnline:
          !isSuspended && Boolean(u.lastSeenAt && u.lastSeenAt >= activeWindow),
        permissions: effectivePermissions,
        permissionsCount: effectivePermissions.length,
        sectionsCount: this._countActiveSections(effectivePermissions),
        joinedAt: u.createdAt,
        lastSeenAt: u.lastSeenAt,
        suspendedAt: access?.suspendedAt ?? null,
        suspendedReason: access?.suspendedReason ?? null,
        avatarKey: u.profile?.avatarKey ?? null,
        avatarColor: u.profile?.avatarColor ?? null,
      };
    });

    const inviteEntries = pendingInvites.map((inv) => {
      const roleTemplate = inv.roleTemplate as AdminRoleTemplate;
      const preset =
        ADMIN_ROLE_PRESETS[roleTemplate] ?? ADMIN_ROLE_PRESETS.CUSTOM;
      return {
        id: inv.id,
        kind: "INVITE" as const,
        name: "Pending Invite",
        initials: "??",
        email: inv.email,
        roleTemplate,
        roleLabel: `${preset.label} (Pending)`,
        roleTab: preset.tab,
        isSuperAdmin: false,
        status: "PENDING" as const,
        isOnline: false,
        permissions: inv.permissions,
        permissionsCount: 0,
        sectionsCount: 0,
        joinedAt: null,
        lastSeenAt: null,
        inviteSentAt: inv.createdAt,
        expiresAt: inv.expiresAt,
        suspendedAt: null,
        suspendedReason: null,
        avatarKey: null,
        avatarColor: null,
      };
    });

    const allEntries = [...userEntries, ...inviteEntries];

    const roleTabCounts: Record<string, number> = {
      ALL: allEntries.length,
      SUPER_ADMIN: 0,
      CONTENT: 0,
      MODERATION: 0,
      SUPPORT: 0,
      ANALYTICS: 0,
      SYNC: 0,
    };
    for (const e of allEntries) {
      if (e.roleTab !== "ALL") {
        roleTabCounts[e.roleTab] = (roleTabCounts[e.roleTab] ?? 0) + 1;
      }
    }

    const summary = {
      totalAdmins: allEntries.length,
      activeNow: userEntries.filter((u) => u.status === "ACTIVE").length,
      pendingInvites: inviteEntries.length,
      suspended: userEntries.filter((u) => u.status === "SUSPENDED").length,
      roleTabCounts,
    };

    const term = query.search?.trim().toLowerCase();
    const filtered = allEntries.filter((entry) => {
      if (
        query.status &&
        query.status !== "ALL" &&
        entry.status !== query.status
      ) {
        return false;
      }
      if (
        query.roleTab &&
        query.roleTab !== "ALL" &&
        entry.roleTab !== query.roleTab
      ) {
        return false;
      }
      if (term) {
        const match =
          entry.name.toLowerCase().includes(term) ||
          entry.email.toLowerCase().includes(term) ||
          entry.roleLabel.toLowerCase().includes(term);
        if (!match) return false;
      }
      return true;
    });

    const total = filtered.length;
    const start = (page - 1) * limit;

    return {
      summary,
      catalog: this.getCatalog(),
      data: filtered.slice(start, start + limit),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getAdminDetail(adminId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: adminId, role: Role.ADMIN, deletedAt: null },
      include: {
        profile: true,
        adminAccessProfile: true,
      },
    });
    if (!user) throw new NotFoundException("Admin not found");

    const access = user.adminAccessProfile;
    const isSuperAdmin = access ? access.isSuperAdmin : false;
    const roleTemplate = (access?.roleTemplate ??
      (isSuperAdmin ? "SUPER_ADMIN" : "CONTENT_MANAGER")) as AdminRoleTemplate;
    const preset =
      ADMIN_ROLE_PRESETS[roleTemplate] ?? ADMIN_ROLE_PRESETS.CUSTOM;
    const isSuspended = user.status === AccountStatus.FROZEN;
    const activePerms = isSuspended
      ? []
      : isSuperAdmin
        ? ALL_PERMISSION_KEYS
        : access
          ? access.permissions
          : preset.permissions;

    const activeSet = new Set(activePerms);
    const sections = ADMIN_PERMISSION_SECTIONS.map((sec) => {
      const permissions = sec.permissions.map((p) => ({
        ...p,
        granted: activeSet.has(p.key),
      }));
      return {
        id: sec.id,
        title: sec.title,
        grantedCount: permissions.filter((p) => p.granted).length,
        totalCount: permissions.length,
        permissions,
      };
    });

    const name = this._resolveName(user);
    return {
      id: user.id,
      name,
      initials: this._computeInitials(name),
      email: user.email,
      roleTemplate,
      roleLabel: preset.label,
      isSuperAdmin,
      status: isSuspended ? "SUSPENDED" : "ACTIVE",
      permissionsCount: activePerms.length,
      sectionsCount: sections.filter((s) => s.grantedCount > 0).length,
      joinedAt: user.createdAt,
      lastSeenAt: user.lastSeenAt,
      suspendedAt: access?.suspendedAt ?? null,
      suspendedReason: access?.suspendedReason ?? null,
      suspendedNote: access?.suspendedNote ?? null,
      sections,
    };
  }

  async updatePermissions(
    adminId: string,
    dto: UpdateAdminPermissionsDto,
    actorId: string,
  ) {
    const user = await this.prisma.user.findFirst({
      where: { id: adminId, role: Role.ADMIN, deletedAt: null },
      include: { adminAccessProfile: true },
    });
    if (!user) throw new NotFoundException("Admin not found");
    if (user.adminAccessProfile?.isSuperAdmin) {
      throw new ForbiddenException(
        "Super Administrator permissions cannot be restricted from this panel",
      );
    }

    const sanitized = dto.permissions.filter((p) => ALL_PERMISSION_SET.has(p));

    await this.prisma.$transaction([
      this.prisma.adminAccessProfile.upsert({
        where: { userId: adminId },
        update: { permissions: sanitized },
        create: {
          userId: adminId,
          roleTemplate: "CUSTOM",
          isSuperAdmin: false,
          permissions: sanitized,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "admin.permissions_updated",
          targetType: "user",
          targetId: adminId,
          details: { permissionsCount: sanitized.length },
        },
      }),
    ]);

    return this.getAdminDetail(adminId);
  }

  async changeRole(adminId: string, dto: ChangeAdminRoleDto, actorId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: adminId, role: Role.ADMIN, deletedAt: null },
      include: { adminAccessProfile: true },
    });
    if (!user) throw new NotFoundException("Admin not found");
    if (
      user.adminAccessProfile?.isSuperAdmin &&
      dto.roleTemplate !== "SUPER_ADMIN"
    ) {
      throw new ForbiddenException(
        "Cannot downgrade a Super Administrator from this panel",
      );
    }

    const preset = ADMIN_ROLE_PRESETS[dto.roleTemplate];
    const isSuperAdmin = dto.roleTemplate === "SUPER_ADMIN";
    const nextPermissions =
      isSuperAdmin || dto.replacePermissions
        ? preset.permissions
        : (user.adminAccessProfile?.permissions ?? preset.permissions);

    await this.prisma.$transaction([
      this.prisma.adminAccessProfile.upsert({
        where: { userId: adminId },
        update: {
          roleTemplate: dto.roleTemplate,
          isSuperAdmin,
          permissions: nextPermissions,
        },
        create: {
          userId: adminId,
          roleTemplate: dto.roleTemplate,
          isSuperAdmin,
          permissions: nextPermissions,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "admin.role_changed",
          targetType: "user",
          targetId: adminId,
          details: {
            roleTemplate: dto.roleTemplate,
            replacePermissions: Boolean(dto.replacePermissions),
          },
        },
      }),
    ]);

    return this.getAdminDetail(adminId);
  }

  async suspendAdmin(adminId: string, dto: SuspendAdminDto, actorId: string) {
    if (adminId === actorId) {
      throw new BadRequestException("You cannot suspend your own account");
    }

    const user = await this.prisma.user.findFirst({
      where: { id: adminId, role: Role.ADMIN, deletedAt: null },
      include: { profile: true, adminAccessProfile: true },
    });
    if (!user) throw new NotFoundException("Admin not found");
    if (user.adminAccessProfile?.isSuperAdmin) {
      throw new ForbiddenException(
        "Super Administrator accounts cannot be suspended",
      );
    }

    const now = new Date();
    const reason = dto.reason.trim();
    const internalNote = dto.internalNote?.trim() || null;

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: adminId },
        data: { status: AccountStatus.FROZEN },
      }),
      this.prisma.adminAccessProfile.upsert({
        where: { userId: adminId },
        update: {
          suspendedReason: reason,
          suspendedNote: internalNote,
          suspendedAt: now,
        },
        create: {
          userId: adminId,
          roleTemplate: "CONTENT_MANAGER",
          isSuperAdmin: false,
          permissions: ADMIN_ROLE_PRESETS.CONTENT_MANAGER.permissions,
          suspendedReason: reason,
          suspendedNote: internalNote,
          suspendedAt: now,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "admin.suspended",
          targetType: "user",
          targetId: adminId,
          details: { reason, internalNote },
        },
      }),
    ]);

    await revokeAllSessions(this.prisma, this.redisService, adminId);

    await this.emailService
      .sendNotificationEmail(
        user.email,
        this._resolveName(user),
        "Admin Account Suspended",
        `Your Web3Broadcast administrator account has been suspended. Reason: ${reason}`,
      )
      .catch(() => {});

    return this.getAdminDetail(adminId);
  }

  async unsuspendAdmin(adminId: string, actorId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: adminId, role: Role.ADMIN, deletedAt: null },
      include: { profile: true },
    });
    if (!user) throw new NotFoundException("Admin not found");

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: adminId },
        data: { status: AccountStatus.ACTIVE },
      }),
      this.prisma.adminAccessProfile.upsert({
        where: { userId: adminId },
        update: {
          suspendedReason: null,
          suspendedNote: null,
          suspendedAt: null,
        },
        create: {
          userId: adminId,
          roleTemplate: "CONTENT_MANAGER",
          isSuperAdmin: false,
          permissions: ADMIN_ROLE_PRESETS.CONTENT_MANAGER.permissions,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "admin.unsuspended",
          targetType: "user",
          targetId: adminId,
          details: {},
        },
      }),
    ]);

    await this.emailService
      .sendNotificationEmail(
        user.email,
        this._resolveName(user),
        "Admin Access Reinstated",
        "Your Web3Broadcast administrator account has been unsuspended and your previous permissions have been restored.",
      )
      .catch(() => {});

    return this.getAdminDetail(adminId);
  }

  async inviteAdmin(dto: InviteAdminDto, actorId: string) {
    const normalizedEmail = dto.email.toLowerCase().trim();
    const existingUser = await this.prisma.user.findFirst({
      where: { email: normalizedEmail, deletedAt: null },
      select: { id: true },
    });
    if (existingUser) {
      throw new BadRequestException(
        "An active account already exists with this email",
      );
    }

    const preset = ADMIN_ROLE_PRESETS[dto.roleTemplate];
    const permissions = dto.permissions?.length
      ? dto.permissions.filter((p) => ALL_PERMISSION_SET.has(p))
      : preset.permissions;

    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const invite = await this.prisma.adminInvite.create({
      data: {
        email: normalizedEmail,
        roleTemplate: dto.roleTemplate,
        permissions,
        token,
        invitedById: actorId,
        expiresAt,
      },
    });

    const frontendUrl = this.configService.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );
    const inviteUrl = `${frontendUrl}/admin/accept-invite?token=${token}`;

    await this.emailService
      .sendNotificationEmail(
        normalizedEmail,
        "there",
        `You're invited as ${preset.label} on Web3Broadcast`,
        `An administrator invited you to join the Web3Broadcast admin team as ${preset.label}. This invite expires in 7 days.`,
        inviteUrl,
      )
      .catch(() => {});

    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: "admin.invited",
        targetType: "admin_invite",
        targetId: invite.id,
        details: { email: normalizedEmail, roleTemplate: dto.roleTemplate },
      },
    });

    return {
      id: invite.id,
      email: invite.email,
      roleTemplate: invite.roleTemplate,
      roleLabel: preset.label,
      expiresAt: invite.expiresAt,
    };
  }

  async revokeInvite(inviteId: string, actorId: string) {
    const invite = await this.prisma.adminInvite.findUnique({
      where: { id: inviteId },
    });
    if (!invite) throw new NotFoundException("Admin invite not found");

    await this.prisma.$transaction([
      this.prisma.adminInvite.update({
        where: { id: inviteId },
        data: { revokedAt: new Date() },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId,
          action: "admin.invite_revoked",
          targetType: "admin_invite",
          targetId: inviteId,
          details: { email: invite.email },
        },
      }),
    ]);

    return { id: inviteId, revoked: true };
  }

  private _countActiveSections(perms: string[]): number {
    const set = new Set(perms);
    return ADMIN_PERMISSION_SECTIONS.filter((sec) =>
      sec.permissions.some((p) => set.has(p.key)),
    ).length;
  }

  private _resolveName(user: {
    email: string;
    profile: {
      firstName: string | null;
      lastName: string | null;
      displayName: string | null;
      username: string | null;
    } | null;
  }): string {
    const full =
      `${user.profile?.firstName ?? ""} ${user.profile?.lastName ?? ""}`.trim();
    return (
      user.profile?.displayName?.trim() ||
      full ||
      user.profile?.username?.trim() ||
      user.email.split("@")[0]
    );
  }

  private _computeInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }
}
