import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SuccessResponseDto<T> {
    @ApiProperty({ example: true })
    success: true;

    @ApiProperty()
    data: T;

    @ApiPropertyOptional()
    meta?: Record<string, any>;
}

export class ErrorDetailDto {
    @ApiProperty({ example: 'VALIDATION_ERROR' })
    code: string;

    @ApiProperty({ example: 'Validation failed' })
    message: string;

    @ApiPropertyOptional({ type: [String] })
    details?: string[];
}

export class ErrorResponseDto {
    @ApiProperty({ example: false })
    success: false;

    @ApiProperty({ type: ErrorDetailDto })
    error: ErrorDetailDto;
}

export class PaginationMetaDto {
    @ApiProperty({ example: 1 })
    page: number;

    @ApiProperty({ example: 12 })
    limit: number;

    @ApiProperty({ example: 100 })
    total: number;

    @ApiPropertyOptional({ example: 9 })
    totalPages?: number;

    @ApiPropertyOptional({ example: 'eyJpZCI6Mn0=' })
    nextCursor?: string;
}
