import { z } from 'zod';

export const pullRequestUrlSchema = z.object({
  prUrl: z.string().url().max(2048),
});

export type PullRequestUrlDto = z.infer<typeof pullRequestUrlSchema>;

export const pullRequestFileSchema = pullRequestUrlSchema.extend({
  path: z
    .string()
    .min(1)
    .max(1024)
    .refine((path) => !path.includes('\\') && !path.split('/').includes('..')),
});

export type PullRequestFileDto = z.infer<typeof pullRequestFileSchema>;
