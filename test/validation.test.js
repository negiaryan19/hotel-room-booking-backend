import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookingFields, campusDate, credentials, registration, roomFields } from '../middleware/validate.js';
import { validId } from '../middleware/http.js';

const roomId = '507f1f77bcf86cd799439011';
const room = { roomNumber: 'A101', roomType: 'Double', capacity: 2, price: 450, isAvailable: true };
const ignore = () => {};
const invalid = { status: 400 };

test('credentials validate email, password length and input types', () => {
  const good = { email: ' student@example.test ', password: 'valid-demo-password', name: 'Student' };
  for (const body of [{}, { ...good, email: { trim: true } }, { ...good, password: '🔐'.repeat(20) }]) {
    assert.throws(() => credentials({ body }, null, ignore), invalid);
  }
  assert.throws(() => registration({ body: { ...good, password: 'short' } }, null, ignore), invalid);
  assert.throws(() => registration({ body: { ...good, name: ' ' } }, null, ignore), invalid);
  credentials({ body: good }, null, () => registration({ body: good }, null, () => assert.ok(true)));
});

test('room validation rejects missing values and invalid capacity, price or availability', () => {
  for (const body of [{}, { ...room, capacity: 0 }, { ...room, capacity: 1.5 },
    { ...room, price: -1 }, { ...room, isAvailable: 'false' }]) {
    assert.throws(() => roomFields({ body }, null, ignore), invalid);
  }
  let called = false;
  roomFields({ body: room }, null, () => { called = true; });
  assert.ok(called);
});

test('IDs must be 24 hexadecimal characters', () => {
  assert.throws(() => validId({ params: { id: 'invalid' } }, null, ignore), invalid);
  assert.doesNotThrow(() => validId({ params: { id: roomId } }, null, ignore));
});

test('booking date validation rejects invalid calendars, past dates and reversed stays', () => {
  const today = new Date(campusDate());
  const tomorrow = new Date(today.getTime() + 86400000).toISOString().slice(0, 10);
  const yesterday = new Date(today.getTime() - 86400000).toISOString().slice(0, 10);
  const good = { roomId, checkIn: campusDate(), checkOut: tomorrow };
  for (const body of [{ ...good, roomId: 'invalid' }, { ...good, checkIn: '2030-02-30' },
    { ...good, checkIn: yesterday }, { ...good, checkOut: campusDate() },
    { ...good, checkIn: tomorrow, checkOut: campusDate() }]) {
    assert.throws(() => bookingFields({ body }, null, ignore), invalid);
  }
  const req = { body: good };
  bookingFields(req, null, ignore);
  assert.equal(req.bookingDates.checkIn.getTime(), today.getTime());
});
