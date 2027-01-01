import { Router } from 'express';
import { InvitationController } from '../controllers';
import { authenticate, authorize, rejectDemoSession } from '../middleware/auth';
import {
  invitationAcceptRateLimiter,
  invitationValidateRateLimiter,
} from '../middleware/rateLimit';
import { validate } from '../middleware';
import { USER_ROLES } from '../constants';
import {
  acceptInvitationSchema,
  createInvitationSchema,
  invitationIdSchema,
  validateInvitationSchema,
} from '../validators';

const router = Router();

router.post(
  '/validate',
  invitationValidateRateLimiter,
  validate(validateInvitationSchema),
  InvitationController.validate
);
router.post(
  '/accept',
  rejectDemoSession,
  invitationAcceptRateLimiter,
  validate(acceptInvitationSchema),
  InvitationController.accept
);

router.post(
  '/',
  authenticate,
  authorize(USER_ROLES.ADMIN),
  validate(createInvitationSchema),
  InvitationController.create
);
router.get(
  '/',
  authenticate,
  authorize(USER_ROLES.ADMIN),
  InvitationController.list
);
router.delete(
  '/:id',
  authenticate,
  authorize(USER_ROLES.ADMIN),
  validate(invitationIdSchema),
  InvitationController.revoke
);

export default router;
