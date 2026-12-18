import {
  formatCloudinaryImageUrl,
  getCloudinaryCloudName,
  getDefaultCloudinaryProductImageUrl,
  isCloudinaryUrl,
  resolveCloudinaryProductGallery,
  resolveCloudinaryProductThumbnail
} from './cloudinary.util';

describe('cloudinary.util', () => {
  const cloudName = getCloudinaryCloudName();
  const sampleCloudinaryUrl = `https://res.cloudinary.com/${cloudName}/image/upload/v1797424303/products/iphone-16-pro-max-hero.jpg`;

  it('accepts valid Cloudinary URLs for this account only', () => {
    expect(isCloudinaryUrl(sampleCloudinaryUrl)).toBeTrue();
    expect(isCloudinaryUrl('https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5')).toBeFalse();
    expect(isCloudinaryUrl('https://res.cloudinary.com/other-cloud/image/upload/test.jpg')).toBeFalse();
    expect(isCloudinaryUrl('')).toBeFalse();
  });

  it('optimizes un-transformed Cloudinary URLs with f_auto,q_auto and injects responsive width when requested', () => {
    const optimized = formatCloudinaryImageUrl(sampleCloudinaryUrl);
    expect(optimized).toContain('/image/upload/f_auto,q_auto/v1797424303/products/iphone-16-pro-max-hero.jpg');
    expect(formatCloudinaryImageUrl(optimized, { width: 480 })).toContain(
      '/image/upload/f_auto,q_auto,w_480,c_limit/v1797424303/products/iphone-16-pro-max-hero.jpg'
    );
    expect(formatCloudinaryImageUrl('https://images.unsplash.com/photo-123')).toBe('');
  });

  it('falls back to Cloudinary default image when only Unsplash or non-Cloudinary URLs are present', () => {
    const defaultUrl = getDefaultCloudinaryProductImageUrl();
    expect(defaultUrl).toContain(`https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto/main-sample.png`);

    const gallery = resolveCloudinaryProductGallery(
      ['https://images.unsplash.com/photo-1', 'https://images.unsplash.com/photo-2'],
      'https://images.unsplash.com/thumb'
    );
    expect(gallery).toEqual([defaultUrl]);
    expect(resolveCloudinaryProductThumbnail('https://images.unsplash.com/thumb')).toBe(defaultUrl);
  });

  it('preserves and deduplicates valid Cloudinary gallery URLs while stripping non-Cloudinary URLs', () => {
    const detailUrl = `https://res.cloudinary.com/${cloudName}/image/upload/v1797424304/products/iphone-16-pro-max-detail.jpg`;
    const gallery = resolveCloudinaryProductGallery(
      [sampleCloudinaryUrl, 'https://images.unsplash.com/unwanted', detailUrl],
      sampleCloudinaryUrl
    );
    expect(gallery.length).toBe(2);
    expect(gallery.every(url => url.startsWith(`https://res.cloudinary.com/${cloudName}/`))).toBeTrue();
  });
});
