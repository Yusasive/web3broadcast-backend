import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { join } from 'path';
import { readFileSync, existsSync } from 'fs';

const SUPPORTED_LOCALES = ['en', 'ar', 'fr', 'es', 'zh'];
const RTL_LOCALES = new Set(['ar', 'he', 'fa', 'ur']);

// Load locale JSON files at startup
const localeCache: Record<string, Record<string, string>> = {};
for (const locale of SUPPORTED_LOCALES) {
    const filePath = join(__dirname, 'locales', `${locale}.json`);
    if (existsSync(filePath)) {
        try {
            localeCache[locale] = JSON.parse(readFileSync(filePath, 'utf-8'));
        } catch {
            localeCache[locale] = {};
        }
    } else {
        localeCache[locale] = {};
    }
}

@Injectable()
export class I18nService {
    constructor(private readonly prisma: PrismaService) { }

    /**
     * Resolve locale using TRD §11 priority order:
     * 1. User account preference (if authenticated)
     * 2. Accept-Language header
     * 3. suggestedLocale from GeoIP (passed in from controller)
     * 4. Default: 'en'
     */
    resolveLocale(acceptLanguage?: string, geoLocale?: string, userLocale?: string): string {
        if (userLocale && SUPPORTED_LOCALES.includes(userLocale)) return userLocale;
        if (acceptLanguage) {
            const preferred = acceptLanguage
                .split(',')
                .map((l) => l.split(';')[0].trim().toLowerCase().slice(0, 2))
                .find((l) => SUPPORTED_LOCALES.includes(l));
            if (preferred) return preferred;
        }
        if (geoLocale && SUPPORTED_LOCALES.includes(geoLocale)) return geoLocale;
        return 'en';
    }

    getTranslations(locale: string): Record<string, string> {
        const supported = SUPPORTED_LOCALES.includes(locale) ? locale : 'en';
        return localeCache[supported] || localeCache['en'] || {};
    }

    async getLocales() {
        const dbLocales = await this.prisma.language.findMany({
            where: { isActive: true },
            orderBy: { name: 'asc' },
        });
        return dbLocales.map((l: { code: string;[key: string]: any }) => ({
            ...l,
            isRtl: RTL_LOCALES.has(l.code),
        }));
    }
}
