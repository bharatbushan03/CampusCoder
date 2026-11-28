/** Last octet / trailing groups removed so the audit log is useful without storing a full address. */
export function maskClientIp(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const clean = ip.replace(/^::ffff:/, '').trim();
  if (!clean || clean === 'unknown') return 'unknown';

  const v4 = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.x`;

  if (clean.includes(':')) {
    const parts = clean.split(':').filter(Boolean).slice(0, 3);
    return parts.length ? `${parts.join(':')}:…` : 'unknown';
  }

  return 'unknown';
}

/** Browser family and OS only. The raw User-Agent string is not stored. */
export function summarizeUserAgent(userAgent: string | undefined): string {
  const raw = userAgent || '';
  let browser = 'Unknown browser';
  if (/edg\//i.test(raw)) browser = 'Edge';
  else if (/chrome|crios/i.test(raw)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(raw)) browser = 'Firefox';
  else if (/safari/i.test(raw)) browser = 'Safari';
  else if (/curl|postman|insomnia/i.test(raw)) browser = 'API client';

  let os = '';
  if (/windows/i.test(raw)) os = 'Windows';
  else if (/android/i.test(raw)) os = 'Android';
  else if (/iphone|ipad|ios/i.test(raw)) os = 'iOS';
  else if (/mac os/i.test(raw)) os = 'macOS';
  else if (/linux/i.test(raw)) os = 'Linux';

  return os ? `${browser} on ${os}` : browser;
}
