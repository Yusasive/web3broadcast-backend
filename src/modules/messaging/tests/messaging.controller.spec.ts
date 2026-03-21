import { Test, TestingModule } from '@nestjs/testing';
import { MessagingController } from '../messaging.controller';
import { MessagingService } from '../messaging.service';
import { JwtAuthGuard } from '../../../common/guards';

describe('MessagingController', () => {
    let controller: MessagingController;
    let service: MessagingService;

    const mockMessagingService = {
        getConversations: jest.fn(),
        getUnreadCount: jest.fn(),
        getMessages: jest.fn(),
        sendMessage: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [MessagingController],
            providers: [
                {
                    provide: MessagingService,
                    useValue: mockMessagingService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<MessagingController>(MessagingController);
        service = module.get<MessagingService>(MessagingService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('getConversations', () => {
        it('should call messagingService.getConversations', async () => {
            const result = [{ id: '1', lastMessage: 'Hi' }];
            mockMessagingService.getConversations.mockResolvedValue(result);

            expect(await controller.getConversations('user-id')).toEqual(result);
            expect(service.getConversations).toHaveBeenCalledWith('user-id');
        });
    });

    describe('sendMessage', () => {
        it('should call messagingService.sendMessage', async () => {
            const result = { id: 'msg-1', body: 'Hello' };
            mockMessagingService.sendMessage.mockResolvedValue(result);

            expect(await controller.sendMessage('conv-1', 'user-id', 'Hello')).toEqual(result);
            expect(service.sendMessage).toHaveBeenCalledWith('conv-1', 'user-id', 'Hello');
        });
    });
});
