import { z } from 'zod';

export const reviewReportSchema = z
  .object({
    status: z.enum(['APPROVED', 'REJECTED', 'NEEDS_CHANGES']),
    note: z.string().trim().min(3).max(5000).optional(),
  })
  .strict();

export type ReviewReportDto = z.infer<typeof reviewReportSchema>;
