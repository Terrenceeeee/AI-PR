import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UsersModule } from '../users/users.module';
import { GithubController } from './github.controller';
import { GithubService } from './github.service';

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [GithubController],
  providers: [GithubService, JwtAuthGuard],
  exports: [GithubService],
})
export class GithubModule {}
