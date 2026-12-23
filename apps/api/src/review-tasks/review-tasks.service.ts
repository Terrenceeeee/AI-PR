import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { GithubService } from '../github/github.service';
import { CreateReviewTaskDto } from './dto/create-review-task.dto';
import { ReviewReportDto } from './dto/review-report.dto';
import { ReviewQueueService } from './review-queue.service';
import { SubmissionRateLimitService } from './submission-rate-limit.service';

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
    private readonly queue: ReviewQueueService,
    private readonly rateLimit: SubmissionRateLimitService,
  ) {}

  async create(
    userId: string,
    input: CreateReviewTaskDto,
    idempotencyKey?: string,
  ): Promise<ReviewTaskResponse> {
    if (idempotencyKey) {
      const existing = await this.prisma.reviewTask.findFirst({
        where: { userId, idempotencyKey },
        select: reviewTaskSelect,
      });
      if (existing) return existing as ReviewTaskResponse;
    }

    await this.rateLimit.check(userId);
    const pullRequest = await this.githubService.getPullRequest(input.prUrl);
    const parsed = this.githubService.parsePullRequestUrl(input.prUrl);
    const task = await this.prisma.reviewTask.create({
      data: {
        userId,
        prUrl: pullRequest.html_url,
        repositoryOwner: parsed.owner,
        repositoryName: parsed.repository,
        pullRequestNumber: pullRequest.number,
        title: pullRequest.title,
        idempotencyKey,
        status: 'QUEUED',
      },
      select: reviewTaskSelect,
    });
    await this.queue.enqueue(task.id, task.prUrl);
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
            select: {
              id: true,
              overallScore: true,
              findingCount: true,
              model: true,
              reviewStatus: true,
              reviewNote: true,
              reviewedAt: true,
            },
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
        runs: {
          select: {
            id: true,
            attempt: true,
            status: true,
            currentStep: true,
            maxSteps: true,
            tokensUsed: true,
            estimatedCost: true,
            checkpoint: true,
            errorCode: true,
            errorMessage: true,
            startedAt: true,
            finishedAt: true,
            events: {
              select: { sequence: true, type: true, step: true, payload: true, createdAt: true },
              orderBy: { sequence: 'asc' },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        reports: {
          select: {
            id: true,
            summary: true,
            overallScore: true,
            findingCount: true,
            model: true,
            promptTokens: true,
            completionTokens: true,
            estimatedCost: true,
            reviewStatus: true,
            reviewNote: true,
            reviewedBy: true,
            reviewedAt: true,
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
                evidence: true,
              },
              orderBy: [{ severity: 'desc' }, { createdAt: 'asc' }],
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!task) throw new NotFoundException('Review task not found');
    return task;
  }

  async reviewReport(userId: string, reportId: string, input: ReviewReportDto) {
    const report = await this.prisma.reviewReport.findFirst({
      where: { id: reportId, reviewTask: { userId } },
    });
    if (!report) throw new NotFoundException('Review report not found');
    return this.prisma.reviewReport.update({
      where: { id: reportId },
      data: {
        reviewStatus: input.status,
        reviewNote: input.note ?? null,
        reviewedBy: userId,
        reviewedAt: new Date(),
      },
    });
  }
}
