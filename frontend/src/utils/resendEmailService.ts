/**
 * Transactional Email Service Helper
 * Dispatches HTML emails via backend /api/send-email (Nodemailer SMTP).
 */

import { authHeaders } from "../services/apiClient";

export interface SendResendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  from?: string;
  reply_to?: string | string[];
  headers?: Record<string, string>;
  attachments?: Array<{
    filename: string;
    content?: string;
    path?: string;
    encoding?: string;
    contentType?: string;
  }>;
}

// Strict RFC 5322 standard email regex (user@domain.ext)
export const EMAIL_FORMAT_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
export const FORMATTED_EMAIL_REGEX = /^[^<>]+<[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+>$/;

export const isValidEmailAddress = (email?: string): boolean => {
  if (!email || typeof email !== "string") return false;
  const clean = email.replace(/^["']|["']$/g, "").trim();
  return EMAIL_FORMAT_REGEX.test(clean) || FORMATTED_EMAIL_REGEX.test(clean);
};

export const isCollegeDomainEmail = (email?: string): boolean => {
  if (!email || typeof email !== "string") return false;
  const lower = email.toLowerCase().trim();
  return (
    lower.endsWith("@vishnu.edu.in") ||
    lower.includes(".edu.in") ||
    lower.includes(".ac.in") ||
    lower.endsWith(".edu")
  );
};

export const sanitizeRecipients = (toInput: string | string[]): string[] => {
  if (!toInput) return [];
  const rawList = Array.isArray(toInput) ? toInput : [toInput];
  const cleaned: string[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== "string") continue;
    const parts = item.split(/[,;]+/);
    for (const part of parts) {
      const trimmed = part.replace(/^["']|["']$/g, "").trim();
      if (!trimmed) continue;
      if (isValidEmailAddress(trimmed)) {
        cleaned.push(trimmed);
      }
    }
  }

  return Array.from(new Set(cleaned));
};

const sanitizeEmailField = (val?: string | string[], fallback: string = ""): string => {
  if (!val) return fallback;
  if (Array.isArray(val)) return val.map(v => v.replace(/^["']|["']$/g, "").trim()).join(", ");
  const cleaned = val.replace(/^["']|["']$/g, "").trim();
  return cleaned || fallback;
};

export const sendResendEmail = async ({
  to,
  subject,
  html,
  text,
  from,
  reply_to,
  headers,
  attachments,
}: SendResendEmailParams): Promise<{ success: boolean; data?: any; error?: string }> => {
  const recipients = sanitizeRecipients(to);

  if (recipients.length === 0) {
    const errorMsg = "Invalid `to` field. The email address needs to follow the `email@example.com` or `Name <email@example.com>` format. Please verify the recipient's personal email.";
    console.error("Email API Error:", errorMsg, "Original to input was:", to);
    return { success: false, error: errorMsg };
  }

  const defaultFrom = (import.meta.env.VITE_RESEND_FROM_EMAIL as string) || "AI Verse <events@aiversevitb.in>";
  const defaultReplyTo = (import.meta.env.VITE_RESEND_REPLY_TO as string) || "aiverse@vishnu.edu.in";

  let senderEmail = sanitizeEmailField(from, defaultFrom);
  if (senderEmail.includes('dpdns.org')) {
    senderEmail = senderEmail.replace(/aiversevitb\.dpdns\.org/gi, 'aiversevitb.in').replace(/dpdns\.org/gi, 'aiversevitb.in');
  }
  const replyToEmail = sanitizeEmailField(reply_to, defaultReplyTo);

  const emailHeaders: Record<string, string> = {
    "Auto-Submitted": "auto-generated",
    "X-Auto-Response-Suppress": "All",
    "X-Entity-Ref-ID": `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    ...(headers || {})
  };

  const rawBase = (import.meta.env.VITE_API_BASE as string) || 'http://localhost:4000/api';
  const apiBase = rawBase.replace(/\/+$/, '');
  const url = apiBase.endsWith('/api') ? `${apiBase}/send-email` : `${apiBase}/api/send-email`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ 
        to: recipients, 
        subject: (subject || "").trim(), 
        html, 
        text, 
        from: senderEmail, 
        reply_to: replyToEmail,
        headers: emailHeaders,
        attachments,
      }),
    });

    const responseText = await response.text();

    if (!responseText || responseText.trim().startsWith("<!") || responseText.trim().startsWith("<html")) {
      console.error("Email API Error: /api/send-email returned HTML instead of JSON.");
      return { success: false, error: "Email service is not available." };
    }

    let result: any;
    try {
      result = JSON.parse(responseText);
    } catch {
      console.error("Email API Error: Could not parse response:", responseText.substring(0, 200));
      return { success: false, error: `Invalid API response: ${responseText.substring(0, 100)}` };
    }

    if (!response.ok || !result.success) {
      const errorMsg = result.error || result.message || `HTTP ${response.status}`;
      console.error("Email API Error:", errorMsg);
      return { success: false, error: errorMsg };
    }

    return { success: true, data: result };
  } catch (err: any) {
    console.error("Error calling send-email API:", err?.message || err);
    return { success: false, error: err?.message || "Network error sending email" };
  }
};
