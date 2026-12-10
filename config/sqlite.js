import bcrypt from 'bcryptjs';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fail } from '../middleware/http.js';
import { validEmail, validPassword } from '../middleware/validate.js';

const databasePath = process.env.SQLITE_PATH || join(tmpdir(), 'hotel-room-booking.sqlite');
const sqlite = new DatabaseSync(databasePath);

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    room_number TEXT NOT NULL UNIQUE,
    room_type TEXT NOT NULL,
    capacity INTEGER NOT NULL,
    price REAL NOT NULL,
    is_available INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    room_id TEXT NOT NULL,
    room_number TEXT NOT NULL,
    check_in TEXT NOT NULL,
    check_out TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_bookings_room_dates
  ON bookings (room_id, status, check_in, check_out);

  CREATE INDEX IF NOT EXISTS idx_bookings_user
  ON bookings (user_id, created_at)
`);

const roomCount = sqlite.prepare('SELECT COUNT(*) AS count FROM rooms').get().count;
if (roomCount === 0) {
  const seedRoom = sqlite.prepare(`
    INSERT INTO rooms (id, room_number, room_type, capacity, price, is_available)
    VALUES (?, ?, ?, ?, ?, 1)
  `);
  const rooms = [
    ['100000000000000000000101', '101', 'Single', 1, 450],
    ['100000000000000000000102', '102', 'Double', 2, 700],
    ['100000000000000000000103', '103', 'Triple', 3, 900],
    ['100000000000000000000201', '201', 'Single Deluxe', 1, 600],
    ['100000000000000000000202', '202', 'Double Deluxe', 2, 950],
    ['100000000000000000000203', '203', 'Dormitory', 4, 1200]
  ];
  for (const room of rooms) seedRoom.run(...room);
}

const findUser = sqlite.prepare(`
  SELECT id, name, email, password, role
  FROM users
  WHERE email = ?
`);

const insertUser = sqlite.prepare(`
  INSERT INTO users (id, name, email, password, role)
  VALUES (?, ?, ?, ?, ?)
`);

const findUserById = sqlite.prepare(`
  SELECT id, name, email, role
  FROM users
  WHERE id = ?
`);

const findUserPublicByIdStmt = sqlite.prepare(`
  SELECT id, id AS _id, name, email, role, created_at AS createdAt
  FROM users
  WHERE id = ?
`);

const listUsersStmt = sqlite.prepare(`
  SELECT id, id AS _id, name, email, role, created_at AS createdAt
  FROM users
  ORDER BY created_at DESC, rowid DESC
`);

const countAdminsStmt = sqlite.prepare(`
  SELECT COUNT(*) AS count
  FROM users
  WHERE role = 'admin'
`);

const updateUserWithPasswordStmt = sqlite.prepare(`
  UPDATE users
  SET name = ?, email = ?, password = ?, role = ?
  WHERE id = ?
`);

const updateUserWithoutPasswordStmt = sqlite.prepare(`
  UPDATE users
  SET name = ?, email = ?, role = ?
  WHERE id = ?
`);

const deleteUserStmt = sqlite.prepare(`
  DELETE FROM users
  WHERE id = ?
`);

const activeUserBookingStmt = sqlite.prepare(`
  SELECT 1
  FROM bookings
  WHERE user_id = ?
    AND (status = 'pending' OR (status = 'approved' AND check_out > ?))
  LIMIT 1
`);

const listAvailableRoomsStmt = sqlite.prepare(`
  SELECT id AS _id, room_number AS roomNumber, room_type AS roomType,
         capacity, price, is_available AS isAvailable
  FROM rooms
  WHERE is_available = 1
  ORDER BY room_number
`);

const listAllRoomsStmt = sqlite.prepare(`
  SELECT id AS _id, room_number AS roomNumber, room_type AS roomType,
         capacity, price, is_available AS isAvailable
  FROM rooms
  ORDER BY room_number
`);

const findRoomStmt = sqlite.prepare(`
  SELECT id AS _id, room_number AS roomNumber, room_type AS roomType,
         capacity, price, is_available AS isAvailable
  FROM rooms
  WHERE id = ?
`);

const insertRoomStmt = sqlite.prepare(`
  INSERT INTO rooms (id, room_number, room_type, capacity, price, is_available)
  VALUES (?, ?, ?, ?, ?, ?)
`);

const updateRoomStmt = sqlite.prepare(`
  UPDATE rooms
  SET room_number = ?, room_type = ?, capacity = ?, price = ?, is_available = ?
  WHERE id = ?
`);

const deleteRoomStmt = sqlite.prepare(`
  DELETE FROM rooms
  WHERE id = ?
`);

const activeRoomBookingStmt = sqlite.prepare(`
  SELECT 1
  FROM bookings
  WHERE room_id = ?
    AND (status = 'pending' OR (status = 'approved' AND check_out > ?))
  LIMIT 1
`);

const overlapBookingStmt = sqlite.prepare(`
  SELECT 1
  FROM bookings
  WHERE room_id = ?
    AND status IN ('pending', 'approved')
    AND check_in < ?
    AND check_out > ?
  LIMIT 1
`);

const overlapBookingExcludingStmt = sqlite.prepare(`
  SELECT 1
  FROM bookings
  WHERE id != ?
    AND room_id = ?
    AND status IN ('pending', 'approved')
    AND check_in < ?
    AND check_out > ?
  LIMIT 1
`);

const updateBookingStmt = sqlite.prepare(`
  UPDATE bookings
  SET room_id = ?, room_number = ?, check_in = ?, check_out = ?
  WHERE id = ?
`);

const deleteBookingStmt = sqlite.prepare(`
  DELETE FROM bookings
  WHERE id = ?
`);

const insertBookingStmt = sqlite.prepare(`
  INSERT INTO bookings (id, user_id, room_id, room_number, check_in, check_out, status, created_at)
  VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
`);

const bookingSelectSql = `
  SELECT b.id AS _id, b.user_id, b.room_id, b.room_number AS roomNumber,
         b.check_in AS checkIn, b.check_out AS checkOut, b.status, b.created_at AS createdAt,
         r.id AS roomRefId, r.room_number AS joinedRoomNumber, r.room_type AS roomType,
         u.id AS userRefId, u.name AS userName, u.email AS userEmail
  FROM bookings b
  LEFT JOIN rooms r ON b.room_id = r.id
  LEFT JOIN users u ON b.user_id = u.id
`;

const listAllBookingsStmt = sqlite.prepare(`
  ${bookingSelectSql}
  ORDER BY b.created_at DESC, b.rowid DESC
`);

const listUserBookingsStmt = sqlite.prepare(`
  ${bookingSelectSql}
  WHERE b.user_id = ?
  ORDER BY b.created_at DESC, b.rowid DESC
`);

const findAnyBookingStmt = sqlite.prepare(`
  ${bookingSelectSql}
  WHERE b.id = ?
`);

const findUserBookingStmt = sqlite.prepare(`
  ${bookingSelectSql}
  WHERE b.id = ? AND b.user_id = ?
`);

const findRawBookingStmt = sqlite.prepare(`
  SELECT id AS _id, user_id AS userId, room_id AS roomId, room_number AS roomNumber,
         check_in AS checkIn, check_out AS checkOut, status, created_at AS createdAt
  FROM bookings
  WHERE id = ?
`);

const existsBookingStmt = sqlite.prepare(`SELECT 1 FROM bookings WHERE id = ? LIMIT 1`);
const existsUserBookingStmt = sqlite.prepare(`SELECT 1 FROM bookings WHERE id = ? AND user_id = ? LIMIT 1`);

const updateBookingStatusStmt = sqlite.prepare(`
  UPDATE bookings
  SET status = ?
  WHERE id = ? AND status = 'pending'
`);

const cancelBookingStmt = sqlite.prepare(`
  UPDATE bookings
  SET status = 'cancelled'
  WHERE id = ? AND user_id = ? AND status IN ('pending', 'approved')
`);

function withTransaction(work) {
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    sqlite.exec('COMMIT');
    return result;
  } catch (error) {
    sqlite.exec('ROLLBACK');
    throw error;
  }
}

function isUniqueConstraintError(error) {
  return String(error?.message || '').includes('UNIQUE');
}

function normalizeRoom(room) {
  return room ? { ...room, isAvailable: Boolean(room.isAvailable) } : null;
}

function normalizeBooking(row) {
  if (!row) return null;
  return {
    _id: row._id,
    userId: row.userRefId
      ? { _id: row.userRefId, name: row.userName, email: row.userEmail }
      : row.user_id,
    roomId: row.roomRefId
      ? { _id: row.roomRefId, roomNumber: row.joinedRoomNumber, roomType: row.roomType }
      : null,
    roomNumber: row.roomNumber,
    checkIn: row.checkIn,
    checkOut: row.checkOut,
    status: row.status,
    createdAt: row.createdAt
  };
}

export async function ensureSqliteAdmin() {
  const { ADMIN_NAME = 'Hostel Admin', ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  const email = ADMIN_EMAIL?.trim().toLowerCase();
  if (!ADMIN_NAME.trim() || !validEmail(email) || !validPassword(ADMIN_PASSWORD)) return;
  const existing = findUser.get(email);
  if (existing) return;
  const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  try {
    insertUser.run(randomBytes(12).toString('hex'), ADMIN_NAME.trim(), email, hash, 'admin');
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
  }
}

export function findSqliteUser(email) {
  return findUser.get(email);
}

export function findSqliteUserById(id) {
  return findUserById.get(id);
}

export function createSqliteUser(user) {
  try {
    insertUser.run(user.id, user.name, user.email, user.password, user.role);
  } catch (error) {
    if (isUniqueConstraintError(error)) fail(409, 'That email is already registered.');
    throw error;
  }
  return findUserPublicByIdStmt.get(user.id);
}

export function listSqliteUsers() {
  return listUsersStmt.all();
}

export function findSqliteUserPublicById(id) {
  return findUserPublicByIdStmt.get(id) || null;
}

export function updateSqliteUser(id, { name, email, passwordHash, role }) {
  return withTransaction(() => {
    const existing = findUserById.get(id);
    if (!existing) return null;
    const nextRole = role || existing.role;
    if (existing.role === 'admin' && nextRole !== 'admin' && countAdminsStmt.get().count <= 1) {
      fail(409, 'At least one admin account must remain.');
    }
    try {
      if (passwordHash) {
        updateUserWithPasswordStmt.run(name, email, passwordHash, nextRole, id);
      } else {
        updateUserWithoutPasswordStmt.run(name, email, nextRole, id);
      }
    } catch (error) {
      if (isUniqueConstraintError(error)) fail(409, 'That email is already registered.');
      throw error;
    }
    return findUserPublicByIdStmt.get(id);
  });
}

export function deleteSqliteUser(id, todayDate) {
  const todayIso = new Date(todayDate).toISOString();
  return withTransaction(() => {
    const existing = findUserById.get(id);
    if (!existing) return null;
    if (existing.role === 'admin' && countAdminsStmt.get().count <= 1) {
      fail(409, 'At least one admin account must remain.');
    }
    if (activeUserBookingStmt.get(id, todayIso)) {
      fail(409, 'Resolve pending and upcoming or active approved bookings before deleting this account.');
    }
    deleteUserStmt.run(id);
    return existing;
  });
}

export function listSqliteRooms(includeUnavailable = false) {
  const rows = includeUnavailable ? listAllRoomsStmt.all() : listAvailableRoomsStmt.all();
  return rows.map(normalizeRoom);
}

export function findSqliteRoom(id) {
  return normalizeRoom(findRoomStmt.get(id));
}

export function createSqliteRoom({ roomNumber, roomType, capacity, price, isAvailable = true }) {
  const id = randomBytes(12).toString('hex');
  try {
    insertRoomStmt.run(id, roomNumber.trim(), roomType.trim(), capacity, price, isAvailable ? 1 : 0);
  } catch (error) {
    if (isUniqueConstraintError(error)) fail(409, 'That room number already exists.');
    throw error;
  }
  return findSqliteRoom(id);
}

export function updateSqliteRoom(id, { roomNumber, roomType, capacity, price, isAvailable }) {
  const existing = findSqliteRoom(id);
  if (!existing) return null;
  const nextAvailable = isAvailable === undefined ? existing.isAvailable : Boolean(isAvailable);
  try {
    updateRoomStmt.run(roomNumber.trim(), roomType.trim(), capacity, price, nextAvailable ? 1 : 0, id);
  } catch (error) {
    if (isUniqueConstraintError(error)) fail(409, 'That room number already exists.');
    throw error;
  }
  return findSqliteRoom(id);
}

export function deleteSqliteRoom(id, todayDate) {
  const todayIso = new Date(todayDate).toISOString();
  return withTransaction(() => {
    const room = findSqliteRoom(id);
    if (!room) return null;
    if (activeRoomBookingStmt.get(id, todayIso)) {
      fail(409, 'Resolve pending and upcoming or active approved bookings before deleting this room.');
    }
    deleteRoomStmt.run(id);
    return room;
  });
}

export function createSqliteBooking({ userId, roomId, checkIn, checkOut }) {
  const checkInIso = checkIn.toISOString();
  const checkOutIso = checkOut.toISOString();
  const createdAt = new Date().toISOString();
  const id = randomBytes(12).toString('hex');

  return withTransaction(() => {
    const room = findSqliteRoom(roomId);
    if (!room) fail(404, 'Room not found.');
    if (!room.isAvailable) fail(409, 'This room is currently unavailable.');
    if (overlapBookingStmt.get(roomId, checkOutIso, checkInIso)) {
      fail(409, 'This room already has a booking for those dates.');
    }
    insertBookingStmt.run(id, userId, roomId, room.roomNumber, checkInIso, checkOutIso, createdAt);
    return {
      _id: id,
      userId,
      roomId,
      roomNumber: room.roomNumber,
      checkIn: checkInIso,
      checkOut: checkOutIso,
      status: 'pending',
      createdAt
    };
  });
}

export function listSqliteBookings(user) {
  const rows = user.role === 'admin'
    ? listAllBookingsStmt.all()
    : listUserBookingsStmt.all(user.id);
  return rows.map(normalizeBooking);
}

export function findSqliteBooking(id, user) {
  const row = user.role === 'admin'
    ? findAnyBookingStmt.get(id)
    : findUserBookingStmt.get(id, user.id);
  return normalizeBooking(row);
}

export function updateSqliteBookingStatus(id, status) {
  return withTransaction(() => {
    const result = updateBookingStatusStmt.run(status, id);
    if (result.changes === 0) {
      if (!existsBookingStmt.get(id)) fail(404, 'Booking not found.');
      fail(409, 'Only pending bookings can be approved or rejected.');
    }
    return findRawBookingStmt.get(id);
  });
}

export function cancelSqliteBooking(id, userId) {
  return withTransaction(() => {
    const result = cancelBookingStmt.run(id, userId);
    if (result.changes === 0) {
      if (!existsUserBookingStmt.get(id, userId)) fail(404, 'Booking not found.');
      fail(409, 'Only pending or approved bookings can be cancelled.');
    }
    return findRawBookingStmt.get(id);
  });
}

export function updateSqliteBooking(id, userId, { roomId, checkIn, checkOut }) {
  const checkInIso = checkIn.toISOString();
  const checkOutIso = checkOut.toISOString();

  return withTransaction(() => {
    const existing = findRawBookingStmt.get(id);
    if (!existing || existing.userId !== userId) fail(404, 'Booking not found.');
    if (existing.status !== 'pending') fail(409, 'Only pending bookings can be updated.');
    const targetRoomId = roomId || existing.roomId;
    const room = findSqliteRoom(targetRoomId);
    if (!room) fail(404, 'Room not found.');
    if (!room.isAvailable) fail(409, 'This room is currently unavailable.');
    if (overlapBookingExcludingStmt.get(id, targetRoomId, checkOutIso, checkInIso)) {
      fail(409, 'This room already has a booking for those dates.');
    }
    updateBookingStmt.run(targetRoomId, room.roomNumber, checkInIso, checkOutIso, id);
    return normalizeBooking(findAnyBookingStmt.get(id));
  });
}

export function deleteSqliteBooking(id) {
  return withTransaction(() => {
    const existing = findRawBookingStmt.get(id);
    if (!existing) return null;
    deleteBookingStmt.run(id);
    return existing;
  });
}
