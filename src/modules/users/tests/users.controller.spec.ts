import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from '../users.controller';
import { UsersService } from '../users.service';
import { JwtAuthGuard } from '../../../common/guards';

describe('UsersController', () => {
    let controller: UsersController;
    let service: UsersService;

    const mockUsersService = {
        getProfile: jest.fn(),
        updateProfile: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [UsersController],
            providers: [
                {
                    provide: UsersService,
                    useValue: mockUsersService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<UsersController>(UsersController);
        service = module.get<UsersService>(UsersService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('getProfile', () => {
        it('should call usersService.getProfile', async () => {
            const user = { sub: 'user-id' };
            const result = { id: 'user-id', email: 'test@example.com' };
            mockUsersService.getProfile.mockResolvedValue(result);

            expect(await controller.getProfile(user as any)).toEqual(result);
            expect(service.getProfile).toHaveBeenCalledWith('user-id');
        });
    });

    describe('updateProfile', () => {
        it('should call usersService.updateProfile', async () => {
            const user = { sub: 'user-id' };
            const dto = { firstName: 'Updated' };
            const result = { id: 'user-id', ...dto };
            mockUsersService.updateProfile.mockResolvedValue(result);

            expect(await controller.updateProfile(user as any, dto)).toEqual(result);
            expect(service.updateProfile).toHaveBeenCalledWith('user-id', dto);
        });
    });
});
