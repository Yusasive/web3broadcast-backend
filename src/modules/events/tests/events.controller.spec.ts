import { Test, TestingModule } from '@nestjs/testing';
import { EventsController } from '../events.controller';
import { EventsService } from '../events.service';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';

describe('EventsController', () => {
    let controller: EventsController;
    let service: EventsService;

    const mockEventsService = {
        create: jest.fn(),
        findAll: jest.fn(),
        findOne: jest.fn(),
        update: jest.fn(),
        remove: jest.fn(),
        addMedia: jest.fn(),
        getMedia: jest.fn(),
    };

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [EventsController],
            providers: [
                {
                    provide: EventsService,
                    useValue: mockEventsService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .overrideGuard(RolesGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<EventsController>(EventsController);
        service = module.get<EventsService>(EventsService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('findAll', () => {
        it('should call eventsService.findAll', async () => {
            const query = { page: 1, limit: 10 };
            const result = { data: [], total: 0 };
            mockEventsService.findAll.mockResolvedValue(result);

            expect(await controller.findAll(query as any)).toEqual(result);
            expect(service.findAll).toHaveBeenCalledWith(query);
        });
    });

    describe('findOne', () => {
        it('should call eventsService.findOne', async () => {
            const result = { id: '1', title: 'Event' };
            mockEventsService.findOne.mockResolvedValue(result);

            expect(await controller.findOne('1')).toEqual(result);
            expect(service.findOne).toHaveBeenCalledWith('1');
        });
    });

    describe('create', () => {
        it('should call eventsService.create', async () => {
            const data = { title: 'New Event' };
            const result = { id: '2', ...data };
            mockEventsService.create.mockResolvedValue(result);

            expect(await controller.create('user-id', data)).toEqual(result);
            expect(service.create).toHaveBeenCalledWith('user-id', data);
        });
    });
});
