import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler';
import { fileController } from '../controllers/file.controller';
import { requireAuth } from '../middleware/auth';

export const fileRouter = Router();
fileRouter.get('/*', requireAuth, asyncHandler(fileController.serve));
