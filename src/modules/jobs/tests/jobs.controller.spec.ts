import { Test, TestingModule } from '@nestjs/testing';
import { JobsController } from '../jobs.controller';
import { JobsService } from '../jobs.service';
import { ExportsService } from '../../exports/exports.service';
import { ShareService } from '../../exports/share.service';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';

describe('JobsController', () => {
    let controller: JobsController;
    let service: JobsService;

    const mockJobsService = {
        create: jest.fn(),
        findAll: jest.fn(),
        findOne: jest.fn(),
        update: jest.fn(),
        remove: jest.fn(),
        apply: jest.fn(),
        getApplications: jest.fn(),
    };

    const mockExportsService = {
        exportJobApplicants: jest.fn(),
    };

    const mockShareService = {
        forJob: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [JobsController],
            providers: [
                {
                    provide: JobsService,
                    useValue: mockJobsService,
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

        controller = module.get<JobsController>(JobsController);
        service = module.get<JobsService>(JobsService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('findAll', () => {
        it('should call jobsService.findAll', async () => {
            const query = { page: 1, limit: 10 };
            const result = { data: [], total: 0 };
            mockJobsService.findAll.mockResolvedValue(result);

            expect(await controller.findAll(query as any)).toEqual(result);
            expect(service.findAll).toHaveBeenCalledWith(query);
        });
    });

    describe('findOne', () => {
        it('should call jobsService.findOne', async () => {
            const result = { id: '1', title: 'Job' };
            mockJobsService.findOne.mockResolvedValue(result);

            expect(await controller.findOne('1')).toEqual(result);
            expect(service.findOne).toHaveBeenCalledWith('1');
        });
    });

    describe('create', () => {
        it('should call jobsService.create', async () => {
            const data = { title: 'New Job' };
            const result = { id: '2', ...data };
            mockJobsService.create.mockResolvedValue(result);

            expect(await controller.create('user-id', data)).toEqual(result);
            expect(service.create).toHaveBeenCalledWith('user-id', data);
        });
    });
});
