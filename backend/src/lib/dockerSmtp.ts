import crypto from 'node:crypto';
import net from 'node:net';

export interface DockerSmtpMessage {
  host: string;
  port: number;
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  html?: string;
  text?: string;
  timeoutMs?: number;
}

export function extractEmailAddress(raw: string): string {
  const trimmed = raw.trim();
  const angleMatch = trimmed.match(/<([^<>@\s]+@[^<>@\s]+)>/);
  if (angleMatch?.[1]) {
    return angleMatch[1].trim();
  }
  return trimmed.replace(/^["']|["']$/g, '').trim();
}

export function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function encodeHeaderSubject(subject: string): string {
  const clean = sanitizeHeaderValue(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function wrapBase64(input: string, lineLength = 76): string {
  const chunks: string[] = [];
  for (let i = 0; i < input.length; i += lineLength) {
    chunks.push(input.slice(i, i + lineLength));
  }
  return chunks.join('\r\n');
}

export function buildMimeMessage(message: {
  from: string;
  to: string[];
  cc?: string[];
  subject: string;
  html?: string;
  text?: string;
}): { raw: string; messageId: string } {
  const boundary = `----=_Part_${crypto.randomBytes(12).toString('hex')}`;
  const messageId = `<${crypto.randomUUID()}@campuscoder.local>`;
  const dateHeader = new Date().toUTCString();

  const headers = [
    `Date: ${dateHeader}`,
    `Message-ID: ${messageId}`,
    `From: ${sanitizeHeaderValue(message.from)}`,
    `To: ${message.to.map(sanitizeHeaderValue).join(', ')}`,
  ];

  if (message.cc && message.cc.length > 0) {
    headers.push(`Cc: ${message.cc.map(sanitizeHeaderValue).join(', ')}`);
  }

  headers.push(
    `Subject: ${encodeHeaderSubject(message.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`
  );

  const plainBody = message.text || (message.html ? 'View this email in an HTML-capable client.' : message.subject);
  const htmlBody = message.html || `<p>${plainBody}</p>`;

  const parts = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(Buffer.from(plainBody, 'utf8').toString('base64')),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(Buffer.from(htmlBody, 'utf8').toString('base64')),
    `--${boundary}--`,
    '',
  ];

  return {
    raw: `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`,
    messageId,
  };
}

class SmtpLineReader {
  private buffer = '';
  private multilineBuffer: string[] = [];
  private queue: Array<{ code: number; text: string }> = [];
  private waiters: Array<{
    resolve: (res: { code: number; text: string }) => void;
    reject: (err: Error) => void;
  }> = [];
  private closedError: Error | null = null;

  constructor(socket: net.Socket) {
    socket.on('data', (chunk) => {
      this.buffer += chunk.toString('utf8');
      this.drainLines();
    });
    socket.on('error', (err) => {
      this.failAll(err);
    });
    socket.on('close', () => {
      this.failAll(new Error('SMTP connection closed unexpectedly'));
    });
  }

  private drainLines() {
    while (true) {
      const idx = this.buffer.indexOf('\n');
      if (idx === -1) break;
      const line = this.buffer.slice(0, idx).replace(/\r$/, '');
      this.buffer = this.buffer.slice(idx + 1);

      const match = line.match(/^(\d{3})([ -])(.*)$/);
      if (!match) continue;

      const code = Number(match[1]);
      const separator = match[2];
      this.multilineBuffer.push(match[3]);

      if (separator === ' ') {
        const res = { code, text: this.multilineBuffer.join('\n') };
        this.multilineBuffer = [];
        const waiter = this.waiters.shift();
        if (waiter) {
          waiter.resolve(res);
        } else {
          this.queue.push(res);
        }
      }
    }
  }

  private failAll(err: Error) {
    this.closedError = err;
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift();
      waiter?.reject(err);
    }
  }

  nextResponse(): Promise<{ code: number; text: string }> {
    const queued = this.queue.shift();
    if (queued) {
      return Promise.resolve(queued);
    }
    if (this.closedError) {
      return Promise.reject(this.closedError);
    }
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }
}

export async function sendViaDockerSmtp(options: DockerSmtpMessage): Promise<{ messageId: string }> {
  const timeoutMs = options.timeoutMs ?? 5000;
  const fromAddr = extractEmailAddress(options.from);
  const allRecipients = Array.from(
    new Set(
      [...options.to, ...(options.cc || []), ...(options.bcc || [])]
        .map(extractEmailAddress)
        .filter(Boolean)
    )
  );

  if (allRecipients.length === 0) {
    throw new Error('No email recipients provided');
  }

  const { raw, messageId } = buildMimeMessage({
    from: options.from,
    to: options.to,
    cc: options.cc,
    subject: options.subject,
    html: options.html,
    text: options.text,
  });

  const socket = net.createConnection({ host: options.host, port: options.port });
  socket.setTimeout(timeoutMs);

  const reader = new SmtpLineReader(socket);

  const expectCode = async (expected: number[], step: string) => {
    const res = await reader.nextResponse();
    if (!expected.includes(res.code)) {
      throw new Error(`SMTP ${step} failed (${res.code}): ${res.text}`);
    }
    return res;
  };

  const sendCommand = async (cmd: string, expected: number[], step: string) => {
    socket.write(`${cmd}\r\n`);
    return expectCode(expected, step);
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const onTimeout = () => reject(new Error(`SMTP connection timed out (${options.host}:${options.port})`));
      socket.once('timeout', onTimeout);
      socket.once('error', (err) => reject(err));
      socket.once('connect', () => {
        socket.removeListener('timeout', onTimeout);
        resolve();
      });
    });

    await expectCode([220], 'greeting');
    await sendCommand('EHLO campuscoder.local', [250], 'EHLO');
    await sendCommand(`MAIL FROM:<${fromAddr}>`, [250], 'MAIL FROM');

    for (const rcpt of allRecipients) {
      await sendCommand(`RCPT TO:<${rcpt}>`, [250, 251], `RCPT TO ${rcpt}`);
    }

    await sendCommand('DATA', [354], 'DATA');
    // Dot-stuff any line starting with '.' per RFC 5321 Section 4.5.2
    const stuffedBody = raw.replace(/(^|\r\n)\./g, '$1..');
    socket.write(`${stuffedBody}\r\n.\r\n`);
    await expectCode([250], 'DATA end');
    await sendCommand('QUIT', [221], 'QUIT').catch(() => {});

    return { messageId };
  } finally {
    socket.destroy();
  }
}
