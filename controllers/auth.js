import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { fail } from '../middleware/http.js';

export async function register(req, res) {
  const { name, email, password } = req.body;
  const hash = await bcrypt.hash(password, 12);
  await User.create({ name, email, password: hash, role: 'student' });
  res.status(201).json({ message: 'Account created. You can now sign in.' });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password');
  if (!user || !(await bcrypt.compare(password, user.password))) fail(401, 'Invalid email or password.');
  const token = jwt.sign({}, process.env.JWT_SECRET, { subject: String(user.id), expiresIn: '8h' });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}
