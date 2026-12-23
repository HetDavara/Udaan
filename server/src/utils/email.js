import nodemailer from 'nodemailer';

let transporter = null;
let cachedConfigKey = null;

function getEmailCredentials() {
  const user = (process.env.SMTP_USER || process.env.EMAIL_USER || '').trim();
  const pass = (process.env.SMTP_PASS || process.env.EMAIL_PASS || '').trim();
  const host = (process.env.SMTP_HOST || '').trim();
  const service = (process.env.SMTP_SERVICE || '').trim();
  const brevoApiKey = (process.env.BREVO_API_KEY || '').trim();
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  return { user, pass, host, service, brevoApiKey, resendApiKey };
}

function getSmtpConfigKey() {
  const { user, pass, host, service } = getEmailCredentials();
  return [
    service,
    host,
    process.env.SMTP_PORT || '',
    process.env.SMTP_SECURE || '',
    user,
    pass ? '***' : '',
  ].join('|');
}

export function isSmtpConfigured() {
  const { user, pass, host, service, brevoApiKey, resendApiKey } = getEmailCredentials();
  if (brevoApiKey || resendApiKey) return true;
  if (!user || !pass) return false;
  return Boolean(host || service || process.env.EMAIL_USER);
}

function isUsingGmailService() {
  const { host, service } = getEmailCredentials();
  if (service.toLowerCase() === 'gmail') return true;
  if (host.toLowerCase().includes('gmail.com')) return true;
  return Boolean(!host && !service && process.env.EMAIL_USER);
}

function resolveFromAddress() {
  const { user } = getEmailCredentials();
  const configuredFrom = (process.env.EMAIL_FROM || '').trim();
  if (isUsingGmailService() && (!configuredFrom || configuredFrom === 'noreply@udaan.org')) {
    return `UDAAN Events <${user}>`;
  }
  if (configuredFrom) return configuredFrom;
  if (user) return `UDAAN Events <${user}>`;
  return 'UDAAN Events <noreply@udaan.org>';
}

function parseFromHeader(fromStr) {
  const match = fromStr.match(/^\s*(.+?)\s*<([^>]+)>\s*$/);
  if (match) {
    return { name: match[1].replace(/^"|"$/g, ''), email: match[2].trim() };
  }
  return { name: 'UDAAN Events', email: fromStr.trim() };
}

async function sendViaBrevo({ apiKey, from, to, subject, html, text }) {
  const sender = parseFromHeader(from);
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender,
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
    signal: AbortSignal.timeout(12000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Brevo API error (${res.status})`);
    err.status = 502;
    err.code = 'BREVO_API_ERROR';
    err.responseCode = res.status;
    throw err;
  }
  return { accepted: [to], messageId: data.messageId };
}

async function sendViaResend({ apiKey, from, to, subject, html, text }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(12000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Resend API error (${res.status})`);
    err.status = 502;
    err.code = 'RESEND_API_ERROR';
    err.responseCode = res.status;
    throw err;
  }
  return { accepted: [to], messageId: data.id };
}

function getTransporter() {
  const { user, pass, host, service } = getEmailCredentials();
  if (!user || !pass || (!host && !service && !process.env.EMAIL_USER)) {
    const err = new Error(
      'Email service is not configured. Set BREVO_API_KEY, RESEND_API_KEY, or SMTP/Gmail credentials.'
    );
    err.status = 503;
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  const configKey = getSmtpConfigKey();
  if (transporter && cachedConfigKey === configKey) {
    return transporter;
  }

  cachedConfigKey = configKey;

  const options = {
    auth: { user, pass },
    family: 4, // Force IPv4 so cloud hosts (e.g. Render) do not hang on IPv6 DNS
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  };

  if (service) {
    options.service = service;
  } else if (host) {
    const port = Number(process.env.SMTP_PORT || 587);
    const secure =
      process.env.SMTP_SECURE !== undefined
        ? process.env.SMTP_SECURE === 'true'
        : port === 465;
    options.host = host;
    options.port = port;
    options.secure = secure;
  } else {
    // Explicit Gmail STARTTLS on port 587 (more widely permitted than 465 on cloud PaaS)
    options.host = 'smtp.gmail.com';
    options.port = 587;
    options.secure = false;
    options.requireTLS = true;
  }

  if (process.env.SMTP_ALLOW_SELF_SIGNED === 'true') {
    options.tls = { rejectUnauthorized: false };
  }

  transporter = nodemailer.createTransport(options);
  return transporter;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendEmail({ to, subject, html, text }) {
  if (!isSmtpConfigured()) {
    const err = new Error(
      'Email service is not configured. Set BREVO_API_KEY, RESEND_API_KEY, or EMAIL_USER/EMAIL_PASS.'
    );
    err.status = 503;
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  const from = resolveFromAddress();
  const { brevoApiKey, resendApiKey } = getEmailCredentials();

  // Prefer HTTPS email APIs when configured (immune to Render outbound SMTP port blocking)
  if (brevoApiKey) {
    return sendViaBrevo({ apiKey: brevoApiKey, from, to, subject, html, text });
  }
  if (resendApiKey) {
    return sendViaResend({ apiKey: resendApiKey, from, to, subject, html, text });
  }

  const mail = getTransporter();
  const info = await mail.sendMail({ from, to, subject, html, text });

  const accepted = Array.isArray(info?.accepted) ? info.accepted : [];
  if (accepted.length === 0) {
    const err = new Error('Email provider did not accept the recipient email address.');
    err.status = 502;
    err.code = 'EMAIL_NOT_ACCEPTED';
    throw err;
  }

  return info;
}

export async function sendVerificationEmail({ to, name, verifyUrl, expiresHours = 24 }) {
  const safeName = escapeHtml(name || 'there');
  const safeUrl = escapeHtml(verifyUrl);
  const expiryLabel = expiresHours === 1 ? '1 hour' : `${expiresHours} hours`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px;">
      <h2 style="margin: 0 0 12px; font-size: 22px; color: #0f172a;">Verify your UDAAN email address</h2>
      <p style="margin: 0 0 16px; font-size: 15px; line-height: 1.6; color: #334155;">
        Hi ${safeName},
      </p>
      <p style="margin: 0 0 20px; font-size: 15px; line-height: 1.6; color: #334155;">
        Thank you for registering with <strong>UDAAN</strong>. Please confirm your email address by clicking the button below to activate your account.
      </p>
      <p style="margin: 0 0 24px;">
        <a href="${safeUrl}" style="display: inline-block; padding: 12px 24px; background: #f59e0b; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 10px;">
          Verify Email Address
        </a>
      </p>
      <p style="margin: 0 0 8px; font-size: 13px; color: #64748b;">
        Or copy and paste this link into your browser:
      </p>
      <p style="margin: 0 0 20px; font-size: 13px; word-break: break-all; color: #0f172a;">
        <a href="${safeUrl}" style="color: #d97706;">${safeUrl}</a>
      </p>
      <p style="margin: 0; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 16px;">
        This verification link expires in <strong>${expiryLabel}</strong> and can only be used once. If you did not create an account on UDAAN, you can safely ignore this email.
      </p>
    </div>
  `.trim();

  const text = [
    `Hi ${name || 'there'},`,
    '',
    'Thank you for registering with UDAAN. Please verify your email address using the link below to activate your account:',
    '',
    verifyUrl,
    '',
    `This verification link expires in ${expiryLabel} and can only be used once.`,
    'If you did not create an account on UDAAN, you can safely ignore this email.',
  ].join('\n');

  return sendEmail({
    to,
    subject: 'Verify your UDAAN email address',
    html,
    text,
  });
}
