import { Test, TestingModule } from '@nestjs/testing';
import { SearchController } from '../search.controller';
import { SearchService } from '../search.service';

describe('SearchController', () => {
    let controller: SearchController;
    let service: SearchService;

    const mockSearchService = {
        globalSearch: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [SearchController],
            providers: [
                {
                    provide: SearchService,
                    useValue: mockSearchService,
                },
            ],
        }).compile();

        controller = module.get<SearchController>(SearchController);
        service = module.get<SearchService>(SearchService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('globalSearch', () => {
        it('should call searchService.globalSearch', async () => {
            const result = { data: [], total: 0 };
            mockSearchService.globalSearch.mockResolvedValue(result);

            expect(await controller.globalSearch('test', 'news', 1, 10)).toEqual(result);
            expect(service.globalSearch).toHaveBeenCalledWith('test', ['news'], 1, 10);
        });
    });
});
