import { z } from 'zod';
import { zEmail, zPassword, zToken } from '../../common/validation/zod.pipe';

export const LoginBody = z.strictObject({
  email: zEmail,
  // No length rule on login: old or mistyped passwords must still get INVALID_CREDENTIALS.
  password: z.string().min(1).max(256),
});

export const EmailBody = z.strictObject({ email: zEmail });

export const PasswordResetConfirmBody = z.strictObject({ token: zToken, newPassword: zPassword });

export const PasswordChangeBody = z.strictObject({
  currentPassword: z.string().min(1).max(256),
  newPassword: zPassword,
});

export const TokenBody = z.strictObject({ token: zToken });

export const ActivationBody = z.strictObject({ password: zPassword });
