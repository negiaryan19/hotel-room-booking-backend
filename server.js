import express from 'express';
import mongoose from 'mongoose';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { connectDB, markMongoReady, useSqliteStorage } from './config/db.js';
import { ensureSqliteAdmin } from './config/sqlite.js';
import User from './models/User.js';
import Room from './models/Room.js';
import Booking from './models/Booking.js';
import auth from './routes/auth.js';
import rooms from './routes/rooms.js';
import bookings from './routes/bookings.js';
import users from './routes/users.js';
import { logger, errorHandler, fail } from './middleware/http.js';

export const app = express();
app.use(logger);
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'SAMEORIGIN');
  res.set('Referrer-Policy', 'no-referrer');
  const origins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map(value => value.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const requestOrigin = req.get('Origin');
  const normalizedOrigin = requestOrigin?.replace(/\/+$/, '');
  res.vary('Origin');
  if (normalizedOrigin && origins.includes(normalizedOrigin)) {
    res.set('Access-Control-Allow-Origin', requestOrigin);
    res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});
app.use(express.json({ limit: '32kb' }));

function storageStatus() {
  try {
    return useSqliteStorage() ? 'sqlite' : 'mongodb';
  } catch {
    return 'unavailable';
  }
}

function apiInfo(req, res) {
  const database = mongoose.connection.readyState === 1 ? 'connected' : 'unavailable';
  res.json({
    name: 'Hotel Room Booking API',
    status: 'online',
    database,
    storage: storageStatus(),
    endpoints: {
      health: '/api/health',
      auth: '/api/auth',
      users: '/api/users',
      rooms: '/api/rooms',
      bookings: '/api/bookings'
    }
  });
}

app.get('/', apiInfo);
app.get('/api', apiInfo);
app.get('/api/health', (req, res) => {
  const database = mongoose.connection.readyState === 1 ? 'connected' : 'unavailable';
  res.json({ status: 'ok', database });
});

app.use('/api/auth', auth);
app.use('/api/users', users);
app.use('/api/rooms', rooms);
app.use('/api/bookings', bookings);
if (process.argv.includes('--serve-ui')) {
  const directory = fileURLToPath(new URL('../frontend/dist/', import.meta.url));
  const index = join(directory, 'index.html');
  if (!existsSync(index)) throw new Error('Build the frontend with npm run build from the project root.');
  app.use('/api', (req, res) => fail(404, 'API route not found.'));
  app.use(express.static(directory));
  app.get(/^\/(?!assets(?:\/|$)).*/, (req, res, next) => {
    if (req.accepts('html')) return res.sendFile(index);
    next();
  });
}
app.use((req, res) => fail(404, 'API route not found.'));
app.use(errorHandler);

async function initializeDatabase() {
  try {
    await connectDB();
    const topology = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!topology.setName && topology.msg !== 'isdbgrid') {
      throw new Error('Booking transactions require a MongoDB replica set or Atlas cluster.');
    }
    await Promise.all([User.init(), Room.init(), Booking.init()]);
    markMongoReady();
    console.log('Database connected.');
  } catch (error) {
    console.error('Database unavailable; API is running in degraded mode:', error.message);
    await mongoose.disconnect();
    await ensureSqliteAdmin();
  }
}

async function start() {
  try {
    if ((process.env.JWT_SECRET || '').length < 32) throw new Error('Set JWT_SECRET to at least 32 characters.');
    await initializeDatabase();
    const port = process.env.PORT || 5001;
    const server = app.listen(port, '0.0.0.0', () => console.log('API listening on port', port));
    server.on('error', async error => {
      console.error('Could not listen:', error.message);
      await mongoose.disconnect();
      process.exitCode = 1;
    });
  } catch (error) {
    console.error('Could not start API:', error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await start();
