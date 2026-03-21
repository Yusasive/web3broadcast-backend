import { Test, TestingModule } from '@nestjs/testing';
import { GeoController } from '../geo.controller';
import { GeoService } from '../geo.service';
import { Request } from 'express';

describe('GeoController', () => {
    let controller: GeoController;
    let service: GeoService;

    const mockGeoService = {
        detectFromIp: jest.fn(),
    };

    const mockRequest = {
        headers: {},
        ip: '127.0.0.1',
    } as unknown as Request;

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [GeoController],
            providers: [
                {
                    provide: GeoService,
                    useValue: mockGeoService,
                },
            ],
        }).compile();

        controller = module.get<GeoController>(GeoController);
        service = module.get<GeoService>(GeoService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('detect', () => {
        it('should call geoService.detectFromIp', async () => {
            const result = { countryCode: 'US', countryName: 'United States', suggestedLocale: 'en' };
            mockGeoService.detectFromIp.mockResolvedValue(result);

            expect(await controller.detect(mockRequest)).toEqual(result);
            expect(service.detectFromIp).toHaveBeenCalledWith('127.0.0.1');
        });
    });
});
