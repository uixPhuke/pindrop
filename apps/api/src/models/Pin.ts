import { model, Schema, type InferSchemaType } from 'mongoose';

const anchorSchema = new Schema({
  selector: { type: String, default: '', maxlength: 512 },
  offsetX: { type: Number, required: true, min: 0, max: 1 },
  offsetY: { type: Number, required: true, min: 0, max: 1 },
  documentX: { type: Number, required: true, min: 0, max: 10_000_000 },
  documentY: { type: Number, required: true, min: 0, max: 10_000_000 },
  elementTag: { type: String, required: true, match: /^[a-z][a-z0-9-]*$/, maxlength: 30 },
}, { _id: false, strict: true });

const viewportSchema = new Schema({
  width: { type: Number, required: true, min: 1, max: 10_000 },
  height: { type: Number, required: true, min: 1, max: 10_000 },
}, { _id: false, strict: true });

const consoleErrorSchema = new Schema({
  message: { type: String, required: true, maxlength: 500 },
  at: { type: Date, required: true },
}, { _id: false, strict: true });

const contextSchema = new Schema({
  viewport: { type: viewportSchema, required: true },
  userAgent: { type: String, required: true, maxlength: 512 },
  browser: { type: String, required: true, maxlength: 80 },
  device: { type: String, enum: ['desktop', 'tablet', 'mobile', 'unknown'], required: true },
  consoleErrors: { type: [consoleErrorSchema], default: [], validate: [(items: unknown[]) => items.length <= 10, 'At most 10 console errors'] },
}, { _id: false, strict: true });

const authorSchema = new Schema({
  kind: { type: String, enum: ['guest', 'owner'], required: true },
  displayName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
}, { _id: false, strict: true });

const pinSchema = new Schema({
  projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  pageUrl: { type: String, required: true, maxlength: 2048 },
  pageKey: { type: String, required: true, maxlength: 2048 },
  status: { type: String, enum: ['open', 'in_progress', 'resolved'], default: 'open', required: true },
  anchor: { type: anchorSchema, required: true },
  context: { type: contextSchema, required: true },
  createdBy: { type: authorSchema, required: true },
  replyCount: { type: Number, default: 0, min: 0, required: true },
}, { timestamps: true, strict: true });

pinSchema.index({ projectId: 1, pageKey: 1, createdAt: 1, _id: 1 });
pinSchema.index({ projectId: 1, status: 1, createdAt: -1, _id: -1 });
pinSchema.index({ projectId: 1, createdAt: -1, _id: -1 });

export type Pin = InferSchemaType<typeof pinSchema>;
export const PinModel = model<Pin>('Pin', pinSchema);
