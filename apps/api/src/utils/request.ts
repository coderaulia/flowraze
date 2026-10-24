import { AppError } from '../middleware/errorHandler.js';

export function requireObjectBody(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError(400, 'Request body must be an object');
  }

  return value as Record<string, unknown>;
}

export function requireAtLeastOneField(
  data: Record<string, unknown>,
  message = 'At least one field is required'
) {
  if (Object.keys(data).length === 0) {
    throw new AppError(400, message);
  }
}

export function setIfPresent(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  key: string,
  transform?: (value: unknown) => unknown
) {
  if (!Object.prototype.hasOwnProperty.call(source, key)) {
    return;
  }

  const value = source[key];
  target[key] = transform ? transform(value) : value;
}

export function requireString(
  source: Record<string, unknown>,
  key: string,
  label = key
) {
  const value = source[key];

  if (typeof value !== 'string' || value.trim() === '') {
    throw new AppError(400, `${label} is required`);
  }

  return value.trim();
}

export function optionalString(value: unknown) {
  if (value === undefined || value === null) {
    return value;
  }

  if (typeof value !== 'string') {
    throw new AppError(400, 'Value must be a string');
  }

  return value;
}

export function optionalNonEmptyString(value: unknown) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new AppError(400, 'Value must be a non-empty string');
  }

  return value.trim();
}

export function requireNumber(
  source: Record<string, unknown>,
  key: string,
  label = key
) {
  const value = source[key];
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value)
        : Number.NaN;

  if (!Number.isFinite(parsed)) {
    throw new AppError(400, `${label} must be a number`);
  }

  return parsed;
}

export function optionalNumber(value: unknown) {
  if (value === undefined || value === null || value === '') {
    return value === null ? null : undefined;
  }

  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value)
        : Number.NaN;

  if (!Number.isFinite(parsed)) {
    throw new AppError(400, 'Value must be a number');
  }

  return parsed;
}

export function optionalEnum<T extends string>(
  values: readonly T[],
  label: string
) {
  return (value: unknown): T | undefined => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }

    if (typeof value !== 'string' || !values.includes(value as T)) {
      throw new AppError(400, `${label} is invalid`);
    }

    return value as T;
  };
}

export function requireEnum<T extends string>(
  source: Record<string, unknown>,
  key: string,
  values: readonly T[],
  label = key
) {
  const value = optionalEnum(values, label)(source[key]);

  if (!value) {
    throw new AppError(400, `${label} is required`);
  }

  return value;
}

export function optionalDate(value: unknown): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null || value === '') {
    return null;
  }

  if (typeof value !== 'string' && !(value instanceof Date)) {
    throw new AppError(400, 'Date value must be a string');
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(400, 'Invalid date value');
  }

  return date;
}

export function requiredDate(value: unknown): Date {
  if (value === null || value === '') {
    throw new AppError(400, 'Date value is required');
  }

  const date = optionalDate(value);
  if (!date) {
    throw new AppError(400, 'Date value is required');
  }

  return date;
}

// ─── Email & URL Validators ──────────────────────────────────────────────────

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Reject fullwidth unicode chars (U+FF01 to U+FF5E) which cause TLS hostname bypasses (CVE-2026-105483)
const FULLWIDTH_REGEX = /[\uFF01-\uFF5E]/;

function hasControlCharacters(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if ((code >= 0 && code <= 31) || code === 127) {
      return true;
    }
  }
  return false;
}

export interface SafeUrlOptions {
  allowLocalhost?: boolean;
}

export function requireEmail(
  source: Record<string, unknown>,
  key: string,
  label = key
): string {
  const value = requireString(source, key, label).toLowerCase();

  if (!EMAIL_REGEX.test(value)) {
    throw new AppError(400, `${label} must be a valid email address`);
  }

  return value;
}

export function optionalEmail(value: unknown, label = 'Email'): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new AppError(400, `${label} must be a string`);
  }

  const trimmed = value.trim().toLowerCase();
  if (!EMAIL_REGEX.test(trimmed)) {
    throw new AppError(400, `${label} must be a valid email address`);
  }

  return trimmed;
}

export function validateSafeUrl(urlString: string, label = 'URL', options: SafeUrlOptions = {}): string {
  if (typeof urlString !== 'string' || !urlString.trim()) {
    throw new AppError(400, `${label} is required`);
  }

  const trimmed = urlString.trim();

  // Guard against NUL byte truncation in dns.resolve (CVE-2026-105482)
  if (trimmed.includes('\0') || trimmed.toLowerCase().includes('%00')) {
    throw new AppError(400, `${label} contains invalid null byte characters`);
  }

  // Guard against TLS certificate hostname bypass via fullwidth characters/digits (CVE-2026-105483)
  if (FULLWIDTH_REGEX.test(trimmed)) {
    throw new AppError(400, `${label} contains invalid fullwidth characters`);
  }

  // Guard against control character injection
  if (hasControlCharacters(trimmed)) {
    throw new AppError(400, `${label} contains invalid control characters`);
  }

  // Check for non-canonical IPv4 notation (e.g. leading zeros 0177.0.0.1 or hex 0x7f.0.0.1) before URL normalizes it (CVE-2026-106069)
  const hostMatch = trimmed.match(/^https?:\/\/([^/?#:]+)/i);
  const rawHost = hostMatch?.[1];
  if (rawHost) {
    const hostParts = rawHost.split('.');
    if (hostParts.length === 4 && hostParts.every((p) => /^\d+$/.test(p))) {
      if (hostParts.some((p) => p.length > 1 && p.startsWith('0'))) {
        throw new AppError(400, `${label} has invalid non-canonical IPv4 representation`);
      }
      if (hostParts.some((p) => Number(p) > 255)) {
        throw new AppError(400, `${label} has invalid IPv4 address`);
      }
    }
    if (rawHost.startsWith('0x') || rawHost.includes('.0x')) {
      throw new AppError(400, `${label} has invalid non-canonical IPv4 representation`);
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError(400, `${label} must be a valid URL`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError(400, `${label} must use http or https protocol`);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) {
    throw new AppError(400, `${label} must include a valid host`);
  }

  // Guard against non-canonical IPv4 representations (octal, hex, dword) and SSRF targets (CVE-2026-106069)
  const isDev = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
  const allowLocal = options.allowLocalhost ?? isDev;

  const isLocalhost =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.localhost');

  const isCloudMetadata = hostname === '169.254.169.254' || hostname === 'metadata.google.internal';

  if (isCloudMetadata) {
    throw new AppError(400, `${label} target is not permitted`);
  }

  if (isLocalhost && !allowLocal) {
    throw new AppError(400, `${label} cannot point to a loopback address in production`);
  }

  // Check for non-canonical IPv4 notation (e.g. leading zeros 0177.0.0.1 or 0x7f.0.0.1)
  const parts = hostname.split('.');
  if (parts.length === 4 && parts.every((p) => /^\d+$/.test(p))) {
    // If any part has a leading zero but is longer than 1 char (e.g. "01" or "00"), it's ambiguous/octal
    if (parts.some((p) => p.length > 1 && p.startsWith('0'))) {
      throw new AppError(400, `${label} has invalid non-canonical IPv4 representation`);
    }
    // Check range 0-255
    if (parts.some((p) => Number(p) > 255)) {
      throw new AppError(400, `${label} has invalid IPv4 address`);
    }
  }

  return parsed.toString();
}

export function requireSafeHttpUrl(value: unknown, label = 'URL', options?: SafeUrlOptions): string {
  if (typeof value !== 'string') {
    throw new AppError(400, `${label} must be a string`);
  }
  return validateSafeUrl(value, label, options);
}

export function optionalUrl(value: unknown, label = 'URL', options?: SafeUrlOptions): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new AppError(400, `${label} must be a string`);
  }

  return validateSafeUrl(value, label, options);
}
