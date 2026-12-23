import express from 'express';
import crypto from 'crypto';
import dns from 'dns/promises';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { sendEmail, sendVerificationEmail } from '../utils/email.js';

const router = express.Router();

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const TOKEN_HEX_REGEX = /^[a-f0-9]{64}$/i;

const signToken = (id) =>
  jwt.sign(
    { id },
    process.env.JWT_SECRET || 'udaan_super_secret_jwt_key_change_in_production',
    { expiresIn: process.env.JWT_EXPIRE || '7d' }
  );

function normalizeEmail(rawEmail) {
  return typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
}

function isValidEmailFormat(email) {
  if (!email || email.length > 254) return false;
  if (!EMAIL_REGEX.test(email)) return false;
  const [local, domain] = email.split('@');
  if (!local || !domain || local.length > 64) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  const parts = domain.split('.');
  const tld = parts[parts.length - 1];
  return tld.length >= 2;
}

async function hasDeliverableDomain(email) {
  if (process.env.CHECK_EMAIL_MX !== 'true') return true;
  const domain = email.split('@')[1];
  try {
    const mxRecords = await dns.resolveMx(domain);
    return Array.isArray(mxRecords) && mxRecords.length > 0;
  } catch (err) {
    if (err && (err.code === 'ENOTFOUND' || err.code === 'ENODATA')) {
      return false;
    }
    // Fail open only on transient DNS server errors if MX checking is enabled
    return true;
  }
}

function hashVerificationToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getVerificationExpiryHours() {
  const parsed = Number(process.env.EMAIL_VERIFY_EXPIRE_HOURS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 24;
}

function createVerificationTokenData() {
  const expiresHours = getVerificationExpiryHours();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashVerificationToken(rawToken);
  const expiresAt = new Date(Date.now() + expiresHours * 60 * 60 * 1000);
  return { rawToken, tokenHash, expiresAt, expiresHours };
}

function buildVerifyUrl(rawToken) {
  const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
  return `${clientUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
}

function serializeUser(user) {
  const emailVerified = Boolean(user.emailVerified);
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    organization: user.organization,
    emailVerified,
    isVerified: emailVerified,
  };
}

async function handleVerifyEmail(rawToken, res) {
  try {
    if (rawToken === undefined || rawToken === null || (typeof rawToken === 'string' && !rawToken.trim())) {
      return res.status(400).json({
        code: 'TOKEN_MISSING',
        message: 'Verification token is missing. Please use the link sent to your email.',
      });
    }

    if (typeof rawToken !== 'string') {
      return res.status(400).json({
        code: 'TOKEN_INVALID',
        message: 'Invalid verification link. Please check the link or request a new verification email.',
      });
    }

    const token = rawToken.trim();
    if (!TOKEN_HEX_REGEX.test(token)) {
      return res.status(400).json({
        code: 'TOKEN_INVALID',
        message: 'Invalid verification link. Please check the link or request a new verification email.',
      });
    }

    const tokenHash = hashVerificationToken(token);
    const user = await User.findOne({ emailVerificationTokenHash: tokenHash }).select(
      '+emailVerificationTokenHash +emailVerificationExpires +emailVerificationUsedAt'
    );

    if (!user) {
      return res.status(400).json({
        code: 'TOKEN_INVALID',
        message:
          'Invalid verification link. It may be incorrect or replaced by a newer verification email.',
      });
    }

    if (user.emailVerificationUsedAt || user.emailVerified) {
      return res.status(400).json({
        code: 'TOKEN_ALREADY_USED',
        message: 'This verification link has already been used. You can log in to your account.',
      });
    }

    if (!user.emailVerificationExpires || user.emailVerificationExpires.getTime() <= Date.now()) {
      return res.status(400).json({
        code: 'TOKEN_EXPIRED',
        message: 'This verification link has expired. Please request a new verification email.',
      });
    }

    // Atomic conditional update prevents race-condition reuse of the same token
    const verifiedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        emailVerificationTokenHash: tokenHash,
        emailVerificationUsedAt: null,
        emailVerificationExpires: { $gt: new Date() },
      },
      {
        $set: {
          emailVerified: true,
          isVerified: true,
          emailVerificationUsedAt: new Date(),
          emailVerificationExpires: null,
        },
        $unset: {
          verificationToken: '',
          verificationExpires: '',
        },
      },
      { new: true }
    );

    if (!verifiedUser) {
      return res.status(400).json({
        code: 'TOKEN_ALREADY_USED',
        message: 'This verification link has already been used. You can log in to your account.',
      });
    }

    return res.json({
      message: 'Email verified successfully! You can now log in.',
      emailVerified: true,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Email verification failed' });
  }
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  let createdUserId = null;
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = normalizeEmail(req.body.email);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
    const organization =
      typeof req.body.organization === 'string' ? req.body.organization.trim() : '';

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required.' });
    }

    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters long.' });
    }

    const domainOk = await hasDeliverableDomain(email);
    if (!domainOk) {
      return res.status(400).json({
        message: 'Please enter an email address with a valid mail domain.',
      });
    }

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    const { rawToken, tokenHash, expiresAt, expiresHours } = createVerificationTokenData();

    const user = await User.create({
      name,
      email,
      password,
      role: 'participant',
      phone,
      organization,
      emailVerified: false,
      isVerified: false,
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpires: expiresAt,
      emailVerificationUsedAt: null,
    });
    createdUserId = user._id;

    const verifyUrl = buildVerifyUrl(rawToken);
    try {
      await sendVerificationEmail({
        to: user.email,
        name: user.name,
        verifyUrl,
        expiresHours,
      });
    } catch (emailErr) {
      // Roll back unverified account if sending the verification email fails
      await User.findByIdAndDelete(createdUserId);
      createdUserId = null;
      console.error('Verification email delivery failed:', {
        code: emailErr?.code,
        responseCode: emailErr?.responseCode,
        command: emailErr?.command,
        message: emailErr?.message,
      });
      const status = emailErr?.status || 502;
      const isTimeout =
        emailErr?.code === 'ETIMEDOUT' ||
        emailErr?.code === 'ESOCKET' ||
        emailErr?.code === 'ECONNREFUSED';
      const clientMessage =
        emailErr?.code === 'EMAIL_NOT_CONFIGURED'
          ? 'Email delivery is not configured on the server. Please configure BREVO_API_KEY, RESEND_API_KEY, or EMAIL_USER/EMAIL_PASS.'
          : isTimeout
            ? 'Email server connection timed out. If hosting on Render free tier, use BREVO_API_KEY or RESEND_API_KEY (HTTPS) instead of SMTP.'
            : 'Could not send verification email. Please check your email address and try again later.';
      return res.status(isTimeout ? 503 : status).json({
        message: clientMessage,
        emailSent: false,
      });
    }

    return res.status(201).json({
      message:
        'Verification email sent. Please check your inbox and verify your email address.',
      email: user.email,
      emailSent: true,
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }
    return res.status(500).json({ message: err.message || 'Registration failed' });
  }
});

// POST /api/auth/verify-email
router.post('/verify-email', async (req, res) => {
  return handleVerifyEmail(req.body?.token, res);
});

// GET /api/auth/verify-email?token=...
router.get('/verify-email', async (req, res) => {
  return handleVerifyEmail(req.query?.token, res);
});

// POST /api/auth/resend-verification
router.post('/resend-verification', async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!email) {
      return res.status(400).json({ message: 'Email is required.' });
    }
    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    const user = await User.findOne({ email }).select(
      '+emailVerificationTokenHash +emailVerificationExpires +emailVerificationUsedAt'
    );
    if (!user) {
      return res.status(404).json({ message: 'No account found with this email.' });
    }
    if (user.emailVerified) {
      return res.status(400).json({ message: 'Account is already verified.' });
    }

    const previousState = {
      emailVerificationTokenHash: user.emailVerificationTokenHash,
      emailVerificationExpires: user.emailVerificationExpires,
      emailVerificationUsedAt: user.emailVerificationUsedAt,
    };

    const { rawToken, tokenHash, expiresAt, expiresHours } = createVerificationTokenData();
    user.emailVerificationTokenHash = tokenHash;
    user.emailVerificationExpires = expiresAt;
    user.emailVerificationUsedAt = null;
    user.verificationToken = undefined;
    user.verificationExpires = undefined;
    await user.save();

    const verifyUrl = buildVerifyUrl(rawToken);
    try {
      await sendVerificationEmail({
        to: user.email,
        name: user.name,
        verifyUrl,
        expiresHours,
      });
    } catch (emailErr) {
      // Restore previous token state if email delivery fails
      user.emailVerificationTokenHash = previousState.emailVerificationTokenHash;
      user.emailVerificationExpires = previousState.emailVerificationExpires;
      user.emailVerificationUsedAt = previousState.emailVerificationUsedAt;
      await user.save();
      console.error('Resend verification email delivery failed:', {
        code: emailErr?.code,
        responseCode: emailErr?.responseCode,
        command: emailErr?.command,
        message: emailErr?.message,
      });
      const status = emailErr?.status || 502;
      const isTimeout =
        emailErr?.code === 'ETIMEDOUT' ||
        emailErr?.code === 'ESOCKET' ||
        emailErr?.code === 'ECONNREFUSED';
      const clientMessage =
        emailErr?.code === 'EMAIL_NOT_CONFIGURED'
          ? 'Email delivery is not configured on the server. Please configure BREVO_API_KEY, RESEND_API_KEY, or EMAIL_USER/EMAIL_PASS.'
          : isTimeout
            ? 'Email server connection timed out. If hosting on Render free tier, use BREVO_API_KEY or RESEND_API_KEY (HTTPS) instead of SMTP.'
            : 'Could not send verification email. Please try again later.';
      return res.status(isTimeout ? 503 : status).json({
        message: clientMessage,
        emailSent: false,
      });
    }

    return res.json({
      message:
        'Verification email sent. Please check your inbox and verify your email address.',
      emailSent: true,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Could not resend verification email' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email }).select('+password');
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    if (!user.emailVerified) {
      return res.status(403).json({
        message: 'Please verify your email address before logging in.',
        needsVerification: true,
        email: user.email,
      });
    }

    const token = signToken(user._id);
    return res.json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Login failed' });
  }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!email) return res.status(400).json({ message: 'Email is required' });
    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.json({
        message: 'If an account with that email exists, a reset link has been sent.',
      });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetTokenHash = hashVerificationToken(resetToken);
    user.resetPasswordToken = resetTokenHash;
    user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();

    const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
    const resetUrl = `${clientUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;

    try {
      await sendEmail({
        to: user.email,
        subject: 'Reset your UDAAN password',
        html: `<p>Reset your password by clicking <a href="${resetUrl}">here</a> (valid for 1 hour).</p>`,
        text: `Reset your password: ${resetUrl}`,
      });
    } catch (emailErr) {
      user.resetPasswordToken = undefined;
      user.resetPasswordExpires = undefined;
      await user.save();
      console.error('Password reset email delivery failed:', {
        code: emailErr?.code,
        responseCode: emailErr?.responseCode,
        command: emailErr?.command,
        message: emailErr?.message,
      });
      const status = emailErr?.status || 502;
      const clientMessage =
        emailErr?.code === 'EMAIL_NOT_CONFIGURED'
          ? 'Email delivery is not configured on the server. Please configure EMAIL_USER and EMAIL_PASS in server/.env.'
          : 'Could not send password reset email. Please try again later.';
      return res.status(status).json({ message: clientMessage });
    }

    return res.json({
      message: 'If an account with that email exists, a reset link has been sent.',
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Forgot password request failed' });
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  try {
    const rawToken = req.body?.token;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (typeof rawToken !== 'string' || !TOKEN_HEX_REGEX.test(rawToken.trim())) {
      return res.status(400).json({
        message: 'Invalid or missing password reset token. Please request a new reset link.',
      });
    }

    if (!password || password.length < 6) {
      return res.status(400).json({
        message: 'Password must be at least 6 characters long.',
      });
    }

    const tokenHash = hashVerificationToken(rawToken.trim());
    const user = await User.findOne({ resetPasswordToken: tokenHash }).select(
      '+resetPasswordToken +resetPasswordExpires'
    );

    if (!user) {
      return res.status(400).json({
        message: 'Invalid or already used password reset link. Please request a new one.',
      });
    }

    if (!user.resetPasswordExpires || user.resetPasswordExpires.getTime() <= Date.now()) {
      return res.status(400).json({
        message: 'This password reset link has expired. Please request a new password reset.',
      });
    }

    // Atomically consume the reset token so it cannot be reused
    const consumed = await User.findOneAndUpdate(
      {
        _id: user._id,
        resetPasswordToken: tokenHash,
        resetPasswordExpires: { $gt: new Date() },
      },
      {
        $unset: { resetPasswordToken: '', resetPasswordExpires: '' },
      }
    );

    if (!consumed) {
      return res.status(400).json({
        message: 'Invalid or already used password reset link. Please request a new one.',
      });
    }

    user.password = password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    return res.json({ message: 'Password reset successful! You can now log in.' });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Password reset failed' });
  }
});

// GET /api/auth/me
router.get('/me', protect, async (req, res) => {
  res.json({
    user: serializeUser(req.user),
  });
});

// PUT /api/auth/profile
router.put('/profile', protect, async (req, res) => {
  try {
    const { name, phone, organization } = req.body;
    const user = await User.findById(req.user._id);
    if (name) user.name = name;
    if (phone !== undefined) user.phone = phone;
    if (organization !== undefined) user.organization = organization;
    await user.save();

    res.json({
      message: 'Profile updated',
      user: serializeUser(user),
    });
  } catch (err) {
    res.status(500).json({ message: err.message || 'Failed to update profile' });
  }
});

export default router;
