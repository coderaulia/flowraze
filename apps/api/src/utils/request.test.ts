import assert from 'node:assert/strict';
import test from 'node:test';
import { AppError } from '../middleware/errorHandler.js';
import {
  optionalDate,
  optionalEmail,
  optionalEnum,
  optionalUrl,
  requireEmail,
  requireObjectBody,
  requireSafeHttpUrl,
  requireString,
} from './request.js';

test('requireObjectBody rejects arrays and empty values', () => {
  assert.throws(() => requireObjectBody(null), AppError);
  assert.throws(() => requireObjectBody([]), AppError);
  assert.deepEqual(requireObjectBody({ name: 'FlowRaze' }), { name: 'FlowRaze' });
});

test('requireString trims and rejects blank values', () => {
  assert.equal(requireString({ email: ' admin@flowraze.com ' }, 'email'), 'admin@flowraze.com');
  assert.throws(() => requireString({ email: '' }, 'email'), AppError);
});

test('optionalEnum validates known values', () => {
  const parseRole = optionalEnum(['admin', 'staff'] as const, 'Role');

  assert.equal(parseRole('admin'), 'admin');
  assert.equal(parseRole(undefined), undefined);
  assert.throws(() => parseRole('owner'), AppError);
});

test('optionalDate accepts ISO strings and clears empty values', () => {
  assert.equal(optionalDate(''), null);
  assert.equal(optionalDate(undefined), undefined);
  assert.equal(optionalDate('2026-05-09') instanceof Date, true);
  assert.throws(() => optionalDate('not-a-date'), AppError);
});

test('requireEmail and optionalEmail validate format', () => {
  assert.equal(requireEmail({ email: 'USER@example.COM ' }, 'email'), 'user@example.com');
  assert.throws(() => requireEmail({ email: 'invalid-email' }, 'email'), AppError);
  assert.equal(optionalEmail(''), undefined);
  assert.equal(optionalEmail('test@flowraze.com'), 'test@flowraze.com');
  assert.throws(() => optionalEmail('not_an_email'), AppError);
});

test('requireSafeHttpUrl rejects NUL character truncation attacks (CVE-2026-105482)', () => {
  // dns.resolve NUL character truncation vulnerability
  assert.throws(() => requireSafeHttpUrl('https://example.com\0.attacker.com'), (err: AppError) => {
    return err.statusCode === 400 && err.message.includes('null byte');
  });
  assert.throws(() => requireSafeHttpUrl('https://example.com%00.attacker.com'), (err: AppError) => {
    return err.statusCode === 400 && err.message.includes('null byte');
  });
});

test('requireSafeHttpUrl rejects fullwidth characters and digits (CVE-2026-105483)', () => {
  // Fullwidth digits e.g. １２７.０.０.１ (U+FF10-U+FF19) used to bypass TLS hostname validation
  const fullwidthUrl = 'https://\uFF11\uFF12\uFF17.0.0.1/webhook';
  assert.throws(() => requireSafeHttpUrl(fullwidthUrl), (err: AppError) => {
    return err.statusCode === 400 && err.message.includes('fullwidth');
  });

  const fullwidthDomain = 'https://\uFF45xample.com/webhook';
  assert.throws(() => requireSafeHttpUrl(fullwidthDomain), (err: AppError) => {
    return err.statusCode === 400 && err.message.includes('fullwidth');
  });
});

test('requireSafeHttpUrl rejects cloud metadata and invalid IPv4 formats (CVE-2026-106069)', () => {
  // Cloud metadata endpoint
  assert.throws(() => requireSafeHttpUrl('http://169.254.169.254/latest/meta-data/'), (err: AppError) => {
    return err.statusCode === 400 && err.message.includes('not permitted');
  });

  // Non-canonical IPv4 with leading zeros (octal notation)
  assert.throws(() => requireSafeHttpUrl('http://0177.0.0.1/hook'), (err: AppError) => {
    return err.statusCode === 400 && err.message.includes('IPv4');
  });

  // Out of range IPv4
  assert.throws(() => requireSafeHttpUrl('http://999.0.0.1/hook'), (err: AppError) => {
    return err.statusCode === 400 && err.message.includes('IPv4');
  });

  // Invalid protocol
  assert.throws(() => requireSafeHttpUrl('javascript:alert(1)'), (err: AppError) => {
    return err.statusCode === 400 && err.message.includes('http');
  });
  assert.throws(() => requireSafeHttpUrl('file:///etc/passwd'), (err: AppError) => {
    return err.statusCode === 400 && err.message.includes('http');
  });
});

test('requireSafeHttpUrl and optionalUrl accept valid URLs', () => {
  assert.equal(requireSafeHttpUrl('https://api.example.com/webhook'), 'https://api.example.com/webhook');
  assert.equal(optionalUrl('http://example.com:8080/callback'), 'http://example.com:8080/callback');
  assert.equal(optionalUrl(''), undefined);
  assert.equal(optionalUrl(undefined), undefined);
});
