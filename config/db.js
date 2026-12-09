import mongoose from 'mongoose';

export function connectDB(uri = process.env.MONGODB_URI, options = {}) {
  if (!uri) throw new Error('Set MONGODB_URI before starting.');
  return mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, ...options });
}
