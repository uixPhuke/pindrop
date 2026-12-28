import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Types, type HydratedDocument } from 'mongoose';
import {
  projectCreateBodySchema,
  projectViewSchema,
  type ProjectCreateBody,
  type ProjectPatchBody,
  type ProjectView,
} from '@pindrop/shared';
import { ApiError } from '../lib/errors.js';
import { validationDetails } from '../lib/validationDetails.js';
import { PinModel } from '../models/Pin.js';
import { ProjectModel, type Project } from '../models/Project.js';

const cursorSchema = z.strictObject({
  createdAt: z.iso.datetime({ offset: true }),
  id: z.string().regex(/^[0-9a-f]{24}$/),
});

function origin(value: string): string {
  return new URL(value).origin;
}

function normalized(input: ProjectCreateBody): ProjectCreateBody {
  return {
    ...input,
    siteUrl: new URL(input.siteUrl).toString(),
    allowedDomains: [...new Set(input.allowedDomains.map(origin))],
  };
}

function decodeCursor(cursor: string): z.infer<typeof cursorSchema> {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(cursor)) throw new Error('Invalid cursor');
    const decoded: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    const result = cursorSchema.safeParse(decoded);
    if (result.success && !Number.isNaN(Date.parse(result.data.createdAt))) return result.data;
  } catch {
    // The public error contains no cursor data.
  }
  throw new ApiError(400, 'validation_error', 'Invalid pagination cursor.');
}

function encodeCursor(project: HydratedDocument<Project>): string {
  return Buffer.from(JSON.stringify({ createdAt: project.createdAt.toISOString(), id: project.id })).toString('base64url');
}

async function view(project: HydratedDocument<Project>, openPinCount?: number): Promise<ProjectView> {
  const count = openPinCount ?? await PinModel.countDocuments({ projectId: project._id, status: 'open' });
  return projectViewSchema.parse({
    id: project.id,
    name: project.name,
    siteUrl: project.siteUrl,
    allowedDomains: project.allowedDomains,
    publicKey: project.publicKey,
    openPinCount: count,
    archivedAt: project.archivedAt?.toISOString() ?? null,
    lastWidgetSeenAt: project.lastWidgetSeenAt?.toISOString() ?? null,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  });
}

export async function createProject(ownerId: string, input: ProjectCreateBody): Promise<ProjectView> {
  const project = await ProjectModel.create({
    ownerId: new Types.ObjectId(ownerId),
    ...normalized(input),
    publicKey: `pk_${randomBytes(24).toString('base64url')}`,
  });
  return view(project, 0);
}

export async function listProjects(
  ownerId: string,
  query: { includeArchived: boolean; limit: number; cursor?: string | undefined },
): Promise<{ items: ProjectView[]; nextCursor: string | null }> {
  const filter: Record<string, unknown> = { ownerId: new Types.ObjectId(ownerId) };
  if (!query.includeArchived) filter.archivedAt = null;
  if (query.cursor) {
    const cursor = decodeCursor(query.cursor);
    const createdAt = new Date(cursor.createdAt);
    filter.$or = [
      { createdAt: { $lt: createdAt } },
      { createdAt, _id: { $lt: new Types.ObjectId(cursor.id) } },
    ];
  }
  const projects = await ProjectModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(query.limit + 1);
  const hasMore = projects.length > query.limit;
  const page = projects.slice(0, query.limit);
  const counts = await PinModel.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { projectId: { $in: page.map((project) => project._id) }, status: 'open' } },
    { $group: { _id: '$projectId', count: { $sum: 1 } } },
  ]);
  const countById = new Map(counts.map((entry) => [entry._id.toString(), entry.count]));
  return {
    items: await Promise.all(page.map((project) => view(project, countById.get(project.id) ?? 0))),
    nextCursor: hasMore && page.length ? encodeCursor(page[page.length - 1]!) : null,
  };
}

export async function getProject(ownerId: string, projectId: string): Promise<ProjectView> {
  const project = await ProjectModel.findOne({ _id: projectId, ownerId });
  if (!project) throw new ApiError(404, 'not_found', 'Resource not found.');
  return view(project);
}

export async function patchProject(ownerId: string, projectId: string, patch: ProjectPatchBody): Promise<ProjectView> {
  const project = await ProjectModel.findOne({ _id: projectId, ownerId });
  if (!project) throw new ApiError(404, 'not_found', 'Resource not found.');
  const merged = projectCreateBodySchema.safeParse({
    name: patch.name ?? project.name,
    siteUrl: patch.siteUrl ?? project.siteUrl,
    allowedDomains: patch.allowedDomains ?? project.allowedDomains,
  });
  if (!merged.success) {
    throw new ApiError(400, 'validation_error', 'Check the submitted fields.', validationDetails(merged.error));
  }
  const next = normalized(merged.data);
  project.set(next);
  if (patch.archived !== undefined) project.archivedAt = patch.archived ? project.archivedAt ?? new Date() : null;
  await project.save();
  return view(project);
}
