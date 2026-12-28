import type { ZodError } from 'zod';
import type { ErrorDetail } from './errors.js';

function safePathSegment(value: PropertyKey): string {
  const segment = String(value);
  return /^[A-Za-z_][A-Za-z0-9_]*$|^[0-9]+$/.test(segment) ? segment : '?';
}

export function validationDetails(error: ZodError): ErrorDetail[] {
  return error.issues.slice(0, 20).map((issue) => {
    let message = 'Invalid value';
    if (issue.code === 'too_small') message = 'Value is too small';
    if (issue.code === 'too_big') message = 'Value is too large';
    if (issue.code === 'unrecognized_keys') message = 'Unknown field';
    return { path: issue.path.map(safePathSegment).join('.'), message };
  });
}
