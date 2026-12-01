import { z } from 'zod';

export const createReviewTaskSchema = z.object({
  prUrl: z.string().url().max(2048),
});

export type CreateReviewTaskDto = z.infer<typeof createReviewTaskSchema>;
