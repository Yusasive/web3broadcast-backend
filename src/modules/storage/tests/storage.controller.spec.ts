import { Test, TestingModule } from '@nestjs/testing';
import { StorageController } from '../storage.controller';
import { StorageService } from '../storage.service';
import { JwtAuthGuard } from '../../../common/guards';

describe('StorageController', () => {
    let controller: StorageController;
    let service: StorageService;

    const mockStorageService = {
        getPresignedUploadUrl: jest.fn(),
        getPresignedDownloadUrl: jest.fn(),
        deleteFile: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [StorageController],
            providers: [
                {
                    provide: StorageService,
                    useValue: mockStorageService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<StorageController>(StorageController);
        service = module.get<StorageService>(StorageService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('getPresignedUpload', () => {
        it('should call storageService.getPresignedUploadUrl', async () => {
            const data = { folder: 'test', filename: 'test.jpg', contentType: 'image/jpeg' };
            const result = { url: 'http://s3.url' };
            mockStorageService.getPresignedUploadUrl.mockResolvedValue(result);

            expect(await controller.getPresignedUpload(data)).toEqual(result);
            expect(service.getPresignedUploadUrl).toHaveBeenCalledWith('test', 'test.jpg', 'image/jpeg', undefined);
        });
    });

    describe('getPresignedDownload', () => {
        it('should call storageService.getPresignedDownloadUrl', async () => {
            const result = 'http://s3.download.url';
            mockStorageService.getPresignedDownloadUrl.mockResolvedValue(result);

            expect(await controller.getPresignedDownload('test-key')).toEqual({ url: result });
            expect(service.getPresignedDownloadUrl).toHaveBeenCalledWith('test-key');
        });
    });
});
