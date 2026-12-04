import { Router, type Request, type Response } from 'express';
import path from 'node:path';
import {
  PUBLIC_STORAGE_BUCKETS,
  readLocalStorageFile,
  verifySignedStorageToken,
} from '../lib/localStorage';

const router = Router();

function applySafeFileHeaders(
  res: Response,
  contentType: string,
  cacheControl?: string,
  downloadName?: string | boolean
) {
  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (cacheControl) {
    res.setHeader('Cache-Control', `public, max-age=${cacheControl}`);
  }

  // Prevent script execution if SVG or HTML-like files are opened directly
  if (contentType.includes('svg') || contentType.includes('html')) {
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
  } else {
    res.setHeader('Content-Security-Policy', "default-src 'self'");
  }

  if (downloadName) {
    const safeFilename =
      typeof downloadName === 'string'
        ? path.basename(downloadName).replace(/["\r\n]/g, '_')
        : 'download';
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  }
}

router.get('/public/:bucket/*', async (req: Request, res: Response) => {
  const bucket = (req.params.bucket || '').trim();
  const objectPath = (req.params as Record<string, string>)[0] || '';

  if (!PUBLIC_STORAGE_BUCKETS.has(bucket)) {
    return res.status(403).json({ ok: false, error: 'Bucket is not publicly accessible' });
  }

  const file = await readLocalStorageFile(bucket, objectPath);
  if (!file) {
    return res.status(404).json({ ok: false, error: 'File not found' });
  }

  applySafeFileHeaders(res, file.meta.contentType, file.meta.cacheControl || '3600');
  return res.send(file.buffer);
});

router.get('/signed', async (req: Request, res: Response) => {
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  const claims = verifySignedStorageToken(token);

  if (!claims) {
    return res.status(403).json({ ok: false, error: 'Invalid or expired download link' });
  }

  const file = await readLocalStorageFile(claims.bucket, claims.path);
  if (!file) {
    return res.status(404).json({ ok: false, error: 'File not found' });
  }

  applySafeFileHeaders(
    res,
    file.meta.contentType,
    '300',
    claims.download === true ? path.basename(claims.path) : claims.download
  );
  return res.send(file.buffer);
});

export { router as localStorageRouter };
