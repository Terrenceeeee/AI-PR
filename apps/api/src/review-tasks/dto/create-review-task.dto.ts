import { z } from 'zod';

export const createReviewTaskSchema = z.object({
  prUrl: z.string().url().max(2048),
  repositoryOwner: z.string().trim().min(1).max(100),
  repositoryName: z.string().trim().min(1).max(100),
  pullRequestNumber: z.number().int().positive(),
  title: z.string().trim().min(1).max(500).optional(),
});

export type CreateReviewTaskDto = z.infer<typeof createReviewTaskSchema>;
