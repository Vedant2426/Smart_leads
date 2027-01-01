import { Router } from 'express';
import { AuthController } from '../controllers';
import { authenticate, rejectDemoSession } from '../middleware/auth';
import { loginRateLimiter, registerRateLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware';
import { registerWorkspaceSchema, loginSchema } from '../validators';

const router = Router();

router.post('/register-workspace', rejectDemoSession, registerRateLimiter, validate(registerWorkspaceSchema), AuthController.registerWorkspace);
router.post('/register', registerRateLimiter, AuthController.registerLegacyDisabled);
router.post('/login', loginRateLimiter, validate(loginSchema), AuthController.login);
router.get('/profile', authenticate, AuthController.getProfile);

export default router;
