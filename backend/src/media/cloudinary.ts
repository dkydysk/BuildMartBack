import path from 'node:path';
import { v2 as cloudinary, type TransformationOptions, type UploadApiResponse } from 'cloudinary';
import { env } from '../config/env';

let configured = false;

export function isCloudinaryConfigured(): boolean {
  return Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
}

function client(): typeof cloudinary {
  if (!configured) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
      // Keep stored delivery URLs clean (no SDK tracking query parameter).
      analytics: false,
    });
    configured = true;
  }
  return cloudinary;
}

export interface UploadedImage {
  url: string;
  public_id: string;
  width: number;
  height: number;
  format: string;
  bytes: number;
}

function toUploadedImage(result: UploadApiResponse): UploadedImage {
  return {
    url: result.secure_url,
    public_id: result.public_id,
    width: result.width,
    height: result.height,
    format: result.format,
    bytes: result.bytes,
  };
}

/** Uploads an image received from a client (multipart form) to the product images folder. */
export function uploadImageBuffer(buffer: Buffer): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    const stream = client().uploader.upload_stream(
      { folder: env.CLOUDINARY_FOLDER, resource_type: 'image' },
      (error, result) => {
        if (error || !result) reject(error ?? new Error('Empty response from Cloudinary'));
        else resolve(toUploadedImage(result));
      },
    );
    stream.end(buffer);
  });
}

// Three framings of the same photo give the storefront slider a full gallery.
const GALLERY_TRANSFORMATIONS: TransformationOptions[][] = [
  [{ width: 1200, height: 1200, crop: 'fill', gravity: 'center' }],
  [
    { width: 0.6, height: 0.6, crop: 'crop', gravity: 'center' },
    { width: 1200, height: 1200, crop: 'fill' },
  ],
  [
    { width: 0.5, height: 0.5, crop: 'crop', gravity: 'south_east' },
    { width: 1200, height: 1200, crop: 'fill' },
  ],
];

/**
 * Uploads a bundled seed image once (re-runs reuse the existing asset) and returns
 * delivery URLs for the product gallery.
 */
export async function uploadSeedImage(filePath: string): Promise<string[]> {
  const name = path.parse(filePath).name;
  const result = await client().uploader.upload(filePath, {
    public_id: `${env.CLOUDINARY_FOLDER}/${name}`,
    overwrite: false,
    unique_filename: false,
    resource_type: 'image',
  });

  return GALLERY_TRANSFORMATIONS.map((steps) =>
    client().url(result.public_id, {
      secure: true,
      version: result.version,
      transformation: [...steps, { fetch_format: 'auto', quality: 'auto' }],
    }),
  );
}
