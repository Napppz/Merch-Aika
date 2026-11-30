const crypto = require('crypto');
const { S3Client, PutObjectCommand, DeleteObjectsCommand } = require('@aws-sdk/client-s3');

const ALLOWED_IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

let cachedClient = null;

function getRequiredEnv(name) {
  const value = process.env[name];
  if (!value || !String(value).trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return String(value).trim();
}

function getR2Client() {
  if (cachedClient) return cachedClient;

  const accountId = getRequiredEnv('R2_ACCOUNT_ID');
  const accessKeyId = getRequiredEnv('R2_ACCESS_KEY_ID');
  const secretAccessKey = getRequiredEnv('R2_SECRET_ACCESS_KEY');

  cachedClient = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: {
      accessKeyId,
      secretAccessKey
    }
  });

  return cachedClient;
}

function getBucketName() {
  return getRequiredEnv('R2_BUCKET_NAME');
}

function getPublicBaseUrl() {
  const baseUrl = getRequiredEnv('R2_PUBLIC_BASE_URL').trim();
  return baseUrl.replace(/\/+$/, '');
}

function hasR2Config() {
  return [
    'R2_ACCOUNT_ID',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'R2_BUCKET_NAME',
    'R2_PUBLIC_BASE_URL'
  ].every((name) => {
    const value = process.env[name];
    return typeof value === 'string' && value.trim() !== '';
  });
}

function detectImageMimeFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function validateImageUpload({ mimeType, size, buffer }) {
  if (!ALLOWED_IMAGE_TYPES[mimeType]) {
    throw new Error('Tipe gambar hanya boleh JPG, PNG, atau WebP');
  }

  if (!size || size <= 0) {
    throw new Error('File gambar kosong');
  }

  if (size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error('Ukuran gambar maksimal 5MB');
  }

  if (buffer) {
    const detectedMime = detectImageMimeFromBuffer(buffer);
    if (!detectedMime || !ALLOWED_IMAGE_TYPES[detectedMime]) {
      throw new Error('Konten biner file bukan gambar JPG, PNG, atau WebP yang valid');
    }
  }
}

function sanitizeFileName(fileName = '') {
  return fileName
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'image';
}

function generateObjectKey({ folder = 'products', fileName, mimeType, prefix }) {
  const ext = ALLOWED_IMAGE_TYPES[mimeType];
  const safeName = sanitizeFileName(fileName).replace(/\.[a-z0-9]+$/i, '');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const randomId = crypto.randomBytes(6).toString('hex');
  const parts = [folder, prefix, `${stamp}-${randomId}-${safeName}.${ext}`].filter(Boolean);
  return parts.join('/');
}

function buildPublicUrl(objectKey) {
  return `${getPublicBaseUrl()}/${objectKey}`;
}

async function uploadImageBuffer({ buffer, mimeType, fileName, folder = 'products', prefix }) {
  validateImageUpload({ mimeType, size: buffer.length, buffer });
  const verifiedMime = detectImageMimeFromBuffer(buffer) || mimeType;

  const objectKey = generateObjectKey({ folder, fileName, mimeType: verifiedMime, prefix });
  const client = getR2Client();

  await client.send(new PutObjectCommand({
    Bucket: getBucketName(),
    Key: objectKey,
    Body: buffer,
    ContentType: verifiedMime,
    CacheControl: 'public, max-age=31536000, immutable'
  }));

  return {
    objectKey,
    imageUrl: buildPublicUrl(objectKey)
  };
}

function parseDataUrlImage(dataUrl) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/i.exec(dataUrl || '');
  if (!match) {
    throw new Error('Format base64 gambar tidak valid');
  }

  const mimeType = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  validateImageUpload({ mimeType, size: buffer.length, buffer });
  const verifiedMime = detectImageMimeFromBuffer(buffer) || mimeType;

  return { mimeType: verifiedMime, buffer };
}

function extractPaymentProofKeyFromUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;

  let pathname = '';
  try {
    const parsed = new URL(trimmed);
    pathname = decodeURIComponent(parsed.pathname || '').replace(/^\/+/, '');
  } catch (_) {
    pathname = trimmed.replace(/^\/+/, '').split('?')[0].split('#')[0];
  }

  // Keamanan ekstra: hanya izinkan hapus otomatis di folder payment-proofs/
  // agar tidak pernah menyentuh folder products/, settings/, atau avatars/
  if (!pathname.startsWith('payment-proofs/') || pathname.includes('..')) {
    return null;
  }
  return pathname;
}

function collectOrderProofUrls(orderRow) {
  if (!orderRow || typeof orderRow !== 'object') return [];
  const urls = [];
  if (orderRow.payment_proof) urls.push(orderRow.payment_proof);
  if (orderRow.pelunasan_proof) urls.push(orderRow.pelunasan_proof);
  let ship = {};
  try {
    ship = typeof orderRow.shipping === 'string'
      ? JSON.parse(orderRow.shipping || '{}')
      : (orderRow.shipping || {});
  } catch (_) {
    ship = {};
  }
  if (ship && ship.paymentProof) urls.push(ship.paymentProof);
  if (ship && ship.pelunasanProof) urls.push(ship.pelunasanProof);
  return urls;
}

async function deletePaymentProofUrls(urls = []) {
  const uniqueKeys = [...new Set(
    (Array.isArray(urls) ? urls : [urls])
      .map(extractPaymentProofKeyFromUrl)
      .filter(Boolean)
  )];

  if (!uniqueKeys.length || !hasR2Config()) {
    return { skipped: !hasR2Config(), requested: uniqueKeys.length, deleted: 0 };
  }

  let deleted = 0;
  try {
    const client = getR2Client();
    const bucket = getBucketName();
    for (let i = 0; i < uniqueKeys.length; i += 1000) {
      const chunk = uniqueKeys.slice(i, i + 1000);
      const res = await client.send(new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: {
          Objects: chunk.map(Key => ({ Key })),
          Quiet: true
        }
      }));
      const errCount = Array.isArray(res && res.Errors) ? res.Errors.length : 0;
      deleted += Math.max(0, chunk.length - errCount);
      if (errCount > 0) {
        console.warn('[R2 Cleanup] Partial delete errors:', res.Errors);
      }
    }
    if (deleted > 0) {
      console.log(`[R2 Cleanup] Deleted ${deleted} payment proof object(s) from R2.`);
    }
    return { skipped: false, requested: uniqueKeys.length, deleted };
  } catch (err) {
    console.warn('[R2 Cleanup] Failed to delete payment proof objects:', err.message);
    return { skipped: false, requested: uniqueKeys.length, deleted, error: err.message };
  }
}

module.exports = {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  buildPublicUrl,
  collectOrderProofUrls,
  deletePaymentProofUrls,
  extractPaymentProofKeyFromUrl,
  hasR2Config,
  parseDataUrlImage,
  uploadImageBuffer,
  validateImageUpload
};
