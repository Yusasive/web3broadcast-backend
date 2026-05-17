import { Module, MiddlewareConsumer, NestModule } from "@nestjs/common";
import { ChaosMiddleware } from "./chaos.middleware";

@Module({
  providers: [ChaosMiddleware],
})
export class ChaosModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(ChaosMiddleware).forRoutes("*");
  }
}
