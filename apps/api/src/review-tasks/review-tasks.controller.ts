import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { createReviewTaskSchema, CreateReviewTaskDto } from './dto/create-review-task.dto';
import { listReviewTasksSchema, ListReviewTasksDto } from './dto/list-review-tasks.dto';
import { ReviewTasksService } from './review-tasks.service';

@Controller('review-tasks')
@UseGuards(JwtAuthGuard)
export class ReviewTasksController {
  constructor(private readonly reviewTasksService: ReviewTasksService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createReviewTaskSchema)) input: CreateReviewTaskDto,
  ) {
    return this.reviewTasksService.create(user.id, input);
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
}
