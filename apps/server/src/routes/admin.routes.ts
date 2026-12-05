import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { adminGamesRouter } from './adminGames.routes.js';
import { adminPlatformRouter } from './adminPlatform.routes.js';
import { adminUsersRouter } from './adminUsers.routes.js';

export const adminRouter = Router();

// Todas las rutas de /api/admin requieren sesión activa y rol ADMIN
adminRouter.use(requireAuth, requireAdmin);

adminRouter.use('/users', adminUsersRouter);
adminRouter.use('/games', adminGamesRouter);
adminRouter.use('/platform', adminPlatformRouter);
