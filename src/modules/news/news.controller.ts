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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { NewsService } from './news.service';
import { JwtAuthGuard } from '../../common/guards';
import { RolesGuard } from '../../common/guards';
import { Roles, UserRole, Public, CurrentUser } from '../../common/decorators';
import { PaginationQueryDto } from '../../common/dto';

@ApiTags('News')
@Controller('news')
export class NewsController {
    constructor(private readonly newsService: NewsService) { }

    @Post()
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(UserRole.ADMIN)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Create a news post (Admin only)' })
    async create(@CurrentUser('sub') userId: string, @Body() data: any) {
        return this.newsService.create(userId, data);
    }

    @Get()
    @Public()
    @ApiOperation({ summary: 'List news (paginated, filterable)' })
    async findAll(@Query() query: PaginationQueryDto) {
        return this.newsService.findAll(query);
    }

    @Get('featured')
    @Public()
    @ApiOperation({ summary: 'Get featured news' })
    async getFeatured() {
        return this.newsService.getFeatured();
    }

    @Get(':id')
    @Public()
    @ApiOperation({ summary: 'Get single news item' })
    async findOne(@Param('id') id: string) {
        return this.newsService.findOne(id);
    }

    @Patch(':id')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(UserRole.ADMIN)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Update news item (Admin only)' })
    async update(
        @Param('id') id: string,
        @CurrentUser('sub') userId: string,
        @Body() data: any,
    ) {
        return this.newsService.update(id, userId, data);
    }

    @Delete(':id')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(UserRole.ADMIN)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Soft delete news item (Admin only)' })
    async remove(@Param('id') id: string) {
        return this.newsService.remove(id);
    }
}
