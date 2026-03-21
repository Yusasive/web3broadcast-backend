import { Test, TestingModule } from '@nestjs/testing';
import { NewsController } from '../news.controller';
import { NewsService } from '../news.service';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';

describe('NewsController', () => {
    let controller: NewsController;
    let service: NewsService;

    const mockNewsService = {
        create: jest.fn(),
        findAll: jest.fn(),
        getFeatured: jest.fn(),
        findOne: jest.fn(),
        update: jest.fn(),
        remove: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [NewsController],
            providers: [
                {
                    provide: NewsService,
                    useValue: mockNewsService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .overrideGuard(RolesGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<NewsController>(NewsController);
        service = module.get<NewsService>(NewsService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('findAll', () => {
        it('should call newsService.findAll', async () => {
            const query = { page: 1, limit: 10 };
            const result = { data: [], total: 0 };
            mockNewsService.findAll.mockResolvedValue(result);

            expect(await controller.findAll(query as any)).toEqual(result);
            expect(service.findAll).toHaveBeenCalledWith(query);
        });
    });

    describe('findOne', () => {
        it('should call newsService.findOne', async () => {
            const result = { id: '1', title: 'News' };
            mockNewsService.findOne.mockResolvedValue(result);

            expect(await controller.findOne('1')).toEqual(result);
            expect(service.findOne).toHaveBeenCalledWith('1');
        });
    });

    describe('create', () => {
        it('should call newsService.create', async () => {
            const data = { title: 'New News' };
            const result = { id: '2', ...data };
            mockNewsService.create.mockResolvedValue(result);

            expect(await controller.create('user-id', data)).toEqual(result);
            expect(service.create).toHaveBeenCalledWith('user-id', data);
        });
    });
});
