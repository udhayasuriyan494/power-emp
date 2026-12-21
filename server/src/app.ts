import fs from 'fs';
import path from 'path';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { config } from './config';
import { authRouter } from './routes/auth';
import { employeesRouter } from './routes/employees';
import { attendanceRouter } from './routes/attendance';
import { advancesRouter } from './routes/advances';
import { payrollRouter } from './routes/payroll';
import { dashboardRouter } from './routes/dashboard';
import { organizationsRouter } from './routes/organizations';
import { adminsRouter } from './routes/admins';
import { sitesRouter } from './routes/sites';
import { expensesRouter } from './routes/expenses';
import { machineryRouter } from './routes/machinery';
import { errorHandler, notFoundHandler } from './middleware/common';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Behind Netlify / a reverse proxy: trust X-Forwarded-* so rate limiting sees the real client IP
  if (config.isProduction || config.isNetlify) app.set('trust proxy', 1);
  app.use(
    helmet({
      hsts: config.cookieSecure,
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'upgrade-insecure-requests': config.cookieSecure ? [] : null,
          'img-src': ["'self'", 'data:', 'blob:'],
        },
      },
    }),
  );
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.get('/health', (_req, res) => res.json({ ok: true }));
  api.use('/auth', authRouter);
  api.use('/employees', employeesRouter);
  api.use('/attendance', attendanceRouter);
  api.use('/advances', advancesRouter);
  api.use('/payroll', payrollRouter);
  api.use('/dashboard', dashboardRouter);
  api.use('/organizations', organizationsRouter);
  api.use('/admins', adminsRouter);
  api.use('/sites', sitesRouter);
  api.use('/expenses', expensesRouter);
  api.use('/machinery', machineryRouter);
  api.use(notFoundHandler);
  app.use('/api', api);

  // Serve the built client (single-process production deployment)
  if (fs.existsSync(path.join(config.clientDist, 'index.html'))) {
    app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(config.clientDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
