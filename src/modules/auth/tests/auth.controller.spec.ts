import { Test, TestingModule } from "@nestjs/testing";
import { AuthController } from "../auth.controller";
import { AuthService } from "../auth.service";
import { ConfigService } from "@nestjs/config";
import { RegisterDto, LoginDto } from "../dto";
import { Response, Request } from "express";
import { JwtAuthGuard } from "../../../common/guards";
import { BadRequestException, UnauthorizedException } from "@nestjs/common";

describe("AuthController", () => {
  let controller: AuthController;
  let service: AuthService;

  const mockAuthService = {
    register: jest.fn(),
    registerResearcher: jest.fn(),
    login: jest.fn(),
    refreshAccessToken: jest.fn(),
    logout: jest.fn(),
    verifyEmail: jest.fn(),
    resendVerificationEmail: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
    generateMfaSecret: jest.fn(),
    verifyAndEnableMfa: jest.fn(),
  };

  const mockConfigService = { get: jest.fn().mockReturnValue("development") };

  const mockResponse = {
    cookie: jest.fn(),
    clearCookie: jest.fn(),
  } as unknown as Response;

  const mockRequest = {
    cookies: { refreshToken: "mock-refresh-token" },
  } as unknown as Request;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthController>(AuthController);
    service = module.get<AuthService>(AuthService);
  });

  it("should be defined", () => expect(controller).toBeDefined());

  // ── register ──────────────────────────────────────────────────

  describe("register", () => {
    it("delegates to authService.register", async () => {
      const dto = {
        email: "a@b.com",
        password: "P@ss1234",
        firstName: "A",
        lastName: "B",
      } as RegisterDto;
      mockAuthService.register.mockResolvedValue({ userId: "1" });
      expect(await controller.register(dto)).toEqual({ userId: "1" });
      expect(service.register).toHaveBeenCalledWith(dto);
    });

    it("propagates ConflictException from service", async () => {
      mockAuthService.register.mockRejectedValue(
        new BadRequestException("exists"),
      );
      await expect(controller.register({} as any)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ── registerResearcher ────────────────────────────────────────

  describe("registerResearcher", () => {
    it("delegates to authService.registerResearcher with body token", async () => {
      const dto = {
        fullName: "Dr A",
        inviteToken: "tok",
        email: "r@b.com",
        password: "P@ss1234",
      } as any;
      mockAuthService.registerResearcher.mockResolvedValue({ userId: "2" });
      expect(await controller.registerResearcher(dto)).toEqual({ userId: "2" });
      expect(service.registerResearcher).toHaveBeenCalledWith(dto);
    });
  });

  // ── login ─────────────────────────────────────────────────────

  describe("login", () => {
    it("sets httpOnly cookie and returns accessToken + user", async () => {
      const dto: LoginDto = { email: "a@b.com", password: "P@ss1234" };
      mockAuthService.login.mockResolvedValue({
        accessToken: "at",
        refreshToken: "rt",
        user: { id: "1" },
      });
      const result = await controller.login(dto, mockResponse);
      expect(result).toEqual({ accessToken: "at", user: { id: "1" } });
      expect(mockResponse.cookie).toHaveBeenCalledWith(
        "refreshToken",
        "rt",
        expect.objectContaining({ httpOnly: true }),
      );
    });

    it("propagates UnauthorizedException on bad credentials", async () => {
      mockAuthService.login.mockRejectedValue(new UnauthorizedException());
      await expect(controller.login({} as any, mockResponse)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  // ── refreshToken ──────────────────────────────────────────────

  describe("refreshToken", () => {
    it("rotates cookie and returns new accessToken", async () => {
      mockAuthService.refreshAccessToken.mockResolvedValue({
        accessToken: "new-at",
        refreshToken: "new-rt",
        user: { id: "1" },
      });
      const result = await controller.refreshToken(mockRequest, mockResponse);
      expect(result).toEqual({ accessToken: "new-at", user: { id: "1" } });
      expect(mockResponse.cookie).toHaveBeenCalledWith(
        "refreshToken",
        "new-rt",
        expect.objectContaining({ httpOnly: true }),
      );
      expect(service.refreshAccessToken).toHaveBeenCalledWith(
        "mock-refresh-token",
      );
    });
  });

  // ── logout ────────────────────────────────────────────────────

  describe("logout", () => {
    it("blacklists token and clears cookie", async () => {
      mockAuthService.logout.mockResolvedValue({ message: "logged out" });
      const result = await controller.logout(
        { sub: "u1", jti: "jti-1" } as any,
        mockResponse,
      );
      expect(result).toEqual({ message: "logged out" });
      expect(mockResponse.clearCookie).toHaveBeenCalledWith("refreshToken", {
        path: "/",
      });
      expect(service.logout).toHaveBeenCalledWith("jti-1", "u1");
    });
  });

  // ── verifyEmail ───────────────────────────────────────────────

  describe("verifyEmail", () => {
    it("delegates to authService.verifyEmail", async () => {
      mockAuthService.verifyEmail.mockResolvedValue({ message: "verified" });
      expect(await controller.verifyEmail({ token: "tok" } as any)).toEqual({
        message: "verified",
      });
    });

    it("propagates BadRequestException for invalid token", async () => {
      mockAuthService.verifyEmail.mockRejectedValue(
        new BadRequestException("invalid"),
      );
      await expect(
        controller.verifyEmail({ token: "bad" } as any),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ── resendVerification ────────────────────────────────────────

  describe("resendVerification", () => {
    it("delegates to authService.resendVerificationEmail", async () => {
      mockAuthService.resendVerificationEmail.mockResolvedValue({
        message: "sent",
      });
      expect(
        await controller.resendVerification({ email: "a@b.com" } as any),
      ).toEqual({ message: "sent" });
    });
  });

  // ── forgotPassword ────────────────────────────────────────────

  describe("forgotPassword", () => {
    it("always returns success message (no email enumeration)", async () => {
      mockAuthService.forgotPassword.mockResolvedValue({
        message: "If the account exists...",
      });
      const result = await controller.forgotPassword({
        email: "x@x.com",
      } as any);
      expect(result.message).toContain("If the account exists");
    });
  });

  // ── resetPassword ─────────────────────────────────────────────

  describe("resetPassword", () => {
    it("delegates to authService.resetPassword", async () => {
      mockAuthService.resetPassword.mockResolvedValue({ message: "reset" });
      expect(
        await controller.resetPassword({
          token: "t",
          newPassword: "P@ss1234",
        } as any),
      ).toEqual({ message: "reset" });
    });

    it("propagates BadRequestException for expired token", async () => {
      mockAuthService.resetPassword.mockRejectedValue(
        new BadRequestException("expired"),
      );
      await expect(controller.resetPassword({} as any)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ── setupMfa ──────────────────────────────────────────────────

  describe("setupMfa", () => {
    it("delegates to authService.generateMfaSecret", async () => {
      mockAuthService.generateMfaSecret.mockResolvedValue({
        secret: "S",
        uri: "otpauth://...",
      });
      expect(await controller.setupMfa("u1")).toEqual({
        secret: "S",
        uri: "otpauth://...",
      });
    });
  });

  // ── verifyMfa ─────────────────────────────────────────────────

  describe("verifyMfa", () => {
    it("delegates to authService.verifyAndEnableMfa", async () => {
      mockAuthService.verifyAndEnableMfa.mockResolvedValue({
        message: "MFA enabled",
      });
      expect(
        await controller.verifyMfa("u1", { totpCode: "123456" } as any),
      ).toEqual({ message: "MFA enabled" });
    });

    it("propagates BadRequestException for invalid TOTP", async () => {
      mockAuthService.verifyAndEnableMfa.mockRejectedValue(
        new BadRequestException("invalid"),
      );
      await expect(
        controller.verifyMfa("u1", { totpCode: "000000" } as any),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
