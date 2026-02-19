import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class UsersService {
    constructor(private prisma: PrismaService) { }

    async findById(id: string) {
        const user = await this.prisma.user.findUnique({
            where: { id, deletedAt: null },
            include: { profile: true },
        });
        if (!user) throw new NotFoundException('User not found');
        return this.sanitizeUser(user);
    }

    async findByEmail(email: string) {
        return this.prisma.user.findUnique({
            where: { email: email.toLowerCase().trim(), deletedAt: null },
            include: { profile: true },
        });
    }

    async getProfile(userId: string) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId, deletedAt: null },
            include: { profile: true },
        });
        if (!user) throw new NotFoundException('User not found');
        return this.sanitizeUser(user);
    }

    async updateProfile(userId: string, data: any) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            include: { profile: true },
        });
        if (!user) throw new NotFoundException('User not found');

        const profile = await this.prisma.userProfile.upsert({
            where: { userId },
            update: {
                firstName: data.firstName,
                lastName: data.lastName,
                displayName: data.displayName,
                bio: data.bio,
                country: data.country,
                phone: data.phone,
                telegram: data.telegram,
                twitter: data.twitter,
                linkedin: data.linkedin,
                website: data.website,
            },
            create: {
                userId,
                firstName: data.firstName,
                lastName: data.lastName,
                displayName: data.displayName,
                bio: data.bio,
                country: data.country,
            },
        });

        return profile;
    }

    private sanitizeUser(user: any) {
        const { passwordHash, totpSecret, ...safeUser } = user;
        return safeUser;
    }
}
