import jwt from 'jsonwebtoken';
import { useSqliteStorage } from '../config/db.js';
import User from '../models/User.js';
import { findSqliteUserById } from '../config/sqlite.js';
import { fail, isObjectId } from './http.js';

export async function authenticate(req, res, next) {
  const match = req.get('Authorization')?.match(/^Bearer (\S+)$/i);
  if (!match) fail(401, 'Sign in to continue.');
  let payload;
  try {
    payload = jwt.verify(match[1], process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    fail(401, 'Your session is invalid or expired. Sign in again.');
  }
  if (!isObjectId(payload.sub)) {
    fail(401, 'Invalid session.');
  }
  req.user = useSqliteStorage()
    ? findSqliteUserById(payload.sub)
    : await User.findById(payload.sub);
  if (!req.user) fail(401, 'This account no longer exists.');
  next();
}

export function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') fail(403, 'Admin access is required.');
  next();
}

export function studentOnly(req, res, next) {
  if (req.user.role !== 'student') fail(403, 'Student access is required.');
  next();
}
