import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
  Logger,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import { v4 as uuidv4 } from "uuid";
import { randomBytes, createHash, randomInt } from "crypto";
import * as OTPAuth from "otpauth";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { EmailService } from "../email/email.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  RegisterDto,
  RegisterResearcherDto,
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from "./dto";
import { SELF_REGISTER_ROLES } from "./dto/auth.dto";
import {
  revokeAllSessions,
  revokeSessionTokens,
  SIGNED_IN_ELSEWHERE,
} from "../../common/auth/session-revocation";
import { describeUserAgent } from "../../common/utils";
import { Role, AccountStatus, Prisma, User } from "@prisma/client";
import { GeoIpService, GeoPlace } from "../../common/geoip/geoip.service";
import { WebAuthnService } from "../../common/webauthn/webauthn.service";
import { IpBlocklistService } from "../../common/security/ip-blocklist.service";

export type MfaMethod = "AUTHENTICATOR" | "EMAIL" | "HARDWARE_KEY";
const MFA_TTL_S = 300;
const LOGIN_LOCK_S = 900;
/** Failed sign-ins from one IP for one email before that pair is locked. */
const LOGIN_PAIR_MAX_FAILS = 5;
/** Failed sign-ins for one email from anywhere before the email is locked (distributed brute force). */
const LOGIN_EMAIL_MAX_FAILS = 50;

export interface LoginContext {
  ip?: string;
  userAgent?: string;
  headers?: Record<string, string | string[] | undefined>;
  geo?: GeoPlace;
}

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  /** When the refresh token (and so the sign-in) ends; the cookie's lifetime matches it. */
  refreshExpiresAt: Date;
  user: Record<string, unknown>;
}

/**
 * How long a sign-in lasts per role, counted from sign-in (not extended by activity).
 * Override with REFRESH_EXPIRY_<ROLE>, e.g. REFRESH_EXPIRY_PROJECT_OWNER=5h. Roles not listed use JWT_REFRESH_EXPIRY.
 */
const DEFAULT_REFRESH_EXPIRY_BY_ROLE: Partial<Record<Role, string>> = {
  [Role.PROJECT_OWNER]: "5h",
  [Role.INDIVIDUAL]: "3d",
};

export interface MfaChallenge {
  mfaRequired: true;
  mfaToken: string;
  methods: MfaMethod[];
  preferred: MfaMethod;
  expiresInSeconds: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private redisService: RedisService,
    private emailService: EmailService,
    private notificationsService: NotificationsService,
    private geo: GeoIpService,
    private webauthn: WebAuthnService,
    private ipBlocklist: IpBlocklistService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();
    // Second line of defence: callers other than the HTTP DTO (e.g. quiz sign-up) reach this too.
    const role = dto.role ?? Role.INDIVIDUAL;
    if (!SELF_REGISTER_ROLES.includes(role)) {
      throw new BadRequestException("This role can't be chosen at sign-up");
    }

    // Check existing user (ignore soft-deleted accounts)
    const existing = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
    });
    if (existing) {
      throw new ConflictException("An account with this email already exists");
    }

    await this.checkEmailDeletionCooldown(email);

    // Archive the previous soft-deleted account for this email so admins retain access
    const previousAccount = await this.prisma.user.findFirst({
      where: { originalEmail: email, deletedAt: { not: null } },
    });
    if (previousAccount) {
      await this.prisma.user.update({
        where: { id: previousAccount.id },
        data: { status: AccountStatus.ARCHIVED },
      });
    }

    // Validate project owner email domain
    if (role === Role.PROJECT_OWNER) {
      if (!dto.projectWebsite) {
        throw new BadRequestException(
          "Project website is required for project owner registration",
        );
      }
      this.validateProjectOwnerEmail(email, dto.projectWebsite);
    }

    // Hash password
    const passwordHash = await bcrypt.hash(dto.password, 12);

    // Create user + profile
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        role,
        status: AccountStatus.PENDING_VERIFICATION,
        profile: {
          create: {
            firstName: dto.firstName,
            lastName: dto.lastName,
            displayName: `${dto.firstName} ${dto.lastName}`,
            projectWebsite: dto.projectWebsite,
          },
        },
      },
      include: { profile: true },
    });

    // Generate email verification token
    const verificationToken = randomBytes(32).toString("hex");
    await this.prisma.emailVerification.create({
      data: {
        userId: user.id,
        token: verificationToken,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
      },
    });

    // Send verification email via queue
    const frontendUrl = this.configService.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );
    const verifyUrl = `${frontendUrl}/verify-email?token=${verificationToken}`;
    await this.emailService.sendVerificationEmail(
      user.email,
      user.profile?.firstName || "User",
      verifyUrl,
    );

    return {
      message:
        "Registration successful. Please check your email to verify your account.",
      userId: user.id,
    };
  }

  async registerResearcher(dto: RegisterResearcherDto) {
    const email = dto.email.toLowerCase().trim();

    // Validate invite token
    const invite = await this.prisma.researcherInvite.findUnique({
      where: { token: dto.inviteToken },
    });
    if (!invite) {
      throw new BadRequestException("Invalid invite token");
    }
    if (invite.usedAt) {
      throw new BadRequestException("Invite token has already been used");
    }
    if (invite.expiresAt < new Date()) {
      throw new BadRequestException("Invite token has expired");
    }
    if (invite.email.toLowerCase() !== email) {
      throw new BadRequestException(
        "Email address does not match the invitation",
      );
    }

    const existing = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
    });
    if (existing) {
      throw new ConflictException("An account with this email already exists");
    }

    await this.checkEmailDeletionCooldown(email);

    let educationData: unknown = [];
    try {
      educationData = JSON.parse(dto.education);
    } catch {
      throw new BadRequestException(
        "Invalid education format — must be a JSON array",
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const verificationToken = randomBytes(32).toString("hex");
    // The invite is claimed in the same transaction that creates the account, so it can only ever be used once.
    const user = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.researcherInvite.updateMany({
        where: { token: dto.inviteToken, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (!claimed.count) {
        throw new BadRequestException("Invite token has already been used");
      }
      const created = await tx.user.create({
        data: {
          email,
          passwordHash,
          role: Role.RESEARCHER,
          status: AccountStatus.PENDING_VERIFICATION,
          profile: {
            create: {
              firstName: dto.fullName.split(" ")[0],
              lastName: dto.fullName.split(" ").slice(1).join(" ") || "",
              displayName: dto.fullName,
              bio: dto.bio,
              country: dto.country,
            },
          },
          researcherProfile: {
            create: {
              fullName: dto.fullName,
              biography: dto.bio,
              affiliation: dto.affiliation,
              orcid: dto.orcid,
              education: educationData as Prisma.InputJsonValue,
            },
          },
        },
      });
      await tx.emailVerification.create({
        data: {
          userId: created.id,
          token: verificationToken,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
      return created;
    });

    const frontendUrl = this.configService.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );
    const verifyUrl = `${frontendUrl}/verify-email?token=${verificationToken}`;
    await this.emailService.sendVerificationEmail(
      user.email,
      dto.fullName.split(" ")[0],
      verifyUrl,
    );

    return {
      message:
        "Researcher registration successful. Please check your email to verify your account.",
      userId: user.id,
    };
  }

  async verifyEmail(token: string) {
    const verification = await this.prisma.emailVerification.findUnique({
      where: { token },
    });

    if (!verification) {
      throw new BadRequestException("Invalid verification token");
    }
    if (verification.usedAt) {
      throw new BadRequestException("Token has already been used");
    }
    if (verification.expiresAt < new Date()) {
      throw new BadRequestException("Verification token has expired");
    }

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.user.update({
        where: { id: verification.userId },
        data: { status: AccountStatus.ACTIVE, isVerified: true },
      });
      await tx.emailVerification.update({
        where: { id: verification.id },
        data: { usedAt: new Date() },
      });
    });

    return { message: "Email verified successfully" };
  }

  async resendVerificationEmail(email: string) {
    if (!email) {
      throw new BadRequestException("Email is required");
    }
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: { profile: true },
    });

    if (!user)
      return {
        message: "If the account exists, a verification email has been sent.",
      };
    if (user.status !== AccountStatus.PENDING_VERIFICATION) {
      return { message: "Account is already verified." };
    }

    const verificationToken = randomBytes(32).toString("hex");
    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.emailVerification.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { expiresAt: new Date() },
      });
      await tx.emailVerification.create({
        data: {
          userId: user.id,
          token: verificationToken,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
    });

    // Send email via queue
    const frontendUrl = this.configService.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );
    const verifyUrl = `${frontendUrl}/verify-email?token=${verificationToken}`;
    await this.emailService.sendVerificationEmail(
      user.email,
      user.profile?.firstName || "User",
      verifyUrl,
    );

    return {
      message: "If the account exists, a verification email has been sent.",
    };
  }

  async login(
    dto: LoginDto,
    ctx: LoginContext = {},
  ): Promise<LoginResult | MfaChallenge> {
    ctx = { ...ctx, geo: ctx.geo ?? this.geo.lookup(ctx.ip, ctx.headers) };
    const email = dto.email.toLowerCase().trim();

    // Brute-force protection. Failures are counted per email+IP (tight) and per email across all IPs (loose),
    // so one attacker can't lock a victim out with a handful of bad passwords, but a spread-out attack still stops.
    const ip = (ctx.ip ?? "unknown").slice(0, 64);
    await this.ipBlocklist.assertIpNotBlocked(ip);
    const pairLockKey = `login:lock:${email}:${ip}`;
    const pairFailKey = `login:fail:${email}:${ip}`;
    const emailLockKey = `login:lock:${email}`;
    const emailFailKey = `login:fail-all:${email}`;
    const [pairLocked, emailLocked] = await Promise.all([
      this.redisService.get(pairLockKey),
      this.redisService.get(emailLockKey),
    ]);
    if (pairLocked || emailLocked) {
      throw new ForbiddenException(
        "Too many failed sign-in attempts. Try again later.",
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { profile: true },
      omit: { passwordHash: false, totpSecret: false },
    });

    // Always run bcrypt so response time doesn't reveal whether the email exists.
    const passwordValid = await bcrypt.compare(
      dto.password,
      user?.passwordHash || (await this.dummyHash()),
    );
    if (!user || !passwordValid) {
      await this.recordLoginFailure(
        pairFailKey,
        pairLockKey,
        LOGIN_PAIR_MAX_FAILS,
      );
      await this.recordLoginFailure(
        emailFailKey,
        emailLockKey,
        LOGIN_EMAIL_MAX_FAILS,
      );
      throw new UnauthorizedException("Invalid email or password");
    }
    await Promise.all([
      this.redisService.del(pairFailKey),
      this.redisService.del(emailFailKey),
    ]);

    // Account status is only revealed to someone who knows the password.
    if (user.status === AccountStatus.PENDING_VERIFICATION) {
      throw new ForbiddenException(
        "Please verify your email before logging in",
      );
    }
    if (user.status === AccountStatus.FROZEN) {
      throw new ForbiddenException("Your account has been suspended");
    }
    // Accounts the owner deactivated, or deleted less than 30 days ago, come back when they sign in.
    const selfDeactivated =
      user.status === AccountStatus.DEACTIVATED &&
      !user.deletedAt &&
      !!user.deactivatedAt;
    const inDeletionWindow =
      !!user.deletedAt &&
      !user.purgedAt &&
      Date.now() - user.deletedAt.getTime() < 30 * 24 * 3_600_000;
    if (
      user.status === AccountStatus.DEACTIVATED &&
      !selfDeactivated &&
      !inDeletionWindow
    ) {
      throw new ForbiddenException("Your account has been deactivated");
    }
    if (user.deletedAt && !inDeletionWindow) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const needsRestore = selfDeactivated || inDeletionWindow;

    // Admin accounts require TOTP when ADMIN_REQUIRE_2FA is enabled (default: true in production, false in dev)
    if (user.role === Role.ADMIN) {
      if (!user.totpEnabled) {
        if (this.isAdmin2faRequired()) {
          throw new ForbiddenException(
            "Admin accounts require two-factor authentication. Enable 2FA in your security settings before logging in.",
          );
        }
      } else {
        if (!dto.totpCode) {
          return this.startMfaChallenge(
            user,
            ["AUTHENTICATOR"],
            ctx,
            needsRestore,
          );
        }
        if (!(await this.checkTotp(user.id, user.totpSecret!, dto.totpCode))) {
          throw new UnauthorizedException("Invalid TOTP code");
        }
        return this.finishLogin(user, ctx, needsRestore);
      }
    }

    // Everyone else: if they turned on a second factor, ask for it before issuing any tokens.
    const methods = await this.mfaMethods(user);
    if (methods.length) {
      if (dto.totpCode && methods.includes("AUTHENTICATOR")) {
        if (!(await this.checkTotp(user.id, user.totpSecret!, dto.totpCode))) {
          throw new UnauthorizedException("Invalid TOTP code");
        }
        return this.finishLogin(user, ctx, needsRestore);
      }
      return this.startMfaChallenge(user, methods, ctx, needsRestore);
    }
    return this.finishLogin(user, ctx, needsRestore);
  }

  private dummyHashPromise?: Promise<string>;

  /** A real bcrypt hash to compare against when the account doesn't exist (constant-time sign-in). */
  private dummyHash(): Promise<string> {
    this.dummyHashPromise ??= bcrypt.hash(randomBytes(16).toString("hex"), 12);
    return this.dummyHashPromise;
  }

  private async recordLoginFailure(
    failKey: string,
    lockKey: string,
    max: number,
  ) {
    const count =
      parseInt((await this.redisService.get(failKey)) || "0", 10) + 1;
    if (count >= max) {
      await this.redisService.set(lockKey, "1", LOGIN_LOCK_S);
      await this.redisService.del(failKey);
    } else {
      await this.redisService.set(failKey, String(count), LOGIN_LOCK_S);
    }
  }

  private isAdmin2faRequired(): boolean {
    const raw = this.configService.get<boolean | string>("ADMIN_REQUIRE_2FA");
    if (typeof raw === "boolean") return raw;
    if (typeof raw === "string" && raw.trim() !== "") {
      return raw.trim().toLowerCase() === "true";
    }
    return this.configService.get<string>("NODE_ENV") === "production";
  }

  private async mfaMethods(
    user: Pick<User, "id" | "totpEnabled" | "emailOtpEnabled">,
  ) {
    const methods: MfaMethod[] = [];
    if (user.totpEnabled) methods.push("AUTHENTICATOR");
    if (await this.webauthn.hasKeys(user.id)) methods.push("HARDWARE_KEY");
    if (user.emailOtpEnabled) methods.push("EMAIL");
    return methods;
  }

  private sha(v: string) {
    return createHash("sha256").update(v).digest("hex");
  }

  /** Issues tokens after every check has passed. Brings back a deactivated or recently deleted account. */
  private async finishLogin(
    user: Awaited<ReturnType<AuthService["findForLogin"]>>,
    ctx: LoginContext,
    needsRestore: boolean,
  ): Promise<LoginResult> {
    if (needsRestore) {
      await this.restoreAccount(user.id);
      user.status = AccountStatus.ACTIVE;
    }
    // One session per account: this sign-in replaces any other.
    const { accessToken, refreshToken, refreshExpiresAt, replacedSessions } =
      await this.generateTokens(user, ctx, undefined, { exclusive: true });

    // Fire login alert if user has it enabled (non-blocking)
    this._maybeFireLoginAlert(user, ctx, replacedSessions).catch(
      (err: unknown) => {
        this.logger.warn("Login alert failed to send", (err as Error)?.message);
      },
    );

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.profile?.firstName,
        lastName: user.profile?.lastName,
        displayName: user.profile?.displayName,
        avatarKey: user.profile?.avatarKey,
        isVerified: user.isVerified,
        badgeType: user.badgeType,
      },
    };
  }

  private findForLogin(userId: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { profile: true },
      omit: { passwordHash: false, totpSecret: false },
    });
  }

  private async startMfaChallenge(
    user: User & { profile?: { firstName?: string | null } | null },
    methods: MfaMethod[],
    ctx: LoginContext,
    needsRestore: boolean,
  ): Promise<MfaChallenge> {
    const mfaToken = randomBytes(24).toString("hex");
    await this.redisService.set(
      `mfa:login:${this.sha(mfaToken)}`,
      JSON.stringify({
        userId: user.id,
        needsRestore,
        ctx: { ip: ctx.ip, userAgent: ctx.userAgent, geo: ctx.geo },
        attempts: 0,
      }),
      MFA_TTL_S,
    );
    const preferred = (
      methods.includes(user.preferredMfaMethod as MfaMethod)
        ? user.preferredMfaMethod
        : methods[0]
    ) as MfaMethod;
    if (preferred === "EMAIL")
      await this.sendLoginEmailCode(mfaToken).catch(() => {});
    return {
      mfaRequired: true,
      mfaToken,
      methods,
      preferred,
      expiresInSeconds: MFA_TTL_S,
    };
  }

  private async pending(mfaToken: string) {
    const raw = await this.redisService.get(`mfa:login:${this.sha(mfaToken)}`);
    if (!raw)
      throw new UnauthorizedException(
        "This sign-in expired. Please sign in again.",
      );
    return JSON.parse(raw) as {
      userId: string;
      needsRestore: boolean;
      ctx: LoginContext;
      attempts: number;
    };
  }

  /** Emails a one-time code for the sign-in in progress (30 seconds between sends). */
  async sendLoginEmailCode(mfaToken: string) {
    const p = await this.pending(mfaToken);
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: p.userId },
      include: { profile: true },
    });
    if (!user.emailOtpEnabled)
      throw new BadRequestException(
        "Email codes aren't turned on for this account",
      );
    const cool = `mfa:login:cooldown:${this.sha(mfaToken)}`;
    if (await this.redisService.get(cool))
      throw new BadRequestException(
        "Wait a moment before asking for another code",
      );
    await this.redisService.set(cool, "1", 30);

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    await this.redisService.set(
      `mfa:login:email:${this.sha(mfaToken)}`,
      this.sha(code),
      600,
    );
    this.emailService
      .sendTwoFactorEmailCode(
        user.email,
        user.profile?.firstName ?? "there",
        code,
      )
      .catch(() => {});
    return { sent: true };
  }

  async loginWebauthnOptions(mfaToken: string) {
    const p = await this.pending(mfaToken);
    return this.webauthn.authenticationOptions(p.userId, this.sha(mfaToken));
  }

  /** Completes a sign-in with a code from the authenticator app, an emailed code, or a security key. */
  async completeMfaLogin(
    mfaToken: string,
    method: MfaMethod,
    proof: { code?: string; response?: any },
  ): Promise<LoginResult> {
    const key = `mfa:login:${this.sha(mfaToken)}`;
    const p = await this.pending(mfaToken);
    if (p.attempts >= 5) {
      await this.redisService.del(key);
      throw new UnauthorizedException(
        "Too many attempts. Please sign in again.",
      );
    }
    await this.redisService.set(
      key,
      JSON.stringify({ ...p, attempts: p.attempts + 1 }),
      MFA_TTL_S,
    );

    const user = await this.findForLogin(p.userId);
    if (
      !p.needsRestore &&
      (user.status !== AccountStatus.ACTIVE || user.deletedAt)
    ) {
      throw new ForbiddenException("Account is not active");
    }
    const available = await this.mfaMethods(user);
    if (!available.includes(method))
      throw new BadRequestException(
        "That method isn't set up for this account",
      );

    let ok = false;
    if (method === "AUTHENTICATOR") {
      ok =
        !!proof.code &&
        (await this.checkTotp(user.id, user.totpSecret!, proof.code));
    } else if (method === "EMAIL") {
      const stored = await this.redisService.get(
        `mfa:login:email:${this.sha(mfaToken)}`,
      );
      ok = !!stored && !!proof.code && stored === this.sha(proof.code.trim());
      if (ok)
        await this.redisService.del(`mfa:login:email:${this.sha(mfaToken)}`);
    } else if (method === "HARDWARE_KEY") {
      ok =
        !!proof.response &&
        (await this.webauthn.verifyAuthentication(
          user.id,
          this.sha(mfaToken),
          proof.response,
        ));
    }
    if (!ok) throw new UnauthorizedException("That didn't work. Try again.");

    await this.redisService.del(key);
    return this.finishLogin(user, p.ctx, p.needsRestore);
  }

  /** A TOTP code is valid once: reusing it within its window is refused. */
  private async checkTotp(userId: string, secret: string, code: string) {
    if (!/^\d{6}$/.test(code.trim())) return false;
    if (!this.verifyTotp(secret, code.trim())) return false;
    const used = `totp:used:${userId}:${code.trim()}`;
    if (await this.redisService.get(used)) return false;
    await this.redisService.set(used, "1", 90);
    return true;
  }

  async refreshAccessToken(refreshTokenValue: string, ctx: LoginContext = {}) {
    if (!refreshTokenValue) {
      throw new UnauthorizedException("Refresh token is required");
    }

    const tokenHash = this.hashToken(refreshTokenValue);

    // Find session with this refresh token
    const session = await this.prisma.session.findFirst({
      where: {
        refreshTokenHash: tokenHash,
        expiresAt: { gt: new Date() },
      },
      include: {
        user: { include: { profile: true } },
      },
    });

    if (!session) {
      throw new UnauthorizedException("Invalid or expired refresh token");
    }

    // Check user status
    if (
      session.user.status !== AccountStatus.ACTIVE ||
      session.user.deletedAt
    ) {
      throw new ForbiddenException("Account is not active");
    }

    // The sign-in keeps the deadline it got at sign-in: rotation never extends it. It is also capped by the
    // user's current role, so a shorter policy (or a role change) applies to sessions that already exist.
    const roleCap = new Date(
      session.createdAt.getTime() + this.refreshTtlMs(session.user.role),
    );
    const expiresAt = roleCap < session.expiresAt ? roleCap : session.expiresAt;

    // Delete old session (token rotation)
    await this.prisma.session.delete({ where: { id: session.id } });
    if (expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException(
        "Your session has expired. Please sign in again.",
      );
    }

    const { accessToken, refreshToken, refreshExpiresAt } =
      await this.generateTokens(
        session.user,
        {
          ip: ctx.ip ?? session.ipAddress ?? undefined,
          userAgent: ctx.userAgent ?? session.userAgent ?? undefined,
          // Where they are now; if that can't be told, where the session was before.
          geo: (() => {
            const now = this.geo.lookup(ctx.ip, ctx.headers);
            return now.country || now.city
              ? now
              : { country: session.country, city: session.city };
          })(),
        },
        expiresAt,
      );

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt,
      user: {
        id: session.user.id,
        email: session.user.email,
        role: session.user.role,
        firstName: session.user.profile?.firstName,
        lastName: session.user.profile?.lastName,
        displayName: session.user.profile?.displayName,
      },
    };
  }

  async logout(jti: string, userId: string) {
    // Blacklist access token
    const accessExpiry = this.configService.get<string>(
      "JWT_ACCESS_EXPIRY",
      "15m",
    );
    const expirySeconds = this.parseExpiryToSeconds(accessExpiry);
    await this.redisService.blacklistToken(jti, expirySeconds);

    // Delete only the current session (identified by jti stored at creation)
    await this.prisma.session.deleteMany({ where: { userId, jti } });

    return { message: "Logged out successfully" };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
      include: { profile: true },
    });

    // Always return success to prevent email enumeration
    if (!user || user.deletedAt) {
      return {
        message: "If the account exists, a password reset email has been sent.",
      };
    }

    const token = randomBytes(32).toString("hex");
    await this.prisma.passwordReset.create({
      data: {
        userId: user.id,
        token,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
      },
    });

    // Send password reset email via queue
    const frontendUrl = this.configService.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );
    const resetUrl = `${frontendUrl}/reset-password?token=${token}`;
    await this.emailService.sendPasswordResetEmail(
      user.email,
      user.profile?.firstName || "User",
      resetUrl,
    );

    return {
      message: "If the account exists, a password reset email has been sent.",
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const reset = await this.prisma.passwordReset.findUnique({
      where: { token: dto.token },
    });

    if (!reset) {
      throw new BadRequestException("Invalid reset token");
    }
    if (reset.usedAt) {
      throw new BadRequestException("Reset token has already been used");
    }
    if (reset.expiresAt < new Date()) {
      throw new BadRequestException("Reset token has expired");
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Claim the token atomically so two concurrent requests can't both use it.
      const claimed = await tx.passwordReset.updateMany({
        where: { id: reset.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (!claimed.count) {
        throw new BadRequestException("Reset token has already been used");
      }
      await tx.user.update({
        where: { id: reset.userId },
        data: { passwordHash },
      });
    });
    // Sign out every device, including access tokens already issued.
    await revokeAllSessions(this.prisma, this.redisService, reset.userId);

    return { message: "Password has been reset successfully" };
  }

  async generateMfaSecret(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException("User not found");

    const totp = new OTPAuth.TOTP({
      issuer: "Web3Broadcast",
      label: user.email,
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: new OTPAuth.Secret(),
    });

    // Store pending secret in Redis with 10-min TTL — only persisted after verification
    await this.redisService.set(
      `mfa:pending:${userId}`,
      totp.secret.base32,
      600,
    );

    return {
      secret: totp.secret.base32,
      uri: totp.toString(),
    };
  }

  async verifyAndEnableMfa(userId: string, totpCode: string) {
    const pendingSecret = await this.redisService.get(`mfa:pending:${userId}`);
    if (!pendingSecret) {
      throw new BadRequestException("MFA setup not initiated or expired");
    }

    const isValid = this.verifyTotp(pendingSecret, totpCode);
    if (!isValid) {
      throw new BadRequestException("Invalid TOTP code");
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecret: pendingSecret, totpEnabled: true },
    });
    await this.redisService.del(`mfa:pending:${userId}`);

    return { message: "MFA enabled successfully" };
  }

  private async restoreAccount(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { deletedAt: true, deactivationSnapshot: true },
    });
    const batch = u.deletedAt;
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          status: AccountStatus.ACTIVE,
          deletedAt: null,
          deactivatedAt: null,
        },
      });
      if (batch) {
        await tx.project.updateMany({
          where: { ownerId: userId, deletedAt: batch },
          data: { deletedAt: null },
        });
        await tx.article.updateMany({
          where: { authorId: userId, deletedAt: batch },
          data: { deletedAt: null },
        });
        await tx.airdrop.updateMany({
          where: { ownerId: userId, deletedAt: batch },
          data: { deletedAt: null },
        });
        await tx.jobPost.updateMany({
          where: { ownerId: userId, deletedAt: batch },
          data: { deletedAt: null },
        });
        await tx.ambassadorProgram.updateMany({
          where: { ownerId: userId, deletedAt: batch },
          data: { deletedAt: null },
        });
      }
      // Projects hidden by a deactivation go back to how they were.
      const snap = (u.deactivationSnapshot ?? {}) as Record<
        string,
        "PUBLIC" | "UNLISTED" | "PRIVATE"
      >;
      for (const [projectId, visibility] of Object.entries(snap)) {
        await tx.project.updateMany({
          where: { id: projectId, ownerId: userId },
          data: { visibility },
        });
      }
      await tx.user.update({
        where: { id: userId },
        data: { deactivationSnapshot: Prisma.DbNull },
      });
    });
  }

  /** Sign-in lifetime for a role: REFRESH_EXPIRY_<ROLE>, else the role default, else JWT_REFRESH_EXPIRY. */
  private refreshTtlMs(role: Role): number {
    const value =
      this.configService.get<string>(`REFRESH_EXPIRY_${role}`) ||
      DEFAULT_REFRESH_EXPIRY_BY_ROLE[role] ||
      this.configService.get<string>("JWT_REFRESH_EXPIRY", "30d");
    return this.parseExpiryToMs(value);
  }

  /**
   * Issues an access token and a new refresh session.
   * @param expiresAt keep this deadline (token rotation); omitted on sign-in, where it starts from the role's policy.
   * @param opts.exclusive sign-in: end every other session of the user, atomically, so only this one remains.
   */
  private async generateTokens(
    user: Pick<User, "id" | "email" | "role">,
    ctx: LoginContext = {},
    expiresAt?: Date,
    opts: { exclusive?: boolean } = {},
  ) {
    const jti = uuidv4();

    // Access token
    const accessToken = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
      jti,
    });

    // Refresh token (opaque)
    const refreshToken = randomBytes(32).toString("hex");
    const refreshTokenHash = this.hashToken(refreshToken);

    const refreshExpiresAt =
      expiresAt ?? new Date(Date.now() + this.refreshTtlMs(user.role));

    const data = {
      userId: user.id,
      jti,
      refreshTokenHash,
      ipAddress: ctx.ip?.slice(0, 64),
      userAgent: ctx.userAgent?.slice(0, 400),
      country: ctx.geo?.country ?? undefined,
      city: ctx.geo?.city ?? undefined,
      expiresAt: refreshExpiresAt,
    };

    if (!opts.exclusive) {
      await this.prisma.session.create({ data });
      return {
        accessToken,
        refreshToken,
        refreshExpiresAt,
        replacedSessions: 0,
      };
    }

    // A per-user lock serialises concurrent sign-ins, so exactly one session survives (the last one).
    const replaced = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id}))`;
      const others = await tx.session.findMany({
        where: { userId: user.id },
        select: { jti: true },
      });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.session.create({ data });
      return others;
    });
    // Their access tokens stop working now (HTTP and WebSocket), and say why.
    await revokeSessionTokens(this.redisService, replaced, SIGNED_IN_ELSEWHERE);

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt,
      replacedSessions: replaced.length,
    };
  }

  /** Login alert (if the user turned it on), with the real IP, device, place and time of this sign-in. */
  private async _maybeFireLoginAlert(
    user: Pick<User, "id" | "email"> & {
      profile?: { firstName?: string | null } | null;
    },
    ctx: LoginContext,
    replacedSessions: number,
  ) {
    const settings = await this.prisma.userSettings
      .findUnique({ where: { userId: user.id } })
      .catch(() => null);

    if (!settings?.loginAlerts) return;

    const frontendUrl = this.configService.get<string>(
      "FRONTEND_URL",
      "http://localhost:5173",
    );
    const name = user.profile?.firstName ?? user.email.split("@")[0];
    const device = describeUserAgent(ctx.userAgent);
    const location =
      [ctx.geo?.city, ctx.geo?.country].filter(Boolean).join(", ") ||
      "Unknown location";
    const ip = ctx.ip || "Unknown IP";

    await this.emailService.sendLoginAlertEmail(
      user.email,
      name,
      ip,
      device,
      `${frontendUrl}/settings/security`,
      { location, signedOutOthers: replacedSessions > 0 },
    );

    await this.notificationsService
      .create(
        user.id,
        "NEW_LOGIN_ALERTS",
        "New login detected",
        `New sign-in from ${device} in ${location} (${ip}).` +
          (replacedSessions > 0 ? " Your other devices were signed out." : ""),
      )
      .catch(() => {});
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private validateProjectOwnerEmail(email: string, projectWebsite: string) {
    try {
      const url = new URL(projectWebsite);
      const websiteDomain = url.hostname.replace(/^www\./, "");
      const emailDomain = email.split("@")[1];

      if (emailDomain !== websiteDomain) {
        throw new BadRequestException(
          `Email domain (${emailDomain}) must match project website domain (${websiteDomain})`,
        );
      }
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException("Invalid project website URL");
    }
  }

  private verifyTotp(secret: string, token: string): boolean {
    const totp = new OTPAuth.TOTP({
      secret: OTPAuth.Secret.fromBase32(secret),
      algorithm: "SHA1",
      digits: 6,
      period: 30,
    });
    const delta = totp.validate({ token, window: 1 });
    return delta !== null;
  }

  private parseExpiryToSeconds(expiry: string): number {
    const match = expiry.match(/^(\d+)([smhd])$/);
    if (!match) return 900; // default 15 min
    const value = parseInt(match[1]);
    const unit = match[2];
    const multipliers: Record<string, number> = {
      s: 1,
      m: 60,
      h: 3600,
      d: 86400,
    };
    return value * (multipliers[unit] || 60);
  }

  private parseExpiryToMs(expiry: string): number {
    return this.parseExpiryToSeconds(expiry) * 1000;
  }

  private async checkEmailDeletionCooldown(email: string): Promise<void> {
    const COOLDOWN_MS = 72 * 60 * 60 * 1000; // 72 hours
    const cutoff = new Date(Date.now() - COOLDOWN_MS);

    const recentlyDeleted = await this.prisma.user.findFirst({
      where: {
        originalEmail: email,
        deletedAt: { gte: cutoff },
      },
      select: { deletedAt: true },
    });

    if (recentlyDeleted) {
      const availableAt = new Date(
        recentlyDeleted.deletedAt!.getTime() + COOLDOWN_MS,
      );
      throw new ConflictException(
        `This email address cannot be used to register a new account until ${availableAt.toUTCString()} (72 hours after the previous account was deleted).`,
      );
    }
  }
}
