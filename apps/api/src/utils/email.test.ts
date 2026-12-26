import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendEmail, sendPasswordResetEmail } from './email.js';

const ENV_KEYS = [
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'SMTP_FROM',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'NODE_ENV',
] as const;

function withEnv(overrides: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>>, fn: () => Promise<void>) {
  return async () => {
    const saved: Record<string, string | undefined> = {};
    for (const key of ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
    for (const [key, value] of Object.entries(overrides)) {
      if (value !== undefined) {
        process.env[key] = value;
      }
    }

    try {
      await fn();
    } finally {
      for (const key of ENV_KEYS) {
        if (saved[key] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = saved[key];
        }
      }
    }
  };
}

test(
  'sendEmail uses Resend REST API with expected request shape and takes precedence over SMTP',
  withEnv(
    {
      RESEND_API_KEY: 're_test_secret_key_12345',
      SMTP_FROM: 'FlowRaze <noreply@flowraze.example>',
      // Also set SMTP vars to verify Resend takes precedence
      SMTP_HOST: 'smtp.invalid.local',
      SMTP_USER: 'smtp-user',
      SMTP_PASS: 'smtp-pass',
    },
    async () => {
      const originalFetch = globalThis.fetch;
      let capturedUrl: string | undefined;
      let capturedInit: RequestInit | undefined;

      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        capturedUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        capturedInit = init;
        return new Response(JSON.stringify({ id: 'email_123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof fetch;

      try {
        await sendEmail({
          to: 'user@example.com',
          subject: 'Hello FlowRaze',
          html: '<p>Test message</p>',
        });

        assert.equal(capturedUrl, 'https://api.resend.com/emails');
        assert.equal(capturedInit?.method, 'POST');
        assert.ok(capturedInit?.signal instanceof AbortSignal, 'must pass an AbortSignal timeout');

        const headers = capturedInit?.headers as Record<string, string>;
        assert.equal(headers.Authorization, 'Bearer re_test_secret_key_12345');
        assert.equal(headers['Content-Type'], 'application/json');
        assert.equal(headers['Accept-Encoding'], 'identity');

        const parsedBody = JSON.parse(String(capturedInit?.body)) as {
          from: string;
          to: string[];
          subject: string;
          html: string;
        };
        assert.deepEqual(parsedBody, {
          from: 'FlowRaze <noreply@flowraze.example>',
          to: ['user@example.com'],
          subject: 'Hello FlowRaze',
          html: '<p>Test message</p>',
        });
      } finally {
        globalThis.fetch = originalFetch;
      }
    }
  )
);

test(
  'sendEmail throws sanitized error on non-2xx Resend response without leaking key or body',
  withEnv(
    {
      RESEND_API_KEY: 're_super_secret_api_key_999',
      EMAIL_FROM: 'noreply@flowraze.example',
    },
    async () => {
      const originalFetch = globalThis.fetch;
      const secretToken = 'reset-token-sensitive-xyz';

      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            message: 'Echoed secret re_super_secret_api_key_999 and reset-token-sensitive-xyz',
          }),
          { status: 422, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch;

      try {
        await assert.rejects(
          () =>
            sendPasswordResetEmail(
              'victim@example.com',
              secretToken,
              `https://app.example.com/login?token=${secretToken}`
            ),
          (error: unknown) => {
            assert.ok(error instanceof Error);
            assert.match(error.message, /422/);
            assert.ok(!error.message.includes('re_super_secret_api_key_999'), 'error must not leak API key');
            assert.ok(!error.message.includes(secretToken), 'error must not leak reset token');
            assert.ok(!error.message.includes('victim@example.com'), 'error must not leak recipient');
            assert.ok(!error.message.includes('Reset Your FlowRaze Password'), 'error must not leak body');
            return true;
          }
        );
      } finally {
        globalThis.fetch = originalFetch;
      }
    }
  )
);

test(
  'sendEmail redacts recipient, body, and token in production no-provider fallback',
  withEnv(
    {
      NODE_ENV: 'production',
    },
    async () => {
      const originalWarn = console.warn;
      const originalLog = console.log;
      const warnings: string[] = [];
      const logs: string[] = [];

      console.warn = (...args: unknown[]) => {
        warnings.push(args.map(String).join(' '));
      };
      console.log = (...args: unknown[]) => {
        logs.push(args.map(String).join(' '));
      };

      const secretToken = 'prod-reset-token-98765';
      const recipient = 'ceo@company.example';

      try {
        await sendPasswordResetEmail(
          recipient,
          secretToken,
          `https://app.example.com/login?token=${secretToken}`
        );

        assert.equal(logs.length, 0, 'production fallback must not console.log email contents');
        assert.equal(warnings.length, 1, 'production fallback must log a single warning');

        const warningText = warnings[0] ?? '';
        assert.match(warningText, /no email provider configured/i);
        assert.ok(!warningText.includes(recipient), 'warning must not include recipient');
        assert.ok(!warningText.includes(secretToken), 'warning must not include reset token');
        assert.ok(!warningText.includes('Reset Your FlowRaze Password'), 'warning must not include email body');
      } finally {
        console.warn = originalWarn;
        console.log = originalLog;
      }
    }
  )
);

test(
  'sendEmail logs fallback message in non-production when no provider is configured',
  withEnv(
    {
      NODE_ENV: 'development',
    },
    async () => {
      const originalLog = console.log;
      const logs: string[] = [];
      console.log = (...args: unknown[]) => {
        logs.push(args.map(String).join(' '));
      };

      try {
        await sendEmail({
          to: 'dev@example.com',
          subject: 'Dev Test',
          html: '<p>Dev Body</p>',
        });

        const combined = logs.join('\n');
        assert.match(combined, /dev@example\.com/);
        assert.match(combined, /Dev Test/);
        assert.match(combined, /Dev Body/);
      } finally {
        console.log = originalLog;
      }
    }
  )
);
