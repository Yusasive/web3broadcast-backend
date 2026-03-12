import { Controller, Get, Param, Headers, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam } from '@nestjs/swagger';
import { I18nService } from './i18n.service';

@ApiTags('i18n')
@Controller('i18n')
export class I18nController {
    constructor(private readonly i18nService: I18nService) { }

    @Get('locales')
    @ApiOperation({ summary: 'List all active locales (from DB) with RTL flag' })
    async getLocales() {
        return this.i18nService.getLocales();
    }

    @Get('translations/:locale')
    @ApiOperation({ summary: 'Get all translation keys for a given locale' })
    @ApiParam({ name: 'locale', example: 'en', description: 'Locale code: en | ar | fr | es | zh' })
    getTranslations(@Param('locale') locale: string) {
        return this.i18nService.getTranslations(locale);
    }

    @Get('resolve')
    @ApiOperation({ summary: 'Resolve best locale for a request (header + geo)' })
    resolveLocale(
        @Headers('accept-language') acceptLanguage?: string,
        @Query('geo') geoLocale?: string,
        @Query('user') userLocale?: string,
    ) {
        const resolved = this.i18nService.resolveLocale(acceptLanguage, geoLocale, userLocale);
        return { locale: resolved, isRtl: ['ar', 'he', 'fa', 'ur'].includes(resolved) };
    }
}
