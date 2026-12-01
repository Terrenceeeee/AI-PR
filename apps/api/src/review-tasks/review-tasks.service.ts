import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { GithubService } from '../github/github.service';
import { CreateReviewTaskDto } from './dto/create-review-task.dto';
import { ReviewEngineService } from './review-engine.service';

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
  constructor(
    private readonly prisma: PrismaService,
    private readonly githubService: GithubService,
    private readonly reviewEngine: ReviewEngineService,
  ) {}

  async create(userId: string, input: CreateReviewTaskDto): Promise<ReviewTaskResponse> {
    const pullRequest = await this.githubService.getPullRequest(input.prUrl);
    const task = await this.prisma.reviewTask.create({
      data: {
        userId,
        prUrl: pullRequest.html_url,
        repositoryOwner: this.githubService.parsePullRequestUrl(input.prUrl).owner,
        repositoryName: this.githubService.parsePullRequestUrl(input.prUrl).repository,
        pullRequestNumber: pullRequest.number,
        title: pullRequest.title,
      },
      select: reviewTaskSelect,
    });
    try {
      await this.reviewEngine.run(task.id, task.prUrl);
    } catch {
      // Failure state and reason are persisted by the review engine for the task detail view.
    }
    return this.findMineById(userId, task.id);
  }

  async findMine(userId: string, page: number, pageSize: number) {
    const where = { userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.reviewTask.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          ...reviewTaskSelect,
          reports: {
            select: { id: true, overallScore: true, findingCount: true, model: true },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
      this.prisma.reviewTask.count({ where }),
    ]);

    return { items, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  async findMineById(userId: string, id: string): Promise<ReviewTaskResponse> {
    const task = await this.prisma.reviewTask.findFirst({
      where: { id, userId },
      select: {
        ...reviewTaskSelect,
        reports: {
          select: {
            id: true,
            summary: true,
            overallScore: true,
            findingCount: true,
            model: true,
            createdAt: true,
            findings: {
              select: {
                id: true,
                severity: true,
                category: true,
                title: true,
                description: true,
                filePath: true,
                startLine: true,
                endLine: true,
                codeSnippet: true,
                suggestion: true,
                confidence: true,
              },
              orderBy: [{ severity: 'desc' }, { createdAt: 'asc' }],
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!task) {
      throw new NotFoundException('Review task not found');
    }
    return task;
  }
}
