import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "../notifications/notifications.service";
import { EmailService } from "../email/email.service";
import { WebAuthnService } from "../../common/webauthn/webauthn.service";
import { createHash, randomBytes } from "crypto";

const FAIL_LIMIT = 5;
const FAIL_WINDOW_S = 15 * 60;

/** Passwords, sessions and profile completeness. */
@Injectable()
export class AccountSecurityService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private config: ConfigService,
    private notifications: NotificationsService,
    private email: EmailService,
    private webauthn: WebAuthnService,
  ) {}

  // ─── Sessions ─────────────────────────────────────────────────────────────

  /** Browser, system and device type from a user-agent string. */
  private describe(ua?: string | null) {
    const s = ua ?? "";
    const browser = /Edg\//.test(s)
      ? "Edge"
      : /OPR\/|Opera/.test(s)
        ? "Opera"
        : /Firefox\//.test(s)
          ? "Firefox"
          : /Chrome\//.test(s)
            ? "Chrome"
            : /Safari\//.test(s)
              ? "Safari"
              : null;
    const version = browser
      ? (new RegExp(
          `${browser === "Edge" ? "Edg" : browser === "Safari" ? "Version" : browser}/(\\d+)`,
        ).exec(s)?.[1] ?? null)
      : null;
    const os = /Windows/.test(s)
      ? "Windows"
      : /iPhone|iPad|iPod/.test(s)
        ? "iOS"
        : /Android/.test(s)
          ? "Android"
          : /Mac OS X|Macintosh/.test(s)
            ? "macOS"
            : /Linux/.test(s)
              ? "Linux"
              : null;
    const type = /iPad|Tablet/.test(s)
      ? "tablet"
      : /Mobi|iPhone|Android/.test(s)
        ? "mobile"
        : "desktop";
    const device = /iPhone/.test(s)
      ? "iPhone"
      : /iPad/.test(s)
        ? "iPad"
        : /Android/.test(s)
          ? "Android phone"
          : os === "macOS"
            ? "Mac"
            : os === "Windows"
              ? "Windows PC"
              : os === "Linux"
                ? "Linux PC"
                : "Unknown device";
    return {
      device,
      browser: browser
        ? `${browser}${version ? ` ${version}` : ""}`
        : "Unknown browser",
      os,
      deviceType: type,
      label: `${device} — ${browser ? `${browser}${version ? ` ${version}` : ""}` : "Unknown browser"}`,
    };
  }

  private maskIp(ip?: string | null) {
    if (!ip) return null;
    if (ip.includes(".")) return ip.replace(/\.\d+$/, ".x");
    return ip.split(":").slice(0, 3).join(":") + ":…";
  }

  async listSessions(userId: string, currentJti?: string) {
    const rows = await this.prisma.session.findMany({
      where: { userId, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({
      id: r.id,
      ...this.describe(r.userAgent),
      ipAddress: this.maskIp(r.ipAddress),
      location: [r.city, r.country].filter(Boolean).join(", ") || null,
      city: r.city,
      country: r.country,
      // The session row is replaced every time the token refreshes, so its age is the last activity.
      lastActiveAt: r.createdAt,
      current: !!currentJti && r.jti === currentJti,
      expiresAt: r.expiresAt,
    }));
  }

  /** Ends sessions and makes their access tokens stop working straight away. */
  private async endSessions(where: {
    userId: string;
    id?: string;
    jti?: { not: string };
  }) {
    const rows = await this.prisma.session.findMany({
      where,
      select: { id: true, jti: true },
    });
    if (!rows.length) return 0;
    await this.prisma.session.deleteMany({
      where: { id: { in: rows.map((r) => r.id) } },
    });
    // Access tokens live a short time; blacklist each until it would expire anyway.
    const ttl = 60 * 60;
    await Promise.all(
      rows
        .filter((r) => r.jti)
        .map((r) => this.redis.blacklistToken(r.jti!, ttl)),
    );
    return rows.length;
  }

  async revokeSession(userId: string, sessionId: string, currentJti?: string) {
    const s = await this.prisma.session.findFirst({
      where: { id: sessionId, userId },
      select: { jti: true },
    });
    if (!s) throw new NotFoundException("Session not found");
    if (currentJti && s.jti === currentJti) {
      throw new BadRequestException(
        "This is the device you're using. Log out instead.",
      );
    }
    await this.endSessions({ userId, id: sessionId });
    return { revoked: 1 };
  }

  async revokeOtherSessions(userId: string, currentJti?: string) {
    const revoked = await this.endSessions({
      userId,
      ...(currentJti && { jti: { not: currentJti } }),
    });
    return { revoked };
  }

  // ─── Password ─────────────────────────────────────────────────────────────

  async changePassword(
    userId: string,
    currentJti: string | undefined,
    currentPassword: string,
    newPassword: string,
  ) {
    const failKey = `pwchange:fail:${userId}`;
    const fails = parseInt((await this.redis.get(failKey)) ?? "0", 10);
    if (fails >= FAIL_LIMIT) {
      throw new HttpException(
        "Too many incorrect attempts. Try again in a few minutes.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        profile: { select: { username: true, firstName: true } },
      },
    });
    if (!user) throw new NotFoundException("User not found");

    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      await this.redis.set(failKey, String(fails + 1), FAIL_WINDOW_S);
      throw new ForbiddenException("Your current password is incorrect");
    }
    await this.redis.del(failKey);

    this.assertStrong(newPassword, user.email, user.profile?.username);
    if (await bcrypt.compare(newPassword, user.passwordHash)) {
      throw new BadRequestException(
        "Choose a password you haven't used for this account",
      );
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(newPassword, 12) },
    });
    // Anyone else signed in with the old password is signed out.
    const loggedOut = await this.endSessions({
      userId,
      ...(currentJti && { jti: { not: currentJti } }),
    });

    this.notifications
      .notify(
        userId,
        "PASSWORD_CHANGES",
        "Your password was changed",
        "If this wasn't you, reset your password and contact support right away.",
      )
      .catch(() => {});
    return { changed: true, otherSessionsEnded: loggedOut };
  }

  private assertStrong(
    password: string,
    email: string,
    username?: string | null,
  ) {
    const lower = password.toLowerCase();
    const local = email.split("@")[0].toLowerCase();
    if (lower.includes(local) && local.length >= 4)
      throw new BadRequestException("Password can't contain your email");
    if (
      username &&
      username.length >= 4 &&
      lower.includes(username.toLowerCase())
    ) {
      throw new BadRequestException("Password can't contain your username");
    }
    if (/^(.)\1+$/.test(password))
      throw new BadRequestException("Password is too repetitive");
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) =>
      r.test(password),
    ).length;
    if (classes < 2 && password.length < 16) {
      throw new BadRequestException(
        "Mix letters, numbers or symbols, or use a longer passphrase",
      );
    }
  }

  // ─── Profile completeness ─────────────────────────────────────────────────

  async completeness(userId: string) {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { profile: true },
    });
    const p = u?.profile;
    const checks = [
      {
        key: "avatar",
        label: "Profile photo",
        done: !!(p?.avatarKey || p?.avatarColor),
      },
      {
        key: "name",
        label: "Full name",
        done: !!(p?.firstName && p?.lastName),
      },
      { key: "username", label: "Username", done: !!p?.username },
      { key: "title", label: "Professional title", done: !!p?.publisherTitle },
      { key: "bio", label: "Short bio", done: !!p?.bio },
      { key: "location", label: "Location", done: !!p?.location },
      { key: "website", label: "Website", done: !!p?.website },
      {
        key: "social",
        label: "A social link",
        done: !!(
          p?.twitter ||
          p?.linkedin ||
          p?.telegram ||
          p?.discord ||
          p?.github ||
          p?.medium
        ),
      },
    ];
    const done = checks.filter((c) => c.done).length;
    const missing = checks.filter((c) => !c.done);
    return {
      score: Math.round((done / checks.length) * 100),
      missingCount: missing.length,
      missing,
      checks,
    };
  }

  // ─── Second-factor methods ────────────────────────────────────────────────

  async enabledMethods(userId: string) {
    const [u, keys] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          totpEnabled: true,
          emailOtpEnabled: true,
          preferredMfaMethod: true,
        },
      }),
      this.webauthn.list(userId),
    ]);
    return {
      enabled: {
        AUTHENTICATOR: u.totpEnabled,
        HARDWARE_KEY: keys.length > 0,
        EMAIL: u.emailOtpEnabled,
      } as Record<string, boolean>,
      preferred: u.preferredMfaMethod,
      keys,
    };
  }

  /** Keeps the preferred method pointing at one that is actually turned on. */
  async recomputePreferred(userId: string) {
    const { enabled, preferred } = await this.enabledMethods(userId);
    if (preferred && enabled[preferred]) return preferred;
    const next =
      (["AUTHENTICATOR", "HARDWARE_KEY", "EMAIL"] as const).find(
        (m) => enabled[m],
      ) ?? null;
    await this.prisma.user.update({
      where: { id: userId },
      data: { preferredMfaMethod: next },
    });
    return next;
  }

  async setPreferred(userId: string, method: string) {
    const { enabled } = await this.enabledMethods(userId);
    if (!enabled[method])
      throw new BadRequestException("Turn that method on first");
    await this.prisma.user.update({
      where: { id: userId },
      data: { preferredMfaMethod: method },
    });
    return this.methodsOverview(userId);
  }

  async methodsOverview(userId: string) {
    const { enabled, preferred, keys } = await this.enabledMethods(userId);
    return {
      preferred: preferred && enabled[preferred] ? preferred : null,
      methods: [
        {
          id: "AUTHENTICATOR",
          label: "Authenticator app",
          enabled: enabled.AUTHENTICATOR,
          available: true,
        },
        {
          id: "HARDWARE_KEY",
          label: "Hardware key",
          enabled: enabled.HARDWARE_KEY,
          available: true,
          keys,
        },
        {
          id: "EMAIL",
          label: "Email verification",
          enabled: enabled.EMAIL,
          available: true,
        },
        {
          id: "SMS",
          label: "SMS / text message",
          enabled: false,
          available: false,
          reason: "Not available yet",
        },
      ],
      // A lost key shouldn't lock anyone out.
      advice:
        enabled.HARDWARE_KEY && keys.length < 2
          ? "Register a second key or keep another method turned on as a backup."
          : null,
    };
  }

  /** Adding or removing a key re-checks the password first. */
  async assertPassword(userId: string, password: string) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!(await bcrypt.compare(password, u.passwordHash)))
      throw new ForbiddenException("Incorrect password");
  }

  // ─── Change email ─────────────────────────────────────────────────────────

  private sha(v: string) {
    return createHash("sha256").update(v).digest("hex");
  }

  private frontend() {
    return this.config
      .get<string>("FRONTEND_URL", "http://localhost:5173")
      .replace(/\/$/, "");
  }

  /**
   * Starts an email change: a confirmation link goes to the NEW address, and the OLD address is told.
   * Nothing changes until the link is opened.
   */
  async requestEmailChange(
    userId: string,
    newEmailRaw: string,
    password: string,
  ) {
    const newEmail = newEmailRaw.trim().toLowerCase();
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        email: true,
        role: true,
        passwordHash: true,
        profile: { select: { firstName: true, projectWebsite: true } },
      },
    });
    if (!(await bcrypt.compare(password, user.passwordHash)))
      throw new ForbiddenException("Incorrect password");
    if (newEmail === user.email.toLowerCase())
      throw new BadRequestException("That's already your email");

    const recent = await this.prisma.emailChangeRequest.count({
      where: {
        userId,
        createdAt: { gt: new Date(Date.now() - 24 * 3_600_000) },
      },
    });
    if (recent >= 3)
      throw new HttpException(
        "Too many email change requests today. Try again tomorrow.",
        HttpStatus.TOO_MANY_REQUESTS,
      );

    // Project owners must use an address on their project's domain, as at sign-up.
    if (user.role === "PROJECT_OWNER" && user.profile?.projectWebsite) {
      try {
        const domain = new URL(user.profile.projectWebsite).hostname.replace(
          /^www\./,
          "",
        );
        if (newEmail.split("@")[1] !== domain) {
          throw new BadRequestException(
            `Email domain must match your project website domain (${domain})`,
          );
        }
      } catch (e) {
        if (e instanceof BadRequestException) throw e;
      }
    }

    const taken = await this.prisma.user.findFirst({
      where: { email: { equals: newEmail, mode: "insensitive" } },
      select: { id: true },
    });
    if (taken) throw new BadRequestException("That email can't be used");

    // A new request replaces any earlier one.
    await this.prisma.emailChangeRequest.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    const token = randomBytes(32).toString("hex");
    await this.prisma.emailChangeRequest.create({
      data: {
        userId,
        newEmail,
        tokenHash: this.sha(token),
        expiresAt: new Date(Date.now() + 24 * 3_600_000),
      },
    });

    const name = user.profile?.firstName ?? "there";
    await this.email.sendNotificationEmail(
      newEmail,
      name,
      "Confirm your new email",
      "Confirm this address to use it for your Web3Broadcast account. The link works for 24 hours.",
      `${this.frontend()}/settings/email/confirm?token=${token}`,
    );
    this.email
      .sendNotificationEmail(
        user.email,
        name,
        "Email change requested",
        `Someone asked to change your account email to ${newEmail}. If this wasn't you, change your password now.`,
      )
      .catch(() => {});
    return { pending: true, newEmail, expiresInHours: 24 };
  }

  async pendingEmailChange(userId: string) {
    const r = await this.prisma.emailChangeRequest.findFirst({
      where: { userId, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
    return r
      ? { pending: true, newEmail: r.newEmail, expiresAt: r.expiresAt }
      : { pending: false };
  }

  async cancelEmailChange(userId: string) {
    await this.prisma.emailChangeRequest.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    return { cancelled: true };
  }

  /** Opened from the link in the email. Switches the address, signs out every device and tells the old address. */
  async confirmEmailChange(token: string) {
    const r = await this.prisma.emailChangeRequest.findUnique({
      where: { tokenHash: this.sha(token) },
      include: { user: { select: { id: true, email: true, deletedAt: true } } },
    });
    if (!r || r.usedAt || r.expiresAt < new Date() || r.user.deletedAt) {
      throw new BadRequestException("This link is invalid or has expired");
    }
    const oldEmail = r.user.email;
    try {
      await this.prisma.$transaction([
        this.prisma.emailChangeRequest.update({
          where: { id: r.id },
          data: { usedAt: new Date() },
        }),
        this.prisma.user.update({
          where: { id: r.userId },
          data: { email: r.newEmail },
        }),
      ]);
    } catch (e) {
      if ((e as { code?: string }).code === "P2002")
        throw new BadRequestException("That email can't be used");
      throw e;
    }
    // New email, new sign-in everywhere.
    const rows = await this.prisma.session.findMany({
      where: { userId: r.userId },
      select: { jti: true },
    });
    await this.prisma.session.deleteMany({ where: { userId: r.userId } });
    await Promise.all(
      rows
        .filter((x) => x.jti)
        .map((x) => this.redis.blacklistToken(x.jti!, 3600)),
    );
    this.email
      .sendNotificationEmail(
        oldEmail,
        "there",
        "Your email was changed",
        `The email for your account is now ${r.newEmail}. If this wasn't you, contact support immediately.`,
      )
      .catch(() => {});
    return { changed: true, email: r.newEmail };
  }
}
