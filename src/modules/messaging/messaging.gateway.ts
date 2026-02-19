import {
    WebSocketGateway,
    WebSocketServer,
    SubscribeMessage,
    OnGatewayConnection,
    OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { MessagingService } from './messaging.service';

@WebSocketGateway({
    cors: { origin: '*', credentials: true },
    namespace: '/messages',
})
export class MessagingGateway
    implements OnGatewayConnection, OnGatewayDisconnect {
    @WebSocketServer()
    server: Server;

    private userSockets = new Map<string, string[]>(); // userId -> socketIds

    constructor(private messagingService: MessagingService) { }

    handleConnection(client: Socket) {
        const userId = client.handshake.query.userId as string;
        if (userId) {
            const existing = this.userSockets.get(userId) || [];
            existing.push(client.id);
            this.userSockets.set(userId, existing);
            client.data.userId = userId;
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

    @SubscribeMessage('sendMessage')
    async handleSendMessage(
        client: Socket,
        payload: { conversationId: string; body: string },
    ) {
        const userId = client.data.userId;
        if (!userId) return;

        const message = await this.messagingService.sendMessage(
            payload.conversationId,
            userId,
            payload.body,
        );

        // Emit to all participants
        this.server.to(payload.conversationId).emit('newMessage', message);
        return message;
    }

    @SubscribeMessage('joinConversation')
    handleJoinConversation(
        client: Socket,
        payload: { conversationId: string },
    ) {
        client.join(payload.conversationId);
    }

    @SubscribeMessage('leaveConversation')
    handleLeaveConversation(
        client: Socket,
        payload: { conversationId: string },
    ) {
        client.leave(payload.conversationId);
    }

    // Notify a specific user (called from services)
    notifyUser(userId: string, event: string, data: any) {
        const socketIds = this.userSockets.get(userId) || [];
        socketIds.forEach((socketId) => {
            this.server.to(socketId).emit(event, data);
        });
    }
}
