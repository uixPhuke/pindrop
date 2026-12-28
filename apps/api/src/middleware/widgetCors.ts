import type { RequestHandler } from 'express';
import { publicKeySchema } from '@pindrop/shared';
import { ApiError } from '../lib/errors.js';
import { ProjectModel } from '../models/Project.js';

const allowedMethods = new Set(['GET', 'POST']);
const allowedHeaders = new Set(['authorization', 'content-type']);

export const widgetCors: RequestHandler = async (request, response, next) => {
  response.vary('Origin');
  if (request.method === 'OPTIONS') {
    response.vary('Access-Control-Request-Method');
    response.vary('Access-Control-Request-Headers');
  }
  const key = publicKeySchema.safeParse(request.query.key);
  if (!key.success) {
    next(new ApiError(404, 'not_found', 'Resource not found.'));
    return;
  }
  const project = await ProjectModel.findOne({ publicKey: key.data, archivedAt: null })
    .select('_id allowedDomains');
  if (!project) {
    next(new ApiError(404, 'not_found', 'Resource not found.'));
    return;
  }
  const origin = request.get('origin');
  if (!origin || !project.allowedDomains.includes(origin)) {
    next(new ApiError(403, 'origin_not_allowed', 'Request origin is not allowed.'));
    return;
  }
  if (request.method === 'OPTIONS') {
    const method = request.get('access-control-request-method');
    const headers = request.get('access-control-request-headers')?.split(',').map((value) => value.trim().toLowerCase()) ?? [];
    if (!method || !allowedMethods.has(method.toUpperCase()) || headers.some((header) => !allowedHeaders.has(header))) {
      next(new ApiError(403, 'origin_not_allowed', 'Requested CORS method or headers are not allowed.'));
      return;
    }
  }
  response.locals.guestProjectId = project.id;
  response.setHeader('Access-Control-Allow-Origin', origin);
  if (request.method === 'OPTIONS') {
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    response.setHeader('Access-Control-Max-Age', '600');
    response.status(204).end();
    return;
  }
  next();
};
