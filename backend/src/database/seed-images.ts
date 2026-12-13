import path from 'node:path';
import { env } from '../config/env';
import { isCloudinaryConfigured, uploadSeedImage } from '../media/cloudinary';

const PRODUCT_ASSETS_DIR = path.resolve(__dirname, '../../assets/products');

/**
 * Returns the gallery (at least 3 URLs) for a seed product.
 * With Cloudinary configured the bundled photo is uploaded to the cloud; otherwise it is
 * served by the API itself from /static (local development only).
 */
export async function resolveSeedProductImages(imageFile: string): Promise<string[]> {
  if (isCloudinaryConfigured()) {
    return uploadSeedImage(path.join(PRODUCT_ASSETS_DIR, imageFile));
  }

  const url = new URL(`/static/products/${imageFile}`, env.PUBLIC_URL).toString();
  return [url, url, url];
}
