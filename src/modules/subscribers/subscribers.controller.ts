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
  ApiConflictResponse,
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
  @ApiConflictResponse({ description: "Email already subscribed" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiTooManyRequestsResponse({ description: "Too many requests" })
  async subscribe(@Body() dto: SubscribeDto) {
    return this.subscribersService.subscribe(dto);
  }

  @Get("unsubscribe")
  @Public()
  @HttpCode(HttpStatus.OK)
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
