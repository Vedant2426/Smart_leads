import { Router } from 'express';
import authRoutes from './auth.routes';
import invitationRoutes from './invitation.routes';
import leadRoutes from './lead.routes';
import workspaceRoutes from './workspace.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/invitations', invitationRoutes);
router.use('/leads', leadRoutes);
router.use('/workspace', workspaceRoutes);

export default router;
