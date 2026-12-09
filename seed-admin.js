import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import User from './models/User.js';
import { validEmail, validPassword } from './middleware/validate.js';

try {
  const { ADMIN_NAME = 'Hostel Admin', ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  const email = ADMIN_EMAIL?.trim().toLowerCase();
  if (!ADMIN_NAME.trim() || !validEmail(email) || !validPassword(ADMIN_PASSWORD)) {
    throw new Error('Set ADMIN_NAME, a valid ADMIN_EMAIL, and an ADMIN_PASSWORD of 8 characters minimum and 72 bytes maximum.');
  }
  await connectDB();
  await User.init();
  const existing = await User.findOne({ email });
  if (existing?.role === 'student') throw new Error('That email belongs to a student. Choose another email.');
  if (existing) {
    console.log('Admin already exists.');
  } else {
    await User.create({ name: ADMIN_NAME, email, password: await bcrypt.hash(ADMIN_PASSWORD, 12), role: 'admin' });
    console.log('Admin account created.');
  }
} catch (error) {
  console.error('Admin setup failed:', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
