const { checkSecurity } = require('./_security');
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

function getEnvConfig(key) {
  if (process.env[key]) {
    return process.env[key].trim();
  }
  for (const envFile of ['.env', '.env.local']) {
    try {
      const fullPath = path.join(process.cwd(), envFile);
      if (fs.existsSync(fullPath)) {
        const content = fs.readFileSync(fullPath, 'utf8');
        const match = content.match(new RegExp(`^${key}\\s*=\\s*([^\\r\\n]+)`, 'm'));
        if (match) return match[1].trim().replace(/^['"]|['"]$/g, '');
      }
    } catch {
      // Ignore local file read errors on serverless runtime
    }
  }
  return '';
}

async function checkSupabase() {
  const url = getEnvConfig('SUPABASE_URL');
  const key = getEnvConfig('SUPABASE_SERVICE_ROLE_KEY') || getEnvConfig('SUPABASE_ANON_KEY');
  if (!url || !key) {
    return { status: 'unconfigured', ok: false, message: 'Missing SUPABASE_URL or API key' };
  }

  const start = Date.now();
  try {
    const client = createClient(url, key, { auth: { persistSession: false } });
    const [productsRes, offersRes] = await Promise.all([
      client.from('products').select('id', { count: 'exact', head: true }),
      client.from('offers').select('id', { count: 'exact', head: true })
    ]);

    const latencyMs = Date.now() - start;
    if (productsRes.error) {
      return {
        status: 'error',
        ok: false,
        latencyMs,
        message: productsRes.error.message
      };
    }

    return {
      status: 'healthy',
      ok: true,
      latencyMs,
      productsCount: productsRes.count ?? 0,
      offersCount: offersRes.error ? null : (offersRes.count ?? 0)
    };
  } catch (err) {
    return {
      status: 'unreachable',
      ok: false,
      latencyMs: Date.now() - start,
      message: err?.message || 'Supabase connection failed (project may be paused)'
    };
  }
}

async function checkResend() {
  const apiKey = getEnvConfig('RESEND_API_KEY');
  if (!apiKey) {
    return { status: 'unconfigured', ok: false, message: 'Missing RESEND_API_KEY' };
  }

  const start = Date.now();
  try {
    const response = await fetch('https://api.resend.com/domains', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    const latencyMs = Date.now() - start;
    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const body = await response.json();
        if (body?.message) detail = body.message;
      } catch {}
      return { status: 'invalid', ok: false, latencyMs, httpStatus: response.status, message: detail };
    }
    const payload = await response.json();
    const domainsCount = Array.isArray(payload?.data) ? payload.data.length : 0;
    return { status: 'healthy', ok: true, latencyMs, verifiedDomainsCount: domainsCount };
  } catch (err) {
    return {
      status: 'unreachable',
      ok: false,
      latencyMs: Date.now() - start,
      message: err?.message || 'Resend API check failed'
    };
  }
}

async function checkCloudinary() {
  const cloudName = getEnvConfig('CLOUDINARY_CLOUD_NAME');
  const productPreset = getEnvConfig('CLOUDINARY_PRODUCTS_PRESET') || 'hitech_products_unsigned';
  const offerPreset = getEnvConfig('CLOUDINARY_OFFERS_PRESET') || 'hitech_offers_unsigned';
  if (!cloudName) {
    return { status: 'unconfigured', ok: false, message: 'Missing CLOUDINARY_CLOUD_NAME' };
  }

  const start = Date.now();
  try {
    const pingRes = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/ping`);
    const latencyMs = Date.now() - start;
    return {
      status: pingRes.status < 500 ? 'healthy' : 'error',
      ok: pingRes.status < 500,
      latencyMs,
      cloudName,
      presetsConfigured: Boolean(productPreset && offerPreset)
    };
  } catch (err) {
    return {
      status: 'unreachable',
      ok: false,
      latencyMs: Date.now() - start,
      cloudName,
      message: err?.message || 'Cloudinary check failed'
    };
  }
}

module.exports = async function handler(req, res) {
  const secCheck = checkSecurity(req, res, { maxRequestsPerWindow: 60 });
  if (!secCheck.allowed) {
    return res.status(secCheck.status).json({ error: secCheck.error });
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed. Use GET.' });
  }

  const [supabase, resend, cloudinary] = await Promise.all([
    checkSupabase(),
    checkResend(),
    checkCloudinary()
  ]);

  const allHealthy = supabase.ok && resend.ok && cloudinary.ok;
  return res.status(allHealthy ? 200 : 503).json({
    status: allHealthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    environment: process.env.VERCEL_ENV || 'local',
    services: {
      supabase,
      resend,
      cloudinary
    }
  });
};
