import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from "@nestjs/websockets";
import { OnModuleInit } from "@nestjs/common";
import { Server, Socket } from "socket.io";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { MessagingService, MessageAttachment } from "./messaging.service";
import { PresenceService } from "./presence.service";
import { RealtimeService } from "./realtime.service";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { verifyAccessToken } from "../../common/auth/access-token";

@WebSocketGateway({
  cors: {
    origin: (process.env.CORS_ORIGINS || "http://localhost:5173")
      .split(",")
      .map((o) => o.trim()),
    credentials: true,
  },
  namespace: "/messages",
})
export class MessagingGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit
{
  @WebSocketServer()
  server: Server;

  constructor(
    private messagingService: MessagingService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private presence: PresenceService,
    private prisma: PrismaService,
    private realtime: RealtimeService,
    private redis: RedisService,
  ) {}

  onModuleInit() {
    // Events published by any instance are delivered to the sockets connected here.
    this.realtime.register((e) => {
      if (e.room) this.server?.to(e.room).emit(e.event, e.data);
      if (e.user) {
        for (const id of this.presence.localSocketIds(e.user)) {
          this.server?.to(id).emit(e.event, e.data);
        }
      }
    });
  }

  async handleConnection(client: Socket) {
    const payload = await verifyAccessToken(
      this.jwtService,
      this.redis,
      this.configService.get<string>("JWT_ACCESS_SECRET")!,
      client.handshake.auth?.token,
    ).catch(() => null);
    if (!payload) {
      client.disconnect(true);
      return;
    }
    const user = await this.prisma.user
      .findUnique({
        where: { id: payload.sub },
        select: { status: true, deletedAt: true },
      })
      .catch(() => null);
    if (!user || user.status !== "ACTIVE" || user.deletedAt) {
      client.disconnect(true);
      return;
    }

    const userId = payload.sub;
    client.data.userId = userId;
    client.data.jti = payload.jti;
    this.presence.connect(userId, client.id).catch(() => {});
    // Keep the connection marked alive; stale ones expire on their own. A socket whose token was revoked
    // (logout, password reset, account frozen) is dropped at the next beat.
    client.data.heartbeat = setInterval(() => {
      this.presence.touch(userId, client.id).catch(() => {});
      this.redis
        .getRevocationReason(payload.jti)
        .then((reason) => {
          if (!reason) return;
          client.emit("sessionRevoked", { reason });
          client.disconnect(true);
        })
        .catch(() => {});
    }, 30_000);
  }

  handleDisconnect(client: Socket) {
    const userId = client.data.userId;
    if (client.data.heartbeat) clearInterval(client.data.heartbeat);
    if (userId) {
      this.presence
        .disconnect(userId, client.id)
        .then((last) => {
          // Last connection closed anywhere: remember when they were last around.
          if (last) {
            return this.prisma.user.update({
              where: { id: userId },
              data: { lastSeenAt: new Date() },
            });
          }
        })
        .catch(() => {});
    }
  }

  @SubscribeMessage("sendMessage")
  async handleSendMessage(
    client: Socket,
    payload: {
      conversationId: string;
      body: string;
      attachments?: MessageAttachment[];
    },
  ) {
    const userId = client.data.userId;
    if (!userId) return;

    const message = await this.messagingService.sendMessage(
      payload.conversationId,
      userId,
      payload.body,
      payload.attachments,
    );

    this.server.to(payload.conversationId).emit("newMessage", message);
    return message;
  }

  @SubscribeMessage("joinConversation")
  async handleJoinConversation(
    client: Socket,
    payload: { conversationId: string },
  ) {
    const userId = client.data.userId;
    if (!userId) {
      client.disconnect();
      return;
    }
    try {
      await this.messagingService.assertParticipant(
        payload.conversationId,
        userId,
      );
      client.join(payload.conversationId);
    } catch {
      // Silently ignore — do not reveal whether the conversation exists
    }
  }

  @SubscribeMessage("leaveConversation")
  handleLeaveConversation(client: Socket, payload: { conversationId: string }) {
    if (!client.data.userId) return;
    client.leave(payload.conversationId);
  }

  /** Relays "is typing" to the other people in the conversation. */
  @SubscribeMessage("typing")
  async handleTyping(
    client: Socket,
    payload: { conversationId: string; typing?: boolean },
  ) {
    const userId = client.data.userId;
    if (!userId || !payload?.conversationId) return;
    try {
      await this.messagingService.assertParticipant(
        payload.conversationId,
        userId,
      );
    } catch {
      return;
    }
    this.realtime
      .toRoom(payload.conversationId, "typing", {
        conversationId: payload.conversationId,
        userId,
        typing: payload.typing !== false,
      })
      .catch(() => {});
  }

  /** Pushes an event to everyone in a conversation room. */
  emitToConversation(conversationId: string, event: string, data: unknown) {
    this.realtime.toRoom(conversationId, event, data).catch(() => {});
  }

  notifyUser(userId: string, event: string, data: unknown) {
    this.realtime.toUser(userId, event, data).catch(() => {});
  }
}
