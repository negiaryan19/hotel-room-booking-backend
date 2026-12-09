import Booking from '../models/Booking.js';
import Room from '../models/Room.js';

export async function createBooking(req, res, next) {
  try {
    const { roomId, checkIn, checkOut } = req.body;
    if (!roomId || !checkIn || !checkOut) return res.status(400).json({ message: 'Room, check-in and check-out are required' });
    const start = new Date(checkIn); const end = new Date(checkOut);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return res.status(400).json({ message: 'Dates are invalid' });
    if (start >= end) return res.status(400).json({ message: 'Check-in must be before check-out' });
    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ message: 'Room not found' });
    if (!room.isAvailable) return res.status(409).json({ message: 'Room is currently unavailable' });
    const overlap = await Booking.exists({ roomId, status: { $in: ['pending', 'approved'] }, checkIn: { $lt: end }, checkOut: { $gt: start } });
    if (overlap) return res.status(409).json({ message: 'Room is already booked for the selected dates' });
    const booking = await Booking.create({ userId: req.user._id, roomId, checkIn: start, checkOut: end });
    res.status(201).json(await booking.populate('roomId'));
  } catch (e) { next(e); }
}

export async function listBookings(req, res, next) {
  try {
    const filter = req.user.role === 'admin' ? {} : { userId: req.user._id };
    res.json(await Booking.find(filter).populate('userId', 'name email').populate('roomId').sort({ createdAt: -1 }));
  } catch (e) { next(e); }
}

export async function getBooking(req, res, next) {
  try {
    const booking = await Booking.findById(req.params.id).populate('userId', 'name email').populate('roomId');
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (req.user.role !== 'admin' && booking.userId._id.toString() !== req.user._id.toString()) return res.status(403).json({ message: 'You can only view your own bookings' });
    res.json(booking);
  } catch (e) { next(e); }
}

export async function updateStatus(req, res, next) {
  try {
    if (!['approved', 'rejected'].includes(req.body.status)) return res.status(400).json({ message: 'Status must be approved or rejected' });
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (booking.status !== 'pending') return res.status(409).json({ message: 'Only pending bookings can be approved or rejected' });
    booking.status = req.body.status; await booking.save();
    res.json(booking);
  } catch (e) { next(e); }
}

export async function cancelBooking(req, res, next) {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (booking.userId.toString() !== req.user._id.toString()) return res.status(403).json({ message: 'You can only cancel your own bookings' });
    if (!['pending', 'approved'].includes(booking.status)) return res.status(409).json({ message: 'This booking cannot be cancelled' });
    booking.status = 'cancelled'; await booking.save();
    res.json({ message: 'Booking cancelled', booking });
  } catch (e) { next(e); }
}

