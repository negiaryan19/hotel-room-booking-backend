import { Router } from 'express';
import { register, login } from '../controllers/auth.js';
import { credentials, registration } from '../middleware/validate.js';

const router = Router();
router.post('/register', credentials, registration, register);
router.post('/login', credentials, login);
export default router;
