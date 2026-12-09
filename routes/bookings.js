import { Router } from 'express';
import * as bookings from '../controllers/bookings.js';
import { authenticate, adminOnly, studentOnly } from '../middleware/auth.js';
import { validId } from '../middleware/http.js';
import { bookingFields } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);
router.post('/', studentOnly, bookingFields, bookings.createBooking);
router.get('/', bookings.listBookings);
router.get('/:id', validId, bookings.getBooking);
router.patch('/:id/status', adminOnly, validId, bookings.updateStatus);
router.delete('/:id', studentOnly, validId, bookings.cancelBooking);
export default router;
