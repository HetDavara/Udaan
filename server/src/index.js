import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';

import connectDB from './config/db.js';
import authRoutes from './routes/auth.js';
import eventRoutes from './routes/events.js';
import registrationRoutes from './routes/registrations.js';
import attendanceRoutes from './routes/attendance.js';
import notificationRoutes from './routes/notifications.js';
import adminRoutes from './routes/admin.js';
import { seedDatabaseIfEmpty } from './seed.js';
import User from './models/User.js';
import { isSmtpConfigured } from './utils/email.js';

dotenv.config();

const app = express();

app.set('trust proxy', 1);

const allowedOrigins = (process.env.CORS_ORIGINS || process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes(normalized) || allowedOrigins.includes('*')) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(morgan('dev'));

app.get('/', (_req, res) => {
  res.json({ status: 'ok', service: 'UDAAN API', health: '/api/health' });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'UDAAN API', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/registrations', registrationRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/admin', adminRoutes);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ message: err.message || 'Internal Server Error' });
});

const PORT = process.env.PORT || 5000;

async function backfillEmailVerifiedField() {
  await Promise.all([
    User.updateMany(
      { emailVerified: { $exists: false }, isVerified: true },
      { $set: { emailVerified: true } }
    ),
    User.updateMany(
      { emailVerified: { $exists: false }, isVerified: { $ne: true } },
      { $set: { emailVerified: false } }
    ),
  ]);
}

connectDB()
  .then(async () => {
    await backfillEmailVerifiedField();
    await seedDatabaseIfEmpty();
    if (!isSmtpConfigured()) {
      console.warn(
        '[EMAIL] Email delivery is not configured in server/.env. Set EMAIL_USER and EMAIL_PASS (Gmail App Password) or SMTP_HOST/SMTP_USER/SMTP_PASS to send verification emails.'
      );
    }
    app.listen(PORT, () => {
      console.log(`UDAAN server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Database connection failed:', err);
    process.exit(1);
  });
