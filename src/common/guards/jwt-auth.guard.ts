import {
    Injectable,
    CanActivate,
    ExecutionContext,
    UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../redis/redis.service';
import * as jwt from 'jsonwebtoken';

export interface JwtPayload {
    sub: string;
    email: string;
    role: string;
    jti: string;
    iat: number;
    exp: number;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
    constructor(
        private reflector: Reflector,
        private configService: ConfigService,
        private redisService: RedisService,
    ) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        // Check if endpoint is marked as public
        const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);

        if (isPublic) {
            return true;
        }

        const request = context.switchToHttp().getRequest();
        const token = this.extractTokenFromHeader(request);

        if (!token) {
            throw new UnauthorizedException('Access token is required');
        }

        try {
            const secret = this.configService.get<string>('JWT_ACCESS_SECRET');
            const payload = jwt.verify(token, secret!) as JwtPayload;

            // Check token blacklist
            if (payload.jti) {
                const isBlacklisted = await this.redisService.isTokenBlacklisted(
                    payload.jti,
                );
                if (isBlacklisted) {
                    throw new UnauthorizedException('Token has been revoked');
                }
            }

            request.user = payload;
            return true;
        } catch (error) {
            if (error instanceof UnauthorizedException) throw error;
            throw new UnauthorizedException('Invalid or expired access token');
        }
    }

    private extractTokenFromHeader(request: any): string | undefined {
        const [type, token] = request.headers.authorization?.split(' ') ?? [];
        return type === 'Bearer' ? token : undefined;
    }
}
