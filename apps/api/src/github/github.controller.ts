import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import {
  pullRequestFileSchema,
  PullRequestFileDto,
  pullRequestUrlSchema,
  PullRequestUrlDto,
} from './dto/pull-request-url.dto';
import { GithubService } from './github.service';

@Controller('github/pull-requests')
@UseGuards(JwtAuthGuard)
export class GithubController {
  constructor(private readonly githubService: GithubService) {}

  @Post('preview')
  preview(@Body(new ZodValidationPipe(pullRequestUrlSchema)) input: PullRequestUrlDto) {
    return this.githubService.preview(input.prUrl);
  }

  @Post('file-content')
  getFileContent(@Body(new ZodValidationPipe(pullRequestFileSchema)) input: PullRequestFileDto) {
    return this.githubService.getChangedFileContent(input.prUrl, input.path);
  }
}
