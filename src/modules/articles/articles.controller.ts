import {
    Controller, Get, Post, Patch, Delete,
    Body, Param, Query, Req, UseGuards,
    HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';
import { ArticlesService } from './articles.service';
import { JwtAuthGuard, JwtPayload } from '../../common/guards';
import { RolesGuard } from '../../common/guards';
import { Roles, UserRole, Public, CurrentUser } from '../../common/decorators';
import { PaginationQueryDto } from '../../common/dto';

@ApiTags('Articles')
@Controller('articles')
export class ArticlesController {
    constructor(private readonly articlesService: ArticlesService) { }

    @Post()
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(UserRole.PUBLISHER, UserRole.PROJECT_OWNER, UserRole.INDIVIDUAL, UserRole.ADMIN)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Create an article' })
    async create(@CurrentUser('sub') userId: string, @Body() data: any) {
        return this.articlesService.create(userId, data);
    }

    @Get()
    @Public()
    @ApiOperation({ summary: 'List articles (paginated, filterable)' })
    async findAll(@Query() query: PaginationQueryDto) {
        return this.articlesService.findAll(query);
    }

    @Get(':id')
    @Public()
    @ApiOperation({ summary: 'Get single article' })
    async findOne(@Param('id') id: string) {
        return this.articlesService.findOne(id);
    }

    @Patch(':id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Update own article' })
    async update(
        @Param('id') id: string,
        @CurrentUser('sub') userId: string,
        @Body() data: any,
    ) {
        return this.articlesService.update(id, userId, data);
    }

    @Delete(':id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Soft delete article' })
    async remove(
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.articlesService.remove(id, user.sub, user.role);
    }

    @Post(':id/like')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth('access-token')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Toggle like on article' })
    async toggleLike(
        @Param('id') id: string,
        @CurrentUser('sub') userId: string,
    ) {
        return this.articlesService.toggleLike(id, userId);
    }

    @Post(':id/view')
    @Public()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Increment view count (debounced per IP per hour)' })
    async incrementView(
        @Param('id') id: string,
        @Req() req: Request,
    ) {
        const ip = req.ip || req.socket.remoteAddress || 'unknown';
        const user = (req as any).user;
        return this.articlesService.incrementView(id, ip, user?.sub);
    }

    @Get(':id/comments')
    @Public()
    @ApiOperation({ summary: 'List comments on article' })
    async getComments(
        @Param('id') id: string,
        @Query() query: PaginationQueryDto,
    ) {
        return this.articlesService.getComments(id, query);
    }

    @Post(':id/comments')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Post comment on article' })
    async createComment(
        @Param('id') id: string,
        @CurrentUser('sub') userId: string,
        @Body('body') body: string,
        @Body('parentId') parentId?: string,
    ) {
        return this.articlesService.createComment(id, userId, body, parentId);
    }

    @Patch(':id/comments-toggle')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Toggle comments on/off' })
    async toggleComments(
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.articlesService.toggleComments(id, user.sub, user.role);
    }
}
