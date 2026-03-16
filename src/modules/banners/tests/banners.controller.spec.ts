import { Test, TestingModule } from '@nestjs/testing';
import { BannersController } from '../banners.controller';
import { BannersService } from '../banners.service';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';
import { Request } from 'express';

describe('BannersController', () => {
    let controller: BannersController;
    let service: BannersService;

    const mockBannersService = {
        findActive: jest.fn(),
        create: jest.fn(),
        findAll: jest.fn(),
        update: jest.fn(),
        remove: jest.fn(),
        trackImpression: jest.fn(),
    };

    const mockRequest = {
        ip: '127.0.0.1',
    } as unknown as Request;

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [BannersController],
            providers: [
                {
                    provide: BannersService,
                    useValue: mockBannersService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .overrideGuard(RolesGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<BannersController>(BannersController);
        service = module.get<BannersService>(BannersService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('findActive', () => {
        it('should call bannersService.findActive', async () => {
            const result = { id: '1', title: 'Banner' };
            mockBannersService.findActive.mockResolvedValue(result);

            expect(await controller.findActive('home', 'top')).toEqual(result);
            expect(service.findActive).toHaveBeenCalledWith('home', 'top');
        });
    });

    describe('trackImpression', () => {
        it('should call bannersService.trackImpression', async () => {
            const result = { success: true };
            mockBannersService.trackImpression.mockResolvedValue(result);

            expect(await controller.trackImpression('1', mockRequest, 'session-id')).toEqual(result);
            expect(service.trackImpression).toHaveBeenCalledWith('1', 'view', '127.0.0.1', 'session-id');
        });
    });
});
