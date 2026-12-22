import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { adminDashboardRouter } from './adminDashboard.routes.js';
import { adminGamesRouter } from './adminGames.routes.js';
import { adminGiftsRouter } from './adminGifts.routes.js';
import { adminLandingRouter } from './adminLanding.routes.js';
import { adminPlatformRouter } from './adminPlatform.routes.js';
import { adminUsersRouter } from './adminUsers.routes.js';
import { adminAnnouncementsRouter } from './announcements.routes.js';
import { adminFeedbackRouter } from './feedback.routes.js';
import {
  adminPaymentMethodsRouter,
  adminPlansRouter,
  adminUserSubscriptionsRouter,
} from './subscriptions.routes.js';

export const adminRouter = Router();

// Todas las rutas de /api/admin requieren sesión activa y rol ADMIN
adminRouter.use(requireAuth, requireAdmin);

adminRouter.use('/dashboard-stats', adminDashboardRouter);
adminRouter.use('/users', adminUsersRouter);
adminRouter.use('/games', adminGamesRouter);
adminRouter.use('/gifts', adminGiftsRouter);
adminRouter.use('/landing', adminLandingRouter);
adminRouter.use('/platform', adminPlatformRouter);
adminRouter.use('/plans', adminPlansRouter);
adminRouter.use('/payment-methods', adminPaymentMethodsRouter);
adminRouter.use('/subscriptions', adminUserSubscriptionsRouter);
adminRouter.use('/feedback', adminFeedbackRouter);
adminRouter.use('/announcements', adminAnnouncementsRouter);
