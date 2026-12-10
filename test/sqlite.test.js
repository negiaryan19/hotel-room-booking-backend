import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const sqlitePath = join(tmpdir(), `hostel-sqlite-test-${randomBytes(8).toString('hex')}.sqlite`);
process.env.SQLITE_PATH = sqlitePath;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.ADMIN_NAME = 'SQLite Admin';
process.env.ADMIN_EMAIL = 'sqlite-admin@example.test';
process.env.ADMIN_PASSWORD = 'AdminPassword123';

const { app } = await import('../server.js');
const { createSqliteUser, ensureSqliteAdmin } = await import('../config/sqlite.js');

test('Hostel booking API against SQLite fallback', async t => {
  process.env.FRONTEND_ORIGIN = 'https://hotel-inky-seven.vercel.app/, http://localhost:5173/';
  await ensureSqliteAdmin();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    delete process.env.FRONTEND_ORIGIN;
    await new Promise(resolve => server.close(resolve));
    for (const suffix of ['', '-wal', '-shm']) {
      rmSync(sqlitePath + suffix, { force: true });
    }
  });

  async function call(method, path, expectedStatus, token, body) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
    const data = response.status === 204 ? null : await response.json();
    if (expectedStatus !== null) {
      assert.equal(response.status, expectedStatus, `${method} ${path}: ${JSON.stringify(data)}`);
    }
    return expectedStatus === null ? { status: response.status, data } : data;
  }

  function day(offset) {
    return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  }

  const password = 'StudentPassword123';
  const studentOne = { name: 'Student One', email: 'student1@example.test', password };
  const studentTwo = { name: 'Student Two', email: 'student2@example.test', password };

  const health = await call('GET', '/health', 200);
  assert.deepEqual(health, { status: 'ok', database: 'unavailable' });

  const corsCheck = await fetch('http://127.0.0.1:' + server.address().port + '/api', {
    headers: { Origin: 'https://hotel-inky-seven.vercel.app' }
  });
  assert.equal(corsCheck.status, 200);
  assert.equal(corsCheck.headers.get('access-control-allow-origin'), 'https://hotel-inky-seven.vercel.app');
  assert.equal(corsCheck.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await corsCheck.json()).storage, 'sqlite');

  await call('POST', '/auth/register', 201, null, { ...studentOne, role: 'admin' });
  await call('POST', '/auth/register', 409, null, { ...studentOne, email: studentOne.email.toUpperCase() });
  assert.throws(
    () => createSqliteUser({ id: randomBytes(12).toString('hex'), name: 'Dup', email: studentOne.email, password: 'x', role: 'student' }),
    { status: 409 }
  );
  await call('POST', '/auth/register', 201, null, studentTwo);

  const authOne = await call('POST', '/auth/login', 200, null, studentOne);
  const authTwo = await call('POST', '/auth/login', 200, null, studentTwo);
  const authAdmin = await call('POST', '/auth/login', 200, null, {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD
  });
  assert.equal(authOne.user.role, 'student');
  assert.equal(authAdmin.user.role, 'admin');

  const rooms = await call('GET', '/rooms', 200);
  assert.equal(rooms.length, 6);
  const room101 = rooms[0];
  assert.equal((await call('GET', '/rooms/' + room101._id, 200)).roomNumber, '101');

  const booking = await call('POST', '/bookings', 201, authOne.token, {
    roomId: room101._id,
    checkIn: day(2),
    checkOut: day(4)
  });
  assert.equal(booking.status, 'pending');
  assert.equal(booking.roomNumber, '101');

  await call('POST', '/bookings', 409, authTwo.token, {
    roomId: room101._id,
    checkIn: day(3),
    checkOut: day(5)
  });

  const touching = await call('POST', '/bookings', 201, authTwo.token, {
    roomId: room101._id,
    checkIn: day(4),
    checkOut: day(6)
  });

  const raceDates = { roomId: room101._id, checkIn: day(8), checkOut: day(10) };
  const race = await Promise.all([
    call('POST', '/bookings', null, authOne.token, raceDates),
    call('POST', '/bookings', null, authTwo.token, raceDates)
  ]);
  assert.deepEqual(race.map(entry => entry.status).sort(), [201, 409]);

  const myBookings = await call('GET', '/bookings', 200, authOne.token);
  assert.ok(myBookings.every(item => item.userId._id === authOne.user.id));
  assert.equal((await call('GET', '/bookings/' + booking._id, 200, authOne.token)).roomId.roomNumber, '101');
  await call('GET', '/bookings/' + booking._id, 404, authTwo.token);

  const updatedDates = await call('PUT', '/bookings/' + booking._id, 200, authOne.token, {
    roomId: room101._id,
    checkIn: day(1),
    checkOut: day(3)
  });
  assert.equal(updatedDates.checkIn.slice(0, 10), day(1));

  await call('PATCH', '/bookings/' + booking._id + '/status', 403, authOne.token, { status: 'approved' });
  const approved = await call('PATCH', '/bookings/' + booking._id + '/status', 200, authAdmin.token, { status: 'approved' });
  assert.equal(approved.status, 'approved');
  await call('PUT', '/bookings/' + booking._id, 409, authOne.token, { checkIn: day(2), checkOut: day(4) });
  await call('PATCH', '/bookings/' + booking._id + '/status', 409, authAdmin.token, { status: 'rejected' });

  const cancelled = await call('DELETE', '/bookings/' + booking._id, 200, authOne.token);
  assert.equal(cancelled.status, 'cancelled');
  await call('DELETE', '/bookings/' + booking._id, 409, authOne.token);
  await call('PATCH', '/bookings/' + touching._id + '/status', 200, authAdmin.token, { status: 'rejected' });

  const customRoom = await call('POST', '/rooms', 201, authAdmin.token, {
    roomNumber: '301',
    roomType: 'Single',
    capacity: 1,
    price: 550,
    isAvailable: true
  });
  await call('POST', '/rooms', 409, authAdmin.token, {
    roomNumber: '301',
    roomType: 'Single',
    capacity: 1,
    price: 550
  });

  const customBooking = await call('POST', '/bookings', 201, authOne.token, {
    roomId: customRoom._id,
    checkIn: day(2),
    checkOut: day(4)
  });
  await call('DELETE', '/rooms/' + customRoom._id, 409, authAdmin.token);

  await call('PUT', '/rooms/' + customRoom._id, 200, authAdmin.token, {
    roomNumber: '301',
    roomType: 'Single Deluxe',
    capacity: 1,
    price: 650,
    isAvailable: false
  });
  await call('GET', '/rooms/' + customRoom._id, 404, authOne.token);
  assert.equal((await call('GET', '/rooms/' + customRoom._id, 200, authAdmin.token)).price, 650);

  await call('DELETE', '/bookings/' + customBooking._id, 200, authOne.token);
  await call('DELETE', '/rooms/' + customRoom._id, 204, authAdmin.token);
  const history = await call('GET', '/bookings/' + customBooking._id, 200, authOne.token);
  assert.equal(history.roomId, null);
  assert.equal(history.roomNumber, '301');

  await call('DELETE', '/bookings/' + customBooking._id, 204, authAdmin.token);
  await call('GET', '/bookings/' + customBooking._id, 404, authOne.token);

  const me = await call('GET', '/users/me', 200, authOne.token);
  assert.equal(me.email, studentOne.email);
  const updatedMe = await call('PUT', '/users/me', 200, authOne.token, {
    name: 'Student One Updated',
    email: studentOne.email
  });
  assert.equal(updatedMe.user.name, 'Student One Updated');

  await call('GET', '/users', 403, authOne.token);
  const usersList = await call('GET', '/users', 200, authAdmin.token);
  assert.equal(usersList.length, 3);
  const createdByAdmin = await call('POST', '/users', 201, authAdmin.token, {
    name: 'Managed Student',
    email: 'managed@example.test',
    password,
    role: 'student'
  });
  const editedByAdmin = await call('PUT', '/users/' + createdByAdmin._id, 200, authAdmin.token, {
    name: 'Managed Admin',
    email: 'managed@example.test',
    role: 'admin'
  });
  assert.equal(editedByAdmin.role, 'admin');
  await call('DELETE', '/users/' + createdByAdmin._id, 204, authAdmin.token);
  await call('DELETE', '/users/me', 409, authAdmin.token);
  await call('DELETE', '/users/me', 409, authOne.token);
  await call('DELETE', '/users/me', 204, authTwo.token);
});
