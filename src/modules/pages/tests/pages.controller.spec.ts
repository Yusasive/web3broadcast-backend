import { Test, TestingModule } from '@nestjs/testing';
import { PagesController } from '../pages.controller';
import { PagesService } from '../pages.service';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';

describe('PagesController', () => {
    let controller: PagesController;
    let service: PagesService;

    const mockPagesService = {
        findBySlug: jest.fn(),
        update: jest.fn(),
        getVersions: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [PagesController],
            providers: [
                {
                    provide: PagesService,
                    useValue: mockPagesService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .overrideGuard(RolesGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<PagesController>(PagesController);
        service = module.get<PagesService>(PagesService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('findBySlug', () => {
        it('should call pagesService.findBySlug', async () => {
            const result = { slug: 'home', content: 'Home Page' };
            mockPagesService.findBySlug.mockResolvedValue(result);

            expect(await controller.findBySlug('home')).toEqual(result);
            expect(service.findBySlug).toHaveBeenCalledWith('home');
        });
    });

    describe('update', () => {
        it('should call pagesService.update', async () => {
            const result = { slug: 'home', content: 'Updated Home Page' };
            mockPagesService.update.mockResolvedValue(result);

            expect(await controller.update('home', 'Updated Home Page', 'admin-id')).toEqual(result);
            expect(service.update).toHaveBeenCalledWith('home', 'Updated Home Page', 'admin-id');
        });
    });
});
