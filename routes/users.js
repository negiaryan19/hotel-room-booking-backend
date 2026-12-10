import { Router } from 'express';
import * as users from '../controllers/users.js';
import { authenticate, adminOnly } from '../middleware/auth.js';
import { validId } from '../middleware/http.js';
import { userCreateFields, userUpdateFields } from '../middleware/validate.js';

const router = Router();
router.use(authenticate);
router.get('/me', users.getMe);
router.put('/me', userUpdateFields, users.updateMe);
router.delete('/me', users.deleteMe);
router.get('/', adminOnly, users.listUsers);
router.get('/:id', adminOnly, validId, users.getUser);
router.post('/', adminOnly, userCreateFields, users.createUser);
router.put('/:id', adminOnly, validId, userUpdateFields, users.updateUser);
router.delete('/:id', adminOnly, validId, users.deleteUser);
export default router;
