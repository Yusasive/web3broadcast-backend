import {
  Controller,
  Post,
  Body,
  Res,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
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
  AuthResponseDto,
  RegisterResponseDto,
  MessageResponseDto,
  MfaSetupResponseDto,
  MfaVerifyResponseDto,
} from "./dto";
import { Public } from "../../common/decorators";
import { JwtAuthGuard, JwtPayload } from "../../common/guards";
import { CurrentUser } from "../../common/decorators";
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
    summary: "Register a researcher (invite-only)",
  })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  @ApiBadRequestResponse({
    description: "Invalid invite token or validation error",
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
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto);

    // Set refresh token as httpOnly cookie
    res.cookie("refreshToken", result.refreshToken, {
      httpOnly: true,
      secure: this.configService.get("NODE_ENV") === "production",
      sameSite: "strict",
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
      path: "/",
    });

    return {
      accessToken: result.accessToken,
      user: result.user,
    };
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
    const result = await this.authService.refreshAccessToken(refreshToken);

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
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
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
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Generate TOTP secret for MFA setup" })
  @ApiOkResponse({ type: MfaSetupResponseDto })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  async setupMfa(@CurrentUser("sub") userId: string) {
    return this.authService.generateMfaSecret(userId);
  }

  @Post("mfa/verify")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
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
