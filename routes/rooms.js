import { Router } from 'express';
import * as rooms from '../controllers/rooms.js';
import { authenticate, adminOnly } from '../middleware/auth.js';
import { validId } from '../middleware/http.js';
import { roomFields } from '../middleware/validate.js';

const router = Router();
function optionalAuth(req, res, next) {
  return req.get('Authorization') ? authenticate(req, res, next) : next();
}
router.get('/', optionalAuth, rooms.listRooms);
router.get('/:id', optionalAuth, validId, rooms.getRoom);
router.post('/', authenticate, adminOnly, roomFields, rooms.createRoom);
router.put('/:id', authenticate, adminOnly, validId, roomFields, rooms.updateRoom);
router.delete('/:id', authenticate, adminOnly, validId, rooms.deleteRoom);
export default router;
