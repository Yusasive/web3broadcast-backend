import { Test, TestingModule } from '@nestjs/testing';
import { AmbassadorController } from '../ambassador.controller';
import { AmbassadorService } from '../ambassador.service';
import { ExportsService } from '../../exports/exports.service';
import { ShareService } from '../../exports/share.service';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';

describe('AmbassadorController', () => {
    let controller: AmbassadorController;
    let service: AmbassadorService;

    const mockAmbassadorService = {
        create: jest.fn(),
        findAll: jest.fn(),
        findOne: jest.fn(),
        update: jest.fn(),
        remove: jest.fn(),
        apply: jest.fn(),
        getApplications: jest.fn(),
        updateApplicationStatus: jest.fn(),
    };

    const mockExportsService = {
        exportAmbassadorApplicants: jest.fn(),
    };

    const mockShareService = {
        forAmbassador: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [AmbassadorController],
            providers: [
                {
                    provide: AmbassadorService,
                    useValue: mockAmbassadorService,
                },
                {
                    provide: ExportsService,
                    useValue: mockExportsService,
                },
                {
                    provide: ShareService,
                    useValue: mockShareService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .overrideGuard(RolesGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<AmbassadorController>(AmbassadorController);
        service = module.get<AmbassadorService>(AmbassadorService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('findAll', () => {
        it('should call ambassadorService.findAll', async () => {
            const query = { page: 1, limit: 10 };
            const result = { data: [], total: 0 };
            mockAmbassadorService.findAll.mockResolvedValue(result);

            expect(await controller.findAll(query as any)).toEqual(result);
            expect(service.findAll).toHaveBeenCalledWith(query);
        });
    });

    describe('findOne', () => {
        it('should call ambassadorService.findOne', async () => {
            const result = { id: '1', title: 'Program' };
            mockAmbassadorService.findOne.mockResolvedValue(result);

            expect(await controller.findOne('1')).toEqual(result);
            expect(service.findOne).toHaveBeenCalledWith('1');
        });
    });

    describe('create', () => {
        it('should call ambassadorService.create', async () => {
            const data = { title: 'New Program' };
            const result = { id: '2', ...data };
            mockAmbassadorService.create.mockResolvedValue(result);

            expect(await controller.create('user-id', data)).toEqual(result);
            expect(service.create).toHaveBeenCalledWith('user-id', data);
        });
    });
});
