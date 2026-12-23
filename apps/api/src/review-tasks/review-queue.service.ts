import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { ReviewEngineService } from './review-engine.service';

interface QueuedReview {
  taskId: string;
  prUrl: string;
  enqueuedAt: string;
  attempts: number;
}

@Injectable()
export class ReviewQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReviewQueueService.name);
  private redis: Redis | null = null;
  private readonly memoryQueue: QueuedReview[] = [];
  private timer: NodeJS.Timeout | null = null;
  private processing = false;

  constructor(
    private readonly config: ConfigService,
    private readonly reviewEngine: ReviewEngineService,
  ) {}

  async onModuleInit(): Promise<void> {
    const url = this.config.get<string>('REDIS_URL');
    if (url) {
      this.redis = new Redis(url, {
        maxRetriesPerRequest: 1,
        enableReadyCheck: true,
        lazyConnect: true,
      });
      this.redis.on('error', (error) =>
        this.logger.warn(`Redis queue unavailable: ${error.message}`),
      );
      try {
        await this.redis.connect();
      } catch {
        await this.redis.quit().catch(() => undefined);
        this.redis = null;
        this.logger.warn('Redis unavailable; using in-process queue fallback');
      }
    }
    this.timer = setInterval(() => void this.drain(), 500);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    if (this.redis) await this.redis.quit().catch(() => undefined);
  }

  async enqueue(taskId: string, prUrl: string): Promise<void> {
    const job: QueuedReview = { taskId, prUrl, enqueuedAt: new Date().toISOString(), attempts: 0 };
    if (this.redis) {
      await this.redis.lpush('pr-sentinel:review-queue', JSON.stringify(job));
    } else {
      this.memoryQueue.push(job);
    }
  }

  private async drain(): Promise<void> {
    if (this.processing) return;
    this.processing = true;
    try {
      let job: QueuedReview | null = null;
      if (this.redis) {
        const raw = await this.redis.rpop('pr-sentinel:review-queue');
        if (raw) job = JSON.parse(raw) as QueuedReview;
      } else {
        job = this.memoryQueue.shift() ?? null;
      }
      if (job) {
        const lockKey = `pr-sentinel:processing:${job.taskId}`;
        let locked = true;
        if (this.redis) {
          locked = (await this.redis.set(lockKey, '1', 'EX', 300, 'NX')) === 'OK';
        }
        if (!locked) return;

        try {
          await this.reviewEngine.run(job.taskId, job.prUrl);
        } catch (error) {
          const message = error instanceof Error ? error.message : 'worker review failed';
          const maxRetries = Number(this.config.get<string>('REVIEW_MAX_RETRIES') ?? 2);
          job.attempts += 1;
          if (job.attempts <= maxRetries) {
            const delayMs = Math.min(30_000, 1000 * 2 ** (job.attempts - 1));
            this.logger.warn(
              `Queued review ${job.taskId} failed; retry ${job.attempts}/${maxRetries} in ${delayMs}ms`,
            );
            setTimeout(() => {
              if (this.redis)
                void this.redis.lpush('pr-sentinel:review-queue', JSON.stringify(job));
              else this.memoryQueue.push(job);
            }, delayMs);
          } else {
            this.logger.error(`Queued review ${job.taskId} exhausted retries: ${message}`);
            if (this.redis) {
              await this.redis.lpush(
                'pr-sentinel:review-dead-letter',
                JSON.stringify({ ...job, error: message }),
              );
            }
          }
        } finally {
          if (this.redis) await this.redis.del(lockKey);
        }
      }
    } finally {
      this.processing = false;
    }
  }
}
