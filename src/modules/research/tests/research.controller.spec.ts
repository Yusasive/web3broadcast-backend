import { Test, TestingModule } from '@nestjs/testing';
import { ResearchController } from '../research.controller';
import { ResearchService } from '../research.service';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';

describe('ResearchController', () => {
    let controller: ResearchController;
    let service: ResearchService;

    const mockResearchService = {
        createPaper: jest.fn(),
        findAllPapers: jest.fn(),
        findOnePaper: jest.fn(),
        updatePaper: jest.fn(),
        removePaper: jest.fn(),
        getResearcherProfile: jest.fn(),
        updateResearcherProfile: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [ResearchController],
            providers: [
                {
                    provide: ResearchService,
                    useValue: mockResearchService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .overrideGuard(RolesGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<ResearchController>(ResearchController);
        service = module.get<ResearchService>(ResearchService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('findAllPapers', () => {
        it('should call researchService.findAllPapers', async () => {
            const query = { page: 1, limit: 10 };
            const result = { data: [], total: 0 };
            mockResearchService.findAllPapers.mockResolvedValue(result);

            expect(await controller.findAllPapers(query as any)).toEqual(result);
            expect(service.findAllPapers).toHaveBeenCalledWith(query);
        });
    });

    describe('findOnePaper', () => {
        it('should call researchService.findOnePaper', async () => {
            const result = { id: '1', title: 'Paper' };
            mockResearchService.findOnePaper.mockResolvedValue(result);

            expect(await controller.findOnePaper('1')).toEqual(result);
            expect(service.findOnePaper).toHaveBeenCalledWith('1');
        });
    });

    describe('createPaper', () => {
        it('should call researchService.createPaper', async () => {
            const data = { title: 'New Paper' };
            const result = { id: '2', ...data };
            mockResearchService.createPaper.mockResolvedValue(result);

            expect(await controller.createPaper('user-id', data)).toEqual(result);
            expect(service.createPaper).toHaveBeenCalledWith('user-id', data);
        });
    });
});
