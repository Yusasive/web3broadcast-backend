import { Test, TestingModule } from '@nestjs/testing';
import { ArticlesController } from '../articles.controller';
import { ArticlesService } from '../articles.service';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';

describe('ArticlesController', () => {
    let controller: ArticlesController;
    let service: ArticlesService;

    const mockArticlesService = {
        create: jest.fn(),
        findAll: jest.fn(),
        findOne: jest.fn(),
        update: jest.fn(),
        remove: jest.fn(),
        toggleLike: jest.fn(),
        incrementView: jest.fn(),
        getComments: jest.fn(),
        createComment: jest.fn(),
        toggleComments: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [ArticlesController],
            providers: [
                {
                    provide: ArticlesService,
                    useValue: mockArticlesService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .overrideGuard(RolesGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<ArticlesController>(ArticlesController);
        service = module.get<ArticlesService>(ArticlesService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('findAll', () => {
        it('should call articlesService.findAll', async () => {
            const query = { page: 1, limit: 10 };
            const result = { data: [], total: 0 };
            mockArticlesService.findAll.mockResolvedValue(result);

            expect(await controller.findAll(query as any)).toEqual(result);
            expect(service.findAll).toHaveBeenCalledWith(query);
        });
    });

    describe('findOne', () => {
        it('should call articlesService.findOne', async () => {
            const result = { id: '1', title: 'Article' };
            mockArticlesService.findOne.mockResolvedValue(result);

            expect(await controller.findOne('1')).toEqual(result);
            expect(service.findOne).toHaveBeenCalledWith('1');
        });
    });

    describe('create', () => {
        it('should call articlesService.create', async () => {
            const data = { title: 'New Article' };
            const result = { id: '2', ...data };
            mockArticlesService.create.mockResolvedValue(result);

            expect(await controller.create('user-id', data)).toEqual(result);
            expect(service.create).toHaveBeenCalledWith('user-id', data);
        });
    });

    describe('toggleLike', () => {
        it('should call articlesService.toggleLike', async () => {
            const result = { liked: true };
            mockArticlesService.toggleLike.mockResolvedValue(result);

            expect(await controller.toggleLike('1', 'user-id')).toEqual(result);
            expect(service.toggleLike).toHaveBeenCalledWith('1', 'user-id');
        });
    });
});
