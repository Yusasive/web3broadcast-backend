import { Test, TestingModule } from '@nestjs/testing';
import { NotificationsController } from '../notifications.controller';
import { NotificationsService } from '../notifications.service';
import { JwtAuthGuard } from '../../../common/guards';

describe('NotificationsController', () => {
    let controller: NotificationsController;
    let service: NotificationsService;

    const mockNotificationsService = {
        findAll: jest.fn(),
        getUnreadCount: jest.fn(),
        markRead: jest.fn(),
        markAllRead: jest.fn(),
        getPreferences: jest.fn(),
        updatePreference: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [NotificationsController],
            providers: [
                {
                    provide: NotificationsService,
                    useValue: mockNotificationsService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<NotificationsController>(NotificationsController);
        service = module.get<NotificationsService>(NotificationsService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('findAll', () => {
        it('should call notificationsService.findAll', async () => {
            const query = { page: 1, limit: 10 };
            const result = { data: [], total: 0 };
            mockNotificationsService.findAll.mockResolvedValue(result);

            expect(await controller.findAll('user-id', query as any)).toEqual(result);
            expect(service.findAll).toHaveBeenCalledWith('user-id', query);
        });
    });

    describe('markRead', () => {
        it('should call notificationsService.markRead', async () => {
            const result = { success: true };
            mockNotificationsService.markRead.mockResolvedValue(result);

            expect(await controller.markRead('notif-1', 'user-id')).toEqual(result);
            expect(service.markRead).toHaveBeenCalledWith('notif-1', 'user-id');
        });
    });
});
