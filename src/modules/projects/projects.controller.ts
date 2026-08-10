import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
  ApiParam,
} from "@nestjs/swagger";
import { ProjectsService } from "./projects.service";
import { JwtPayload } from "../../common/guards";
import { UserRole, Public, CurrentUser, Auth } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";
import {
  AddInvestorDto,
  AddTeamMemberDto,
  CreateProjectDto,
  CreateProjectUpdateDto,
  ProjectQueryDto,
  UpdateProjectDto,
} from "./dto/project.dto";

@ApiTags("Projects")
@Controller("projects")
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  @Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Create project listing",
    description:
      "Creates a new project profile in the directory. Only Project Owners and Admins can create projects.",
  })
  @ApiCreatedResponse({ description: "Project created successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  @ApiForbiddenResponse({
    description: "Forbidden — Project Owner or Admin role required",
  })
  async create(
    @CurrentUser("sub") userId: string,
    @Body() data: CreateProjectDto,
  ) {
    return this.projectsService.create(userId, data);
  }

  @Get()
  @Public()
  @ApiOperation({
    summary: "List projects",
    description:
      "Returns a paginated list of projects in the directory. Supports filtering by blockchain, category, and search keyword.",
  })
  @ApiOkResponse({ description: "Paginated list of projects" })
  async findAll(@Query() query: ProjectQueryDto) {
    return this.projectsService.findAll(query);
  }

  @Get(":id")
  @Public()
  @ApiOperation({
    summary: "Get project detail",
    description:
      "Returns the full profile of a single project including team info, links, and latest update.",
  })
  @ApiParam({ name: "id", description: "UUID of the project" })
  @ApiOkResponse({ description: "Project detail returned" })
  @ApiNotFoundResponse({ description: "Project not found" })
  async findOne(@Param("id") id: string) {
    return this.projectsService.findOne(id);
  }

  @Patch(":id")
  @Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Update project",
    description:
      "Partially updates a project listing. The requesting user must be the project owner or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the project" })
  @ApiOkResponse({ description: "Project updated successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiNotFoundResponse({ description: "Project not found" })
  @ApiForbiddenResponse({ description: "You can only edit your own projects" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async update(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() data: UpdateProjectDto,
  ) {
    return this.projectsService.update(id, user.sub, user.role, data);
  }

  @Delete(":id")
  @Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Soft delete project",
    description:
      "Marks a project as deleted. The requesting user must be the project owner or an Admin. Data is not permanently removed.",
  })
  @ApiParam({ name: "id", description: "UUID of the project" })
  @ApiOkResponse({ description: "Project deleted successfully" })
  @ApiNotFoundResponse({ description: "Project not found" })
  @ApiForbiddenResponse({ description: "Insufficient permissions" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async remove(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.projectsService.remove(id, user.sub, user.role);
  }

  @Post(":id/updates")
  @Auth()
  @ApiOperation({
    summary: "Post project update",
    description:
      "Adds a new update/announcement to the project's timeline. The requesting user must be the project owner or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the project" })
  @ApiCreatedResponse({ description: "Project update posted successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiNotFoundResponse({ description: "Project not found" })
  @ApiForbiddenResponse({
    description: "You can only post updates to your own projects",
  })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async createUpdate(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() data: CreateProjectUpdateDto,
  ) {
    return this.projectsService.createUpdate(id, userId, data);
  }

  @Get(":id/updates")
  @Public()
  @ApiOperation({
    summary: "List project updates",
    description:
      "Returns a paginated, chronological list of updates/announcements posted for the project.",
  })
  @ApiParam({ name: "id", description: "UUID of the project" })
  @ApiOkResponse({ description: "Paginated list of project updates" })
  @ApiNotFoundResponse({ description: "Project not found" })
  async getUpdates(
    @Param("id") id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.projectsService.getUpdates(id, query);
  }

  @Post(":id/team-members")
  @Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Add a team member by email",
    description:
      "Adds an existing platform user as a team member, looked up by email. " +
      "The requesting user must be the project owner or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the project" })
  @ApiCreatedResponse({ description: "Team member added" })
  @ApiBadRequestResponse({ description: "User is already a team member" })
  @ApiNotFoundResponse({ description: "Project or user not found" })
  @ApiForbiddenResponse({ description: "You can only edit your own projects" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async addTeamMember(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: AddTeamMemberDto,
  ) {
    return this.projectsService.addTeamMember(id, user.sub, user.role, dto);
  }

  @Get(":id/team-members")
  @Public()
  @ApiOperation({ summary: "List a project's team members" })
  @ApiParam({ name: "id", description: "UUID of the project" })
  @ApiOkResponse({ description: "Team members returned" })
  async getTeamMembers(@Param("id") id: string) {
    return this.projectsService.getTeamMembers(id);
  }

  @Delete(":id/team-members/:memberId")
  @Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: "Remove a team member" })
  @ApiParam({ name: "id", description: "UUID of the project" })
  @ApiParam({ name: "memberId", description: "UUID of the team member entry" })
  @ApiOkResponse({ description: "Team member removed" })
  @ApiNotFoundResponse({ description: "Project or team member not found" })
  @ApiForbiddenResponse({ description: "You can only edit your own projects" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async removeTeamMember(
    @Param("id") id: string,
    @Param("memberId") memberId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.projectsService.removeTeamMember(
      id,
      memberId,
      user.sub,
      user.role,
    );
  }

  @Post(":id/investors")
  @Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({
    summary: "Add an investor by email",
    description:
      "Adds an existing platform user as an investor, looked up by email. " +
      "The requesting user must be the project owner or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the project" })
  @ApiCreatedResponse({ description: "Investor added" })
  @ApiBadRequestResponse({
    description: "User is already listed as an investor",
  })
  @ApiNotFoundResponse({ description: "Project or user not found" })
  @ApiForbiddenResponse({ description: "You can only edit your own projects" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async addInvestor(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: AddInvestorDto,
  ) {
    return this.projectsService.addInvestor(id, user.sub, user.role, dto);
  }

  @Get(":id/investors")
  @Public()
  @ApiOperation({ summary: "List a project's investors" })
  @ApiParam({ name: "id", description: "UUID of the project" })
  @ApiOkResponse({ description: "Investors returned" })
  async getInvestors(@Param("id") id: string) {
    return this.projectsService.getInvestors(id);
  }

  @Delete(":id/investors/:investorId")
  @Auth(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: "Remove an investor" })
  @ApiParam({ name: "id", description: "UUID of the project" })
  @ApiParam({ name: "investorId", description: "UUID of the investor entry" })
  @ApiOkResponse({ description: "Investor removed" })
  @ApiNotFoundResponse({ description: "Project or investor not found" })
  @ApiForbiddenResponse({ description: "You can only edit your own projects" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async removeInvestor(
    @Param("id") id: string,
    @Param("investorId") investorId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.projectsService.removeInvestor(
      id,
      investorId,
      user.sub,
      user.role,
    );
  }
}
