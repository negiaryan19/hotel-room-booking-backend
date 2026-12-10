import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import { useSqliteStorage } from '../config/db.js';
import {
  createSqliteUser, deleteSqliteUser, findSqliteUserPublicById, listSqliteUsers, updateSqliteUser
} from '../config/sqlite.js';
import Booking from '../models/Booking.js';
import User from '../models/User.js';
import { fail } from '../middleware/http.js';
import { campusDate } from '../middleware/validate.js';

function formatUser(user) {
  if (!user) return null;
  const id = String(user.id || user._id);
  return {
    id,
    _id: id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt
  };
}

export async function getMe(req, res) {
  if (useSqliteStorage()) {
    const user = findSqliteUserPublicById(req.user.id);
    if (!user) fail(404, 'User not found.');
    return res.json(user);
  }
  const user = await User.findById(req.user.id);
  if (!user) fail(404, 'User not found.');
  res.json(formatUser(user));
}

export async function listUsers(req, res) {
  if (useSqliteStorage()) return res.json(listSqliteUsers());
  const users = await User.find().sort({ createdAt: -1, _id: -1 });
  res.json(users.map(formatUser));
}

export async function getUser(req, res) {
  if (useSqliteStorage()) {
    const user = findSqliteUserPublicById(req.params.id);
    if (!user) fail(404, 'User not found.');
    return res.json(user);
  }
  const user = await User.findById(req.params.id);
  if (!user) fail(404, 'User not found.');
  res.json(formatUser(user));
}

export async function createUser(req, res) {
  const { name, email, password, role = 'student' } = req.body;
  const normalizedEmail = email.trim().toLowerCase();
  const hash = await bcrypt.hash(password, 12);
  if (useSqliteStorage()) {
    const created = createSqliteUser({
      id: randomBytes(12).toString('hex'),
      name: name.trim(),
      email: normalizedEmail,
      password: hash,
      role
    });
    return res.status(201).json(created);
  }
  const created = await User.create({ name: name.trim(), email: normalizedEmail, password: hash, role });
  res.status(201).json(formatUser(created));
}

async function applyUserUpdate(targetId, { name, email, password, role }) {
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = password ? await bcrypt.hash(password, 12) : undefined;
  if (useSqliteStorage()) {
    const updated = updateSqliteUser(targetId, {
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role
    });
    if (!updated) fail(404, 'User not found.');
    return updated;
  }
  return mongoose.connection.transaction(async session => {
    const existing = await User.findById(targetId).session(session);
    if (!existing) fail(404, 'User not found.');
    const nextRole = role || existing.role;
    if (existing.role === 'admin' && nextRole !== 'admin') {
      const adminCount = await User.countDocuments({ role: 'admin' }).session(session);
      if (adminCount <= 1) fail(409, 'At least one admin account must remain.');
    }
    existing.name = name.trim();
    existing.email = normalizedEmail;
    existing.role = nextRole;
    if (passwordHash) existing.password = passwordHash;
    await existing.save({ session });
    return formatUser(existing);
  });
}

export async function updateMe(req, res) {
  const { name, email, password } = req.body;
  const user = await applyUserUpdate(req.user.id, { name, email, password });
  res.json({ user });
}

export async function updateUser(req, res) {
  const { name, email, password, role } = req.body;
  res.json(await applyUserUpdate(req.params.id, { name, email, password, role }));
}

async function performUserDelete(targetId) {
  if (useSqliteStorage()) {
    const deleted = deleteSqliteUser(targetId, campusDate());
    if (!deleted) fail(404, 'User not found.');
    return;
  }
  await mongoose.connection.transaction(async session => {
    const existing = await User.findById(targetId).session(session);
    if (!existing) fail(404, 'User not found.');
    if (existing.role === 'admin') {
      const adminCount = await User.countDocuments({ role: 'admin' }).session(session);
      if (adminCount <= 1) fail(409, 'At least one admin account must remain.');
    }
    const today = new Date(campusDate());
    const booking = await Booking.exists({
      userId: existing.id,
      $or: [{ status: 'pending' }, { status: 'approved', checkOut: { $gt: today } }]
    }).session(session);
    if (booking) fail(409, 'Resolve pending and upcoming or active approved bookings before deleting this account.');
    await User.deleteOne({ _id: existing.id }).session(session);
  });
}

export async function deleteMe(req, res) {
  await performUserDelete(req.user.id);
  res.status(204).end();
}

export async function deleteUser(req, res) {
  if (req.params.id === req.user.id) {
    fail(409, 'Use your profile page to delete your own account.');
  }
  await performUserDelete(req.params.id);
  res.status(204).end();
}
