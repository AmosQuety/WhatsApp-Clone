/**
 * Where uploaded photos are kept.
 *
 * - Cloudinary (the real one): used when CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and
 *   CLOUDINARY_API_SECRET are set (or a single CLOUDINARY_URL). The secret never leaves the server.
 * - Local memory (for tests and trying things out on your own machine): MEDIA_STORE=local.
 *   Photos vanish when the server stops, and it refuses to run in production.
 *
 * Routes only call getImageStore(), so switching providers later means writing one more
 * store here and nothing else.
 */
import crypto from 'crypto';
import { v2 as cloudinary, UploadApiOptions, UploadApiResponse } from 'cloudinary';

export interface SavedImage {
  /** The address the app shows the photo from. */
  url: string;
  /** The provider's own id for the file (Cloudinary's public_id). */
  id: string;
}

export interface ImageStore {
  name: 'cloudinary' | 'local';
  save(file: Buffer, opts: { folder: string; mimeType: string }): Promise<SavedImage>;
}

/** The uploaded file claimed to be an image, but its contents are not one. */
export class InvalidImageError extends Error {
  constructor(message = 'The file is not a valid image') {
    super(message);
    this.name = 'InvalidImageError';
  }
}

/** A long random name, so a photo's address can't be guessed (same idea as before). */
export const randomName = () => crypto.randomBytes(16).toString('hex');

/** Photos larger than this on either side are scaled down by Cloudinary when they arrive. */
export const MAX_IMAGE_SIDE = 2048;

// ---------- Cloudinary ----------

/** Cloudinary also answers 400 for our own mistakes (bad options), so the message is checked too. */
const isInvalidImage = (error?: { http_code?: number; message?: string }) =>
  error?.http_code === 400 && /invalid image file/i.test(error.message || '');

export function cloudinaryConfigured(env = process.env) {
  return !!(env.CLOUDINARY_URL || (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET));
}

export function createCloudinaryStore(env = process.env): ImageStore {
  if (env.CLOUDINARY_URL) {
    // The SDK reads CLOUDINARY_URL from the environment by itself.
    cloudinary.config({ secure: true });
  } else {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
  }
  const root = (env.CLOUDINARY_FOLDER || 'prism').replace(/^\/+|\/+$/g, '');

  return {
    name: 'cloudinary',
    save: (file, { folder }) =>
      new Promise<SavedImage>((resolve, reject) => {
        const options: UploadApiOptions = {
          resource_type: 'image',
          folder: `${root}/${folder}`,
          public_id: randomName(),
          overwrite: false,
          // Keep storage and bandwidth down: very large photos are scaled to fit 2048px.
          transformation: [{ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE, crop: 'limit' }],
        };
        const stream = cloudinary.uploader.upload_stream(options, (error, result?: UploadApiResponse) => {
          if (isInvalidImage(error)) return reject(new InvalidImageError());
          if (error || !result) return reject(error || new Error('Cloudinary returned no result'));
          resolve({ url: result.secure_url, id: result.public_id });
        });
        stream.end(file);
      }),
  };
}

// ---------- Local memory (dev and tests only) ----------

const localFiles = new Map<string, { data: Buffer; mimeType: string }>();

export function createLocalStore(publicBaseUrl: string): ImageStore {
  return {
    name: 'local',
    save: async (file, { folder, mimeType }) => {
      const id = `${folder}/${randomName()}`;
      localFiles.set(id, { data: file, mimeType });
      return { url: `${publicBaseUrl.replace(/\/$/, '')}/media/local/${id}`, id };
    },
  };
}

export function getLocalFile(id: string) {
  return localFiles.get(id);
}

// ---------- Choosing one ----------

let override: ImageStore | null = null;

/** Tests can swap in their own store. */
export function setImageStore(store: ImageStore | null) {
  override = store;
}

/**
 * The store to use, or null when photo uploads aren't set up on this server.
 * `publicBaseUrl` is this server's own address, used by the local store's links.
 */
export function getImageStore(publicBaseUrl: string, env = process.env): ImageStore | null {
  if (override) return override;
  if (env.MEDIA_STORE === 'local') {
    if (env.NODE_ENV === 'production') {
      throw new Error('MEDIA_STORE=local keeps photos in memory and is not allowed in production');
    }
    return createLocalStore(env.PUBLIC_URL || publicBaseUrl);
  }
  if (cloudinaryConfigured(env)) return createCloudinaryStore(env);
  return null;
}
