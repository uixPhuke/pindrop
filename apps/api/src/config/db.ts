import mongoose from 'mongoose';
import { UserModel } from '../models/User.js';
import { ProjectModel } from '../models/Project.js';
import { PinModel } from '../models/Pin.js';
import { ReplyModel } from '../models/Reply.js';

mongoose.set('bufferCommands', false);

export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}

export async function connectDatabase(uri: string): Promise<void> {
  await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 5000 });
  await Promise.all([UserModel, ProjectModel, PinModel, ReplyModel].map((model) => model.createIndexes()));
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
