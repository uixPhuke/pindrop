import { createHash, randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import {
  reviewLinkCreateResponseSchema,
  reviewLinkViewSchema,
  type ReviewLinkCreateBody,
  type ReviewLinkView,
} from '@pindrop/shared';
import { ApiError } from '../lib/errors.js';
import { ProjectModel, type Project } from '../models/Project.js';

type StoredLink = Project['reviewTokens'][number];

function linkView(link: StoredLink): ReviewLinkView {
  return reviewLinkViewSchema.parse({
    id: link.id.toString(),
    label: link.label,
    createdAt: link.createdAt.toISOString(),
    expiresAt: link.expiresAt.toISOString(),
    revokedAt: link.revokedAt?.toISOString() ?? null,
  });
}

function missingProject(): ApiError {
  return new ApiError(404, 'not_found', 'Resource not found.');
}

export async function listReviewLinks(ownerId: string, projectId: string): Promise<{ items: ReviewLinkView[] }> {
  const project = await ProjectModel.findOne({ _id: projectId, ownerId });
  if (!project) throw missingProject();
  const items = project.reviewTokens
    .map(linkView)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id));
  return { items };
}

export async function createReviewLink(
  ownerId: string,
  projectId: string,
  input: ReviewLinkCreateBody,
): Promise<{ link: ReviewLinkView; token: string; reviewUrl: string }> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  await ProjectModel.updateOne(
    { _id: projectId, ownerId, archivedAt: null },
    { $pull: { reviewTokens: { $or: [{ expiresAt: { $lt: cutoff } }, { revokedAt: { $lt: cutoff } }] } } },
  );
  const id = new Types.ObjectId();
  const token = randomBytes(32).toString('base64url');
  const link = {
    id,
    tokenHash: createHash('sha256').update(token).digest('hex'),
    label: input.label,
    createdAt: now,
    expiresAt: new Date(now.getTime() + input.expiresInDays * 24 * 60 * 60 * 1000),
    revokedAt: null,
  };
  const project = await ProjectModel.findOneAndUpdate(
    {
      _id: projectId,
      ownerId,
      archivedAt: null,
      $expr: {
        $lt: [
          {
            $size: {
              $filter: {
                input: { $ifNull: ['$reviewTokens', []] },
                as: 'link',
                cond: { $and: [{ $eq: ['$$link.revokedAt', null] }, { $gt: ['$$link.expiresAt', now] }] },
              },
            },
          },
          20,
        ],
      },
    },
    { $push: { reviewTokens: link } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!project) {
    const owned = await ProjectModel.findOne({ _id: projectId, ownerId }).select('archivedAt');
    if (!owned) throw missingProject();
    if (owned.archivedAt) throw new ApiError(409, 'conflict', 'Unarchive this project before creating review links.');
    throw new ApiError(409, 'conflict', 'This project already has 20 active review links.');
  }
  const created = project.reviewTokens.find((entry) => entry.id.equals(id));
  if (!created) throw new Error('Created review link was not found');
  const reviewUrl = new URL(project.siteUrl);
  reviewUrl.searchParams.set('pindrop_token', token);
  reviewUrl.hash = '';
  return reviewLinkCreateResponseSchema.parse({ link: linkView(created), token, reviewUrl: reviewUrl.toString() });
}

export async function revokeReviewLink(ownerId: string, projectId: string, linkId: string): Promise<void> {
  const id = new Types.ObjectId(linkId);
  const project = await ProjectModel.findOneAndUpdate(
    { _id: projectId, ownerId, reviewTokens: { $elemMatch: { id, revokedAt: null } } },
    { $set: { 'reviewTokens.$.revokedAt': new Date() } },
    { returnDocument: 'after', runValidators: true },
  );
  if (project) return;
  const owned = await ProjectModel.findOne({ _id: projectId, ownerId }).select('reviewTokens.id reviewTokens.revokedAt');
  if (!owned || !owned.reviewTokens.some((link) => link.id.equals(id))) throw missingProject();
  // Repeating a successful DELETE is safe and leaves the original revocation time intact.
}
