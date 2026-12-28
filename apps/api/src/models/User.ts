import { model, Schema, type InferSchemaType } from 'mongoose';

const userSchema = new Schema({
  bootstrapKey: { type: String, enum: ['owner'], default: 'owner', required: true, select: false },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['owner'], default: 'owner', required: true },
}, { timestamps: true, strict: true });

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ bootstrapKey: 1 }, { unique: true });

export type User = InferSchemaType<typeof userSchema>;
export const UserModel = model<User>('User', userSchema);
