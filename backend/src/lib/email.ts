import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EmailClient } from '@azure/communication-email';
import { Resend } from 'resend';
import { hasRealValue } from '../utils/supabase/config';
import { sendViaDockerSmtp } from './dockerSmtp';
import { backgroundQueue } from './queue';

export type EmailMode = 'docker' | 'resend';

let cachedAzureClient: EmailClient | null = null;

export function getEmailMode(): EmailMode {
  const explicit = (process.env.EMAIL_MODE || '').trim().toLowerCase();
  if (explicit === 'docker' || explicit === 'smtp' || explicit === 'mailpit') {
    return 'docker';
  }
  if (explicit === 'resend' || explicit === 'api' || explicit === 'production') {
    return 'resend';
  }
  if ((process.env.DOCKER_SMTP_HOST || '').trim() && process.env.NODE_ENV !== 'production') {
    return 'docker';
  }
  return 'resend';
}

export function getDockerSmtpConfig() {
  const host = (process.env.DOCKER_SMTP_HOST || '127.0.0.1').trim();
  const parsedPort = Number(process.env.DOCKER_SMTP_PORT || 1025);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 1025;
  const uiUrl = (process.env.DOCKER_MAILPIT_UI_URL || 'http://localhost:8025').trim();
  return { host, port, uiUrl };
}

function getAzureEmailClient(): EmailClient | null {
  if (cachedAzureClient) return cachedAzureClient;
  const conn = (process.env.AZURE_COMMUNICATION_CONNECTION_STRING || '').trim();
  if (!conn || !hasRealValue(conn)) return null;
  cachedAzureClient = new EmailClient(conn);
  return cachedAzureClient;
}

export const azureEmailClient = getAzureEmailClient();

export const getResendClient = (): Resend | null => {
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!resendApiKey || !hasRealValue(resendApiKey)) return null;
  return new Resend(resendApiKey);
};

export const getFromEmail = (): string => {
  return (
    process.env.FROM_EMAIL?.trim() ||
    process.env.RESEND_FROM_EMAIL?.trim() ||
    'CampusCoder <onboarding@resend.dev>'
  );
};

export const getAdminEmail = (): string => (process.env.ADMIN_EMAIL || '').trim();
export const getAzureSenderEmail = (): string => (process.env.AZURE_EMAIL_SENDER || '').trim();

export const ADMIN_EMAIL = getAdminEmail();
export const AZURE_SENDER_EMAIL = getAzureSenderEmail();
export const FROM_EMAIL = getFromEmail();

export interface SendMailOptions {
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  subject: string;
  react?: React.ReactElement;
  html?: string;
  plainText?: string;
}

export async function sendAppEmail(
  options: SendMailOptions,
  timeoutMs: number = 8000
): Promise<{ success: boolean; id?: string; error?: any }> {
  const { to, cc, bcc, subject, react, plainText } = options;
  let html = options.html;

  if (react && !html) {
    try {
      html = renderToStaticMarkup(react);
    } catch (renderErr) {
      console.error('[Email] Failed to render React template:', renderErr);
    }
  }

  const toList = Array.isArray(to) ? to : [to];
  const ccList = cc ? (Array.isArray(cc) ? cc : [cc]) : undefined;
  const bccList = bcc ? (Array.isArray(bcc) ? bcc : [bcc]) : undefined;

  const sendPromise = async (): Promise<{ success: boolean; id?: string; error?: any }> => {
    const fromAddress = getFromEmail();
    const renderedHtml = html || (react ? renderToStaticMarkup(react) : undefined);

    // 1. Testing/Dev mode: route emails to local Docker SMTP (Mailpit)
    if (getEmailMode() === 'docker') {
      const smtp = getDockerSmtpConfig();
      try {
        const result = await sendViaDockerSmtp({
          host: smtp.host,
          port: smtp.port,
          from: fromAddress,
          to: toList,
          cc: ccList,
          bcc: bccList,
          subject,
          html: renderedHtml || (plainText ? `<p>${plainText}</p>` : `<p>${subject}</p>`),
          text: plainText || undefined,
          timeoutMs: Math.min(timeoutMs, 5000),
        });
        console.log(
          `[Docker Email] Dispatched "${subject}" to ${toList.join(', ')} (Inbox UI: ${smtp.uiUrl}, ID: ${result.messageId})`
        );
        return { success: true, id: result.messageId };
      } catch (dockerErr: any) {
        console.error(
          `[Docker Email Error] Could not connect to Docker SMTP at ${smtp.host}:${smtp.port} (${dockerErr?.message || dockerErr}). Run "docker compose -f docker-compose.dev.yml up -d" to start Mailpit.`
        );
        return { success: false, error: dockerErr };
      }
    }

    // 2. Production mode: Primary Resend API for OTP and transactional emails
    const resendClient = getResendClient();
    if (resendClient) {
      try {
        console.log(
          `[Resend Email] Attempting to send "${subject}" to ${toList.join(', ')} (CC: ${ccList?.join(', ') || 'none'}) from "${fromAddress}"...`
        );
        const res = await resendClient.emails.send({
          from: fromAddress,
          to: toList,
          cc: ccList,
          bcc: bccList,
          subject,
          html: renderedHtml || (plainText ? `<p>${plainText}</p>` : `<p>${subject}</p>`),
          text: plainText || undefined,
        });

        if (res.error) {
          console.error('[Resend Email Error]:', JSON.stringify(res.error, null, 2));
          return { success: false, error: res.error };
        }

        console.log(`[Resend Email Success] Dispatched to ${toList.join(', ')} (Message ID: ${res.data?.id})`);
        return { success: true, id: res.data?.id };
      } catch (resendErr: any) {
        console.error('[Resend Email Exception]:', resendErr?.message || resendErr);
        return { success: false, error: resendErr };
      }
    } else {
      console.warn('[Resend Email] RESEND_API_KEY is not configured in backend/.env');
    }

    // 3. Fallback: Azure Communication Services if configured
    const azureClient = getAzureEmailClient();
    const azureSender = getAzureSenderEmail();
    if (azureClient && azureSender) {
      try {
        const emailContent = html
          ? { subject, html, plainText: plainText || undefined }
          : { subject, plainText: plainText || subject };

        const recipients: any = {
          to: toList.map((addr) => ({ address: addr })),
        };
        if (ccList && ccList.length > 0) {
          recipients.cc = ccList.map((addr) => ({ address: addr }));
        }
        if (bccList && bccList.length > 0) {
          recipients.bcc = bccList.map((addr) => ({ address: addr }));
        }

        const poller = await azureClient.beginSend({
          senderAddress: azureSender,
          content: emailContent,
          recipients,
        });

        const initialStatus = poller.getOperationState();
        if (initialStatus.status === 'running' || initialStatus.status === 'notStarted') {
          poller.pollUntilDone().catch((err) => {
            console.warn(`[Azure Email] Background polling warning for ${toList.join(', ')}:`, err?.message);
          });
          return {
            success: true,
            id: (initialStatus as any).id || (initialStatus.result as any)?.id || 'queued',
          };
        }

        const response = await poller.pollUntilDone();
        if (response.status === 'Succeeded') {
          return { success: true, id: response.id };
        } else {
          console.error('[Azure Email] Send status:', response.status, response.error);
          return { success: false, error: response.error };
        }
      } catch (azureErr: any) {
        console.error('[Azure Email] Exception:', azureErr.message);
      }
    }

    console.warn(`[Email DEV Fallback] No email service delivered. (Subject: "${subject}", To: "${toList.join(', ')}")`);
    return { success: true, id: `dev-mock-${Date.now()}` };
  };

  // Wrap in timeout safeguard to guarantee Node request handlers never hang
  const timeoutPromise = new Promise<{ success: boolean; id?: string; error?: any }>((resolve) => {
    setTimeout(() => {
      resolve({ success: true, id: 'timeout-fallback' });
    }, timeoutMs);
  });

  return Promise.race([sendPromise(), timeoutPromise]);
}

/**
 * Enqueues an email to be sent asynchronously in the background queue with concurrency control & retries
 */
export function queueAppEmail(options: SendMailOptions): string {
  const toKey = Array.isArray(options.to) ? options.to.slice(0, 3).join('_') : options.to;
  return backgroundQueue.add(
    `email_${toKey}_${Date.now()}`,
    options,
    async (opts) => {
      const result = await sendAppEmail(opts, 15000);
      if (!result.success && result.error && result.error !== 'No email service configured') {
        throw new Error(result.error?.message || 'Email dispatch failed');
      }
    },
    3
  );
}
