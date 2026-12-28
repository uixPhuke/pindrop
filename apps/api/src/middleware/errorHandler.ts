import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { ApiError } from '../lib/errors.js';
import { validationDetails } from '../lib/validationDetails.js';
import { getRequestId } from './requestId.js';

export const notFound: RequestHandler = (_request, _response, next) => {
  next(new ApiError(404, 'not_found', 'Resource not found.'));
};

function httpBodyError(error: unknown): ApiError | null {
  if (!(error instanceof Error) || !('status' in error) || typeof error.status !== 'number') return null;
  if (error.status === 413) return new ApiError(413, 'validation_error', 'Request body is too large.');
  if (error.status >= 400 && error.status < 500) return new ApiError(400, 'validation_error', 'Invalid JSON request body.');
  return null;
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  let apiError: ApiError;
  if (error instanceof ApiError) {
    apiError = error;
  } else if (error instanceof ZodError) {
    apiError = new ApiError(400, 'validation_error', 'Check the submitted fields.', validationDetails(error));
  } else {
    apiError = httpBodyError(error) ?? new ApiError(500, 'internal_error', 'An unexpected error occurred.');
  }
  const payload = {
    error: {
      code: apiError.code,
      message: apiError.message,
      ...(apiError.details ? { details: apiError.details } : {}),
      requestId: getRequestId(response),
    },
  };
  if (apiError.status >= 500) {
    // Do not log request URLs, headers, bodies, or exception messages: review URLs
    // may contain bearer tokens and error objects may carry submitted secrets.
    console.error(JSON.stringify({
      event: 'api_error',
      requestId: payload.error.requestId,
      code: apiError.code,
      status: apiError.status,
    }));
  }
  response.status(apiError.status).json(payload);
};
