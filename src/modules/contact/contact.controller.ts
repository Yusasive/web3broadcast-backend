import { Controller, Post, Body, Req } from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiTooManyRequestsResponse,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { Request } from "express";
import { ContactService } from "./contact.service";
import { Public } from "../../common/decorators";
import { ContactDto, ContactResponseDto } from "./dto/contact.dto";

@ApiTags("Contact")
@Controller("contact")
export class ContactController {
  constructor(private readonly contactService: ContactService) {}

  @Post()
  @Public()
  @Throttle({ default: { ttl: 3600000, limit: 5 } })
  @ApiOperation({
    summary: "Submit a contact form (rate limited: 5 per hour per IP)",
  })
  @ApiOkResponse({ type: ContactResponseDto })
  @ApiTooManyRequestsResponse({
    description: "Too many requests. Try again later.",
  })
  async submit(@Body() data: ContactDto, @Req() req: Request) {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    return this.contactService.submit(data, ip);
  }
}
