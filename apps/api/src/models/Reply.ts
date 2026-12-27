import { model, Schema, type InferSchemaType } from 'mongoose';

const authorSchema = new Schema({
  kind: { type: String, enum: ['guest', 'owner'], required: true },
  displayName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
}, { _id: false, strict: true });

const replySchema = new Schema({
  pinId: { type: Schema.Types.ObjectId, ref: 'Pin', required: true },
  projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  author: { type: authorSchema, required: true },
  body: { type: String, required: true, trim: true, minlength: 1, maxlength: 3000 },
}, { timestamps: true, strict: true });

replySchema.index({ pinId: 1, createdAt: 1, _id: 1 });

export type Reply = InferSchemaType<typeof replySchema>;
export const ReplyModel = model<Reply>('Reply', replySchema);
