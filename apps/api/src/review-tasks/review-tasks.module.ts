import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GithubModule } from '../github/github.module';
import { UsersModule } from '../users/users.module';
import { ReviewTasksController } from './review-tasks.controller';
import { ReviewTasksService } from './review-tasks.service';
import { ReviewEngineService } from './review-engine.service';

@Module({
  imports: [AuthModule, GithubModule, UsersModule],
  controllers: [ReviewTasksController],
  providers: [ReviewTasksService, ReviewEngineService, JwtAuthGuard],
})
export class ReviewTasksModule {}
