import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { PaginationQueryDto } from '../../common/dto';

@Injectable()
export class MessagingService {
    constructor(private prisma: PrismaService) { }

    async getConversations(userId: string) {
        const participations = await this.prisma.conversationParticipant.findMany({
            where: { userId },
            include: {
                conversation: {
                    include: {
                        participants: { include: { user: { include: { profile: true } } } },
                        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
                    },
                },
            },
            orderBy: { conversation: { updatedAt: 'desc' } },
        });

        return participations.map((p: any) => ({
            conversationId: p.conversationId,
            participants: p.conversation.participants
                .filter((part: any) => part.userId !== userId)
                .map((part: any) => ({
                    id: part.user.id,
                    displayName: part.user.profile?.displayName,
                    avatarKey: part.user.profile?.avatarKey,
                })),
            lastMessage: p.conversation.messages[0] || null,
            updatedAt: p.conversation.updatedAt,
        }));
    }

    async getMessages(conversationId: string, userId: string, query: PaginationQueryDto) {
        // Verify participation
        const participant = await this.prisma.conversationParticipant.findFirst({
            where: { conversationId, userId },
        });
        if (!participant) throw new ForbiddenException('Not a participant');

        const [items, total] = await Promise.all([
            this.prisma.message.findMany({
                where: { conversationId },
                include: { sender: { include: { profile: true } } },
                orderBy: { createdAt: 'desc' },
                skip: query.skip,
                take: query.limit,
            }),
            this.prisma.message.count({ where: { conversationId } }),
        ]);

        // Mark messages as read
        await this.prisma.message.updateMany({
            where: { conversationId, senderId: { not: userId }, isRead: false },
            data: { isRead: true, readAt: new Date() },
        });

        return {
            data: items.reverse(),
            meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / (query.limit || 25)) },
        };
    }

    async sendMessage(conversationId: string, senderId: string, body: string) {
        const participant = await this.prisma.conversationParticipant.findFirst({
            where: { conversationId, userId: senderId },
        });
        if (!participant) throw new ForbiddenException('Not a participant');

        const message = await this.prisma.message.create({
            data: { conversationId, senderId, body },
            include: { sender: { include: { profile: true } } },
        });

        // Update conversation timestamp
        await this.prisma.conversation.update({
            where: { id: conversationId },
            data: { updatedAt: new Date() },
        });

        return message;
    }

    async getUnreadCount(userId: string) {
        const count = await this.prisma.message.count({
            where: {
                isRead: false,
                senderId: { not: userId },
                conversation: {
                    participants: { some: { userId } },
                },
            },
        });
        return { unreadCount: count };
    }
}
