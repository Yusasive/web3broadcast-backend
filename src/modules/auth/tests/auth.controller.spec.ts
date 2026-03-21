import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from '../auth.controller';
import { AuthService } from '../auth.service';
import { RegisterDto, LoginDto } from '../dto';
import { Response, Request } from 'express';
import { JwtAuthGuard } from '../../../common/guards';

describe('AuthController', () => {
    let controller: AuthController;
    let service: AuthService;

    const mockAuthService = {
        register: jest.fn(),
        registerResearcher: jest.fn(),
        login: jest.fn(),
        refreshAccessToken: jest.fn(),
        logout: jest.fn(),
        verifyEmail: jest.fn(),
        resendVerificationEmail: jest.fn(),
        forgotPassword: jest.fn(),
        resetPassword: jest.fn(),
        generateMfaSecret: jest.fn(),
        verifyAndEnableMfa: jest.fn(),
    };

    const mockResponse = {
        cookie: jest.fn(),
        clearCookie: jest.fn(),
    } as unknown as Response;

    const mockRequest = {
        cookies: {
            refreshToken: 'mock-refresh-token',
        },
    } as unknown as Request;

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [AuthController],
            providers: [
                {
                    provide: AuthService,
                    useValue: mockAuthService,
                },
            ],
        })
            .overrideGuard(JwtAuthGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<AuthController>(AuthController);
        service = module.get<AuthService>(AuthService);
    });

    it('should be defined', () => {
        expect(controller).toBeDefined();
    });

    describe('register', () => {
        it('should call authService.register', async () => {
            const dto: RegisterDto = {
                email: 'test@example.com',
                password: 'password123',
                firstName: 'Test',
                lastName: 'User',
            } as RegisterDto;
            const result = { message: 'success' };
            mockAuthService.register.mockResolvedValue(result);

            expect(await controller.register(dto)).toEqual(result);
            expect(service.register).toHaveBeenCalledWith(dto);
        });
    });

    describe('login', () => {
        it('should call authService.login and set cookie', async () => {
            const dto: LoginDto = {
                email: 'test@example.com',
                password: 'password123',
            };
            const result = {
                accessToken: 'access',
                refreshToken: 'refresh',
                user: { id: '1' },
            };
            mockAuthService.login.mockResolvedValue(result);

            const loginResult = await controller.login(dto, mockResponse);

            expect(loginResult).toEqual({
                accessToken: 'access',
                user: { id: '1' },
            });
            expect(mockResponse.cookie).toHaveBeenCalled();
            expect(service.login).toHaveBeenCalledWith(dto);
        });
    });

    describe('refreshToken', () => {
        it('should call authService.refreshAccessToken and set cookie', async () => {
            const result = {
                accessToken: 'new-access',
                refreshToken: 'new-refresh',
                user: { id: '1' },
            };
            mockAuthService.refreshAccessToken.mockResolvedValue(result);

            const refreshResult = await controller.refreshToken(mockRequest, mockResponse);

            expect(refreshResult).toEqual({
                accessToken: 'new-access',
                user: { id: '1' },
            });
            expect(mockResponse.cookie).toHaveBeenCalled();
            expect(service.refreshAccessToken).toHaveBeenCalledWith('mock-refresh-token');
        });
    });

    describe('logout', () => {
        it('should call authService.logout and clear cookie', async () => {
            const user = { sub: '1', jti: 'jti' };
            const result = { message: 'logged out' };
            mockAuthService.logout.mockResolvedValue(result);

            expect(await controller.logout(user as any, mockResponse)).toEqual(result);
            expect(mockResponse.clearCookie).toHaveBeenCalledWith('refreshToken', { path: '/' });
            expect(service.logout).toHaveBeenCalledWith('jti', '1');
        });
    });

    describe('verifyEmail', () => {
        it('should call authService.verifyEmail', async () => {
            const dto = { token: 'token' };
            const result = { message: 'verified' };
            mockAuthService.verifyEmail.mockResolvedValue(result);

            expect(await controller.verifyEmail(dto as any)).toEqual(result);
            expect(service.verifyEmail).toHaveBeenCalledWith('token');
        });
    });
});
