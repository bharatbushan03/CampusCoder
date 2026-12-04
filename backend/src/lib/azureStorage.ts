import { BlobServiceClient } from '@azure/storage-blob';
import { hasRealValue, isLocalDatabaseMode } from '../utils/supabase/config';

let blobServiceClient: BlobServiceClient | null = null;

function isAllowedInCurrentMode(): boolean {
  if (isLocalDatabaseMode() && process.env.LOCAL_USE_AZURE_STORAGE !== '1') {
    return false;
  }
  return true;
}

function getBlobServiceClient(): BlobServiceClient | null {
  if (!isAllowedInCurrentMode()) return null;
  if (blobServiceClient) return blobServiceClient;

  const connStr = process.env.AZURE_STORAGE_CONNECTION_STRING;
  if (connStr && hasRealValue(connStr)) {
    try {
      blobServiceClient = BlobServiceClient.fromConnectionString(connStr);
      return blobServiceClient;
    } catch (err: any) {
      console.warn('[Azure Storage] Failed to initialize from connection string:', err.message);
    }
  }

  const sasUrl = process.env.AZURE_STORAGE_SAS_URL;
  if (sasUrl && hasRealValue(sasUrl)) {
    try {
      blobServiceClient = new BlobServiceClient(sasUrl);
      return blobServiceClient;
    } catch (err: any) {
      console.warn('[Azure Storage] Failed to initialize from SAS URL:', err.message);
    }
  }

  return null;
}

export function isAzureStorageConfigured(): boolean {
  if (!isAllowedInCurrentMode()) return false;
  const connStr = process.env.AZURE_STORAGE_CONNECTION_STRING || '';
  const sasUrl = process.env.AZURE_STORAGE_SAS_URL || '';
  return hasRealValue(connStr) || hasRealValue(sasUrl);
}

/**
 * Upload a file buffer to Azure Blob Storage container.
 * Automatically creates the container with public blob access if permitted.
 * Returns public URL on success, or null on failure/unconfigured.
 */
export async function uploadToAzureBlob(
  containerName: string,
  blobName: string,
  buffer: Buffer,
  contentType: string
): Promise<string | null> {
  const client = getBlobServiceClient();
  if (!client) return null;

  try {
    const containerClient = client.getContainerClient(containerName);
    // Ensure container exists (non-fatal if already exists)
    await containerClient.createIfNotExists({ access: 'blob' }).catch(() => {});

    const blockBlobClient = containerClient.getBlockBlobClient(blobName);
    await blockBlobClient.uploadData(buffer, {
      blobHTTPHeaders: {
        blobContentType: contentType,
        blobCacheControl: 'public, max-age=31536000',
      },
    });

    return blockBlobClient.url.split('?')[0];
  } catch (err: any) {
    console.warn(`[Azure Storage] Upload failed for ${containerName}/${blobName}:`, err.message);
    return null;
  }
}
