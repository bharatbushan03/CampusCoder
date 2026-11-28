import { z } from 'zod';

/** New passwords only. Existing sessions can still sign in with older, shorter passwords. */
export const newPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), {
    message: 'Password must include a letter and a number',
  });
