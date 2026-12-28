import argon2 from 'argon2';
import { userViewSchema, type LoginBody, type RegisterBody, type UserView } from '@pindrop/shared';
import { UserModel } from '../models/User.js';
import { ApiError } from '../lib/errors.js';
import { verifyOwnerSession } from '../lib/session.js';

function isDuplicateKey(error: unknown): boolean {
  return error !== null && typeof error === 'object' && 'code' in error && error.code === 11000;
}

function userView(user: { _id: { toString(): string }; email: string; role: string }): UserView {
  return userViewSchema.parse({ id: user._id.toString(), email: user.email, role: user.role });
}

export async function registerOwner(input: RegisterBody): Promise<UserView> {
  if (await UserModel.exists({ bootstrapKey: 'owner' })) {
    throw new ApiError(409, 'registration_closed', 'Owner registration is closed.');
  }
  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
    memoryCost: 65_536,
    timeCost: 3,
    parallelism: 1,
  });
  try {
    const user = await UserModel.create({
      bootstrapKey: 'owner',
      email: input.email,
      passwordHash,
      role: 'owner',
    });
    return userView(user);
  } catch (error) {
    if (isDuplicateKey(error)) throw new ApiError(409, 'registration_closed', 'Owner registration is closed.');
    throw error;
  }
}

export async function loginOwner(input: LoginBody): Promise<UserView> {
  const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');
  if (!user || !(await argon2.verify(user.passwordHash, input.password))) {
    throw new ApiError(401, 'unauthenticated', 'Invalid email or password.');
  }
  return userView(user);
}

export async function ownerFromSession(token: string, secret: string): Promise<UserView> {
  const ownerId = await verifyOwnerSession(token, secret);
  const user = await UserModel.findById(ownerId);
  if (!user) throw new ApiError(401, 'unauthenticated', 'Sign in to continue.');
  return userView(user);
}
