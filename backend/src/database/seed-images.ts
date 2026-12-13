import { env } from '../config/env';

export const PRODUCT_ASSETS_DIR = 'assets/products';

/**
 * Returns the gallery (at least 3 URLs) for a seed product.
 * Without cloud storage the image is served by the API itself from /static.
 */
export async function resolveSeedProductImages(imageFile: string): Promise<string[]> {
  const url = new URL(`/static/products/${imageFile}`, env.PUBLIC_URL).toString();
  return [url, url, url];
}
