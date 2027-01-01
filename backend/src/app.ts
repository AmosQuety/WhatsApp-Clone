import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { isFirebaseReady } from './config/firebase';
import { cloudinaryConfigured } from './services/images';
import { globalErrorHandler } from './utils/errors';
import usersRouter from './routes/users';
import groupsRouter from './routes/groups';
import messagesRouter from './routes/messages';
import mediaRouter from './routes/media';
import statusRouter from './routes/status';
import callsRouter from './routes/calls';

export function createApp() {
  const app = express();

  // Behind Render / a load balancer the client IP is in X-Forwarded-For.
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);

  app.use(helmet());
  app.use(
    cors({
      origin: process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim()) : true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  if (process.env.NODE_ENV !== 'test') {
    app.use(
      rateLimit({
        windowMs: 15 * 60 * 1000,
        // A chat app makes many small requests (send, read, react...), so the
        // limit is per IP and generous; tune it with RATE_LIMIT_MAX.
        max: Number(process.env.RATE_LIMIT_MAX) || 1000,
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
  }

  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'OK',
      message: 'WhatsApp Backend running',
      firebase: isFirebaseReady() ? 'connected' : 'not configured',
      photos: process.env.MEDIA_STORE === 'local' ? 'local (dev only)' : cloudinaryConfigured() ? 'cloudinary' : 'not configured',
    });
  });

  // Everything below needs Firebase Admin.
  app.use((_req, res, next) => {
    if (!isFirebaseReady()) {
      return res.status(503).json({
        status: 'error',
        message: 'Firebase is not configured on the server. Add the service account (see backend/README.md).',
      });
    }
    next();
  });

  app.use(usersRouter);
  app.use(groupsRouter);
  app.use(messagesRouter);
  app.use(mediaRouter);
  app.use(statusRouter);
  app.use(callsRouter);

  app.use((_req, res) => res.status(404).json({ status: 'error', message: 'Not found' }));
  app.use(globalErrorHandler);

  return app;
}
