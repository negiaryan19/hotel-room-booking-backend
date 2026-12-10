import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
  )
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
  SELECT id, name, email, password, role
  FROM users
  WHERE id = ?
`);

const listRooms = sqlite.prepare(`
  SELECT id AS _id, room_number AS roomNumber, room_type AS roomType,
         capacity, price, is_available AS isAvailable
  FROM rooms
  WHERE is_available = 1
  ORDER BY room_number
`);

const findRoom = sqlite.prepare(`
  SELECT id AS _id, room_number AS roomNumber, room_type AS roomType,
         capacity, price, is_available AS isAvailable
  FROM rooms
  WHERE id = ?
`);

export function findSqliteUser(email) {
  return findUser.get(email);
}

export function findSqliteUserById(id) {
  return findUserById.get(id);
}

export function createSqliteUser(user) {
  insertUser.run(user.id, user.name, user.email, user.password, user.role);
  return user;
}

function normalizeRoom(room) {
  return room ? { ...room, isAvailable: Boolean(room.isAvailable) } : null;
}

export function listSqliteRooms() {
  return listRooms.all().map(normalizeRoom);
}

export function findSqliteRoom(id) {
  return normalizeRoom(findRoom.get(id));
}
