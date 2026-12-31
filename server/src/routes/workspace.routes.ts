import { Router } from 'express';
import { WorkspaceController } from '../controllers';
import { authenticate, authorize } from '../middleware/auth';
import { USER_ROLES } from '../constants';

const router = Router();

router.get(
  '/members',
  authenticate,
  authorize(USER_ROLES.ADMIN),
  WorkspaceController.listMembers
);

export default router;
