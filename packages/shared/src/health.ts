import { z } from 'zod';

export const liveHealthResponseSchema = z.strictObject({ status: z.literal('ok') });
export const readyHealthResponseSchema = z.strictObject({ status: z.literal('ready') });
