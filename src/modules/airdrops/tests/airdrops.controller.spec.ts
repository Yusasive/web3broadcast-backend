import { Test, TestingModule } from '@nestjs/testing';
import { AirdropsController } from '../airdrops.controller';
import { AirdropsService } from '../airdrops.service';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';

describe('AirdropsController', () => {
    let controller: AirdropsController;
    let service: AirdropsService;

    const mockAirdropsService = {
        create: jest.fn(),
        findAll: jest.fn(),
        findOne: jest.fn(),
        update: jest.fn(),
        remove: jest.fn(),
        participate: jest.fn(),
        getParticipants: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [AirdropsController],
            providers: [
                {
                    provide: AirdropsService,
                    useValue: mockAirdropsService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .overrideGuard(RolesGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<AirdropsController>(AirdropsController);
        service = module.get<AirdropsService>(AirdropsService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('findAll', () => {
        it('should call airdropsService.findAll', async () => {
            const query = { page: 1, limit: 10 };
            const result = { data: [], total: 0 };
            mockAirdropsService.findAll.mockResolvedValue(result);

            expect(await controller.findAll(query as any)).toEqual(result);
            expect(service.findAll).toHaveBeenCalledWith(query);
        });
    });

    describe('findOne', () => {
        it('should call airdropsService.findOne', async () => {
            const result = { id: '1', title: 'Airdrop' };
            mockAirdropsService.findOne.mockResolvedValue(result);

            expect(await controller.findOne('1')).toEqual(result);
            expect(service.findOne).toHaveBeenCalledWith('1');
        });
    });

    describe('participate', () => {
        it('should call airdropsService.participate', async () => {
            const result = { success: true };
            mockAirdropsService.participate.mockResolvedValue(result);

            expect(await controller.participate('1', 'user-id', '0x123')).toEqual(result);
            expect(service.participate).toHaveBeenCalledWith('1', 'user-id', '0x123');
        });
    });
});
