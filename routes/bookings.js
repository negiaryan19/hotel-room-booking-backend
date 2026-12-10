import { Router } from 'express';
import * as bookings from '../controllers/bookings.js';
import { authenticate, adminOnly, studentOnly } from '../middleware/auth.js';
import { validId } from '../middleware/http.js';
import { bookingFields, bookingUpdateFields } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);
router.post('/', studentOnly, bookingFields, bookings.createBooking);
router.get('/', bookings.listBookings);
router.get('/:id', validId, bookings.getBooking);
router.put('/:id', studentOnly, validId, bookingUpdateFields, bookings.updateBooking);
router.patch('/:id/status', adminOnly, validId, bookings.updateStatus);
router.delete('/:id', validId, bookings.removeOrCancelBooking);
export default router;
