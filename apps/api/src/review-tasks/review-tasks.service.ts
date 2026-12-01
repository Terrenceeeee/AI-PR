import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateReviewTaskDto } from './dto/create-review-task.dto';

const reviewTaskSelect = {
  id: true,
  prUrl: true,
  repositoryOwner: true,
  repositoryName: true,
  pullRequestNumber: true,
  title: true,
  status: true,
  failureReason: true,
  createdAt: true,
  updatedAt: true,
  completedAt: true,
} satisfies Prisma.ReviewTaskSelect;

export type ReviewTaskResponse = Prisma.ReviewTaskGetPayload<{
  select: typeof reviewTaskSelect;
}>;

@Injectable()
export class ReviewTasksService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, input: CreateReviewTaskDto): Promise<ReviewTaskResponse> {
    return this.prisma.reviewTask.create({
      data: { ...input, userId },
      select: reviewTaskSelect,
    });
  }

  async findMine(userId: string, page: number, pageSize: number) {
    const where = { userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.reviewTask.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: reviewTaskSelect,
      }),
      this.prisma.reviewTask.count({ where }),
    ]);

    return { items, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  async findMineById(userId: string, id: string): Promise<ReviewTaskResponse> {
    const task = await this.prisma.reviewTask.findFirst({
      where: { id, userId },
      select: reviewTaskSelect,
    });
    if (!task) {
      throw new NotFoundException('Review task not found');
    }
    return task;
  }
}
