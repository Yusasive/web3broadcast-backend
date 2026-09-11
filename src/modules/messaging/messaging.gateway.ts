import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { MessagingService, MessageAttachment } from "./messaging.service";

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
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private userSockets = new Map<string, string[]>();

  constructor(
    private messagingService: MessagingService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token;
      const payload = this.jwtService.verify<{ sub: string }>(token, {
        secret: this.configService.get<string>("JWT_ACCESS_SECRET"),
      });
      const userId = payload.sub;
      const existing = this.userSockets.get(userId) || [];
      existing.push(client.id);
      this.userSockets.set(userId, existing);
      client.data.userId = userId;
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    const userId = client.data.userId;
    if (userId) {
      const sockets = this.userSockets.get(userId) || [];
      this.userSockets.set(
        userId,
        sockets.filter((id) => id !== client.id),
      );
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

  notifyUser(userId: string, event: string, data: unknown) {
    const socketIds = this.userSockets.get(userId) || [];
    socketIds.forEach((socketId) => {
      this.server.to(socketId).emit(event, data);
    });
  }
}
