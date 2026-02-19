import { Controller, Post, Body, Req } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { ContactService } from './contact.service';
import { Public } from '../../common/decorators';

@ApiTags('Contact')
@Controller('contact')
export class ContactController {
    constructor(private readonly contactService: ContactService) { }

    @Post() @Public()
    @Throttle({ default: { ttl: 3600000, limit: 5 } }) // 5 per hour per IP
    @ApiOperation({ summary: 'Submit contact form' })
    async submit(@Body() data: any, @Req() req: Request) {
        const ip = req.ip || req.socket.remoteAddress || 'unknown';
        return this.contactService.submit(data, ip);
    }
}
