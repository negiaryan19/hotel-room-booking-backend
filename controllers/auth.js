import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import User from '../models/User.js';
import { fail } from '../middleware/http.js';

const demoUsers = new Map();

export async function register(req, res) {
  const { name, email, password } = req.body;
  const normalizedEmail = email.trim().toLowerCase();
  const hash = await bcrypt.hash(password, 12);
  if (User.db.readyState === 1) {
    await User.create({ name, email: normalizedEmail, password: hash, role: 'student' });
  } else {
    if (demoUsers.has(normalizedEmail)) fail(409, 'That email is already registered.');
    demoUsers.set(normalizedEmail, {
      id: randomBytes(12).toString('hex'),
      name: name.trim(),
      email: normalizedEmail,
      password: hash,
      role: 'student'
    });
  }
  res.status(201).json({
    message: User.db.readyState === 1
      ? 'Account created. You can now sign in.'
      : 'Demo account created. You can now sign in.'
  });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const normalizedEmail = email.trim().toLowerCase();
  const user = User.db.readyState === 1
    ? await User.findOne({ email: normalizedEmail }).select('+password')
    : demoUsers.get(normalizedEmail);
  if (!user || !(await bcrypt.compare(password, user.password))) fail(401, 'Invalid email or password.');
  const token = jwt.sign({}, process.env.JWT_SECRET, { subject: String(user.id), expiresIn: '8h' });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}
