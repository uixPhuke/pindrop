import { createHash } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { ApiError } from '../lib/errors.js';

interface RateLimitOptions {
  max: number;
  windowMs: number;
  key: (request: Request, response: Response) => string;
  capacity?: number;
  now?: () => number;
}

interface Bucket {
  count: number;
  resetsAt: number;
}

export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  if (!Number.isInteger(options.max) || options.max < 1 || options.windowMs < 1) {
    throw new Error('Invalid rate limiter configuration');
  }
  const capacity = options.capacity ?? 10_000;
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error('Invalid rate limiter capacity');
  const buckets = new Map<string, Bucket>();
  const now = options.now ?? Date.now;

  return (request, response, next) => {
    const time = now();
    const key = createHash('sha256').update(options.key(request, response)).digest('hex');
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetsAt <= time) {
      if (!bucket && buckets.size >= capacity) {
        for (const [storedKey, storedBucket] of buckets) {
          if (storedBucket.resetsAt <= time) buckets.delete(storedKey);
        }
        if (buckets.size >= capacity) {
          const earliestReset = Math.min(...Array.from(buckets.values(), (storedBucket) => storedBucket.resetsAt));
          response.setHeader('Retry-After', Math.max(1, Math.ceil((earliestReset - time) / 1000)).toString());
          next(new ApiError(429, 'rate_limited', 'Too many requests. Try again later.'));
          return;
        }
      }
      bucket = { count: 0, resetsAt: time + options.windowMs };
    }
    bucket.count += 1;
    buckets.delete(key);
    buckets.set(key, bucket);
    if (bucket.count > options.max) {
      response.setHeader('Retry-After', Math.max(1, Math.ceil((bucket.resetsAt - time) / 1000)).toString());
      next(new ApiError(429, 'rate_limited', 'Too many requests. Try again later.'));
      return;
    }
    next();
  };
}
