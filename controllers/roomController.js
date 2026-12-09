import Booking from '../models/Booking.js';
import Room from '../models/Room.js';

function readRoom(body) {
  const { roomNumber, roomType, capacity, price, isAvailable } = body;
  return { roomNumber, roomType, capacity, price, ...(typeof isAvailable === 'boolean' && { isAvailable }) };
}

export async function listRooms(_req, res, next) { try { res.json(await Room.find().sort({ roomNumber: 1 })); } catch (e) { next(e); } }
export async function getRoom(req, res, next) { try { const room = await Room.findById(req.params.id); if (!room) return res.status(404).json({ message: 'Room not found' }); res.json(room); } catch (e) { next(e); } }
export async function createRoom(req, res, next) { try { res.status(201).json(await Room.create(readRoom(req.body))); } catch (e) { next(e); } }
export async function updateRoom(req, res, next) { try { const room = await Room.findByIdAndUpdate(req.params.id, readRoom(req.body), { new: true, runValidators: true }); if (!room) return res.status(404).json({ message: 'Room not found' }); res.json(room); } catch (e) { next(e); } }
export async function deleteRoom(req, res, next) {
  try {
    const room = await Room.findById(req.params.id);
    if (!room) return res.status(404).json({ message: 'Room not found' });
    if (await Booking.exists({ roomId: room._id, status: { $in: ['pending', 'approved'] } })) return res.status(409).json({ message: 'Room has active bookings and cannot be deleted' });
    await room.deleteOne();
    res.json({ message: 'Room deleted' });
  } catch (e) { next(e); }
}

