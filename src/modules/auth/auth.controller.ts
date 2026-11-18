import {
  Controller,
  Post,
  Body,
  Res,
  Req,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
  ApiTooManyRequestsResponse,
} from "@nestjs/swagger";
import { Response, Request } from "express";
import { AuthService } from "./auth.service";
import {
  RegisterDto,
  RegisterResearcherDto,
  LoginDto,
  VerifyEmailDto,
  ResendVerificationDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  SetupMfaDto,
  MfaChallengeDto,
  MfaTokenDto,
  AuthResponseDto,
  RegisterResponseDto,
  MessageResponseDto,
  MfaSetupResponseDto,
  MfaVerifyResponseDto,
} from "./dto";
import { Public, CurrentUser, Auth } from "../../common/decorators";
import { JwtPayload } from "../../common/guards";
import { Throttle } from "@nestjs/throttler";
import { ConfigService } from "@nestjs/config";

@ApiTags("Auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post("register")
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @ApiOperation({
    summary: "Register a new user (Individual, Publisher, or Project Owner)",
  })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  @ApiBadRequestResponse({
    description: "Validation error or email already exists",
  })
  @ApiTooManyRequestsResponse({ description: "Too many requests" })
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post("register/researcher")
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @ApiOperation({
    summary: "Register as a researcher",
  })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  @ApiBadRequestResponse({
    description: "Validation error or email already exists",
  })
  @ApiTooManyRequestsResponse({ description: "Too many requests" })
  async registerResearcher(@Body() dto: RegisterResearcherDto) {
    return this.authService.registerResearcher(dto);
  }

  @Post("login")
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Login with email/password (+ optional TOTP for admin)",
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({ description: "Invalid credentials" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiTooManyRequestsResponse({ description: "Too many requests" })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto, {
      ip: req.ip,
      userAgent: req.headers["user-agent"],
      headers: req.headers,
    });
    // A second factor is needed first: no tokens or cookies yet.
    if ("mfaRequired" in result) return result;
    return this.sendTokens(res, result);
  }

  private sendTokens(
    res: Response,
    result: { accessToken: string; refreshToken: string; user: unknown },
  ) {
    // Set refresh token as httpOnly cookie
    res.cookie("refreshToken", result.refreshToken, {
      httpOnly: true,
      secure: this.configService.get("NODE_ENV") === "production",
      sameSite: "strict",
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
      path: "/",
    });
    return { accessToken: result.accessToken, user: result.user };
  }

  @Post("mfa/challenge")
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 15 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Finish sign-in with a second factor",
    description:
      "After POST /auth/login answers { mfaRequired: true, mfaToken, methods, preferred }. Send method AUTHENTICATOR or EMAIL with `code`, " +
      "or HARDWARE_KEY with `response` (the WebAuthn assertion). Five wrong tries end the attempt.",
  })
  async mfaChallenge(
    @Body() dto: MfaChallengeDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.completeMfaLogin(
      dto.mfaToken,
      dto.method,
      {
        code: dto.code,
        response: dto.response,
      },
    );
    return this.sendTokens(res, result);
  }

  @Post("mfa/email/send")
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Email a sign-in code (when the person chose email as their method)",
  })
  async mfaEmailSend(@Body() dto: MfaTokenDto) {
    return this.authService.sendLoginEmailCode(dto.mfaToken);
  }

  @Post("mfa/webauthn/options")
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 15 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Security-key challenge for the sign-in in progress",
  })
  async mfaWebauthnOptions(@Body() dto: MfaTokenDto) {
    return this.authService.loginWebauthnOptions(dto.mfaToken);
  }

  @Post("refresh")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Refresh access token using refresh token cookie" })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({ description: "Missing or invalid refresh token" })
  async refreshToken(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = req.cookies?.refreshToken;
    const result = await this.authService.refreshAccessToken(refreshToken, {
      ip: req.ip,
      userAgent: req.headers["user-agent"],
      headers: req.headers,
    });

    res.cookie("refreshToken", result.refreshToken, {
      httpOnly: true,
      secure: this.configService.get("NODE_ENV") === "production",
      sameSite: "strict",
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: "/",
    });

    return {
      accessToken: result.accessToken,
      user: result.user,
    };
  }

  @Post("logout")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Logout — blacklists token and clears session" })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async logout(
    @CurrentUser() user: JwtPayload,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.logout(user.jti, user.sub);

    res.clearCookie("refreshToken", { path: "/" });

    return result;
  }

  @Post("verify-email")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Verify email with token" })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiBadRequestResponse({ description: "Invalid or expired token" })
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto.token);
  }

  @Post("resend-verification")
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 3 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Resend email verification" })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiBadRequestResponse({ description: "Email not found or already verified" })
  @ApiTooManyRequestsResponse({ description: "Too many requests" })
  async resendVerification(@Body() dto: ResendVerificationDto) {
    return this.authService.resendVerificationEmail(dto.email);
  }

  @Post("forgot-password")
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Request password reset email" })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiTooManyRequestsResponse({ description: "Too many requests" })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Post("reset-password")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Reset password with token" })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiBadRequestResponse({ description: "Invalid or expired token" })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Post("mfa/setup")
  @Auth()
  @ApiOperation({ summary: "Generate TOTP secret for MFA setup" })
  @ApiOkResponse({ type: MfaSetupResponseDto })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async setupMfa(@CurrentUser("sub") userId: string) {
    return this.authService.generateMfaSecret(userId);
  }

  @Post("mfa/verify")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Verify TOTP code and enable MFA" })
  @ApiOkResponse({ type: MfaVerifyResponseDto })
  @ApiBadRequestResponse({ description: "Invalid TOTP code" })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async verifyMfa(
    @CurrentUser("sub") userId: string,
    @Body() dto: SetupMfaDto,
  ) {
    return this.authService.verifyAndEnableMfa(userId, dto.totpCode);
  }
}
