import mongoose from 'mongoose';

let mongoReady = false;

export function connectDB(uri = process.env.MONGODB_URI, options = {}) {
  if (!uri) throw new Error('Set MONGODB_URI before starting.');
  return mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, ...options });
}

export function markMongoReady() {
  mongoReady = true;
}

export function useSqliteStorage() {
  if (mongoose.connection.readyState === 1) return false;
  if (mongoReady) throw Object.assign(new Error('Database unavailable.'), { status: 503 });
  return true;
}
