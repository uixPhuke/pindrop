import mongoose, { Types } from 'mongoose';
import { commentBodySchema, type ReplyView } from '@pindrop/shared';
import { ApiError } from '../lib/errors.js';
import { PinModel } from '../models/Pin.js';
import { ProjectModel } from '../models/Project.js';
import { ReplyModel } from '../models/Reply.js';
import { replyData } from './pinService.js';

export async function createOwnerReply(
  ownerId: string,
  projectId: string,
  pinId: string,
  body: string,
): Promise<ReplyView> {
  if (!await ProjectModel.exists({ _id: projectId, ownerId })) {
    throw new ApiError(404, 'not_found', 'Resource not found.');
  }
  const normalizedBody = commentBodySchema.parse(body);
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      const [reply] = await ReplyModel.create([{
        pinId: new Types.ObjectId(pinId),
        projectId: new Types.ObjectId(projectId),
        author: { kind: 'owner', displayName: 'Owner' },
        body: normalizedBody,
      }], { session });
      if (!reply) throw new Error('Reply insert did not return a document');
      const pin = await PinModel.findOneAndUpdate(
        { _id: pinId, projectId },
        { $inc: { replyCount: 1 } },
        { session, returnDocument: 'after', runValidators: true },
      );
      if (!pin) throw new ApiError(404, 'not_found', 'Resource not found.');
      return replyData(reply);
    });
  } finally {
    await session.endSession();
  }
}
