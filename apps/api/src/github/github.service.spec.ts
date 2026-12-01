import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GithubService } from './github.service';

describe('GithubService.parsePullRequestUrl', () => {
  const service = new GithubService({ get: () => undefined } as unknown as ConfigService);

  it('parses a canonical GitHub pull request URL', () => {
    expect(service.parsePullRequestUrl('https://github.com/acme/widget/pull/42')).toEqual({
      owner: 'acme',
      repository: 'widget',
      number: 42,
    });
  });

  it('accepts an optional trailing slash', () => {
    expect(service.parsePullRequestUrl('https://github.com/acme/widget/pull/42/').number).toBe(42);
  });

  it.each([
    'http://github.com/acme/widget/pull/42',
    'https://github.com.evil.test/acme/widget/pull/42',
    'https://example.com/acme/widget/pull/42',
    'https://github.com/acme/widget/issues/42',
    'https://github.com/acme/widget/pull/0',
  ])('rejects invalid URL %s', (url) => {
    expect(() => service.parsePullRequestUrl(url)).toThrow(BadRequestException);
  });
});
