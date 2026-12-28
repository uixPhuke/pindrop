import mongoose, { Types } from 'mongoose';
import {
  pageUrlSchema,
  widgetBootstrapResponseSchema,
  type GuestReplyBody,
  type PinCreateBody,
  type PinSummary,
  type PinView,
  type ReplyView,
} from '@pindrop/shared';
import { ApiError } from '../lib/errors.js';
import type { GuestContext } from '../middleware/guestAuth.js';
import { PinModel } from '../models/Pin.js';
import { ProjectModel } from '../models/Project.js';
import { ReplyModel } from '../models/Reply.js';
import { createPinWithFirstReply, decodeCursor, encodeCursor, pinData, replyData } from './pinService.js';

function notFound(): ApiError {
  return new ApiError(404, 'not_found', 'Resource not found.');
}

export function guestPageKey(pageUrl: string, origin: string): string {
  const parsed = new URL(pageUrlSchema.parse(pageUrl));
  if (parsed.origin !== origin) throw new ApiError(403, 'origin_not_allowed', 'Page origin is not allowed.');
  return pageUrlSchema.parse(`${parsed.origin}${parsed.pathname}`);
}

export async function bootstrapWidget(guest: GuestContext): Promise<{
  project: { name: string; publicKey: string };
  pageScope: 'origin-path';
}> {
  const updated = await ProjectModel.updateOne(
    { _id: guest.projectId, publicKey: guest.publicKey, archivedAt: null },
    { $set: { lastWidgetSeenAt: new Date() } },
  );
  if (updated.matchedCount !== 1) throw notFound();
  return widgetBootstrapResponseSchema.parse({
    project: { name: guest.projectName, publicKey: guest.publicKey },
    pageScope: 'origin-path',
  });
}

export async function listWidgetPins(
  guest: GuestContext,
  query: { pageUrl: string; limit: number; cursor?: string | undefined },
): Promise<{ items: PinSummary[]; nextCursor: string | null }> {
  const pageKey = guestPageKey(query.pageUrl, guest.origin);
  const filter: Record<string, unknown> = { projectId: new Types.ObjectId(guest.projectId), pageKey };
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
    { $match: { projectId: new Types.ObjectId(guest.projectId), pinId: { $in: page.map((pin) => pin._id) } } },
    { $sort: { createdAt: 1, _id: 1 } },
    { $group: { _id: '$pinId', body: { $first: '$body' } } },
  ]);
  const previews = new Map(firstReplies.map((reply) => [reply._id.toString(), reply.body]));
  return {
    items: page.map((pin) => pinData(pin, previews.get(pin.id) ?? '', false)),
    nextCursor: hasMore && page.length ? encodeCursor(page[page.length - 1]!) : null,
  };
}

export async function createWidgetPin(
  guest: GuestContext,
  input: PinCreateBody,
): Promise<{ pin: PinView; firstReply: ReplyView }> {
  guestPageKey(input.pageUrl, guest.origin);
  return createPinWithFirstReply(guest.projectId, input);
}

export async function getWidgetPin(
  guest: GuestContext,
  pinId: string,
  pageUrl: string,
): Promise<{ pin: PinView; replies: ReplyView[] }> {
  const pageKey = guestPageKey(pageUrl, guest.origin);
  const pin = await PinModel.findOne({ _id: pinId, projectId: guest.projectId, pageKey });
  if (!pin) throw notFound();
  const replies = await ReplyModel.find({ pinId, projectId: guest.projectId }).sort({ createdAt: 1, _id: 1 });
  return { pin: pinData(pin, replies[0]?.body ?? '', true), replies: replies.map(replyData) };
}

export async function createWidgetReply(
  guest: GuestContext,
  pinId: string,
  input: GuestReplyBody,
): Promise<ReplyView> {
  const pageKey = guestPageKey(input.pageUrl, guest.origin);
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      if (!await ProjectModel.exists({ _id: guest.projectId, archivedAt: null }).session(session)) {
        throw notFound();
      }
      const pin = await PinModel.findOneAndUpdate(
        { _id: pinId, projectId: guest.projectId, pageKey },
        { $inc: { replyCount: 1 } },
        { session, returnDocument: 'after', runValidators: true },
      );
      if (!pin) throw notFound();
      const [reply] = await ReplyModel.create([{
        pinId: pin._id,
        projectId: pin.projectId,
        author: { kind: 'guest', displayName: input.displayName },
        body: input.body,
      }], { session });
      if (!reply) throw new Error('Reply insert did not return a document');
      return replyData(reply);
    });
  } finally {
    await session.endSession();
  }
}
