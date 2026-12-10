import express from 'express';
import mongoose from 'mongoose';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { connectDB } from './config/db.js';
import User from './models/User.js';
import Room from './models/Room.js';
import Booking from './models/Booking.js';
import auth from './routes/auth.js';
import rooms from './routes/rooms.js';
import bookings from './routes/bookings.js';
import { logger, errorHandler, fail } from './middleware/http.js';

export const app = express();
app.use(logger);
app.use((req, res, next) => {
  const origin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173';
  res.vary('Origin');
  if (req.get('Origin') === origin) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});
app.use(express.json({ limit: '32kb' }));

function apiInfo(req, res) {
  const database = mongoose.connection.readyState === 1 ? 'connected' : 'unavailable';
  res.json({
    name: 'Hotel Room Booking API',
    status: 'online',
    database,
    endpoints: {
      health: '/api/health',
      auth: '/api/auth',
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

function requireDatabase(req, res, next) {
  if (mongoose.connection.readyState !== 1) fail(503, 'Database unavailable.');
  next();
}

app.use('/api/auth', requireDatabase, auth);
app.use('/api/rooms', requireDatabase, rooms);
app.use('/api/bookings', requireDatabase, bookings);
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
    console.log('Database connected.');
  } catch (error) {
    console.error('Database unavailable; API is running in degraded mode:', error.message);
    await mongoose.disconnect();
  }
}

async function start() {
  try {
    if ((process.env.JWT_SECRET || '').length < 32) throw new Error('Set JWT_SECRET to at least 32 characters.');
    const port = process.env.PORT || 5001;
    const server = app.listen(port, '0.0.0.0', () => console.log('API listening on port', port));
    server.on('error', async error => {
      console.error('Could not listen:', error.message);
      await mongoose.disconnect();
      process.exitCode = 1;
    });
    void initializeDatabase();
  } catch (error) {
    console.error('Could not start API:', error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await start();
