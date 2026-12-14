import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiTooManyRequestsResponse,
  ApiQuery,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { SubscribersService } from "./subscribers.service";
import { SubscribeDto, MessageResponseDto } from "./dto/subscriber.dto";
import { Public } from "../../common/decorators";

@ApiTags("Subscribers")
@Controller("subscribers")
export class SubscribersController {
  constructor(private readonly subscribersService: SubscribersService) {}

  @Post()
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: "Subscribe to platform email updates" })
  @ApiCreatedResponse({ type: MessageResponseDto })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiTooManyRequestsResponse({ description: "Too many requests" })
  async subscribe(@Body() dto: SubscribeDto) {
    return this.subscribersService.subscribe(dto);
  }

  @Get("confirm")
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60000, limit: 20 } })
  @ApiOperation({ summary: "Confirm a subscription via the emailed link" })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiNotFoundResponse({ description: "Invalid confirmation link" })
  @ApiQuery({
    name: "token",
    description: "Confirmation token from the email",
    required: true,
  })
  async confirm(@Query("token") token: string) {
    return this.subscribersService.confirm(token);
  }

  @Get("unsubscribe")
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60000, limit: 20 } })
  @ApiOperation({ summary: "Unsubscribe via email link token" })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiNotFoundResponse({
    description: "Token not found or already unsubscribed",
  })
  @ApiQuery({
    name: "token",
    description: "Unsubscribe token from email",
    required: true,
  })
  async unsubscribe(@Query("token") token: string) {
    return this.subscribersService.unsubscribe(token);
  }
}
