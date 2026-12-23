import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class SubmissionRateLimitService {
  private redis: Redis | null = null;
  private readonly memory = new Map<string, { count: number; expiresAt: number }>();

  constructor(private readonly config: ConfigService) {
    const url = this.config.get<string>('REDIS_URL');
    if (url) {
      this.redis = new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: true });
      this.redis.connect().catch(() => {
        void this.redis?.quit().catch(() => undefined);
        this.redis = null;
      });
    }
  }

  async check(userId: string): Promise<void> {
    const limit = Number(this.config.get<string>('REVIEW_SUBMISSION_LIMIT') ?? 10);
    const windowSeconds = Number(
      this.config.get<string>('REVIEW_SUBMISSION_WINDOW_SECONDS') ?? 3600,
    );
    const key = `pr-sentinel:submit:${userId}`;
    let count: number;

    if (this.redis) {
      count = await this.redis.incr(key);
      if (count === 1) await this.redis.expire(key, windowSeconds);
      const ttl = await this.redis.ttl(key);
      if (count > limit) {
        throw new HttpException(
          { message: 'Review submission limit exceeded', retryAfterSeconds: Math.max(ttl, 1) },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      return;
    }

    const now = Date.now();
    const existing = this.memory.get(key);
    if (!existing || existing.expiresAt <= now) {
      this.memory.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
      return;
    }
    existing.count += 1;
    if (existing.count > limit) {
      throw new HttpException(
        {
          message: 'Review submission limit exceeded',
          retryAfterSeconds: Math.ceil((existing.expiresAt - now) / 1000),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
