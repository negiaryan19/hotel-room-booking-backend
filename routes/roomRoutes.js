import express from 'express';
import { createRoom, deleteRoom, getRoom, listRooms, updateRoom } from '../controllers/roomController.js';
import { adminOnly, protect } from '../middleware/auth.js';
import { validateObjectId } from '../middleware/common.js';

const router = express.Router();
router.get('/', listRooms);
router.get('/:id', validateObjectId, getRoom);
router.post('/', protect, adminOnly, createRoom);
router.put('/:id', protect, adminOnly, validateObjectId, updateRoom);
router.delete('/:id', protect, adminOnly, validateObjectId, deleteRoom);
export default router;

