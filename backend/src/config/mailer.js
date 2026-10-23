const nodemailer = require('nodemailer');

const createSmtpTransporter = () => {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT) || 587;
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (user && pass) {
    return nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });
  }
  return null;
};

const smtpTransporter = createSmtpTransporter();

/**
 * Send email helper function using Resend API (with SMTP fallback)
 * @param {Object} options
 * @param {string|string[]} options.to
 * @param {string} options.subject
 * @param {string} options.html
 * @param {string} [options.text]
 * @param {string} [options.from]
 * @param {string} [options.replyTo]
 * @param {string} [options.reply_to]
 * @param {Array} [options.attachments]
 * @param {Object} [options.headers]
 */
const sendMail = async ({ to, subject, html, text, from, replyTo, reply_to, attachments, headers }) => {
  const RESEND_API_KEY = process.env.RESEND_API_KEY;
  const rawFrom = process.env.RESEND_FROM_EMAIL || process.env.EMAIL_FROM || 'AI Verse <events@aiversevitb.in>';
  const defaultReplyTo = process.env.RESEND_REPLY_TO || process.env.EMAIL_REPLY_TO || 'aiverse@vishnu.edu.in';

  const cleanRecipients = (toInput) => {
    if (!toInput) return [];
    const rawList = Array.isArray(toInput) ? toInput : [toInput];
    const cleaned = [];
    const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    const FORMATTED_EMAIL_REGEX = /^[^<>]+<[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+>$/;

    for (const item of rawList) {
      if (!item || typeof item !== 'string') continue;
      const parts = item.split(/[,;]+/);
      for (const part of parts) {
        const clean = part.replace(/^["']|["']$/g, '').trim();
        if (!clean) continue;
        if (EMAIL_REGEX.test(clean) || FORMATTED_EMAIL_REGEX.test(clean)) {
          cleaned.push(clean);
        }
      }
    }
    return Array.from(new Set(cleaned));
  };

  const recipients = cleanRecipients(to);
  if (recipients.length === 0) {
    throw new Error('Invalid `to` field. The email address needs to follow the `email@example.com` or `Name <email@example.com>` format.');
  }

  let sender = (from || rawFrom || 'AI Verse <events@aiversevitb.in>').trim();
  if (sender.includes('dpdns.org')) {
    sender = sender.replace(/aiversevitb\.dpdns\.org/gi, 'aiversevitb.in').replace(/dpdns\.org/gi, 'aiversevitb.in');
  }
  const reply = replyTo || reply_to || defaultReplyTo;

  // 1. Primary: Send via Resend API
  if (RESEND_API_KEY) {
    const payload = {
      from: sender,
      to: recipients,
      reply_to: reply,
      subject: String(subject).trim(),
      html: html || `<p>${text}</p>`,
    };

    if (text) payload.text = text;
    if (headers && typeof headers === 'object') payload.headers = headers;
    if (attachments && Array.isArray(attachments)) {
      payload.attachments = attachments.map((att) => {
        let content = att.content;
        if (typeof content === 'string' && content.includes(',')) {
          content = content.split(',')[1];
        }
        const item = { filename: att.filename || 'attachment.png' };
        if (content) item.content = content;
        if (att.path) item.path = att.path;
        return item;
      });
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.message || data?.error || 'Resend API Error');
    }

    return {
      success: true,
      service: 'resend',
      id: data.id,
      messageId: data.id,
      data,
    };
  }

  // 2. Fallback: Send via Nodemailer SMTP if configured
  if (smtpTransporter) {
    const mailOptions = {
      from: sender,
      to: recipients.join(', '),
      replyTo: reply,
      subject: String(subject).trim(),
      html: html || `<p>${text}</p>`,
    };
    if (text) mailOptions.text = text;
    if (attachments && Array.isArray(attachments)) {
      mailOptions.attachments = attachments.map((att) => {
        let content = att.content;
        if (typeof content === 'string' && content.includes(',')) {
          content = content.split(',')[1];
        }
        if (content && typeof content === 'string' && !att.path) {
          return {
            filename: att.filename || 'attachment.png',
            content: Buffer.from(content, 'base64'),
            contentType: att.contentType || 'image/png',
          };
        }
        return att;
      });
    }
    if (headers && typeof headers === 'object') mailOptions.headers = headers;

    const info = await smtpTransporter.sendMail(mailOptions);
    return {
      success: true,
      service: 'smtp',
      messageId: info.messageId,
      accepted: info.accepted,
      response: info.response,
    };
  }

  console.warn('[Mailer] Neither RESEND_API_KEY nor SMTP credentials configured. Simulating email log.');
  return {
    success: true,
    simulated: true,
    to: recipients,
    subject,
  };
};

module.exports = {
  sendMail,
  smtpTransporter,
};
