import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
} from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Auth, CurrentUser } from "../../common/decorators";
import { JwtPayload } from "../../common/guards";
import { WorkspaceAccessService } from "../../common/workspace/workspace-access.service";
import { AccountSecurityService } from "./account-security.service";
import { AccountDangerService } from "./account-danger.service";
import { WebAuthnService } from "../../common/webauthn/webauthn.service";
import {
  ChangeEmailDto,
  ChangePasswordDto,
  DangerConfirmDto,
  PasswordOnlyDto,
  PreferredMethodDto,
  RegisterKeyDto,
} from "./dto/account.dto";

/** Password, sessions, workspaces, and the Danger Zone. */
@ApiTags("Settings")
@Controller("settings")
@Auth()
export class AccountSettingsController {
  constructor(
    private readonly security: AccountSecurityService,
    private readonly danger: AccountDangerService,
    private readonly workspaces: WorkspaceAccessService,
    private readonly webauthn: WebAuthnService,
  ) {}

  @Get("security/methods")
  @ApiOperation({ summary: "Second-factor methods and the preferred one" })
  methods(@CurrentUser("sub") userId: string) {
    return this.security.methodsOverview(userId);
  }

  @Patch("security/preferred-method")
  @ApiOperation({ summary: "Choose which method is asked first at sign-in" })
  preferred(
    @CurrentUser("sub") userId: string,
    @Body() dto: PreferredMethodDto,
  ) {
    return this.security.setPreferred(userId, dto.method);
  }

  @Get("security/hardware-keys")
  @ApiOperation({ summary: "Registered hardware keys" })
  keys(@CurrentUser("sub") userId: string) {
    return this.webauthn.list(userId);
  }

  @Post("security/hardware-keys/register/options")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Start registering a hardware key (WebAuthn creation options)",
  })
  keyOptions(@CurrentUser("sub") userId: string) {
    return this.webauthn.registrationOptions(userId);
  }

  @Post("security/hardware-keys/register/verify")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Finish registering a hardware key",
    description: "Needs the account password.",
  })
  async keyVerify(
    @CurrentUser("sub") userId: string,
    @Body() dto: RegisterKeyDto,
  ) {
    await this.security.assertPassword(userId, dto.password);
    const key = await this.webauthn.verifyRegistration(
      userId,
      dto.response as never,
      dto.name ?? "Security key",
    );
    await this.security.recomputePreferred(userId);
    return key;
  }

  @Delete("security/hardware-keys/:id")
  @ApiOperation({
    summary: "Remove a hardware key",
    description: "Needs the account password.",
  })
  async keyRemove(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: PasswordOnlyDto,
  ) {
    await this.security.assertPassword(userId, dto.password);
    const res = await this.webauthn.remove(userId, id);
    await this.security.recomputePreferred(userId);
    return res;
  }

  @Post("email/change")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Ask to change the account email",
    description: "Sends a confirmation link to the new address. Max 3 per day.",
  })
  changeEmail(@CurrentUser("sub") userId: string, @Body() dto: ChangeEmailDto) {
    return this.security.requestEmailChange(userId, dto.newEmail, dto.password);
  }

  @Get("email/change")
  @ApiOperation({ summary: "Pending email change, if any" })
  pendingEmail(@CurrentUser("sub") userId: string) {
    return this.security.pendingEmailChange(userId);
  }

  @Delete("email/change")
  @ApiOperation({ summary: "Cancel a pending email change" })
  cancelEmail(@CurrentUser("sub") userId: string) {
    return this.security.cancelEmailChange(userId);
  }

  @Get("completeness")
  @ApiOperation({
    summary: "Profile completeness",
    description:
      "Score and the list of missing fields (avatar, name, username, title, bio, location, website, a social link).",
  })
  completeness(@CurrentUser("sub") userId: string) {
    return this.security.completeness(userId);
  }

  @Post("security/password")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Change password",
    description:
      "Needs the current password. At least 12 characters, not containing your email or username. " +
      "Signs out every other device. Five wrong attempts lock this for 15 minutes.",
  })
  @ApiOkResponse({ description: "Password changed" })
  changePassword(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.security.changePassword(
      user.sub,
      user.jti,
      dto.currentPassword,
      dto.newPassword,
    );
  }

  @Get("security/sessions")
  @ApiOperation({
    summary: "Active sessions",
    description:
      "Device, browser, masked network address and last activity. `current` marks the one you're using.",
  })
  sessions(@CurrentUser() user: JwtPayload) {
    return this.security.listSessions(user.sub, user.jti);
  }

  @Delete("security/sessions/:id")
  @ApiOperation({
    summary: "Revoke one session (it is signed out immediately)",
  })
  revokeSession(
    @CurrentUser() user: JwtPayload,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.security.revokeSession(user.sub, id, user.jti);
  }

  @Delete("security/sessions")
  @ApiOperation({ summary: "Revoke all other sessions" })
  revokeOthers(@CurrentUser() user: JwtPayload) {
    return this.security.revokeOtherSessions(user.sub, user.jti);
  }

  @Post("danger/logout-all")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Log out of all other devices (same as revoking all other sessions)",
  })
  logoutAll(@CurrentUser() user: JwtPayload) {
    return this.security.revokeOtherSessions(user.sub, user.jti);
  }

  @Get("workspaces")
  @ApiOperation({
    summary: "Workspaces you can switch to",
    description:
      "Projects where you're a team member with a role. Send the owner's id in the X-Workspace-Owner header to work inside one " +
      "(project-owner, articles, airdrops, jobs, ambassador-programs, projects). Messages and settings always stay personal.",
  })
  listWorkspaces(@CurrentUser() user: JwtPayload) {
    return this.workspaces.listFor(user.actorId ?? user.sub);
  }

  @Post("danger/export")
  @ApiOperation({
    summary: "Export all my data (ZIP)",
    description:
      "Builds a ZIP of your account, project, content, applicants, messages and notifications. You're notified when it's ready. Once per 24 hours.",
  })
  requestExport(@CurrentUser("sub") userId: string) {
    return this.danger.requestExport(userId);
  }

  @Get("danger/exports")
  @ApiOperation({ summary: "My data exports" })
  exports(@CurrentUser("sub") userId: string) {
    return this.danger.listExports(userId);
  }

  @Get("danger/exports/:id/download")
  @ApiOperation({
    summary: "Download link for a finished export (valid 10 minutes)",
  })
  downloadExport(
    @CurrentUser("sub") userId: string,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.danger.downloadExport(userId, id);
  }

  @Post("danger/deactivate")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Deactivate account",
    description:
      'Body { confirm: "DEACTIVATE", password }. Hides the account and project, keeps the data, and signs you out everywhere. Signing in again reactivates.',
  })
  deactivate(
    @CurrentUser("sub") userId: string,
    @Body() dto: DangerConfirmDto,
  ) {
    return this.danger.deactivate(userId, dto);
  }

  @Delete("danger/account")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Permanently delete account",
    description:
      'Body { confirm: "DELETE", password, reason? }. Schedules deletion in 30 days: the account and its content are hidden right away, ' +
      "and signing in before then cancels it. After 30 days personal data is erased and the account is anonymised.",
  })
  deleteAccount(
    @CurrentUser("sub") userId: string,
    @Body() dto: DangerConfirmDto,
  ) {
    return this.danger.deleteAccount(userId, dto);
  }
}
