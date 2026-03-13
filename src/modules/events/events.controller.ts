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
import { EventsService } from "./events.service";
import { JwtAuthGuard, JwtPayload, RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";

@ApiTags("Events")
@Controller("events")
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Create event" })
  async create(@CurrentUser("sub") userId: string, @Body() data: any) {
    return this.eventsService.create(userId, data);
  }

  @Get()
  @Public()
  @ApiOperation({ summary: "List events" })
  async findAll(@Query() query: PaginationQueryDto) {
    return this.eventsService.findAll(query);
  }

  @Get(":id")
  @Public()
  @ApiOperation({ summary: "Event detail" })
  async findOne(@Param("id") id: string) {
    return this.eventsService.findOne(id);
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Edit event" })
  async update(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() data: any,
  ) {
    return this.eventsService.update(id, user.sub, user.role, data);
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Soft delete event" })
  async remove(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.eventsService.remove(id, user.sub, user.role);
  }

  @Post(":id/media")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Upload post-event media" })
  async addMedia(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() data: any,
  ) {
    return this.eventsService.addMedia(id, userId, data);
  }

  @Get(":id/media")
  @Public()
  @ApiOperation({ summary: "List event media" })
  async getMedia(@Param("id") id: string) {
    return this.eventsService.getMedia(id);
  }
}
