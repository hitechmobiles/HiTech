import { environment } from '../../../environments/environment';

const DEFAULT_CLOUD_NAME = 'vvhl0lp8';
const DEFAULT_PRODUCT_IMAGE_PUBLIC_ID = 'main-sample.png';

/**
 * Tiny offline safety-net placeholder used strictly if browser network/CDN fails in <img> onerror.
 */
export const OFFLINE_SVG_DATA_URI =
  'data:image/svg+xml;charset=UTF-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" fill="none">' +
      '<rect width="400" height="400" rx="28" fill="#0f172a"/>' +
      '<rect x="135" y="70" width="130" height="260" rx="22" stroke="#38bdf8" stroke-width="6" fill="#1e293b"/>' +
      '<circle cx="200" cy="304" r="7" fill="#38bdf8"/>' +
      '<text x="200" y="205" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="18" font-weight="bold">HiTech</text>' +
    '</svg>'
  );

/**
 * Returns the active Cloudinary cloud name, falling back safely to the project default.
 */
export function getCloudinaryCloudName(): string {
  const configured = (environment?.cloudinary?.cloudName || '').trim();
  return configured || DEFAULT_CLOUD_NAME;
}

/**
 * Returns the Cloudinary-hosted default product image URL (optimized with f_auto,q_auto).
 */
export function getDefaultCloudinaryProductImageUrl(): string {
  const cloudName = getCloudinaryCloudName();
  return `https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto/${DEFAULT_PRODUCT_IMAGE_PUBLIC_ID}`;
}

/**
 * Returns true strictly for valid Cloudinary delivery URLs (blocking third-party / Unsplash URLs).
 */
export function isCloudinaryUrl(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('https://res.cloudinary.com/') && !trimmed.startsWith('http://res.cloudinary.com/')) {
    return false;
  }
  const cloudName = getCloudinaryCloudName();
  return trimmed.includes(`res.cloudinary.com/${cloudName}/`);
}

/**
 * Optimizes a valid Cloudinary URL with f_auto,q_auto and optional responsive dimensions.
 * Injects width/height/crop cleanly even when f_auto,q_auto is already present on the URL.
 * Returns empty string if URL is not from Cloudinary.
 */
export function formatCloudinaryImageUrl(
  url?: string | null,
  options: { width?: number; height?: number; crop?: string; quality?: string } = {}
): string {
  if (!isCloudinaryUrl(url)) return '';
  const normalized = url.trim().replace(/^http:\/\//i, 'https://');

  const uploadMarker = '/image/upload/';
  const uploadIdx = normalized.indexOf(uploadMarker);
  if (uploadIdx === -1) return normalized;

  const afterUpload = normalized.slice(uploadIdx + uploadMarker.length);
  const firstSegment = afterUpload.split('/')[0] || '';
  const restAfterFirstSegment = afterUpload.includes('/')
    ? afterUpload.slice(afterUpload.indexOf('/'))
    : '';

  const hasAnyTransform =
    firstSegment.includes('f_') ||
    firstSegment.includes('q_') ||
    firstSegment.includes('w_') ||
    firstSegment.includes('h_') ||
    firstSegment.includes('c_');

  const hasDimensionTransform =
    firstSegment.includes('w_') ||
    firstSegment.includes('h_') ||
    firstSegment.includes('c_');

  const quality = options.quality || 'auto';
  const widthPart = options.width ? `,w_${options.width}` : '';
  const heightPart = options.height ? `,h_${options.height}` : '';
  const cropPart = options.width || options.height ? `,c_${options.crop || 'limit'}` : '';

  if (hasAnyTransform) {
    if ((options.width || options.height) && !hasDimensionTransform) {
      const mergedTransform = `${firstSegment}${widthPart}${heightPart}${cropPart}`;
      return `${normalized.slice(0, uploadIdx + uploadMarker.length)}${mergedTransform}${restAfterFirstSegment}`;
    }
    if (options.width && firstSegment.includes('w_')) {
      const updatedTransform = firstSegment.replace(/w_\d+/, `w_${options.width}`);
      return `${normalized.slice(0, uploadIdx + uploadMarker.length)}${updatedTransform}${restAfterFirstSegment}`;
    }
    return normalized;
  }

  const transform = `f_auto,q_${quality}${widthPart}${heightPart}${cropPart}`;
  return normalized.replace(uploadMarker, `${uploadMarker}${transform}/`);
}

/**
 * Filters product image candidates strictly to Cloudinary URLs.
 * If none are Cloudinary URLs, returns the single Cloudinary default image (`main-sample.png`).
 */
export function resolveCloudinaryProductGallery(
  galleryUrls?: Array<string | null | undefined>,
  primaryUrl?: string | null,
  options: { width?: number; height?: number; crop?: string; quality?: string } = {}
): string[] {
  const candidates: string[] = [];
  if (primaryUrl) candidates.push(primaryUrl);
  if (Array.isArray(galleryUrls)) {
    candidates.push(...(galleryUrls.filter(Boolean) as string[]));
  }

  const seen = new Set<string>();
  const resolved: string[] = [];

  for (const candidate of candidates) {
    if (!isCloudinaryUrl(candidate)) continue;
    const optimized = formatCloudinaryImageUrl(candidate, options);
    if (optimized && !seen.has(optimized)) {
      seen.add(optimized);
      resolved.push(optimized);
    }
  }

  if (resolved.length === 0) {
    const defaultUrl = getDefaultCloudinaryProductImageUrl();
    return [formatCloudinaryImageUrl(defaultUrl, options) || defaultUrl];
  }

  return resolved;
}

/**
 * Resolves a single product thumbnail strictly from Cloudinary, defaulting to Cloudinary `main-sample.png`.
 */
export function resolveCloudinaryProductThumbnail(
  primaryUrl?: string | null,
  galleryUrls?: Array<string | null | undefined>,
  options: { width?: number; height?: number; crop?: string; quality?: string } = {}
): string {
  const gallery = resolveCloudinaryProductGallery(galleryUrls, primaryUrl, options);
  return gallery[0];
}
