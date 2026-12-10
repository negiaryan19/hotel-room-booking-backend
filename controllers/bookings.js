import mongoose from 'mongoose';
import { useSqliteStorage } from '../config/db.js';
import Room from '../models/Room.js';
import Booking from '../models/Booking.js';
import {
  cancelSqliteBooking, createSqliteBooking, findSqliteBooking, listSqliteBookings, updateSqliteBookingStatus
} from '../config/sqlite.js';
import { fail } from '../middleware/http.js';

export async function createBooking(req, res) {
  const { roomId } = req.body;
  const { checkIn, checkOut } = req.bookingDates;
  if (useSqliteStorage()) {
    return res.status(201).json(createSqliteBooking({ userId: req.user.id, roomId, checkIn, checkOut }));
  }
  const booking = await mongoose.connection.transaction(async session => {
    // Writing the room first makes simultaneous requests for it check dates in sequence.
    const room = await Room.findByIdAndUpdate(roomId, { $inc: { bookingVersion: 1 } }, { session });
    if (!room) fail(404, 'Room not found.');
    if (!room.isAvailable) fail(409, 'This room is currently unavailable.');
    const conflict = await Booking.exists({
      roomId, status: { $in: ['pending', 'approved'] },
      checkIn: { $lt: checkOut }, checkOut: { $gt: checkIn }
    }).session(session);
    if (conflict) fail(409, 'This room already has a booking for those dates.');
    return new Booking({ userId: req.user.id, roomId, roomNumber: room.roomNumber, checkIn, checkOut }).save({ session });
  });
  res.status(201).json(booking);
}

function visibleBookings(user) {
  return user.role === 'admin' ? {} : { userId: user.id };
}

function includeDetails(query) {
  return query.populate('roomId', 'roomNumber roomType').populate('userId', 'name email');
}

export async function listBookings(req, res) {
  if (useSqliteStorage()) return res.json(listSqliteBookings(req.user));
  res.json(await includeDetails(Booking.find(visibleBookings(req.user)).sort({ createdAt: -1 })));
}

export async function getBooking(req, res) {
  if (useSqliteStorage()) {
    const booking = findSqliteBooking(req.params.id, req.user);
    if (!booking) fail(404, 'Booking not found.');
    return res.json(booking);
  }
  const booking = await includeDetails(Booking.findOne({ _id: req.params.id, ...visibleBookings(req.user) }));
  if (!booking) fail(404, 'Booking not found.');
  res.json(booking);
}

export async function updateStatus(req, res) {
  const { status } = req.body || {};
  if (!['approved', 'rejected'].includes(status)) fail(400, 'Choose approved or rejected.');
  if (useSqliteStorage()) return res.json(updateSqliteBookingStatus(req.params.id, status));
  const booking = await Booking.findOneAndUpdate(
    { _id: req.params.id, status: 'pending' }, { status }, { returnDocument: 'after' }
  );
  if (!booking) {
    if (!(await Booking.exists({ _id: req.params.id }))) fail(404, 'Booking not found.');
    fail(409, 'Only pending bookings can be approved or rejected.');
  }
  res.json(booking);
}

export async function cancelBooking(req, res) {
  if (useSqliteStorage()) return res.json(cancelSqliteBooking(req.params.id, req.user.id));
  const filter = { _id: req.params.id, userId: req.user.id };
  const booking = await Booking.findOneAndUpdate(
    { ...filter, status: { $in: ['pending', 'approved'] } }, { status: 'cancelled' }, { returnDocument: 'after' }
  );
  if (!booking) {
    if (!(await Booking.exists(filter))) fail(404, 'Booking not found.');
    fail(409, 'Only pending or approved bookings can be cancelled.');
  }
  res.json(booking);
}
