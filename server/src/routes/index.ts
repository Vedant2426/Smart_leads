import { Router } from 'express';
import authRoutes from './auth.routes';
import demoRoutes from './demo.routes';
import invitationRoutes from './invitation.routes';
import leadRoutes from './lead.routes';
import workspaceRoutes from './workspace.routes';
import dashboardRoutes from './dashboard.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/demo', demoRoutes);
router.use('/invitations', invitationRoutes);
router.use('/leads', leadRoutes);
router.use('/workspace', workspaceRoutes);
router.use('/dashboard', dashboardRoutes);

export default router;
