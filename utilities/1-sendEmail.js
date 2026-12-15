const nodemailer = require('nodemailer');

// Render's free web services block outbound SMTP on ports 25, 465 and 587, so
// mail goes out over HTTPS to Brevo's transactional API when BREVO_API_KEY is
// set. SMTP stays as a fallback for hosts that still allow those ports.
// Every path is bounded by a timeout: a mail that cannot be sent must fail
// with an error the caller can report, never hang the request.

const BREVO_URL = process.env.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email';
const SEND_TIMEOUT_MS = 15000;

const fromAddress = () => process.env.EMAIL_FROM || process.env.EMAIL_USER || 'no-reply@example.com';
const fromName = () => process.env.EMAIL_FROM_NAME || 'E-commerce App';

const sendViaBrevo = async ({ to, subject, text }) => {
  const response = await fetch(BREVO_URL, {
    method: 'POST',
    headers: {
      'api-key': process.env.BREVO_API_KEY,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: fromName(), email: fromAddress() },
      to: [{ email: to }],
      subject,
      textContent: text,
    }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`brevo responded ${response.status}: ${body.slice(0, 300)}`);
  }
};

const sendViaSmtp = async ({ to, subject, text }) => {
  const transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: process.env.EMAIL_PORT,
    secure: String(process.env.EMAIL_SECURE || 'true') === 'true',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD,
    },
    connectionTimeout: SEND_TIMEOUT_MS,
    greetingTimeout: SEND_TIMEOUT_MS,
    socketTimeout: SEND_TIMEOUT_MS,
  });

  await transporter.sendMail({
    from: `${fromName()} <${fromAddress()}>`,
    to,
    subject,
    text,
  });
};

// options: { email, subject, message }
const sendEmail = async (options) => {
  const mail = { to: options.email, subject: options.subject, text: options.message };

  if (process.env.BREVO_API_KEY) {
    await sendViaBrevo(mail);
    return;
  }
  if (process.env.EMAIL_HOST) {
    await sendViaSmtp(mail);
    return;
  }
  throw new Error('no email transport configured: set BREVO_API_KEY or EMAIL_HOST');
};

module.exports = sendEmail;
