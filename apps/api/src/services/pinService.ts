import { z } from 'zod';
import mongoose, { Types, type HydratedDocument } from 'mongoose';
import {
  pageUrlSchema,
  pinSummarySchema,
  pinViewSchema,
  replyViewSchema,
  type PinSummary,
  type PinView,
  type PinCreateBody,
  type ReplyView,
} from '@pindrop/shared';
import { ApiError } from '../lib/errors.js';
import { PinModel, type Pin } from '../models/Pin.js';
import { ProjectModel } from '../models/Project.js';
import { ReplyModel, type Reply } from '../models/Reply.js';

const cursorSchema = z.strictObject({
  createdAt: z.iso.datetime({ offset: true }),
  id: z.string().regex(/^[0-9a-f]{24}$/),
});

export interface OwnerPinListQuery {
  status?: 'open' | 'in_progress' | 'resolved' | undefined;
  pagePath?: string | undefined;
  device?: 'desktop' | 'tablet' | 'mobile' | 'unknown' | undefined;
  limit: number;
  cursor?: string | undefined;
}

function missing(): ApiError {
  return new ApiError(404, 'not_found', 'Resource not found.');
}

async function requireProject(ownerId: string, projectId: string): Promise<void> {
  if (!await ProjectModel.exists({ _id: projectId, ownerId })) throw missing();
}

export function decodeCursor(cursor: string): { createdAt: Date; id: Types.ObjectId } {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(cursor)) throw new Error('Invalid cursor');
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    const parsed = cursorSchema.safeParse(value);
    if (parsed.success) {
      const createdAt = new Date(parsed.data.createdAt);
      if (!Number.isNaN(createdAt.getTime())) return { createdAt, id: new Types.ObjectId(parsed.data.id) };
    }
  } catch {
    // Keep untrusted cursor data out of public errors.
  }
  throw new ApiError(400, 'validation_error', 'Invalid pagination cursor.');
}

export function encodeCursor(pin: HydratedDocument<Pin>): string {
  return Buffer.from(JSON.stringify({ createdAt: pin.createdAt.toISOString(), id: pin.id })).toString('base64url');
}

export function pinData(pin: HydratedDocument<Pin>, firstBody: string, full: false): PinSummary;
export function pinData(pin: HydratedDocument<Pin>, firstBody: string, full: true): PinView;
export function pinData(pin: HydratedDocument<Pin>, firstBody: string, full: boolean): PinSummary | PinView {
  const common = {
    id: pin.id,
    projectId: pin.projectId.toString(),
    pageUrl: pin.pageUrl,
    status: pin.status,
    anchor: {
      selector: pin.anchor.selector,
      offsetX: pin.anchor.offsetX,
      offsetY: pin.anchor.offsetY,
      documentX: pin.anchor.documentX,
      documentY: pin.anchor.documentY,
      elementTag: pin.anchor.elementTag,
    },
    createdBy: { kind: pin.createdBy.kind, displayName: pin.createdBy.displayName },
    firstReplyPreview: firstBody.slice(0, 160),
    replyCount: pin.replyCount,
    createdAt: pin.createdAt.toISOString(),
    updatedAt: pin.updatedAt.toISOString(),
  };
  if (!full) {
    return pinSummarySchema.parse({
      ...common,
      context: {
        viewport: { width: pin.context.viewport.width, height: pin.context.viewport.height },
        browser: pin.context.browser,
        device: pin.context.device,
      },
    });
  }
  return pinViewSchema.parse({
    ...common,
    context: {
      viewport: { width: pin.context.viewport.width, height: pin.context.viewport.height },
      userAgent: pin.context.userAgent,
      browser: pin.context.browser,
      device: pin.context.device,
      consoleErrors: pin.context.consoleErrors.map((entry) => ({ message: entry.message, at: entry.at.toISOString() })),
    },
  });
}

export function replyData(reply: HydratedDocument<Reply>): ReplyView {
  return replyViewSchema.parse({
    id: reply.id,
    pinId: reply.pinId.toString(),
    author: { kind: reply.author.kind, displayName: reply.author.displayName },
    body: reply.body,
    createdAt: reply.createdAt.toISOString(),
  });
}

// The guest route supplies an already validated PinCreateBody and authorized project ID.
// Keeping the first reply in this transaction prevents a visible pin without a thread.
export async function createPinWithFirstReply(
  projectId: string,
  input: PinCreateBody,
): Promise<{ pin: PinView; firstReply: ReplyView }> {
  const canonical = new URL(input.pageUrl);
  const pageUrl = pageUrlSchema.parse(`${canonical.origin}${canonical.pathname}`);
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      if (!await ProjectModel.exists({ _id: projectId, archivedAt: null }).session(session)) {
        throw new ApiError(404, 'not_found', 'Resource not found.');
      }
      const [pin] = await PinModel.create([{
        projectId: new Types.ObjectId(projectId),
        pageUrl,
        pageKey: pageUrl,
        anchor: input.anchor,
        context: {
          ...input.context,
          consoleErrors: input.context.consoleErrors.map((entry) => ({ ...entry, at: new Date(entry.at) })),
        },
        createdBy: { kind: 'guest', displayName: input.displayName },
        replyCount: 1,
      }], { session });
      if (!pin) throw new Error('Pin insert did not return a document');
      const [reply] = await ReplyModel.create([{
        projectId: pin.projectId,
        pinId: pin._id,
        author: { kind: 'guest', displayName: input.displayName },
        body: input.body,
      }], { session });
      if (!reply) throw new Error('Reply insert did not return a document');
      return { pin: pinData(pin, reply.body, true), firstReply: replyData(reply) };
    });
  } finally {
    await session.endSession();
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function listOwnerPins(
  ownerId: string,
  projectId: string,
  query: OwnerPinListQuery,
): Promise<{ items: PinSummary[]; nextCursor: string | null }> {
  await requireProject(ownerId, projectId);
  const filter: Record<string, unknown> = { projectId: new Types.ObjectId(projectId) };
  if (query.status) filter.status = query.status;
  if (query.device) filter['context.device'] = query.device;
  if (query.pagePath) {
    const path = new URL(`https://example.invalid${query.pagePath}`).pathname;
    filter.pageKey = { $regex: `^https?://[^/]+${escapeRegex(path)}` };
  }
  if (query.cursor) {
    const cursor = decodeCursor(query.cursor);
    filter.$or = [
      { createdAt: { $lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
    ];
  }
  const pins = await PinModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(query.limit + 1);
  const hasMore = pins.length > query.limit;
  const page = pins.slice(0, query.limit);
  const firstReplies = await ReplyModel.aggregate<{ _id: Types.ObjectId; body: string }>([
    { $match: { pinId: { $in: page.map((pin) => pin._id) }, projectId: new Types.ObjectId(projectId) } },
    { $sort: { createdAt: 1, _id: 1 } },
    { $group: { _id: '$pinId', body: { $first: '$body' } } },
  ]);
  const previewByPin = new Map(firstReplies.map((reply) => [reply._id.toString(), reply.body]));
  return {
    items: page.map((pin) => pinData(pin, previewByPin.get(pin.id) ?? '', false)),
    nextCursor: hasMore && page.length ? encodeCursor(page[page.length - 1]!) : null,
  };
}

export async function getOwnerPin(
  ownerId: string,
  projectId: string,
  pinId: string,
): Promise<{ pin: PinView; replies: ReplyView[] }> {
  await requireProject(ownerId, projectId);
  const pin = await PinModel.findOne({ _id: pinId, projectId });
  if (!pin) throw missing();
  const replies = await ReplyModel.find({ pinId, projectId }).sort({ createdAt: 1, _id: 1 });
  return {
    pin: pinData(pin, replies[0]?.body ?? '', true),
    replies: replies.map(replyData),
  };
}

export async function setOwnerPinStatus(
  ownerId: string,
  projectId: string,
  pinId: string,
  status: 'open' | 'in_progress' | 'resolved',
): Promise<PinView> {
  await requireProject(ownerId, projectId);
  const pin = await PinModel.findOneAndUpdate(
    { _id: pinId, projectId },
    { $set: { status } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!pin) throw missing();
  const first = await ReplyModel.findOne({ pinId, projectId }).sort({ createdAt: 1, _id: 1 });
  return pinData(pin, first?.body ?? '', true);
}
