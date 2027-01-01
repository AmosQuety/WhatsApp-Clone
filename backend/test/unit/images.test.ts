/**
 * The Cloudinary store, with the Cloudinary SDK replaced by a fake so no real
 * account is needed. Checks what we send and what we hand back.
 */
const uploadStream = jest.fn();
const config = jest.fn();
jest.mock('cloudinary', () => ({
  v2: { config: (...a: any[]) => config(...a), uploader: { upload_stream: (...a: any[]) => uploadStream(...a) } },
}));

import {
  InvalidImageError,
  MAX_IMAGE_SIDE,
  cloudinaryConfigured,
  createCloudinaryStore,
  getImageStore,
  setImageStore,
} from '../../src/services/images';

const env = {
  CLOUDINARY_CLOUD_NAME: 'demo-cloud',
  CLOUDINARY_API_KEY: 'key',
  CLOUDINARY_API_SECRET: 'secret',
} as NodeJS.ProcessEnv;

function fakeUpload(result: any, error: any = null) {
  uploadStream.mockImplementation((_opts: any, cb: any) => ({
    end: (buf: Buffer) => cb(error, result ? { ...result, bytes: buf.length } : undefined),
  }));
}

describe('choosing a store', () => {
  afterEach(() => setImageStore(null));

  it('knows when Cloudinary is set up', () => {
    expect(cloudinaryConfigured(env)).toBe(true);
    expect(cloudinaryConfigured({ CLOUDINARY_URL: 'cloudinary://k:s@c' } as any)).toBe(true);
    expect(cloudinaryConfigured({ CLOUDINARY_CLOUD_NAME: 'x' } as any)).toBe(false);
  });

  it('uses Cloudinary when configured, local only when asked, and nothing otherwise', () => {
    expect(getImageStore('http://x', env)?.name).toBe('cloudinary');
    expect(getImageStore('http://x', { MEDIA_STORE: 'local' } as any)?.name).toBe('local');
    expect(getImageStore('http://x', {} as any)).toBeNull();
  });

  it('refuses the in-memory store in production', () => {
    expect(() => getImageStore('http://x', { MEDIA_STORE: 'local', NODE_ENV: 'production' } as any)).toThrow(/production/);
  });
});

describe('Cloudinary store', () => {
  beforeEach(() => {
    uploadStream.mockReset();
    config.mockReset();
  });

  it('configures the SDK with the secret on the server only', () => {
    createCloudinaryStore(env);
    expect(config).toHaveBeenCalledWith({ cloud_name: 'demo-cloud', api_key: 'key', api_secret: 'secret', secure: true });
  });

  it('uploads into the right folder under a random name, capped at 2048px, and returns the https address', async () => {
    fakeUpload({ secure_url: 'https://res.cloudinary.com/demo-cloud/image/upload/v1/prism/groups/g1/abc.png', public_id: 'prism/groups/g1/abc' });
    const saved = await createCloudinaryStore(env).save(Buffer.from('img'), { folder: 'groups/g1', mimeType: 'image/png' });

    const [opts] = uploadStream.mock.calls[0];
    expect(opts.folder).toBe('prism/groups/g1');
    expect(opts.resource_type).toBe('image');
    expect(opts.public_id).toMatch(/^[0-9a-f]{32}$/);
    expect(opts.overwrite).toBe(false);
    expect(opts.transformation).toEqual([{ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE, crop: 'limit' }]);
    expect(saved).toEqual({
      url: 'https://res.cloudinary.com/demo-cloud/image/upload/v1/prism/groups/g1/abc.png',
      id: 'prism/groups/g1/abc',
    });
  });

  it('uses CLOUDINARY_FOLDER as the top folder when set', async () => {
    fakeUpload({ secure_url: 'https://x', public_id: 'p' });
    await createCloudinaryStore({ ...env, CLOUDINARY_FOLDER: '/prism-dev/' }).save(Buffer.from('i'), { folder: 'status/u', mimeType: 'image/jpeg' });
    expect(uploadStream.mock.calls[0][0].folder).toBe('prism-dev/status/u');
  });

  it('recognises a file that is not really an image', async () => {
    fakeUpload(null, { message: 'Invalid image file', http_code: 400 });
    await expect(createCloudinaryStore(env).save(Buffer.from('i'), { folder: 'f', mimeType: 'image/png' })).rejects.toBeInstanceOf(InvalidImageError);
  });

  it('does not blame the file for other Cloudinary 400s', async () => {
    const error = { message: 'Invalid transformation', http_code: 400 };
    fakeUpload(null, error);
    await expect(createCloudinaryStore(env).save(Buffer.from('i'), { folder: 'f', mimeType: 'image/png' })).rejects.toBe(error);
  });

  it('passes Cloudinary errors on', async () => {
    fakeUpload(null, new Error('Invalid API key'));
    await expect(createCloudinaryStore(env).save(Buffer.from('i'), { folder: 'f', mimeType: 'image/png' })).rejects.toThrow('Invalid API key');
  });
});
