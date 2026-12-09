import express from 'express';
import { cancelBooking, createBooking, getBooking, listBookings, updateStatus } from '../controllers/bookingController.js';
import { adminOnly, protect } from '../middleware/auth.js';
import { validateObjectId } from '../middleware/common.js';

const router = express.Router();
router.use(protect);
router.post('/', createBooking);
router.get('/', listBookings);
router.get('/:id', validateObjectId, getBooking);
router.patch('/:id/status', adminOnly, validateObjectId, updateStatus);
router.delete('/:id', validateObjectId, cancelBooking);
export default router;

