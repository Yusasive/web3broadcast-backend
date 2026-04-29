import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
  ApiParam,
} from "@nestjs/swagger";
import { ProjectsService } from "./projects.service";
import { JwtAuthGuard, JwtPayload, RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";
import {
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
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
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
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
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
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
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
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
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
}
