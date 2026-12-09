import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true },
  roomNumber: { type: String, required: true },
  checkIn: { type: Date, required: true },
  checkOut: { type: Date, required: true },
  status: {
    type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending'
  }
}, { timestamps: { createdAt: true, updatedAt: false } });

schema.index({ roomId: 1, status: 1, checkIn: 1, checkOut: 1 });
export default mongoose.model('Booking', schema);
