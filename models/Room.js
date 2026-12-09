import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  roomNumber: { type: String, required: true, trim: true, unique: true },
  roomType: { type: String, required: true, trim: true },
  capacity: { type: Number, required: true, min: 1, validate: Number.isInteger },
  price: { type: Number, required: true, min: 0 },
  isAvailable: { type: Boolean, default: true },
  bookingVersion: { type: Number, default: 0, select: false }
});

export default mongoose.model('Room', schema);
