import { randomUUID } from 'node:crypto';
import type { RequestHandler, Response } from 'express';

export function getRequestId(response: Response): string {
  const value: unknown = response.locals.requestId;
  return typeof value === 'string' ? value : 'req_missing';
}

export const requestId: RequestHandler = (_request, response, next) => {
  const id = `req_${randomUUID()}`;
  response.locals.requestId = id;
  response.setHeader('X-Request-Id', id);
  next();
};
