import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export enum SortOrder {
    ASC = 'ASC',
    DESC = 'DESC',
}

export class PaginationQueryDto {
    @ApiPropertyOptional({ minimum: 1, default: 1 })
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @IsOptional()
    page?: number = 1;

    @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 12 })
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    @IsOptional()
    limit?: number = 12;

    @ApiPropertyOptional({ description: 'Sort field' })
    @IsString()
    @IsOptional()
    sort?: string = 'createdAt';

    @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.DESC })
    @IsEnum(SortOrder)
    @IsOptional()
    order?: SortOrder = SortOrder.DESC;

    @ApiPropertyOptional({ description: 'Search keyword' })
    @IsString()
    @IsOptional()
    search?: string;

    @ApiPropertyOptional({ description: 'Cursor for cursor-based pagination' })
    @IsString()
    @IsOptional()
    cursor?: string;

    get skip(): number {
        return ((this.page ?? 1) - 1) * (this.limit ?? 12);
    }
}
