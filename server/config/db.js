import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDB() {
  if (!env.mongoUri) {
    throw new Error('MONGO_URI is not configured in .env');
  }
  mongoose.set('strictQuery', true);
  // family: 4 prevents IPv6 Happy Eyeballs stalls on Atlas SRV clusters in Node 26
  await mongoose.connect(env.mongoUri, {
    family: 4,
    serverSelectionTimeoutMS: 12000,
    socketTimeoutMS: 45000,
  });
  return mongoose.connection;
}
