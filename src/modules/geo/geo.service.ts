import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../redis/redis.service';

export interface GeoResult {
    countryCode: string;
    countryName: string;
    suggestedLocale: string;
}

// ip-api.com country-to-locale mapping (top locales)
const COUNTRY_TO_LOCALE: Record<string, string> = {
    US: 'en', GB: 'en', AU: 'en', CA: 'en', NZ: 'en', IE: 'en',
    SA: 'ar', AE: 'ar', EG: 'ar', JO: 'ar', KW: 'ar', QA: 'ar',
    MA: 'ar', DZ: 'ar', TN: 'ar', LB: 'ar', IQ: 'ar', SY: 'ar',
    FR: 'fr', BE: 'fr', CH: 'fr', LU: 'fr',
    ES: 'es', MX: 'es', AR: 'es', CO: 'es', CL: 'es',
    CN: 'zh', TW: 'zh', HK: 'zh', SG: 'zh',
};

@Injectable()
export class GeoService {
    private readonly provider: string;
    private readonly CACHE_TTL = 86400; // 24 hours

    constructor(
        private readonly configService: ConfigService,
        private readonly redisService: RedisService,
    ) {
        this.provider = this.configService.get<string>('GEOIP_PROVIDER', 'ip-api');
    }

    async detectFromIp(ip: string): Promise<GeoResult> {
        // Don't geolocate loopback or private IPs
        if (!ip || ip === '::1' || ip === '127.0.0.1' || ip.startsWith('192.168.') || ip.startsWith('10.')) {
            return { countryCode: 'US', countryName: 'Local', suggestedLocale: 'en' };
        }

        const cacheKey = `geo:${ip}`;
        const cached = await this.redisService.getJson<GeoResult>(cacheKey);
        if (cached) return cached;

        try {
            const result = await this.fetchFromIpApi(ip);
            await this.redisService.setJson(cacheKey, result, this.CACHE_TTL);
            return result;
        } catch {
            return { countryCode: 'US', countryName: 'Unknown', suggestedLocale: 'en' };
        }
    }

    private async fetchFromIpApi(ip: string): Promise<GeoResult> {
        const url = `http://ip-api.com/json/${ip}?fields=status,country,countryCode`;
        const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
        const data: any = await response.json();

        if (data.status !== 'success') {
            return { countryCode: 'US', countryName: 'Unknown', suggestedLocale: 'en' };
        }

        const countryCode: string = data.countryCode || 'US';
        const countryName: string = data.country || 'Unknown';
        const suggestedLocale = COUNTRY_TO_LOCALE[countryCode] || 'en';

        return { countryCode, countryName, suggestedLocale };
    }
}
