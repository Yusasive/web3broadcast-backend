import { Test, TestingModule } from "@nestjs/testing";
import { ContactController } from "../contact.controller";
import { ContactService } from "../contact.service";
import { Request } from "express";

describe("ContactController", () => {
  let controller: ContactController;
  let service: ContactService;

  const mockContactService = {
    submit: jest.fn(),
  };

  const mockRequest = {
    ip: "127.0.0.1",
    socket: {},
  } as unknown as Request;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ContactController],
      providers: [
        {
          provide: ContactService,
          useValue: mockContactService,
        },
      ],
    }).compile();

    controller = module.get<ContactController>(ContactController);
    service = module.get<ContactService>(ContactService);
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("submit", () => {
    it("should call contactService.submit", async () => {
      const data = {
        name: "Test User",
        email: "test@example.com",
        subject: "Test Subject",
        message: "This is a test message",
      };
      const result = {
        message: "Your message has been sent. We will get back to you soon.",
      };
      mockContactService.submit.mockResolvedValue(result);

      expect(await controller.submit(data, mockRequest)).toEqual(result);
      expect(service.submit).toHaveBeenCalledWith(data, "127.0.0.1");
    });
  });
});
