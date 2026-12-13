import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { authenticate, authorize } from '../../middleware/auth';
import { isCloudinaryConfigured, uploadImageBuffer } from '../../media/cloudinary';
import { HttpError } from '../../utils/http-error';

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES_PER_REQUEST = 10;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: MAX_IMAGES_PER_REQUEST },
  fileFilter: (_req, file, callback) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) callback(null, true);
    else callback(HttpError.badRequest('Only JPEG, PNG, WebP, AVIF and GIF images are allowed'));
  },
});

const requireCloudinary: RequestHandler = (_req, _res, next) => {
  if (!isCloudinaryConfigured()) throw new HttpError(503, 'Image storage (Cloudinary) is not configured');
  next();
};

export const mediaRouter = Router();

/**
 * Admin uploads product photos (multipart field `images`) to Cloudinary and gets back
 * their URLs, which are then used in the `images` array of a product.
 */
mediaRouter.post(
  '/images',
  authenticate,
  authorize('admin'),
  requireCloudinary,
  upload.array('images', MAX_IMAGES_PER_REQUEST),
  async (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) throw HttpError.badRequest('Attach at least one file in the "images" field');

    try {
      const images = await Promise.all(files.map((file) => uploadImageBuffer(file.buffer)));
      res.status(201).json({ images });
    } catch (error) {
      console.error('Cloudinary upload failed:', error);
      throw new HttpError(502, 'Image upload to Cloudinary failed');
    }
  },
);
