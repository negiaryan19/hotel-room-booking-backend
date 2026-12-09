import 'dotenv/config';
import mongoose from 'mongoose';
import connectDB from './config/db.js';
import User from './models/User.js';

await connectDB();
const email = process.env.ADMIN_EMAIL?.toLowerCase();
if (!email || !process.env.ADMIN_PASSWORD || !process.env.ADMIN_NAME) {
  console.error('Set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in .env');
  process.exitCode = 1;
} else if (await User.exists({ email })) {
  console.log(`Admin already exists: ${email}`);
} else {
  await User.create({ name: process.env.ADMIN_NAME, email, password: process.env.ADMIN_PASSWORD, role: 'admin' });
  console.log(`Admin created: ${email}`);
}
await mongoose.disconnect();

