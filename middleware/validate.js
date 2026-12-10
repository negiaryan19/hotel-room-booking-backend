import { fail, isObjectId } from './http.js';

export function validEmail(email) {
  return typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validPassword(password) {
  return typeof password === 'string' && password.length >= 8 && Buffer.byteLength(password) <= 72;
}

export function credentials(req, res, next) {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || !validEmail(email.trim()) || typeof password !== 'string' || !password || Buffer.byteLength(password) > 72) {
    fail(400, 'Enter a valid email and password.');
  }
  next();
}

export function registration(req, res, next) {
  const { name, password } = req.body;
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
    fail(400, 'Enter a name between 1 and 100 characters.');
  }
  if (!validPassword(password)) fail(400, 'Use a password with at least 8 characters and at most 72 bytes.');
  next();
}

export function userCreateFields(req, res, next) {
  const { name, email, password, role } = req.body || {};
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
    fail(400, 'Enter a name between 1 and 100 characters.');
  }
  if (typeof email !== 'string' || !validEmail(email.trim())) {
    fail(400, 'Enter a valid email address.');
  }
  if (!validPassword(password)) {
    fail(400, 'Use a password with at least 8 characters and at most 72 bytes.');
  }
  if (role !== undefined && !['student', 'admin'].includes(role)) {
    fail(400, 'Role must be student or admin.');
  }
  next();
}

export function userUpdateFields(req, res, next) {
  const { name, email, password, role } = req.body || {};
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
    fail(400, 'Enter a name between 1 and 100 characters.');
  }
  if (typeof email !== 'string' || !validEmail(email.trim())) {
    fail(400, 'Enter a valid email address.');
  }
  if (password !== undefined && password !== '' && !validPassword(password)) {
    fail(400, 'Use a password with at least 8 characters and at most 72 bytes.');
  }
  if (role !== undefined && !['student', 'admin'].includes(role)) {
    fail(400, 'Role must be student or admin.');
  }
  next();
}

export function roomFields(req, res, next) {
  const { roomNumber, roomType, capacity, price, isAvailable } = req.body || {};
  if ([roomNumber, roomType].some(value => typeof value !== 'string' || !value.trim() || value.trim().length > 60)) {
    fail(400, 'Enter a room number and type, each up to 60 characters.');
  }
  if (!Number.isSafeInteger(capacity) || capacity < 1 || !Number.isFinite(price) || price < 0) {
    fail(400, 'Capacity must be a positive whole number and price must be zero or more.');
  }
  if (isAvailable !== undefined && typeof isAvailable !== 'boolean') {
    fail(400, 'Availability must be true or false.');
  }
  next();
}

function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

export function campusDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}

function parseStayDates(checkIn, checkOut) {
  const start = calendarDate(checkIn);
  const end = calendarDate(checkOut);
  if (!start || !end) fail(400, 'Enter valid dates in YYYY-MM-DD format.');
  if (start >= end) fail(400, 'Check-out must be after check-in.');
  if (checkIn < campusDate()) fail(400, 'Check-in cannot be in the past.');
  return { checkIn: start, checkOut: end };
}

export function bookingFields(req, res, next) {
  const { roomId, checkIn, checkOut } = req.body || {};
  if (!isObjectId(roomId)) fail(400, 'Invalid room ID.');
  req.bookingDates = parseStayDates(checkIn, checkOut);
  next();
}

export function bookingUpdateFields(req, res, next) {
  const { roomId, checkIn, checkOut } = req.body || {};
  if (roomId !== undefined && !isObjectId(roomId)) fail(400, 'Invalid room ID.');
  req.bookingDates = parseStayDates(checkIn, checkOut);
  next();
}
