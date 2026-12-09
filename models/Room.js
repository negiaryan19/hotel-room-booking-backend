import mongoose from 'mongoose';

const roomSchema = new mongoose.Schema({
  roomNumber: { type: String, required: true, unique: true, trim: true },
  roomType: { type: String, required: true, enum: ['Single', 'Double', 'Triple', 'Dormitory'] },
  capacity: { type: Number, required: true, min: 1 },
  price: { type: Number, required: true, min: 0 },
  isAvailable: { type: Boolean, default: true }
}, { timestamps: true });

export default mongoose.model('Room', roomSchema);

