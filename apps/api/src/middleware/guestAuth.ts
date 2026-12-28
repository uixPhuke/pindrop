import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';
import { ApiError } from '../lib/errors.js';
import { ProjectModel } from '../models/Project.js';

export interface GuestContext {
  projectId: string;
  publicKey: string;
  projectName: string;
  origin: string;
  tokenId: string;
}

const tokenPattern = /^Bearer ([A-Za-z0-9_-]{43})$/;

export const requireGuest: RequestHandler = async (request, response, next) => {
  const projectId: unknown = response.locals.guestProjectId;
  const origin = request.get('origin');
  const match = tokenPattern.exec(request.get('authorization') ?? '');
  if (typeof projectId !== 'string' || !origin || !match?.[1]) {
    next(new ApiError(401, 'invalid_review_token', 'A valid review link is required.'));
    return;
  }
  const tokenHash = createHash('sha256').update(match[1]).digest('hex');
  const now = new Date();
  const project = await ProjectModel.findOne({
    _id: projectId,
    archivedAt: null,
    allowedDomains: origin,
    reviewTokens: { $elemMatch: { tokenHash, revokedAt: null, expiresAt: { $gt: now } } },
  }).select('name publicKey reviewTokens');
  if (!project) {
    next(new ApiError(401, 'invalid_review_token', 'A valid review link is required.'));
    return;
  }
  const link = project.reviewTokens.find((entry) =>
    entry.tokenHash === tokenHash && entry.revokedAt === null && entry.expiresAt > now);
  if (!link) {
    next(new ApiError(401, 'invalid_review_token', 'A valid review link is required.'));
    return;
  }
  response.locals.guest = {
    projectId,
    publicKey: project.publicKey,
    projectName: project.name,
    origin,
    tokenId: link.id.toString(),
  } satisfies GuestContext;
  next();
};

export function guestContext(value: unknown): GuestContext {
  if (value !== null && typeof value === 'object'
    && 'projectId' in value && typeof value.projectId === 'string'
    && 'publicKey' in value && typeof value.publicKey === 'string'
    && 'projectName' in value && typeof value.projectName === 'string'
    && 'origin' in value && typeof value.origin === 'string'
    && 'tokenId' in value && typeof value.tokenId === 'string') {
    return {
      projectId: value.projectId,
      publicKey: value.publicKey,
      projectName: value.projectName,
      origin: value.origin,
      tokenId: value.tokenId,
    };
  }
  throw new Error('Guest context is unavailable');
}
