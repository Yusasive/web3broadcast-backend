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
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { ProjectsService } from "./projects.service";
import { JwtAuthGuard, JwtPayload, RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";

@ApiTags("Projects")
@Controller("projects")
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Create project listing" })
  async create(@CurrentUser("sub") userId: string, @Body() data: any) {
    return this.projectsService.create(userId, data);
  }

  @Get()
  @Public()
  @ApiOperation({ summary: "List projects" })
  async findAll(@Query() query: PaginationQueryDto) {
    return this.projectsService.findAll(query);
  }

  @Get(":id")
  @Public()
  @ApiOperation({ summary: "Project detail" })
  async findOne(@Param("id") id: string) {
    return this.projectsService.findOne(id);
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Edit project" })
  async update(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() data: any,
  ) {
    return this.projectsService.update(id, user.sub, user.role, data);
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Soft delete project" })
  async remove(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.projectsService.remove(id, user.sub, user.role);
  }

  @Post(":id/updates")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Post project update" })
  async createUpdate(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() data: any,
  ) {
    return this.projectsService.createUpdate(id, userId, data);
  }

  @Get(":id/updates")
  @Public()
  @ApiOperation({ summary: "List project updates" })
  async getUpdates(
    @Param("id") id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.projectsService.getUpdates(id, query);
  }
}
