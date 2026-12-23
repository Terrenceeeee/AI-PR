import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { createReviewTaskSchema, CreateReviewTaskDto } from './dto/create-review-task.dto';
import { listReviewTasksSchema, ListReviewTasksDto } from './dto/list-review-tasks.dto';
import { reviewReportSchema, ReviewReportDto } from './dto/review-report.dto';
import { ReviewTasksService } from './review-tasks.service';

@Controller('review-tasks')
@UseGuards(JwtAuthGuard)
export class ReviewTasksController {
  constructor(private readonly reviewTasksService: ReviewTasksService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(createReviewTaskSchema)) input: CreateReviewTaskDto,
  ) {
    if (idempotencyKey && !/^[-A-Za-z0-9_.]{16,128}$/.test(idempotencyKey)) {
      throw new BadRequestException(
        'Idempotency-Key must contain 16-128 letters, digits, dots, underscores or hyphens',
      );
    }
    return this.reviewTasksService.create(user.id, input, idempotencyKey);
  }

  @Get()
  findMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listReviewTasksSchema)) query: ListReviewTasksDto,
  ) {
    return this.reviewTasksService.findMine(user.id, query.page, query.pageSize);
  }

  @Get(':id')
  findMineById(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.reviewTasksService.findMineById(user.id, id);
  }

  @Patch('reports/:reportId/review')
  reviewReport(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reportId') reportId: string,
    @Body(new ZodValidationPipe(reviewReportSchema)) input: ReviewReportDto,
  ) {
    return this.reviewTasksService.reviewReport(user.id, reportId, input);
  }

  @Sse(':id/events')
  events(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      let stopped = false;
      const poll = async () => {
        if (stopped) return;
        try {
          const task = await this.reviewTasksService.findMineById(user.id, id);
          subscriber.next({ data: task } as MessageEvent);
          if (
            task.status === 'SUCCEEDED' ||
            task.status === 'FAILED' ||
            task.status === 'CANCELLED'
          ) {
            stopped = true;
            subscriber.complete();
          }
        } catch (error) {
          stopped = true;
          subscriber.error(error);
        }
      };
      void poll();
      const timer = setInterval(() => void poll(), 1000);
      return () => {
        stopped = true;
        clearInterval(timer);
      };
    });
  }
}
