import { Test, TestingModule } from '@nestjs/testing';
import { AdminController } from '../admin.controller';
import { AdminService } from '../admin.service';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';

describe('AdminController', () => {
    let controller: AdminController;
    let service: AdminService;

    const mockAdminService = {
        getDashboardStats: jest.fn(),
        getUsers: jest.fn(),
        updateUserStatus: jest.fn(),
        deleteUser: jest.fn(),
        createResearcherInvite: jest.fn(),
        getFeatureFlags: jest.fn(),
        toggleFeatureFlag: jest.fn(),
        moderateContent: jest.fn(),
        getAuditLog: jest.fn(),
        getContactSubmissions: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [AdminController],
            providers: [
                {
                    provide: AdminService,
                    useValue: mockAdminService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .overrideGuard(RolesGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<AdminController>(AdminController);
        service = module.get<AdminService>(AdminService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('getDashboard', () => {
        it('should call adminService.getDashboardStats', async () => {
            const result = { stats: 'ok' };
            mockAdminService.getDashboardStats.mockResolvedValue(result);

            expect(await controller.getDashboard()).toEqual(result);
            expect(service.getDashboardStats).toHaveBeenCalled();
        });
    });

    describe('getUsers', () => {
        it('should call adminService.getUsers', async () => {
            const query = { page: 1, limit: 10 };
            const result = { data: [], total: 0 };
            mockAdminService.getUsers.mockResolvedValue(result);

            expect(await controller.getUsers(query as any)).toEqual(result);
            expect(service.getUsers).toHaveBeenCalledWith(query);
        });
    });

    describe('updateUserStatus', () => {
        it('should call adminService.updateUserStatus', async () => {
            const result = { message: 'status updated' };
            mockAdminService.updateUserStatus.mockResolvedValue(result);

            expect(await controller.updateUserStatus('user-id', 'ACTIVE', 'admin-id')).toEqual(result);
            expect(service.updateUserStatus).toHaveBeenCalledWith('user-id', 'ACTIVE', 'admin-id');
        });
    });

    describe('deleteUser', () => {
        it('should call adminService.deleteUser', async () => {
            const result = { message: 'user deleted' };
            mockAdminService.deleteUser.mockResolvedValue(result);

            expect(await controller.deleteUser('user-id', 'admin-id')).toEqual(result);
            expect(service.deleteUser).toHaveBeenCalledWith('user-id', 'admin-id');
        });
    });
});
