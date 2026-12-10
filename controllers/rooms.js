import mongoose from 'mongoose';
import Room from '../models/Room.js';
import Booking from '../models/Booking.js';
import { findSqliteRoom, listSqliteRooms } from '../config/sqlite.js';
import { fail } from '../middleware/http.js';
import { campusDate } from '../middleware/validate.js';

export async function listRooms(req, res) {
  if (Room.db.readyState !== 1) return res.json(listSqliteRooms());
  const filter = req.user?.role === 'admin' ? {} : { isAvailable: true };
  res.json(await Room.find(filter).sort({ roomNumber: 1 }));
}

export async function getRoom(req, res) {
  if (Room.db.readyState !== 1) {
    const room = findSqliteRoom(req.params.id);
    if (!room) fail(404, 'Room not found.');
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
  res.status(201).json(await Room.create(roomData(req.body)));
}

export async function updateRoom(req, res) {
  const room = await Room.findByIdAndUpdate(req.params.id, roomData(req.body), {
    new: true, runValidators: true
  });
  if (!room) fail(404, 'Room not found.');
  res.json(room);
}

export async function deleteRoom(req, res) {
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
