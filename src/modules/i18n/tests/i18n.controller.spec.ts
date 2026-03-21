import { Test, TestingModule } from '@nestjs/testing';
import { I18nController } from '../i18n.controller';
import { I18nService } from '../i18n.service';

describe('I18nController', () => {
    let controller: I18nController;
    let service: I18nService;

    const mockI18nService = {
        getLocales: jest.fn(),
        getTranslations: jest.fn(),
        resolveLocale: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [I18nController],
            providers: [
                {
                    provide: I18nService,
                    useValue: mockI18nService,
                },
            ],
        }).compile();

        controller = module.get<I18nController>(I18nController);
        service = module.get<I18nService>(I18nService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('getLocales', () => {
        it('should call i18nService.getLocales', async () => {
            const result = [{ code: 'en', name: 'English', isRtl: false }];
            mockI18nService.getLocales.mockResolvedValue(result);

            expect(await controller.getLocales()).toEqual(result);
            expect(service.getLocales).toHaveBeenCalled();
        });
    });

    describe('resolveLocale', () => {
        it('should call i18nService.resolveLocale', async () => {
            mockI18nService.resolveLocale.mockReturnValue('en');

            expect(await controller.resolveLocale('en-US', 'en', 'en')).toEqual({
                locale: 'en',
                isRtl: false,
            });
            expect(service.resolveLocale).toHaveBeenCalledWith('en-US', 'en', 'en');
        });
    });
});
