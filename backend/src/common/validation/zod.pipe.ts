import { PipeTransform } from '@nestjs/common';
import { z, ZodError, ZodType } from 'zod';
import { AppError, FieldError } from '../errors/app-error';

export function zodToFieldErrors(error: ZodError): FieldError[] {
  const out: FieldError[] = [];
  for (const issue of error.issues) {
    const base = issue.path.map(String).join('.');
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) {
        out.push({ field: base ? `${base}.${key}` : key, code: 'UNKNOWN_PROPERTY', message: 'Unknown property' });
      }
      continue;
    }
    out.push({ field: base || '(body)', code: issue.code.toUpperCase(), message: issue.message });
  }
  return out;
}

/** Validates and transforms input; failures become 422 VALIDATION_ERROR with errors[] (PRD D17). */
export class ZodPipe<T extends ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) throw AppError.validation(zodToFieldErrors(result.error));
    return result.data;
  }
}

/** Shared field rules. */
export const zEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ message: 'Must be a valid email address' }));

export const zPassword = z
  .string()
  .min(12, 'Must be at least 12 characters')
  .max(128, 'Must be at most 128 characters');

export const zToken = z.string().min(20).max(256);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Path ids: anything that is not a UUID cannot exist, so it is a 404 like any unknown id (PRD §6.3). */
export class UuidPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!UUID_RE.test(value ?? '')) throw new AppError('NOT_FOUND');
    return value.toLowerCase();
  }
}
