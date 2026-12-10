import mongoose from 'mongoose';
import { useSqliteStorage } from '../config/db.js';
import Room from '../models/Room.js';
import Booking from '../models/Booking.js';
import {
  createSqliteRoom, deleteSqliteRoom, findSqliteRoom, listSqliteRooms, updateSqliteRoom
} from '../config/sqlite.js';
import { fail } from '../middleware/http.js';
import { campusDate } from '../middleware/validate.js';

export async function listRooms(req, res) {
  const isAdmin = req.user?.role === 'admin';
  if (useSqliteStorage()) return res.json(listSqliteRooms(isAdmin));
  const filter = isAdmin ? {} : { isAvailable: true };
  res.json(await Room.find(filter).sort({ roomNumber: 1 }));
}

export async function getRoom(req, res) {
  if (useSqliteStorage()) {
    const room = findSqliteRoom(req.params.id);
    if (!room || (!room.isAvailable && req.user?.role !== 'admin')) fail(404, 'Room not found.');
    return res.json(room);
  }
  const room = await Room.findById(req.params.id);
  if (!room || (!room.isAvailable && req.user?.role !== 'admin')) fail(404, 'Room not found.');
  res.json(room);
}

function roomData(body) {
  const { roomNumber, roomType, capacity, price, isAvailable } = body;
  return { roomNumber, roomType, capacity, price, isAvailable };
}

export async function createRoom(req, res) {
  if (useSqliteStorage()) return res.status(201).json(createSqliteRoom(roomData(req.body)));
  res.status(201).json(await Room.create(roomData(req.body)));
}

export async function updateRoom(req, res) {
  if (useSqliteStorage()) {
    const room = updateSqliteRoom(req.params.id, roomData(req.body));
    if (!room) fail(404, 'Room not found.');
    return res.json(room);
  }
  const room = await Room.findByIdAndUpdate(req.params.id, roomData(req.body), {
    returnDocument: 'after', runValidators: true
  });
  if (!room) fail(404, 'Room not found.');
  res.json(room);
}

export async function deleteRoom(req, res) {
  if (useSqliteStorage()) {
    const room = deleteSqliteRoom(req.params.id, campusDate());
    if (!room) fail(404, 'Room not found.');
    return res.status(204).end();
  }
  await mongoose.connection.transaction(async session => {
    const room = await Room.findByIdAndDelete(req.params.id, { session });
    if (!room) fail(404, 'Room not found.');
    const today = new Date(campusDate());
    const booking = await Booking.exists({
      roomId: room.id,
      $or: [{ status: 'pending' }, { status: 'approved', checkOut: { $gt: today } }]
    }).session(session);
    if (booking) fail(409, 'Resolve pending and upcoming or active approved bookings before deleting this room.');
  });
  res.status(204).end();
}
