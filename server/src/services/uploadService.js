import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v2 as cloudinary } from 'cloudinary';
import { AppError } from '../utils/AppError.js';
import { detectImageExtensionFromMagicBytes } from '../middleware/upload.js';
import { getResolvedIntegrationCredentials } from './integrationService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsRoot = path.resolve(__dirname, '../../uploads');

export async function storeUploadedImage(file, folder = 'general') {
  if (!file || !file.buffer) {
    throw new AppError('No image file uploaded.', 400, 'NO_FILE');
  }

  const ext = detectImageExtensionFromMagicBytes(file.buffer);
  if (!ext) {
    throw new AppError(
      'Uploaded file failed magic-byte image verification. Only genuine JPEG, PNG, or WEBP files are accepted.',
      400,
      'INVALID_IMAGE_CONTENT'
    );
  }

  const cloudCreds = await getResolvedIntegrationCredentials('CLOUDINARY');

  if (cloudCreds.configured) {
    cloudinary.config({
      cloud_name: cloudCreds.cloudName,
      api_key: cloudCreds.apiKey,
      api_secret: cloudCreds.apiSecret,
      secure: true,
    });

    const uploadResult = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: `smart_restaurant/${folder}`,
          resource_type: 'image',
        },
        (error, result) => {
          if (error) return reject(error);
          resolve(result);
        }
      );
      stream.end(file.buffer);
    });

    return {
      url: uploadResult.secure_url,
      publicId: uploadResult.public_id,
      storage: 'cloudinary',
      cloudinaryConfigured: true,
    };
  }

  // Cloudinary not configured: store safely on local disk under server/uploads/<folder>/
  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '');
  const targetDir = path.join(uploadsRoot, safeFolder);
  await fs.mkdir(targetDir, { recursive: true });

  const fileName = `${crypto.randomUUID()}.${ext}`;
  const fullPath = path.join(targetDir, fileName);
  await fs.writeFile(fullPath, file.buffer);

  return {
    url: `/uploads/${safeFolder}/${fileName}`,
    publicId: null,
    storage: 'local',
    cloudinaryConfigured: false,
  };
}
