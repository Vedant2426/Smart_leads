import { Router } from 'express';
import { DashboardController } from '../controllers';
import { authenticate, validate } from '../middleware';
import { dashboardOverviewSchema } from '../validators';

const router = Router();

router.use(authenticate);
router.get('/overview', validate(dashboardOverviewSchema), DashboardController.overview);

export default router;
