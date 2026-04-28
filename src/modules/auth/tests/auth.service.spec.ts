import { Test, TestingModule } from "@nestjs/testing";
import { AuthService } from "../auth.service";
import { PrismaService } from "../../../prisma/prisma.service";
import { RedisService } from "../../../redis/redis.service";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { EmailService } from "../../email/email.service";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import { AccountStatus, Role } from "@prisma/client";
import * as bcrypt from "bcrypt";

const mockPrisma: any = {
  user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
  emailVerification: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  passwordReset: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  session: {
    findFirst: jest.fn(),
    create: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
  },
  researcherInvite: { findUnique: jest.fn(), update: jest.fn() },
  $transaction: jest.fn((cb) => cb(mockPrisma)),
};

const mockRedis = {
  get: jest.fn(),
  set: jest.fn(),
  del: jest.fn(),
  blacklistToken: jest.fn(),
  isTokenBlacklisted: jest.fn(),
};

const mockJwt = { sign: jest.fn().mockReturnValue("access-token") };
const mockConfig = { get: jest.fn((key: string, def?: any) => def) };
const mockEmail = {
  sendVerificationEmail: jest.fn(),
  sendPasswordResetEmail: jest.fn(),
};

describe("AuthService", () => {
  let service: AuthService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: RedisService, useValue: mockRedis },
        { provide: JwtService, useValue: mockJwt },
        { provide: ConfigService, useValue: mockConfig },
        { provide: EmailService, useValue: mockEmail },
      ],
    }).compile();
    service = module.get<AuthService>(AuthService);
  });

  // ── Registration ──────────────────────────────────────────────

  describe("register", () => {
    it("throws ConflictException if email already exists", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: "1" });
      await expect(
        service.register({
          email: "a@b.com",
          password: "pass",
          firstName: "A",
          lastName: "B",
          role: Role.INDIVIDUAL,
          country: "NG",
        } as any),
      ).rejects.toThrow(ConflictException);
    });

    it("creates user and sends verification email", async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue({
        id: "1",
        email: "a@b.com",
        profile: { firstName: "A" },
      });
      mockPrisma.emailVerification.create.mockResolvedValue({});
      const result = await service.register({
        email: "a@b.com",
        password: "Password1!",
        firstName: "A",
        lastName: "B",
        role: Role.INDIVIDUAL,
        country: "NG",
      } as any);
      expect(result.userId).toBe("1");
      expect(mockEmail.sendVerificationEmail).toHaveBeenCalledTimes(1);
    });
  });

  // ── Email Verification ────────────────────────────────────────

  describe("verifyEmail", () => {
    it("throws BadRequestException for invalid token", async () => {
      mockPrisma.emailVerification.findUnique.mockResolvedValue(null);
      await expect(service.verifyEmail("bad-token")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("throws BadRequestException for already-used token", async () => {
      mockPrisma.emailVerification.findUnique.mockResolvedValue({
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 10000),
      });
      await expect(service.verifyEmail("used-token")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("throws BadRequestException for expired token", async () => {
      mockPrisma.emailVerification.findUnique.mockResolvedValue({
        usedAt: null,
        expiresAt: new Date(Date.now() - 1000),
      });
      await expect(service.verifyEmail("expired-token")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("verifies email successfully", async () => {
      mockPrisma.emailVerification.findUnique.mockResolvedValue({
        id: "1",
        userId: "u1",
        usedAt: null,
        expiresAt: new Date(Date.now() + 10000),
      });
      const result = await service.verifyEmail("valid-token");
      expect(result.message).toContain("verified");
    });
  });

  // ── Login ─────────────────────────────────────────────────────

  describe("login", () => {
    const baseUser = {
      id: "u1",
      email: "a@b.com",
      role: Role.INDIVIDUAL,
      status: AccountStatus.ACTIVE,
      deletedAt: null,
      totpEnabled: false,
      passwordHash: bcrypt.hashSync("Password1!", 1),
      profile: {
        firstName: "A",
        lastName: "B",
        displayName: "A B",
        avatarKey: null,
      },
    };

    it("throws UnauthorizedException for unknown email", async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockRedis.get.mockResolvedValue(null);
      await expect(
        service.login({ email: "x@x.com", password: "p" }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it("throws ForbiddenException for PENDING_VERIFICATION account", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        status: AccountStatus.PENDING_VERIFICATION,
      });
      mockRedis.get.mockResolvedValue(null);
      await expect(
        service.login({ email: "a@b.com", password: "Password1!" }),
      ).rejects.toThrow(ForbiddenException);
    });

    it("throws ForbiddenException for FROZEN account", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        status: AccountStatus.FROZEN,
      });
      mockRedis.get.mockResolvedValue(null);
      await expect(
        service.login({ email: "a@b.com", password: "Password1!" }),
      ).rejects.toThrow(ForbiddenException);
    });

    it("throws ForbiddenException for DEACTIVATED account", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        status: AccountStatus.DEACTIVATED,
      });
      mockRedis.get.mockResolvedValue(null);
      await expect(
        service.login({ email: "a@b.com", password: "Password1!" }),
      ).rejects.toThrow(ForbiddenException);
    });

    it("throws UnauthorizedException for wrong password and increments fail counter", async () => {
      mockPrisma.user.findUnique.mockResolvedValue(baseUser);
      mockRedis.get.mockResolvedValue(null);
      await expect(
        service.login({ email: "a@b.com", password: "wrong" }),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockRedis.set).toHaveBeenCalledWith(
        expect.stringContaining("login:fail:"),
        "1",
        900,
      );
    });

    it("locks account after 5 failed attempts", async () => {
      mockPrisma.user.findUnique.mockResolvedValue(baseUser);
      mockRedis.get.mockResolvedValueOnce(null).mockResolvedValueOnce("4");
      await expect(
        service.login({ email: "a@b.com", password: "wrong" }),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockRedis.set).toHaveBeenCalledWith(
        expect.stringContaining("login:lock:"),
        "1",
        900,
      );
    });

    it("throws ForbiddenException when account is locked", async () => {
      mockRedis.get.mockResolvedValue("1"); // lock key present
      await expect(
        service.login({ email: "a@b.com", password: "Password1!" }),
      ).rejects.toThrow(ForbiddenException);
    });

    it("returns tokens on successful login", async () => {
      mockPrisma.user.findUnique.mockResolvedValue(baseUser);
      mockRedis.get.mockResolvedValue(null);
      mockPrisma.session.create.mockResolvedValue({});
      const result = await service.login({
        email: "a@b.com",
        password: "Password1!",
      });
      expect(result.accessToken).toBe("access-token");
      expect(result.user.id).toBe("u1");
    });

    it("requires TOTP for admin login", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        role: Role.ADMIN,
        totpEnabled: true,
        totpSecret: "SECRET",
      });
      mockRedis.get.mockResolvedValue(null);
      await expect(
        service.login({ email: "a@b.com", password: "Password1!" }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ── Refresh Token ─────────────────────────────────────────────

  describe("refreshAccessToken", () => {
    it("throws UnauthorizedException for missing token", async () => {
      await expect(service.refreshAccessToken("")).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it("throws UnauthorizedException for invalid/expired session", async () => {
      mockPrisma.session.findFirst.mockResolvedValue(null);
      await expect(service.refreshAccessToken("bad-token")).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it("rotates session and returns new tokens", async () => {
      mockPrisma.session.findFirst.mockResolvedValue({
        id: "s1",
        user: {
          id: "u1",
          email: "a@b.com",
          role: Role.INDIVIDUAL,
          status: AccountStatus.ACTIVE,
          deletedAt: null,
          profile: {},
        },
      });
      mockPrisma.session.delete.mockResolvedValue({});
      mockPrisma.session.create.mockResolvedValue({});
      const result = await service.refreshAccessToken("valid-refresh");
      expect(result.accessToken).toBe("access-token");
      expect(mockPrisma.session.delete).toHaveBeenCalledWith({
        where: { id: "s1" },
      });
    });
  });

  // ── Logout ────────────────────────────────────────────────────

  describe("logout", () => {
    it("blacklists token and deletes only current session", async () => {
      mockRedis.blacklistToken.mockResolvedValue(undefined);
      mockPrisma.session.deleteMany.mockResolvedValue({});
      await service.logout("jti-123", "u1");
      expect(mockRedis.blacklistToken).toHaveBeenCalledWith(
        "jti-123",
        expect.any(Number),
      );
      expect(mockPrisma.session.deleteMany).toHaveBeenCalledWith({
        where: { userId: "u1", jti: "jti-123" },
      });
    });
  });

  // ── Password Reset ────────────────────────────────────────────

  describe("resetPassword", () => {
    it("throws BadRequestException for invalid token", async () => {
      mockPrisma.passwordReset.findUnique.mockResolvedValue(null);
      await expect(
        service.resetPassword({ token: "bad", newPassword: "NewPass1!" }),
      ).rejects.toThrow(BadRequestException);
    });

    it("throws BadRequestException for used token", async () => {
      mockPrisma.passwordReset.findUnique.mockResolvedValue({
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 10000),
      });
      await expect(
        service.resetPassword({ token: "used", newPassword: "NewPass1!" }),
      ).rejects.toThrow(BadRequestException);
    });

    it("throws BadRequestException for expired token", async () => {
      mockPrisma.passwordReset.findUnique.mockResolvedValue({
        usedAt: null,
        expiresAt: new Date(Date.now() - 1000),
      });
      await expect(
        service.resetPassword({ token: "exp", newPassword: "NewPass1!" }),
      ).rejects.toThrow(BadRequestException);
    });

    it("resets password and invalidates all sessions", async () => {
      mockPrisma.passwordReset.findUnique.mockResolvedValue({
        id: "r1",
        userId: "u1",
        usedAt: null,
        expiresAt: new Date(Date.now() + 10000),
      });
      const result = await service.resetPassword({
        token: "valid",
        newPassword: "NewPass1!",
      });
      expect(result.message).toContain("reset");
      expect(mockPrisma.session.deleteMany).toHaveBeenCalledWith({
        where: { userId: "u1" },
      });
    });
  });

  // ── MFA ───────────────────────────────────────────────────────

  describe("verifyAndEnableMfa", () => {
    it("throws BadRequestException when no pending secret in Redis", async () => {
      mockRedis.get.mockResolvedValue(null);
      await expect(service.verifyAndEnableMfa("u1", "123456")).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
