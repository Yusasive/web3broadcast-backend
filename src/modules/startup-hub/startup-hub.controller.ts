import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { StartupHubService } from "./startup-hub.service";
import { ContributorProfileService } from "./contributor-profile.service";
import { Auth, CurrentUser, Public } from "../../common/decorators";
import {
  AddStartupTeamMemberDto,
  CreateListingDto,
  ListingQueryDto,
  MyListingsQueryDto,
  SetTeamCompleteDto,
  StartupRoleInputDto,
  UpdateListingDto,
  UpdateStartupRoleDto,
} from "./dto/startup-hub.dto";
import { ContributorQueryDto } from "./dto/contributor-profile.dto";

@ApiTags("Startup Hub")
@Controller("startup-hub")
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required for non-public endpoints",
})
export class StartupHubController {
  constructor(
    private readonly startupHubService: StartupHubService,
    private readonly contributorProfileService: ContributorProfileService,
  ) {}

  // ─── Discover ────────────────────────────────────────────────────────────

  @Get("listings")
  @Public()
  @ApiOperation({
    summary: "Browse published startup listings",
    description:
      "Supports search (name/description/category/role title) and filters " +
      "(category, stage, fundingStatus, country — all comma-separated for multi-select).",
  })
  @ApiOkResponse({ description: "Paginated list of startup listings" })
  async findAll(@Query() query: ListingQueryDto) {
    return this.startupHubService.findAll(query);
  }

  @Get("listings/:id")
  @Public()
  @ApiOperation({ summary: "Get a published startup listing's detail" })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiOkResponse({ description: "Listing detail returned" })
  @ApiNotFoundResponse({ description: "Listing not found" })
  async findOne(@Param("id") id: string) {
    return this.startupHubService.findOne(id);
  }

  @Get("contributors")
  @Public()
  @ApiOperation({
    summary: "Browse published contributor profiles",
    description:
      "Supports search (name/job title/skill) and filters (coreCategory, " +
      "experienceLevel — comma-separated for multi-select; minAvailableHours, " +
      "country, school).",
  })
  @ApiOkResponse({ description: "Paginated list of contributor profiles" })
  async findAllContributors(@Query() query: ContributorQueryDto) {
    return this.contributorProfileService.findAll(query);
  }

  @Get("contributors/:id")
  @Public()
  @ApiOperation({ summary: "Get a published contributor profile's detail" })
  @ApiParam({ name: "id", description: "ContributorProfile UUID or User UUID" })
  @ApiOkResponse({ description: "Contributor profile returned" })
  @ApiNotFoundResponse({ description: "Contributor profile not found" })
  async findOneContributor(@Param("id") id: string) {
    return this.contributorProfileService.findOne(id);
  }

  // ─── My Listings ─────────────────────────────────────────────────────────

  @Get("my-listings")
  @Auth()
  @ApiOperation({
    summary: "List startups you own or are a team member on",
    description:
      "filter=owned/member/all (default all), sortBy=newest/alphabetical/most_interest. " +
      "Includes ownedCount/memberCount/totalInterestReceived stats.",
  })
  @ApiOkResponse({ description: "My listings returned" })
  async getMyListings(
    @CurrentUser("sub") userId: string,
    @Query() query: MyListingsQueryDto,
  ) {
    return this.startupHubService.getMyListings(userId, query);
  }

  @Get("my-listings/:id")
  @Auth()
  @ApiOperation({
    summary: "Get full detail of a listing you own or are a member of",
    description:
      "Works regardless of DRAFT/PUBLISHED status, unlike the public detail endpoint.",
  })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiOkResponse({ description: "Listing detail returned" })
  @ApiForbiddenResponse({ description: "Not the owner or a team member" })
  async getMyListingDetail(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.startupHubService.getMyListingDetail(id, userId);
  }

  // ─── Mutations ───────────────────────────────────────────────────────────

  @Post("listings")
  @Auth()
  @ApiOperation({
    summary: "Create a startup listing",
    description:
      "Available to any authenticated user. Defaults to DRAFT status — pass status: PUBLISHED to publish immediately.",
  })
  @ApiBody({ type: CreateListingDto })
  @ApiOkResponse({ description: "Listing created" })
  async create(
    @CurrentUser("sub") userId: string,
    @Body() dto: CreateListingDto,
  ) {
    return this.startupHubService.create(userId, dto);
  }

  @Patch("listings/:id")
  @Auth()
  @ApiOperation({ summary: "Update a startup listing (owner only)" })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiBody({ type: UpdateListingDto })
  @ApiOkResponse({ description: "Listing updated" })
  @ApiForbiddenResponse({ description: "Not the listing owner" })
  async update(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdateListingDto,
  ) {
    return this.startupHubService.update(id, userId, dto);
  }

  @Delete("listings/:id")
  @Auth()
  @ApiOperation({ summary: "Delete a startup listing (owner only)" })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiOkResponse({ description: "Listing deleted" })
  @ApiForbiddenResponse({ description: "Not the listing owner" })
  async remove(@Param("id") id: string, @CurrentUser("sub") userId: string) {
    return this.startupHubService.remove(id, userId);
  }

  @Patch("listings/:id/team-complete")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Toggle whether the listing's team is marked complete (owner only)",
  })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiBody({ type: SetTeamCompleteDto })
  @ApiOkResponse({ description: "Team status updated" })
  async setTeamComplete(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: SetTeamCompleteDto,
  ) {
    return this.startupHubService.setTeamComplete(id, userId, dto);
  }

  // ─── Roles ───────────────────────────────────────────────────────────────

  @Post("listings/:id/roles")
  @Auth()
  @ApiOperation({ summary: "Add a role needed to a listing (owner only)" })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiBody({ type: StartupRoleInputDto })
  @ApiOkResponse({ description: "Role added" })
  async addRole(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: StartupRoleInputDto,
  ) {
    return this.startupHubService.addRole(id, userId, dto);
  }

  @Patch("listings/:id/roles/:roleId")
  @Auth()
  @ApiOperation({ summary: "Update a role needed (owner only)" })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiParam({ name: "roleId", description: "StartupRole UUID" })
  @ApiBody({ type: UpdateStartupRoleDto })
  @ApiOkResponse({ description: "Role updated" })
  @ApiNotFoundResponse({ description: "Role not found" })
  async updateRole(
    @Param("id") id: string,
    @Param("roleId") roleId: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: UpdateStartupRoleDto,
  ) {
    return this.startupHubService.updateRole(id, roleId, userId, dto);
  }

  @Delete("listings/:id/roles/:roleId")
  @Auth()
  @ApiOperation({ summary: "Remove a role needed (owner only)" })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiParam({ name: "roleId", description: "StartupRole UUID" })
  @ApiOkResponse({ description: "Role removed" })
  @ApiNotFoundResponse({ description: "Role not found" })
  async removeRole(
    @Param("id") id: string,
    @Param("roleId") roleId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.startupHubService.removeRole(id, roleId, userId);
  }

  // ─── Team ────────────────────────────────────────────────────────────────

  @Post("listings/:id/team")
  @Auth()
  @ApiOperation({
    summary: "Add a team member directly by email (owner only)",
    description:
      "Self-serve join requests (express interest + accept/decline) ship in a later phase — " +
      "for now the owner adds members directly, same as the Project Owner dashboard's team flow.",
  })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiBody({ type: AddStartupTeamMemberDto })
  @ApiOkResponse({ description: "Team member added" })
  @ApiBadRequestResponse({ description: "User is already a team member" })
  @ApiNotFoundResponse({ description: "No user found with that email" })
  async addTeamMember(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: AddStartupTeamMemberDto,
  ) {
    return this.startupHubService.addTeamMember(id, userId, dto);
  }

  @Delete("listings/:id/team/:memberId")
  @Auth()
  @ApiOperation({ summary: "Remove a team member (owner only)" })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiParam({ name: "memberId", description: "StartupTeamMember UUID" })
  @ApiOkResponse({ description: "Team member removed" })
  @ApiNotFoundResponse({ description: "Team member not found" })
  async removeTeamMember(
    @Param("id") id: string,
    @Param("memberId") memberId: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.startupHubService.removeTeamMember(id, memberId, userId);
  }

  @Post("listings/:id/leave")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Leave a listing you're a team member of" })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiOkResponse({ description: "Left the project" })
  @ApiBadRequestResponse({
    description: "The owner cannot leave their own listing",
  })
  @ApiNotFoundResponse({ description: "You are not on this team" })
  async leave(@Param("id") id: string, @CurrentUser("sub") userId: string) {
    return this.startupHubService.leave(id, userId);
  }
}
