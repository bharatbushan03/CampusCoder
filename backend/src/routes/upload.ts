import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import convert from 'heic-convert';
import { requireAuth, requireRole } from '../middleware/auth';
import { isAzureStorageConfigured, uploadToAzureBlob } from '../lib/azureStorage';
import { uploadToSupabaseBucket } from '../lib/storageUpload';
import { validateMagicBytes, generateSecureFilename } from '../lib/uploadSecurity';

const router = Router();

router.use(requireAuth, requireRole('admin', 'organizer'));

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const ALLOWED_IMAGE_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.webp'
]);

function isAllowedImageFile(file: Express.Multer.File) {
  if (ALLOWED_IMAGE_MIMES.has(file.mimetype.toLowerCase())) return true;
  const ext = path.extname(file.originalname).toLowerCase();
  if (ALLOWED_IMAGE_EXTS.has(ext)) return true;
  return false;
}

async function processImageBuffer(file: Express.Multer.File): Promise<{ buffer: Buffer; mimetype: string; originalname: string }> {
  const isHeic = file.originalname.toLowerCase().endsWith('.heic') ||
                 file.originalname.toLowerCase().endsWith('.heif') ||
                 file.mimetype.toLowerCase() === 'image/heic' ||
                 file.mimetype.toLowerCase() === 'image/heif' ||
                 file.mimetype.toLowerCase() === 'image/heic-sequence' ||
                 file.mimetype.toLowerCase() === 'image/heif-sequence';

  if (isHeic) {
    try {
      const outputBuffer = await convert({
        buffer: file.buffer,
        format: 'JPEG',
        quality: 0.92,
      });
      const newName = file.originalname.replace(/\.(heic|heif)$/i, '.jpg');
      return {
        buffer: Buffer.from(outputBuffer),
        mimetype: 'image/jpeg',
        originalname: newName,
      };
    } catch (err: any) {
      console.warn('[Upload] HEIC conversion fallback error:', err.message);
    }
  }
  return {
    buffer: file.buffer,
    mimetype: file.mimetype,
    originalname: file.originalname,
  };
}

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (_req, file, cb) => {
    if (isAllowedImageFile(file)) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG, JPG, and WEBP images are allowed'));
    }
  },
});

router.post('/banner', upload.single('file'), async (req: Request, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ ok: false, error: 'No file uploaded' });
  }

  const processed = await processImageBuffer(req.file);

  if (!validateMagicBytes(processed.buffer, 'image')) {
    return res.status(400).json({ ok: false, error: 'Security validation failed: File content does not match image signature.' });
  }

  const ext = imageExt(processed.mimetype, processed.originalname);
  const fileName = `banners/${generateSecureFilename(processed.originalname, ext)}`;

  // 1. Try Azure Blob Storage if configured
  if (isAzureStorageConfigured()) {
    try {
      const azureUrl = await uploadToAzureBlob('event-banners', fileName, processed.buffer, processed.mimetype);
      if (azureUrl) {
        return res.json({ ok: true, url: azureUrl, provider: 'azure' });
      }
    } catch (azErr: any) {
      console.warn('[Upload] Azure Banner upload failed, falling back to Supabase:', azErr.message);
    }
  }

  // 2. Supabase / Local Storage fallback
  try {
    const { publicUrl, error } = await uploadToSupabaseBucket('banners', fileName, processed.buffer, processed.mimetype);
    if (error || !publicUrl) {
      return res.status(500).json({ ok: false, error: error || 'Upload failed' });
    }
    return res.json({ ok: true, url: publicUrl, provider: 'supabase' });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err.message || 'Upload failed' });
  }
});

const communityBannerUpload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('Community banners must be PNG, JPG, or WEBP images.'));
    }
  },
});

router.post('/community-banner', requireRole('admin'), communityBannerUpload.single('file'), async (req: Request, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ ok: false, error: 'No community banner uploaded.' });
  }

  const processed = await processImageBuffer(req.file);
  if (!validateMagicBytes(processed.buffer, 'image')) {
    return res.status(400).json({ ok: false, error: 'File content does not match an allowed image type.' });
  }

  const ext = imageExt(processed.mimetype, processed.originalname);
  const fileName = `clubs/${generateSecureFilename(processed.originalname, ext)}`;

  if (isAzureStorageConfigured()) {
    try {
      const azureUrl = await uploadToAzureBlob('community-banners', fileName, processed.buffer, processed.mimetype);
      if (azureUrl) {
        return res.json({ ok: true, url: azureUrl, provider: 'azure' });
      }
    } catch (azErr: any) {
      console.warn('[Upload] Azure community banner upload failed, falling back to Supabase:', azErr.message);
    }
  }

  try {
    const { publicUrl, error } = await uploadToSupabaseBucket('community-banners', fileName, processed.buffer, processed.mimetype);
    if (error || !publicUrl) {
      console.error('[Upload] Supabase community banner upload failed:', error);
      return res.status(500).json({ ok: false, error: error || 'Could not upload community banner.' });
    }
    return res.json({ ok: true, url: publicUrl, provider: 'supabase' });
  } catch (error) {
    console.error('[Upload] Supabase community banner upload failed:', error);
    return res.status(500).json({ ok: false, error: 'Could not upload community banner.' });
  }
});

const documentUpload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB max for document uploads
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedDocExts = new Set(['.pdf', '.docx', '.pptx', '.xlsx', '.txt']);
    if (!allowedDocExts.has(ext)) {
      cb(new Error(`File extension "${ext}" is not permitted. Only PDF and Office documents are allowed.`));
    } else {
      cb(null, true);
    }
  },
});

function formatBytes(bytes: number, decimals = 1) {
  if (!+bytes) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

function safeBaseName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.[a-z0-9]+$/i, '');
}

function imageExt(mimetype: string, originalName?: string) {
  if (originalName) {
    const ext = path.extname(originalName).toLowerCase().replace('.', '');
    if (['webp', 'png', 'jpg', 'jpeg'].includes(ext)) {
      return ext === 'jpeg' ? 'jpg' : ext;
    }
  }
  const mime = mimetype.toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/png') return 'png';
  return 'jpg';
}

const handleDocumentUpload = async (req: Request, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ ok: false, error: 'No document file uploaded' });
  }

  // Validate magic bytes for documents (PDF or Zip-based OpenDocument/Office)
  if (!validateMagicBytes(req.file.buffer, 'document')) {
    return res.status(400).json({ ok: false, error: 'Security validation failed: File content does not match allowed document signature.' });
  }

  const rawExt = path.extname(req.file.originalname) || '';
  const finalExt = rawExt.replace(/[^a-zA-Z0-9.]/g, '').toLowerCase() || '.pdf';
  const fileName = `notes/${generateSecureFilename(req.file.originalname, finalExt)}`;
  const contentType = req.file.mimetype || 'application/pdf';

  // 1. Try Azure Blob Storage if configured
  if (isAzureStorageConfigured()) {
    try {
      const azureUrl = await uploadToAzureBlob('documents', fileName, req.file.buffer, contentType);
      if (azureUrl) {
        return res.json({
          ok: true,
          url: azureUrl,
          fileName: req.file.originalname,
          fileSize: formatBytes(req.file.size),
          contentType,
          provider: 'azure',
        });
      }
    } catch (azErr: any) {
      console.warn('[Upload] Azure Document upload failed, falling back to Supabase:', azErr.message);
    }
  }

  // 2. Supabase / Local Storage fallback
  try {
    const { publicUrl, error } = await uploadToSupabaseBucket('documents', fileName, req.file.buffer, contentType);
    if (error || !publicUrl) {
      return res.status(500).json({ ok: false, error: error || 'Document upload failed' });
    }
    return res.json({
      ok: true,
      url: publicUrl,
      fileName: req.file.originalname,
      fileSize: formatBytes(req.file.size),
      contentType,
      provider: 'supabase',
    });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err.message || 'Document upload failed' });
  }
};

router.post('/pdf', documentUpload.single('file'), handleDocumentUpload);
router.post('/document', documentUpload.single('file'), handleDocumentUpload);

const photoUpload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB per photo
  fileFilter: (_req, file, cb) => {
    if (isAllowedImageFile(file)) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG, JPG, and WEBP images are allowed'));
    }
  },
});

const videoUpload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // Capped at 50MB to protect memory heap
  fileFilter: (_req, file, cb) => {
    const allowed = ['video/mp4', 'video/webm'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only MP4 and WEBM videos are allowed'));
    }
  },
});

router.post('/photo', requireRole('admin', 'organizer'), photoUpload.single('file'), async (req: Request, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ ok: false, error: 'No image file uploaded' });
  }

  const processed = await processImageBuffer(req.file);

  if (!validateMagicBytes(processed.buffer, 'image')) {
    return res.status(400).json({ ok: false, error: 'Security validation failed: File content does not match image signature.' });
  }

  const ext = imageExt(processed.mimetype, processed.originalname);
  const fileName = `event-photos/${generateSecureFilename(processed.originalname, ext)}`;

  // 1. Try Azure Blob Storage if configured
  if (isAzureStorageConfigured()) {
    try {
      const azureUrl = await uploadToAzureBlob('event-photos', fileName, processed.buffer, processed.mimetype);
      if (azureUrl) {
        return res.json({ ok: true, url: azureUrl, fileName: processed.originalname, provider: 'azure' });
      }
    } catch (azErr: any) {
      console.warn('[Upload] Azure Photo upload failed, falling back to Supabase:', azErr.message);
    }
  }

  // 2. Supabase / Local Storage fallback
  try {
    const { publicUrl, error } = await uploadToSupabaseBucket('event-photos', fileName, processed.buffer, processed.mimetype);
    if (error || !publicUrl) {
      return res.status(500).json({ ok: false, error: error || 'Photo upload failed' });
    }
    return res.json({ ok: true, url: publicUrl, fileName: processed.originalname, provider: 'supabase' });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err.message || 'Photo upload failed' });
  }
});

router.post('/photos', requireRole('admin', 'organizer'), photoUpload.array('files', 20), async (req: Request, res: Response) => {
  const rawFiles = req.files as Express.Multer.File[];
  if (!rawFiles || rawFiles.length === 0) {
    return res.status(400).json({ ok: false, error: 'No image files uploaded' });
  }

  const files: Array<{ buffer: Buffer; mimetype: string; originalname: string }> = [];
  for (const f of rawFiles) {
    const processed = await processImageBuffer(f);
    if (!validateMagicBytes(processed.buffer, 'image')) {
      return res.status(400).json({ ok: false, error: `Security validation failed: "${f.originalname}" does not match image signature.` });
    }
    files.push(processed);
  }
  const uploadedUrls: string[] = [];

  // If Azure Storage configured, try uploading batch to Azure
  if (isAzureStorageConfigured()) {
    try {
      const azureUrls: string[] = [];
      for (const file of files) {
        const ext = imageExt(file.mimetype, file.originalname);
        const cleanName = safeBaseName(file.originalname);
        const fileName = `event-photos/${Date.now()}-${cleanName}.${ext}`;
        const azUrl = await uploadToAzureBlob('event-photos', fileName, file.buffer, file.mimetype);
        if (!azUrl) {
          throw new Error(`Azure upload failed for ${file.originalname}`);
        }
        azureUrls.push(azUrl);
      }
      return res.json({ ok: true, urls: azureUrls, provider: 'azure' });
    } catch (azErr: any) {
      console.warn('[Upload] Azure batch photos upload failed, falling back to Supabase:', azErr.message);
    }
  }

  // Supabase / Local Storage fallback
  try {
    let lastError: string | null = null;
    for (const file of files) {
      const ext = imageExt(file.mimetype, file.originalname);
      const cleanName = safeBaseName(file.originalname);
      const fileName = `event-photos/${Date.now()}-${cleanName}.${ext}`;

      const { publicUrl, error } = await uploadToSupabaseBucket('event-photos', fileName, file.buffer, file.mimetype);
      if (publicUrl) {
        uploadedUrls.push(publicUrl);
      } else if (error) {
        lastError = error;
      }
    }

    if (uploadedUrls.length === 0) {
      return res.status(500).json({ ok: false, error: lastError || 'Photos batch upload failed' });
    }

    return res.json({ ok: true, urls: uploadedUrls, provider: 'supabase' });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err.message || 'Photos batch upload failed' });
  }
});

router.post('/videos', requireRole('admin', 'organizer'), videoUpload.array('files', 5), async (req: Request, res: Response) => {
  const files = req.files as Express.Multer.File[];
  if (!files || files.length === 0) {
    return res.status(400).json({ ok: false, error: 'No video files uploaded' });
  }

  const uploadedUrls: string[] = [];

  if (isAzureStorageConfigured()) {
    try {
      const azureUrls: string[] = [];
      for (const file of files) {
        const ext = file.mimetype === 'video/quicktime' ? 'mov' : (file.mimetype.split('/')[1] || 'mp4');
        const cleanName = safeBaseName(file.originalname);
        const fileName = `event-videos/${Date.now()}-${cleanName}.${ext}`;
        const azUrl = await uploadToAzureBlob('event-videos', fileName, file.buffer, file.mimetype);
        if (!azUrl) {
          throw new Error(`Azure upload failed for ${file.originalname}`);
        }
        azureUrls.push(azUrl);
      }
      return res.json({ ok: true, urls: azureUrls, provider: 'azure' });
    } catch (azErr: any) {
      console.warn('[Upload] Azure videos upload failed, falling back to Supabase:', azErr.message);
    }
  }

  try {
    let lastError: string | null = null;
    for (const file of files) {
      const ext = file.mimetype === 'video/quicktime' ? 'mov' : (file.mimetype.split('/')[1] || 'mp4');
      const cleanName = safeBaseName(file.originalname);
      const fileName = `event-videos/${Date.now()}-${cleanName}.${ext}`;

      const { publicUrl, error } = await uploadToSupabaseBucket('event-videos', fileName, file.buffer, file.mimetype);
      if (publicUrl) {
        uploadedUrls.push(publicUrl);
      } else if (error) {
        lastError = error;
      }
    }

    if (uploadedUrls.length === 0) {
      return res.status(500).json({ ok: false, error: lastError || 'Videos upload failed' });
    }

    return res.json({ ok: true, urls: uploadedUrls, provider: 'supabase' });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err.message || 'Videos upload failed' });
  }
});

const zipUpload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 }, // 500MB for ZIP archive (photos and videos)
  fileFilter: (_req, file, cb) => {
    const isZip =
      file.mimetype === 'application/zip' ||
      file.mimetype === 'application/x-zip-compressed' ||
      file.mimetype === 'application/octet-stream' ||
      file.originalname.toLowerCase().endsWith('.zip');
    if (isZip) {
      cb(null, true);
    } else {
      cb(new Error('Only .ZIP archive files are allowed'));
    }
  },
});

router.post('/zip', requireRole('admin', 'organizer'), zipUpload.single('file'), async (req: Request, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ ok: false, error: 'No ZIP file uploaded' });
  }

  const JSZip = (await import('jszip')).default;

  // --- 1. Extract the ZIP and classify entries as photos or videos ---
  let zip: InstanceType<typeof JSZip>;
  try {
    zip = await JSZip.loadAsync(req.file.buffer);
  } catch (parseErr: any) {
    return res.status(400).json({ ok: false, error: 'Invalid or corrupted ZIP archive: ' + (parseErr.message || '') });
  }

  // SVG excluded — can carry XSS payloads; BMP/TIFF excluded — rarely needed and large attack surface
  const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.heic', '.heif']);
  const VIDEO_EXTS = new Set(['.mp4', '.webm', '.ogg', '.mov', '.avi', '.mkv', '.m4v']);

  // Zip bomb protection limits
  const MAX_EXTRACTED_FILES = 200;
  const MAX_TOTAL_EXTRACTED_BYTES = 1 * 1024 * 1024 * 1024; // 1 GB

  type ExtractedFile = { name: string; ext: string; buffer: Buffer; type: 'photo' | 'video' };
  const extracted: ExtractedFile[] = [];
  let totalExtractedBytes = 0;

  const entries = Object.values(zip.files).filter(f => !f.dir);
  for (const entry of entries) {
    // Skip macOS resource fork files and hidden files
    const baseName = entry.name.split('/').pop() || '';
    if (baseName.startsWith('.') || baseName.startsWith('__MACOSX') || entry.name.includes('__MACOSX/')) continue;

    const ext = path.extname(baseName).toLowerCase();
    let fileType: 'photo' | 'video' | null = null;
    if (IMAGE_EXTS.has(ext)) fileType = 'photo';
    else if (VIDEO_EXTS.has(ext)) fileType = 'video';

    if (!fileType) continue; // skip non-media files

    if (extracted.length >= MAX_EXTRACTED_FILES) {
      console.warn(`[Upload/ZIP] Reached max file limit (${MAX_EXTRACTED_FILES}), skipping remaining entries`);
      break;
    }

    try {
      const buf = await entry.async('nodebuffer');
      totalExtractedBytes += buf.length;
      if (totalExtractedBytes > MAX_TOTAL_EXTRACTED_BYTES) {
        return res.status(400).json({
          ok: false,
          error: 'ZIP archive exceeds maximum total extraction size (1 GB). Please upload a smaller archive.',
        });
      }
      extracted.push({ name: baseName, ext, buffer: buf, type: fileType });
    } catch (readErr: any) {
      console.warn(`[Upload/ZIP] Could not read entry "${entry.name}":`, readErr.message);
    }
  }

  if (extracted.length === 0) {
    return res.status(400).json({
      ok: false,
      error: 'ZIP archive contains no supported image or video files. Supported: PNG, JPG, WEBP, GIF, AVIF, HEIC, MP4, WEBM, MOV, etc.',
    });
  }

  // --- 2. Upload each extracted file to blob storage ---
  const photoUrls: string[] = [];
  const videoUrls: string[] = [];
  const timestamp = Date.now();
  let uploadErrors = 0;

  for (let i = 0; i < extracted.length; i++) {
    const file = extracted[i];
    const cleanEntryName = safeBaseName(file.name);
    const fileExt = file.ext.replace('.', '');

    if (file.type === 'photo') {
      // Process HEIC/HEIF conversion if needed
      let uploadBuffer = file.buffer;
      let uploadMime = `image/${fileExt === 'jpg' ? 'jpeg' : fileExt}`;
      let uploadExt = fileExt;

      const isHeic = ['heic', 'heif'].includes(fileExt);
      if (isHeic) {
        try {
          const outputBuffer = await convert({
            buffer: file.buffer,
            format: 'JPEG',
            quality: 0.92,
          });
          uploadBuffer = Buffer.from(outputBuffer);
          uploadMime = 'image/jpeg';
          uploadExt = 'jpg';
        } catch (heicErr: any) {
          console.warn(`[Upload/ZIP] HEIC conversion failed for ${file.name}:`, heicErr.message);
        }
      }

      const blobName = `event-photos/${timestamp}-${i}-${cleanEntryName}.${uploadExt}`;

      // Validate magic bytes on extracted image
      if (!validateMagicBytes(uploadBuffer, 'image')) {
        console.warn(`[Upload/ZIP] Skipped "${file.name}": failed magic byte validation`);
        uploadErrors++;
        continue;
      }

      if (isAzureStorageConfigured()) {
        try {
          const azUrl = await uploadToAzureBlob('event-photos', blobName, uploadBuffer, uploadMime);
          if (azUrl) { photoUrls.push(azUrl); continue; }
        } catch (azErr: any) {
          console.warn(`[Upload/ZIP] Azure photo upload failed for ${file.name}:`, azErr.message);
        }
      }

      // Supabase / Local Storage fallback
      try {
        const { publicUrl } = await uploadToSupabaseBucket('event-photos', blobName, uploadBuffer, uploadMime);
        if (publicUrl) {
          photoUrls.push(publicUrl);
        } else {
          uploadErrors++;
        }
      } catch { uploadErrors++; }
    } else {
      // Video
      const mimeMap: Record<string, string> = {
        mp4: 'video/mp4', webm: 'video/webm', ogg: 'video/ogg',
        mov: 'video/quicktime', avi: 'video/x-msvideo', mkv: 'video/x-matroska', m4v: 'video/mp4',
      };
      const videoMime = mimeMap[fileExt] || 'video/mp4';
      const blobName = `event-videos/${timestamp}-${i}-${cleanEntryName}.${fileExt}`;

      if (isAzureStorageConfigured()) {
        try {
          const azUrl = await uploadToAzureBlob('event-videos', blobName, file.buffer, videoMime);
          if (azUrl) { videoUrls.push(azUrl); continue; }
        } catch (azErr: any) {
          console.warn(`[Upload/ZIP] Azure video upload failed for ${file.name}:`, azErr.message);
        }
      }

      // Supabase / Local Storage fallback
      try {
        const { publicUrl } = await uploadToSupabaseBucket('event-videos', blobName, file.buffer, videoMime);
        if (publicUrl) {
          videoUrls.push(publicUrl);
        } else {
          uploadErrors++;
        }
      } catch { uploadErrors++; }
    }
  }

  // --- 3. Also store the raw ZIP for download purposes ---
  let zipUrl = '';
  const zipCleanName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
  const zipFileName = `event-zips/${timestamp}-${zipCleanName.toLowerCase().endsWith('.zip') ? zipCleanName : `${zipCleanName}.zip`}`;

  if (isAzureStorageConfigured()) {
    try {
      const azureUrl = await uploadToAzureBlob('event-zips', zipFileName, req.file.buffer, 'application/zip');
      if (azureUrl) zipUrl = azureUrl;
    } catch (azErr: any) {
      console.warn('[Upload] Azure ZIP archive upload failed:', azErr.message);
    }
  }

  if (!zipUrl) {
    try {
      const { publicUrl } = await uploadToSupabaseBucket('event-zips', zipFileName, req.file.buffer, 'application/zip');
      if (publicUrl) zipUrl = publicUrl;
    } catch {}
  }

  if (photoUrls.length === 0 && videoUrls.length === 0 && !zipUrl) {
    return res.status(500).json({
      ok: false,
      error: 'Failed to upload ZIP archive media to storage.',
      uploadErrors,
    });
  }

  return res.json({
    ok: true,
    url: zipUrl,
    photo_urls: photoUrls,
    video_urls: videoUrls,
    fileName: req.file.originalname,
    fileSize: req.file.size,
    photoCount: photoUrls.length,
    videoCount: videoUrls.length,
    uploadErrors,
    provider: isAzureStorageConfigured() ? 'azure' : 'supabase',
  });
});

router.use((err: any, _req: Request, res: Response, next: any) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ ok: false, error: 'File size exceeds maximum allowed limit.' });
    }
    return res.status(400).json({ ok: false, error: err.message });
  }
  if (err) {
    return res.status(400).json({ ok: false, error: err.message || 'File upload failed' });
  }
  next();
});

export { router as uploadRouter };
