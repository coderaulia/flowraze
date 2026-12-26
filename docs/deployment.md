# FlowRaze Deployment Guide

This guide covers deploying FlowRaze on a Linux VPS (Ubuntu 22.04) using PM2 for the backend and Nginx as the reverse proxy and frontend host.

For an optional serverless deployment on Cloudflare Workers and Pages, see [docs/deployment-cloudflare.md](./deployment-cloudflare.md).

## Prerequisites

Install the following on your server:

- Node.js 22.23.4+ or 24.22.1+ (LTS) — *Required: patches critical CVE-2026-111497 Brotli RCE & October 2026 security flaws*
- pnpm 8+
- PostgreSQL 14+
- Nginx
- PM2 — `pnpm add -g pm2`

### Security Advisory & Required Node.js Upgrades (October 2026)

All production nodes must run an updated Node.js runtime. Earlier versions (including all Node.js 18 and 20 builds which are EOL) are vulnerable to:
- **CVE-2026-111497 (High / "Node2Shell"):** Out-of-bounds write in Node's bundled Brotli decoder leading to Remote Code Execution (RCE) via untrusted compressed data.
- **CVE-2026-106069 & CVE-2026-105483 (High):** TLS certificate hostname verification bypasses via loose IP resolution or fullwidth unicode digits.
- **CVE-2026-105482 (High):** `dns.resolve` silent hostname truncation via NUL byte (`\0`) injection.
- **CVE-2026-105481 (Medium):** Keep-alive socket response race condition.

**Upgrading Node.js on Ubuntu/Debian:**

Via NodeSource (Node.js 24 LTS):
```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v # Verify version is >= v24.22.1
```

Or via NVM:
```bash
nvm install 24.22.1
nvm use 24.22.1
nvm alias default 24.22.1
```

**FlowRaze Application-Level Mitigations Active in Codebase:**
1. **Inbound Brotli Rejection:** Express middleware automatically rejects requests with `Content-Encoding: br` (or containing NUL characters) with HTTP `415 Unsupported Media Type`, and `express.json` is set to `inflate: false`.
2. **Outbound Brotli Disablement:** All outbound HTTP requests (webhooks, workflow automation calls, Midtrans API requests) explicitly send `Accept-Encoding: identity`, preventing rogue remote endpoints from returning Brotli payloads.
3. **Safe URL Validation:** All user-provided webhook and automation targets are sanitized using `requireSafeHttpUrl`, blocking NUL bytes (`\0`), fullwidth unicode characters, non-canonical IPv4 octal/hex notations, and loopback/cloud-metadata SSRF vectors.
4. **Socket Timeout Alignment:** Node HTTP server keep-alive timeouts are configured to `keepAliveTimeout = 65000` and `headersTimeout = 66000` (exceeding standard Nginx 60s proxy timeouts) to prevent keep-alive socket reuse race conditions.

## 1. Database Setup

```bash
sudo -u postgres psql
CREATE DATABASE flowraze;
CREATE USER flowraze_user WITH ENCRYPTED PASSWORD 'your_secure_password';
GRANT ALL PRIVILEGES ON DATABASE flowraze TO flowraze_user;
\q
```

## 2. Clone & Install

```bash
git clone <repository-url> /var/www/flowraze
cd /var/www/flowraze
pnpm install
```

## 3. Environment Variables

**Backend — `apps/api/.env`:**

```env
DATABASE_URL="postgresql://flowraze_user:your_secure_password@localhost:5432/flowraze"
JWT_SECRET="generate_a_secure_random_string"
PORT=3000
NODE_ENV=production
ALLOWED_ORIGINS="https://yourdomain.com,https://www.yourdomain.com"
APP_URL="https://yourdomain.com"

# Optional email delivery. Set RESEND_API_KEY (preferred) or SMTP_* below.
# In production, if no provider is configured, emails are not sent and a warning is logged.
# RESEND_API_KEY="re_your_api_key"
# EMAIL_FROM="noreply@yourdomain.com"
SMTP_HOST="smtp.example.com"
SMTP_PORT=587
SMTP_USER="smtp_user"
SMTP_PASS="smtp_password"
SMTP_FROM="noreply@yourdomain.com"

# Required for paid self-service checkout
MIDTRANS_SERVER_KEY="your_midtrans_server_key"
MIDTRANS_CLIENT_KEY="your_midtrans_client_key"
MIDTRANS_MERCHANT_ID="your_midtrans_merchant_id"
MIDTRANS_PRODUCTION="true"
```

**Frontend — `apps/web/.env`:**

```env
VITE_API_URL=https://api.yourdomain.com
```

## 4. Build

```bash
pnpm run build
```

Output: `apps/web/dist` (frontend), `apps/api/dist` (backend).

## 5. Database Migration

```bash
cd apps/api
pnpm run prisma:generate
pnpm run prisma:deploy
pnpm run prisma:seed   # optional, fresh installs only
```

For a fresh production install, seed data creates demo users and sample companies. Skip `pnpm run prisma:seed` when deploying to a real customer database unless you intentionally want the demo records.

## 6. Start the Backend

```bash
cd /var/www/flowraze/apps/api
pm2 start dist/index.js --name "flowraze-api"
pm2 save
pm2 startup
```

## 7. Configure Nginx

Create `/etc/nginx/sites-available/flowraze`:

```nginx
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;

    root /var/www/flowraze/apps/web/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
}

server {
    listen 80;
    server_name api.yourdomain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

The API trusts `X-Forwarded-For` only from loopback, so Nginx must run on the same host as the API. Without this header, all users share one login rate limit. If the proxy runs elsewhere, change `trust proxy` in `apps/api/src/app.ts`.

Enable and restart:

```bash
sudo ln -s /etc/nginx/sites-available/flowraze /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

## 8. Putting the VPS Behind Cloudflare's Proxy (Optional)

If your VPS sits behind Cloudflare's orange-cloud proxy, Nginx sees Cloudflare's edge IPs instead of end-user IPs. Without restoring the original visitor IP, all users collapse onto Cloudflare's IP ranges and share auth rate limits.

1. Create `/etc/nginx/conf.d/cloudflare-realip.conf` using the current IPv4 and IPv6 ranges published at [https://www.cloudflare.com/ips](https://www.cloudflare.com/ips) (`https://www.cloudflare.com/ips-v4` and `https://www.cloudflare.com/ips-v6`):

```nginx
# Cloudflare IPv4 & IPv6 ranges — keep in sync with https://www.cloudflare.com/ips
set_real_ip_from 173.245.48.0/20;
set_real_ip_from 103.21.244.0/22;
set_real_ip_from 103.22.200.0/22;
set_real_ip_from 103.31.4.0/22;
set_real_ip_from 141.101.64.0/18;
set_real_ip_from 108.162.192.0/18;
set_real_ip_from 190.93.240.0/20;
set_real_ip_from 188.114.96.0/20;
set_real_ip_from 197.234.240.0/22;
set_real_ip_from 198.41.128.0/17;
set_real_ip_from 162.158.0.0/15;
set_real_ip_from 104.16.0.0/13;
set_real_ip_from 104.24.0.0/14;
set_real_ip_from 172.64.0.0/13;
set_real_ip_from 131.0.72.0/22;
set_real_ip_from 2400:cb00::/32;
set_real_ip_from 2606:4700::/32;
set_real_ip_from 2803:f800::/32;
set_real_ip_from 2405:b500::/32;
set_real_ip_from 2405:8100::/32;
set_real_ip_from 2a06:98c0::/29;
set_real_ip_from 2c0f:f248::/32;

real_ip_header CF-Connecting-IP;
```

2. Firewall inbound TCP ports **80** and **443** on the VPS (via UFW, iptables, or your VPS provider's cloud firewall) so **only** Cloudflare's published IP ranges can reach Nginx directly. Otherwise, attackers can bypass Cloudflare and spoof `CF-Connecting-IP`.
3. Test and reload Nginx (`sudo nginx -t && sudo systemctl reload nginx`). Because Nginx runs on loopback and forwards the restored `$remote_addr` in `X-Forwarded-For`, Express's `trust proxy: 'loopback'` continues to key rate limits on the real client IP.

## 9. HTTPS (Recommended)

Use Certbot to issue Let's Encrypt certificates for both domains:

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com -d api.yourdomain.com
```

## 10. Post-Deploy Checks

```bash
curl https://api.yourdomain.com/api/health
pm2 status flowraze-api
pm2 logs flowraze-api --lines 100
```

Then verify login, company onboarding, admin billing, Midtrans checkout/config, invite email delivery, and CSV/PDF exports from the browser.
