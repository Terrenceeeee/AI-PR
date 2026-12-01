import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface PullRequestReference {
  owner: string;
  repository: string;
  number: number;
}

interface GitHubPullRequest {
  number: number;
  title: string;
  state: string;
  html_url: string;
  body: string | null;
  user: { login: string };
  head: { sha: string; ref: string };
  base: { ref: string };
  additions: number;
  deletions: number;
  changed_files: number;
  created_at: string;
  updated_at: string;
}

interface GitHubChangedFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}

interface GitHubContent {
  type: string;
  encoding: string;
  size: number;
  content: string;
}

@Injectable()
export class GithubService {
  private readonly token: string | undefined;

  constructor(config: ConfigService) {
    this.token = config.get<string>('GITHUB_TOKEN') || undefined;
  }

  parsePullRequestUrl(value: string): PullRequestReference {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new BadRequestException('Invalid GitHub pull request URL');
    }

    const match = /^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)\/?$/.exec(url.pathname);
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'github.com' ||
      url.port ||
      url.username ||
      url.password ||
      !match
    ) {
      throw new BadRequestException(
        'URL must be an https://github.com/{owner}/{repo}/pull/{number} link',
      );
    }

    const number = Number(match[3]);
    if (!Number.isSafeInteger(number) || number < 1) {
      throw new BadRequestException('Pull request number is invalid');
    }

    return { owner: match[1]!, repository: match[2]!, number };
  }

  async getPullRequest(prUrl: string): Promise<GitHubPullRequest> {
    const reference = this.parsePullRequestUrl(prUrl);
    return this.requestJson<GitHubPullRequest>(
      `/repos/${encodeURIComponent(reference.owner)}/${encodeURIComponent(reference.repository)}/pulls/${reference.number}`,
    );
  }

  async preview(prUrl: string) {
    const reference = this.parsePullRequestUrl(prUrl);
    const repoPath = `/repos/${encodeURIComponent(reference.owner)}/${encodeURIComponent(reference.repository)}/pulls/${reference.number}`;
    const [pullRequest, diff, files] = await Promise.all([
      this.requestJson<GitHubPullRequest>(repoPath),
      this.requestText(repoPath, 'application/vnd.github.diff'),
      this.requestJson<GitHubChangedFile[]>(`${repoPath}/files?per_page=100`),
    ]);

    return {
      pullRequest: {
        number: pullRequest.number,
        title: pullRequest.title,
        state: pullRequest.state,
        url: pullRequest.html_url,
        description: pullRequest.body,
        author: pullRequest.user.login,
        headRef: pullRequest.head.ref,
        baseRef: pullRequest.base.ref,
        headSha: pullRequest.head.sha,
        additions: pullRequest.additions,
        deletions: pullRequest.deletions,
        changedFiles: pullRequest.changed_files,
      },
      diff,
      files: files.map(({ filename, status, additions, deletions, changes, patch }) => ({
        filename,
        status,
        additions,
        deletions,
        changes,
        patch: patch ?? null,
      })),
      filesPageLimit: 100,
    };
  }

  async getChangedFileContent(
    prUrl: string,
    path: string,
  ): Promise<{ path: string; content: string }> {
    const reference = this.parsePullRequestUrl(prUrl);
    const repoPath = `/repos/${encodeURIComponent(reference.owner)}/${encodeURIComponent(reference.repository)}/pulls/${reference.number}`;
    const [pullRequest, files] = await Promise.all([
      this.requestJson<GitHubPullRequest>(repoPath),
      this.requestJson<GitHubChangedFile[]>(`${repoPath}/files?per_page=100`),
    ]);
    const changedFile = files.find((file) => file.filename === path);
    if (!changedFile || changedFile.status === 'removed') {
      throw new NotFoundException('File is not an available file in this pull request');
    }

    const contentPath = path.split('/').map(encodeURIComponent).join('/');
    const content = await this.requestJson<GitHubContent>(
      `/repos/${encodeURIComponent(reference.owner)}/${encodeURIComponent(reference.repository)}/contents/${contentPath}?ref=${encodeURIComponent(pullRequest.head.sha)}`,
    );
    if (content.type !== 'file' || content.encoding !== 'base64') {
      throw new BadGatewayException('GitHub did not return a text file');
    }
    if (content.size > 1_000_000) {
      throw new BadGatewayException('File exceeds the 1 MB content limit');
    }

    return {
      path,
      content: Buffer.from(content.content.replace(/\n/g, ''), 'base64').toString('utf8'),
    };
  }

  private async requestJson<T>(path: string): Promise<T> {
    const response = await this.fetchGitHub(path, 'application/vnd.github+json');
    return (await response.json()) as T;
  }

  private async requestText(path: string, accept: string): Promise<string> {
    const response = await this.fetchGitHub(path, accept);
    return response.text();
  }

  private async fetchGitHub(path: string, accept: string): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(`https://api.github.com${path}`, {
        headers: {
          Accept: accept,
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'PR-Sentinel',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new GatewayTimeoutException('GitHub API request timed out');
      }
      throw new ServiceUnavailableException('GitHub API is currently unreachable');
    }

    if (response.ok) return response;

    if (
      response.status === 403 &&
      (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.get('retry-after'))
    ) {
      const retryAfter =
        response.headers.get('retry-after') ??
        this.secondsUntil(response.headers.get('x-ratelimit-reset'));
      throw new HttpException(
        { message: 'GitHub API rate limit exceeded', retryAfterSeconds: retryAfter },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (response.status === 404) {
      throw new NotFoundException('GitHub pull request or file not found');
    }
    if (response.status >= 500) {
      throw new BadGatewayException('GitHub API returned a server error');
    }
    throw new BadGatewayException(`GitHub API request failed with status ${response.status}`);
  }

  private secondsUntil(resetValue: string | null): string | null {
    if (!resetValue) return null;
    const seconds = Number(resetValue) - Math.floor(Date.now() / 1000);
    return String(Math.max(0, seconds));
  }
}
