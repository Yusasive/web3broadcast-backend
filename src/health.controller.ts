import { Controller, Get } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiOkResponse } from "@nestjs/swagger";

@ApiTags("Health")
@Controller("health")
export class HealthController {
  @Get()
  @ApiOperation({ summary: "Service health check" })
  @ApiOkResponse({
    description: "Service is up and running",
    schema: { example: { status: "ok" } },
  })
  check() {
    return { status: "ok" };
  }
}
