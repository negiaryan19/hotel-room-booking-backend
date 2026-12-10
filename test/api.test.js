import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../server.js';
import { connectDB } from '../config/db.js';
import User from '../models/User.js';
import Room from '../models/Room.js';
import Booking from '../models/Booking.js';

test('Hostel booking API against MongoDB', async t => {
  const uri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI;
  assert.ok(uri, 'Set TEST_MONGODB_URI or MONGODB_URI to a MongoDB replica set.');
  const database = 'hostel_test_' + randomBytes(8).toString('hex');

  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  await connectDB(uri, { dbName: database });
  t.after(async () => {
    try {
      await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await Promise.all([User.init(), Room.init(), Booking.init()]);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));

  async function call(method, path, status, token, body) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined
    });
    const data = response.status === 204 ? null : await response.json();
    if (status !== null) assert.equal(response.status, status, method + ' ' + path + ' ' + JSON.stringify(data));
    return status === null ? { status: response.status, data } : data;
  }

  const password = 'Test-password-24';
  const student = { name: 'Student One', email: 'one@example.test', password };
  const other = { name: 'Student Two', email: 'two@example.test', password };
  const adminEmail = 'admin@example.test';
  let studentAuth, otherAuth, adminAuth, room, booking, rejected, concurrentBooking;
  const info = { roomNumber: 'A101', roomType: 'Double', capacity: 2, price: 450, isAvailable: true };

  function day(offset) {
    return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  }

  await t.test('register and authenticate accounts', async () => {
    await call('GET', '/health', 200);
    await call('POST', '/auth/register', 400, null, {});
    await call('POST', '/auth/register', 201, null, { ...student, role: 'admin' });
    await call('POST', '/auth/register', 409, null, { ...student, email: student.email.toUpperCase() });
    await call('POST', '/auth/register', 201, null, other);
    const stored = await User.findOne({ email: student.email }).select('+password');
    assert.equal(stored.role, 'student');
    assert.notEqual(stored.password, password);
    assert.ok(await bcrypt.compare(password, stored.password));
    await call('POST', '/auth/login', 401, null, { ...student, password: 'wrong' });
    studentAuth = await call('POST', '/auth/login', 200, null, student);
    otherAuth = await call('POST', '/auth/login', 200, null, other);
    assert.equal(studentAuth.user.role, 'student');
    assert.equal(studentAuth.user.password, undefined);
    await User.create({ name: 'Test Admin', email: adminEmail, password: await bcrypt.hash(password, 4), role: 'admin' });
    adminAuth = await call('POST', '/auth/login', 200, null, { email: adminEmail, password });
    await call('GET', '/bookings', 401);
    await call('GET', '/bookings', 401, 'invalid-token');
    const expired = jwt.sign({}, process.env.JWT_SECRET, { subject: studentAuth.user.id, expiresIn: -1 });
    await call('GET', '/bookings', 401, expired);
  });

  await t.test('room CRUD and admin restrictions', async () => {
    await call('POST', '/rooms', 401, null, info);
    await call('POST', '/rooms', 403, studentAuth.token, info);
    await call('POST', '/rooms', 400, adminAuth.token, { ...info, capacity: 1.5 });
    room = await call('POST', '/rooms', 201, adminAuth.token, info);
    await call('POST', '/rooms', 409, adminAuth.token, info);
    assert.equal((await call('GET', '/rooms', 200)).length, 1);
    await call('GET', '/rooms/bad-id', 400);
    await call('GET', '/rooms/' + new mongoose.Types.ObjectId(), 404);
    assert.equal((await call('GET', '/rooms/' + room._id, 200)).roomNumber, info.roomNumber);
    await call('PUT', '/rooms/' + room._id, 403, studentAuth.token, info);
    await call('DELETE', '/rooms/' + room._id, 403, studentAuth.token);
    const changed = await call('PUT', '/rooms/' + room._id, 200, adminAuth.token, { ...info, price: 500, isAvailable: false });
    assert.equal(changed.price, 500);
    assert.equal((await call('GET', '/rooms', 200)).length, 0);
    assert.equal((await call('GET', '/rooms', 200, adminAuth.token)).length, 1);
    await call('GET', '/rooms/' + room._id, 404, studentAuth.token);
    await call('GET', '/rooms/' + room._id, 200, adminAuth.token);
    await call('POST', '/bookings', 409, studentAuth.token, { roomId: room._id, checkIn: day(3), checkOut: day(5) });
    await call('PUT', '/rooms/' + room._id, 200, adminAuth.token, info);
  });

  await t.test('validate dates, reject overlaps, allow touching stays and serialize concurrent requests', async () => {
    const dates = { roomId: room._id, checkIn: day(3), checkOut: day(5) };
    await call('POST', '/bookings', 403, adminAuth.token, dates);
    await call('POST', '/bookings', 400, studentAuth.token, { ...dates, roomId: 'bad-id' });
    await call('POST', '/bookings', 404, studentAuth.token, { ...dates, roomId: new mongoose.Types.ObjectId() });
    await call('POST', '/bookings', 400, studentAuth.token, { ...dates, checkIn: '2030-02-30' });
    await call('POST', '/bookings', 400, studentAuth.token, { ...dates, checkIn: day(-1) });
    await call('POST', '/bookings', 400, studentAuth.token, { ...dates, checkOut: day(3) });
    booking = await call('POST', '/bookings', 201, studentAuth.token, { ...dates, status: 'approved', userId: otherAuth.user.id });
    assert.equal(booking.status, 'pending');
    assert.equal(booking.userId, studentAuth.user.id);
    const updatedBooking = await call('PUT', '/bookings/' + booking._id, 200, studentAuth.token, { checkIn: day(2), checkOut: day(5) });
    assert.equal(updatedBooking.checkIn.slice(0, 10), day(2));
    assert.equal((await call('PUT', '/bookings/' + booking._id, 200, studentAuth.token, dates)).checkIn.slice(0, 10), day(3));
    await call('POST', '/bookings', 409, otherAuth.token, { ...dates, checkIn: day(4), checkOut: day(6) });
    rejected = await call('POST', '/bookings', 201, otherAuth.token, { ...dates, checkIn: day(5), checkOut: day(7) });
    const raceDates = { ...dates, checkIn: day(8), checkOut: day(9) };
    const race = await Promise.all([
      call('POST', '/bookings', null, studentAuth.token, raceDates),
      call('POST', '/bookings', null, otherAuth.token, raceDates)
    ]);
    assert.deepEqual(race.map(entry => entry.status).sort(), [201, 409]);
    concurrentBooking = race.find(entry => entry.status === 201).data;
  });

  await t.test('booking ownership, approval, rejection, cancellation and room deletion', async () => {
    const path = '/bookings/' + booking._id;
    const rebook = { roomId: room._id, checkIn: day(3), checkOut: day(5) };
    await call('DELETE', '/rooms/' + room._id, 409, adminAuth.token);
    assert.equal((await call('GET', '/bookings', 200, adminAuth.token)).length, 3);
    assert.ok((await call('GET', '/bookings', 200, otherAuth.token)).every(item => item.userId._id === otherAuth.user.id));
    await call('GET', path, 404, otherAuth.token);
    await call('DELETE', path, 404, otherAuth.token);
    await call('GET', path, 200, studentAuth.token);
    await call('GET', path, 200, adminAuth.token);
    await call('PATCH', path + '/status', 403, studentAuth.token, { status: 'approved' });
    await call('PATCH', path + '/status', 400, adminAuth.token, { status: 'cancelled' });
    assert.equal((await call('PATCH', path + '/status', 200, adminAuth.token, { status: 'approved' })).status, 'approved');
    await call('PATCH', path + '/status', 409, adminAuth.token, { status: 'rejected' });
    await call('POST', '/bookings', 409, otherAuth.token, rebook);
    assert.equal((await call('DELETE', path, 200, studentAuth.token)).status, 'cancelled');
    await call('DELETE', path, 409, studentAuth.token);
    await call('PATCH', '/bookings/' + rejected._id + '/status', 200, adminAuth.token, { status: 'rejected' });
    await call('PATCH', '/bookings/' + concurrentBooking._id + '/status', 200, adminAuth.token, { status: 'rejected' });
    const repeated = await call('POST', '/bookings', 201, otherAuth.token, rebook);
    const afterRejection = await call('POST', '/bookings', 201, otherAuth.token, { ...rebook, checkIn: day(5), checkOut: day(7) });
    await call('DELETE', '/bookings/' + repeated._id, 200, otherAuth.token);
    await call('DELETE', '/bookings/' + afterRejection._id, 200, otherAuth.token);
    await call('DELETE', '/rooms/' + room._id, 204, adminAuth.token);
    await call('GET', '/rooms/' + room._id, 404);
    const history = await call('GET', path, 200, studentAuth.token);
    assert.equal(history.roomId, null);
    assert.equal(history.roomNumber, info.roomNumber);

    await call('DELETE', path, 204, adminAuth.token);
    await call('GET', path, 404, studentAuth.token);

    const me = await call('GET', '/users/me', 200, studentAuth.token);
    assert.equal(me.email, student.email);
    const updatedMe = await call('PUT', '/users/me', 200, studentAuth.token, {
      name: 'Student One Updated',
      email: student.email
    });
    assert.equal(updatedMe.user.name, 'Student One Updated');
    await call('GET', '/users', 403, studentAuth.token);
    const createdUser = await call('POST', '/users', 201, adminAuth.token, {
      name: 'Managed User',
      email: 'managed-mongo@example.test',
      password,
      role: 'student'
    });
    assert.equal((await call('PUT', '/users/' + createdUser._id, 200, adminAuth.token, {
      name: 'Managed User Edited',
      email: 'managed-mongo@example.test',
      role: 'admin'
    })).role, 'admin');
    await call('DELETE', '/users/' + createdUser._id, 204, adminAuth.token);
    await call('DELETE', '/users/me', 409, adminAuth.token);
    await call('DELETE', '/users/me', 204, otherAuth.token);
  });
});
