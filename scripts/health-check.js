/**
 * Third-Party Service Health Check & Keep-Alive Script
 * - Performs a live PostgreSQL query on Supabase to reset the 7-day free-tier pause timer.
 * - Verifies Resend API key validity (read-only /domains endpoint).
 * - Verifies Cloudinary CDN ping and live Vercel endpoints.
 *
 * Usage: node scripts/health-check.js [--strict]
 */
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

function loadLocalEnv() {
  const root = path.join(__dirname, '..');
  for (const envFile of ['.env', '.env.local']) {
    const fullPath = path.join(root, envFile);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx > 0) {
          const key = trimmed.slice(0, eqIdx).trim();
          const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
          if (!process.env[key]) {
            process.env[key] = val;
          }
        }
      }
    }
  }
}

loadLocalEnv();

const strict = process.argv.includes('--strict');
let hasCriticalFailure = false;

async function checkSupabaseDirect() {
  const rawUrl = (process.env.SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();

  if (!rawUrl || !anonKey) {
    console.log('[Supabase] Notice: SUPABASE_URL or SUPABASE_ANON_KEY not set. Checking via Vercel /api/health fallback...');
    if (strict) hasCriticalFailure = true;
    return false;
  }

  const formattedUrl = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}.supabase.co`;
  try {
    const client = createClient(formattedUrl, anonKey, { auth: { persistSession: false } });
    const [{ data, error }, offersRes] = await Promise.all([
      client.from('products').select('id, product_images(id)').limit(3),
      client.from('offers').select('id', { count: 'exact', head: true })
    ]);

    if (error) {
      console.error(`[Supabase] ERROR: Query failed (${error.message}). Check RLS or project status.`);
      hasCriticalFailure = true;
      return false;
    }
    console.log(`[Supabase] OK: Connected to ${formattedUrl} (${data?.length ?? 0} sample products, ${offersRes.count ?? 0} active offers).`);
    return true;
  } catch (err) {
    console.error(`[Supabase] ERROR: Unreachable (${err?.message || err}). Project may be paused in Supabase Dashboard.`);
    hasCriticalFailure = true;
    return false;
  }
}

async function checkResendDirect() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    console.log('[Resend] Notice: RESEND_API_KEY not set in environment/secrets. Skipping direct key check.');
    return;
  }

  try {
    const res = await fetch('https://api.resend.com/domains', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body?.message) msg = body.message;
      } catch {}
      console.error(`[Resend] ERROR: API key check failed (${msg}). Rotate RESEND_API_KEY immediately.`);
      hasCriticalFailure = true;
      return;
    }
    const data = await res.json();
    console.log(`[Resend] OK: API key valid (${Array.isArray(data?.data) ? data.data.length : 0} domain(s) configured).`);
  } catch (err) {
    console.error(`[Resend] ERROR: Network error (${err?.message || err}).`);
    hasCriticalFailure = true;
  }
}

async function checkCloudinaryDirect() {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  if (!cloudName) {
    console.log('[Cloudinary] Notice: CLOUDINARY_CLOUD_NAME not set. Skipping direct CDN check.');
    return;
  }

  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/ping`);
    if (res.status >= 500) {
      console.error(`[Cloudinary] ERROR: Ping failed with HTTP ${res.status}.`);
      hasCriticalFailure = true;
      return;
    }
    console.log(`[Cloudinary] OK: Cloud '${cloudName}' reachable (HTTP ${res.status}).`);
  } catch (err) {
    console.error(`[Cloudinary] ERROR: Reachability failed (${err?.message || err}).`);
    hasCriticalFailure = true;
  }
}

async function checkVercelEndpoints(supabaseAlreadyChecked) {
  const sites = ['https://hitechmobiles.tech', 'https://dev.hitechmobiles.tech'];
  for (const site of sites) {
    try {
      const res = await fetch(site, { method: 'GET' });
      console.log(`[Vercel] ${site} -> HTTP ${res.status}`);
      if (res.status >= 500) hasCriticalFailure = true;
    } catch (err) {
      console.warn(`[Vercel] Warning: Could not reach ${site} (${err?.message || err})`);
    }

    try {
      const healthRes = await fetch(`${site}/api/health`, { method: 'GET' });
      const contentType = healthRes.headers.get('content-type') || '';
      if (healthRes.status === 200 || (healthRes.status === 503 && contentType.includes('application/json'))) {
        const body = await healthRes.json();
        console.log(`[Vercel Health] ${site}/api/health -> ${body.status} (Supabase: ${body.services?.supabase?.status}, Resend: ${body.services?.resend?.status})`);
        if (!supabaseAlreadyChecked && body.services?.supabase && !body.services.supabase.ok) {
          console.error(`[Supabase via Vercel] ERROR: ${body.services.supabase.message || body.services.supabase.status}`);
          hasCriticalFailure = true;
        }
      } else {
        console.log(`[Vercel Health] ${site}/api/health -> HTTP ${healthRes.status} (endpoint not yet deployed on this branch)`);
      }
    } catch {
      // Ignore if /api/health not yet deployed on branch
    }
  }
}

(async () => {
  console.log('====================================================');
  console.log('HiTech Automated Keep-Alive & Service Health Check');
  console.log('Timestamp:', new Date().toISOString());
  console.log('====================================================');

  const supabaseChecked = await checkSupabaseDirect();
  await checkResendDirect();
  await checkCloudinaryDirect();
  await checkVercelEndpoints(supabaseChecked);

  if (hasCriticalFailure) {
    console.error('Health check detected one or more critical service failures.');
    process.exit(1);
  }
  console.log('All configured checks passed.');
  process.exit(0);
})();
