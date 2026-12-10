import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { useSqliteStorage } from '../config/db.js';
import User from '../models/User.js';
import { createSqliteUser, findSqliteUser } from '../config/sqlite.js';
import { fail } from '../middleware/http.js';

export async function register(req, res) {
  const { name, email, password } = req.body;
  const normalizedEmail = email.trim().toLowerCase();
  const hash = await bcrypt.hash(password, 12);
  if (useSqliteStorage()) {
    if (findSqliteUser(normalizedEmail)) fail(409, 'That email is already registered.');
    createSqliteUser({
      id: randomBytes(12).toString('hex'),
      name: name.trim(),
      email: normalizedEmail,
      password: hash,
      role: 'student'
    });
  } else {
    await User.create({ name, email: normalizedEmail, password: hash, role: 'student' });
  }
  res.status(201).json({ message: 'Account created. You can now sign in.' });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const normalizedEmail = email.trim().toLowerCase();
  const user = useSqliteStorage()
    ? findSqliteUser(normalizedEmail)
    : await User.findOne({ email: normalizedEmail }).select('+password');
  if (!user || !(await bcrypt.compare(password, user.password))) fail(401, 'Invalid email or password.');
  const token = jwt.sign({}, process.env.JWT_SECRET, { subject: String(user.id), expiresIn: '8h' });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}
