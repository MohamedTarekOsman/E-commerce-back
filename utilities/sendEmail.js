const nodemailer = require('nodemailer');

// Render's free web services block outbound SMTP on ports 25, 465 and 587, so
// from Render the mail leaves through an HTTPS endpoint we control that does
// the actual Gmail SMTP send. nodemailer stays as the direct path for hosts
// that allow SMTP (local development, a paid instance).
// Every path is bounded by a timeout: a mail that cannot be sent must fail
// with an error the caller can report, never hang the request.

const SEND_TIMEOUT_MS = 15000;

const fromAddress = () => process.env.EMAIL_FROM || process.env.EMAIL_USER || 'no-reply@example.com';
const fromName = () => process.env.EMAIL_FROM_NAME || 'E-commerce App';

const sendViaEndpoint = async ({ to, subject, text }) => {
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (process.env.MAIL_ENDPOINT_TOKEN) {
    headers.authorization = `Bearer ${process.env.MAIL_ENDPOINT_TOKEN}`;
  }

  const response = await fetch(process.env.MAIL_ENDPOINT_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({ to, subject, text, from: fromAddress(), fromName: fromName() }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`mail endpoint responded ${response.status}: ${body.slice(0, 300)}`);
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

  if (process.env.MAIL_ENDPOINT_URL) {
    await sendViaEndpoint(mail);
    return;
  }
  if (process.env.EMAIL_HOST) {
    await sendViaSmtp(mail);
    return;
  }
  throw new Error('no email transport configured: set MAIL_ENDPOINT_URL or EMAIL_HOST');
};

module.exports = sendEmail;
