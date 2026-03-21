import { Test, TestingModule } from '@nestjs/testing';
import { ExportsController } from '../exports.controller';
import { ExportsService } from '../exports.service';
import { JwtAuthGuard } from '../../../common/guards';

describe('ExportsController', () => {
    let controller: ExportsController;
    let service: ExportsService;

    const mockExportsService = {
        getExportJobStatus: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [ExportsController],
            providers: [
                {
                    provide: ExportsService,
                    useValue: mockExportsService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<ExportsController>(ExportsController);
        service = module.get<ExportsService>(ExportsService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('getJobStatus', () => {
        it('should call exportsService.getExportJobStatus', async () => {
            const result = { status: 'completed', url: 'http://s3.url' };
            mockExportsService.getExportJobStatus.mockResolvedValue(result);

            expect(await controller.getJobStatus('job-1')).toEqual(result);
            expect(service.getExportJobStatus).toHaveBeenCalledWith('job-1');
        });
    });
});
