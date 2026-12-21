import { z } from 'zod';

export const CARD_KINDS = ['listen_choose', 'listen_type'] as const;

export const CardKindSchema = z.enum(CARD_KINDS);
export type CardKind = z.infer<typeof CardKindSchema>;

export const RatingSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export type Rating = z.infer<typeof RatingSchema>;

export const PhraseDtoSchema = z.object({
  id: z.number().int().positive(),
  pl: z.string().min(1),
  ru: z.string().min(1),
  audioPath: z.string().nullable(),
  audioSlowPath: z.string().nullable(),
  tag: z.string(),
});
export type PhraseDto = z.infer<typeof PhraseDtoSchema>;

export const QueueItemSchema = z.object({
  cardId: z.number().int().positive(),
  kind: CardKindSchema,
  phrase: PhraseDtoSchema,
  options: z.array(z.string()).nullable(),
});
export type QueueItem = z.infer<typeof QueueItemSchema>;

export const QueueQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  kind: CardKindSchema.optional(),
});
export type QueueQuery = z.infer<typeof QueueQuerySchema>;

export const QueueResponseSchema = z.object({
  items: z.array(QueueItemSchema),
});
export type QueueResponse = z.infer<typeof QueueResponseSchema>;

export const ReviewRequestSchema = z.object({
  cardId: z.number().int().positive(),
  rating: RatingSchema,
});
export type ReviewRequest = z.infer<typeof ReviewRequestSchema>;

export const ReviewResponseSchema = z.object({
  reviewId: z.number().int().positive(),
  cardId: z.number().int().positive(),
  rating: RatingSchema,
  due: z.iso.datetime(),
  state: z.number().int().min(0).max(3),
  reps: z.number().int().min(0),
  lapses: z.number().int().min(0),
});
export type ReviewResponse = z.infer<typeof ReviewResponseSchema>;

export const PhrasesResponseSchema = z.object({
  phrases: z.array(PhraseDtoSchema),
});
export type PhrasesResponse = z.infer<typeof PhrasesResponseSchema>;

export const ErrorIssueSchema = z.object({
  path: z.string(),
  message: z.string(),
});
export type ErrorIssue = z.infer<typeof ErrorIssueSchema>;

export const ErrorResponseSchema = z.object({
  error: z.string().min(1),
  message: z.string(),
  issues: z.array(ErrorIssueSchema).optional(),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
