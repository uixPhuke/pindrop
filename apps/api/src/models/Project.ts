import { model, Schema, Types, type InferSchemaType } from 'mongoose';

const reviewTokenSchema = new Schema({
  id: { type: Schema.Types.ObjectId, default: () => new Types.ObjectId(), required: true },
  tokenHash: { type: String, required: true, match: /^[0-9a-f]{64}$/ },
  label: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
  createdAt: { type: Date, default: Date.now, required: true },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date, default: null },
}, { _id: false, strict: true });

const projectSchema = new Schema({
  ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
  siteUrl: { type: String, required: true, maxlength: 2048 },
  allowedDomains: { type: [String], required: true, validate: [(items: string[]) => items.length > 0 && items.length <= 20, 'Must have 1–20 allowed origins'] },
  publicKey: { type: String, required: true, match: /^pk_[A-Za-z0-9_-]+$/ },
  reviewTokens: { type: [reviewTokenSchema], default: [] },
  archivedAt: { type: Date, default: null },
  lastWidgetSeenAt: { type: Date, default: null },
}, { timestamps: true, strict: true });

projectSchema.index({ publicKey: 1 }, { unique: true });
projectSchema.index({ ownerId: 1, archivedAt: 1, createdAt: -1, _id: -1 });
projectSchema.index({ ownerId: 1, createdAt: -1, _id: -1 });

export type Project = InferSchemaType<typeof projectSchema>;
export const ProjectModel = model<Project>('Project', projectSchema);
