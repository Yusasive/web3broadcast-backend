import { ForbiddenException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

export type WorkspaceRole = "ADMIN" | "EDITOR" | "VIEWER";

export interface WorkspaceContext {
  ownerId: string;
  ownerRole: string;
  ownerEmail: string;
  role: WorkspaceRole;
}

/** Areas of the API a team member can work in on the project owner's behalf. */
const WORKSPACE_AREAS = [
  "project-owner",
  "articles",
  "airdrops",
  "jobs",
  "ambassador-programs",
  "projects",
  "comment-settings",
  "storage",
];

/** Only the real owner may do these, whatever the team role. */
const OWNER_ONLY: { method?: string; prefix: string }[] = [
  { prefix: "project-owner/project/transfer" },
  { prefix: "project-owner/project/team-invites" },
  { prefix: "project-owner/team" },
  { prefix: "project-owner/project/restore" },
  { method: "DELETE", prefix: "project-owner/project" },
];

/** Needs at least an admin. */
const ADMIN_ONLY = [
  "project-owner/project/publish",
  "project-owner/project/unpublish",
  "project-owner/project/offline",
  "project-owner/project/online",
];

@Injectable()
export class WorkspaceAccessService {
  constructor(private prisma: PrismaService) {}

  /**
   * The route after the global API prefix, in canonical form. Express matches routes case-insensitively and
   * tolerates trailing slashes and dot segments, so every check here runs on the lowercased, normalized path.
   */
  private route(originalUrl: string, prefix: string): string {
    const raw = originalUrl.split("?")[0].split("#")[0];
    const segments: string[] = [];
    for (const seg of raw.toLowerCase().split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") segments.pop();
      else segments.push(seg);
    }
    const path = segments.join("/");
    const p = prefix.toLowerCase().replace(/^\/+|\/+$/g, "");
    return p && path.startsWith(`${p}/`) ? path.slice(p.length + 1) : path;
  }

  /** Whether the workspace header applies to this route at all. Everything else (messages, settings...) stays personal. */
  appliesTo(route: string) {
    return WORKSPACE_AREAS.some(
      (a) => route === a || route.startsWith(`${a}/`),
    );
  }

  private startsWith(route: string, prefix: string) {
    return route === prefix || route.startsWith(`${prefix}/`);
  }

  /**
   * @param routePath the matched route pattern (`req.route.path`) when available, else the request URL.
   *   The pattern is what actually selects the handler, so it can't be dodged with URL tricks.
   */
  async resolve(
    userId: string,
    ownerId: string,
    method: string,
    routePath: string,
    apiPrefix: string,
  ): Promise<WorkspaceContext | null> {
    const route = this.route(routePath, apiPrefix);
    if (!this.appliesTo(route)) return null;

    const member = await this.prisma.projectTeamMember.findFirst({
      where: {
        userId,
        accessRole: { not: null },
        project: { ownerId, deletedAt: null },
      },
      select: { accessRole: true },
    });
    if (!member?.accessRole)
      throw new ForbiddenException("You don't have access to this workspace");
    const role = member.accessRole as WorkspaceRole;

    const owner = await this.prisma.user.findFirst({
      where: { id: ownerId, deletedAt: null, status: "ACTIVE" },
      select: { role: true, email: true },
    });
    if (!owner) throw new ForbiddenException("This workspace is not available");

    const m = method.toUpperCase();
    const read = m === "GET" || m === "HEAD" || m === "OPTIONS";
    if (
      OWNER_ONLY.some(
        (r) =>
          (!r.method || r.method === m) && this.startsWith(route, r.prefix),
      )
    ) {
      throw new ForbiddenException("Only the project owner can do this");
    }
    if (!read) {
      if (role === "VIEWER")
        throw new ForbiddenException("Viewers have read-only access");
      if (role === "EDITOR") {
        if (m === "DELETE")
          throw new ForbiddenException(
            "Editors can create and edit, but not delete",
          );
        if (ADMIN_ONLY.some((p) => this.startsWith(route, p))) {
          throw new ForbiddenException("This needs an admin");
        }
      }
    }
    return { ownerId, ownerRole: owner.role, ownerEmail: owner.email, role };
  }

  /** Workspaces the person can switch to. */
  async listFor(userId: string) {
    const rows = await this.prisma.projectTeamMember.findMany({
      where: {
        userId,
        accessRole: { not: null },
        project: {
          deletedAt: null,
          owner: { deletedAt: null, status: "ACTIVE" },
        },
      },
      select: {
        accessRole: true,
        project: {
          select: {
            id: true,
            name: true,
            slug: true,
            logoKey: true,
            logoEmoji: true,
            ownerId: true,
          },
        },
      },
    });
    return rows.map((r) => ({
      ownerId: r.project.ownerId,
      projectId: r.project.id,
      projectName: r.project.name,
      slug: r.project.slug,
      logoKey: r.project.logoKey,
      logoEmoji: r.project.logoEmoji,
      role: r.accessRole,
    }));
  }

  audit(actorId: string, ownerId: string, method: string, route: string) {
    if (["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase())) return;
    this.prisma.auditLog
      .create({
        data: {
          actorId,
          action: "WORKSPACE_ACTION",
          targetType: "USER",
          targetId: ownerId,
          details: { method: method.toUpperCase(), route } as any,
        },
      })
      .catch(() => {});
  }
}
