import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface ShareMeta {
    shareUrl: string;
    ogTitle: string;
    ogDescription: string;
    ogImage: string | null;
}

@Injectable()
export class ShareService {
    private readonly frontendUrl: string;
    private readonly cdnBaseUrl: string;

    constructor(private readonly configService: ConfigService) {
        this.frontendUrl = this.configService.get<string>('FRONTEND_URL', 'http://localhost:5173');
        this.cdnBaseUrl = this.configService.get<string>('CDN_BASE_URL', '');
    }

    forJob(job: any): ShareMeta {
        return {
            shareUrl: `${this.frontendUrl}/jobs/${job.slug}`,
            ogTitle: `${job.title} at ${job.company} — Web3Broadcast Jobs`,
            ogDescription: this.excerpt(job.description, 160),
            ogImage: this.resolveImage(job.bannerKey),
        };
    }

    forAirdrop(airdrop: any): ShareMeta {
        return {
            shareUrl: `${this.frontendUrl}/airdrops/${airdrop.slug}`,
            ogTitle: `${airdrop.name} — Web3Broadcast Airdrops`,
            ogDescription: this.excerpt(airdrop.description, 160),
            ogImage: this.resolveImage(airdrop.bannerKey),
        };
    }

    forAmbassador(program: any): ShareMeta {
        return {
            shareUrl: `${this.frontendUrl}/ambassador-programs/${program.slug}`,
            ogTitle: `${program.title} Ambassador Program — Web3Broadcast`,
            ogDescription: this.excerpt(program.description, 160),
            ogImage: this.resolveImage(program.bannerKey),
        };
    }

    forEvent(event: any): ShareMeta {
        const date = event.startDate
            ? new Date(event.startDate).toLocaleDateString('en-US', { dateStyle: 'long' })
            : '';
        return {
            shareUrl: `${this.frontendUrl}/events/${event.slug}`,
            ogTitle: `${event.title} — Web3Broadcast Events`,
            ogDescription: `${date ? date + ' · ' : ''}${this.excerpt(event.description, 120)}`,
            ogImage: this.resolveImage(event.bannerKey),
        };
    }

    forProject(project: any): ShareMeta {
        return {
            shareUrl: `${this.frontendUrl}/projects/${project.slug}`,
            ogTitle: `${project.name} — Web3Broadcast Project Directory`,
            ogDescription: this.excerpt(project.description, 160),
            ogImage: this.resolveImage(project.logoKey),
        };
    }

    forArticle(article: any): ShareMeta {
        return {
            shareUrl: `${this.frontendUrl}/articles/${article.slug}`,
            ogTitle: `${article.title} — Web3Broadcast`,
            ogDescription: this.excerpt(article.excerpt || article.body, 160),
            ogImage: this.resolveImage(article.coverImageKey),
        };
    }

    forNews(news: any): ShareMeta {
        return {
            shareUrl: `${this.frontendUrl}/news/${news.slug}`,
            ogTitle: `${news.title} — Web3Broadcast News`,
            ogDescription: this.excerpt(news.excerpt || news.body, 160),
            ogImage: this.resolveImage(news.coverImageKey),
        };
    }

    private excerpt(text: string, maxLen: number): string {
        if (!text) return 'Read more on Web3Broadcast.';
        // Strip HTML tags
        const plain = text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        return plain.length <= maxLen ? plain : plain.slice(0, maxLen - 3) + '...';
    }

    private resolveImage(key: string | null | undefined): string | null {
        if (!key) return null;
        if (key.startsWith('http')) return key;
        return this.cdnBaseUrl ? `${this.cdnBaseUrl}/${key}` : null;
    }
}
