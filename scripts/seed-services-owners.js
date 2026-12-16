/**
 * Seed Script: Populates Supabase PostgreSQL `services` and `shop_owners`
 * from public/data/services.json and public/data/shop-owners.json.
 *
 * Prerequisites:
 *   1. Run supabase/migrations/20261216_services_owners_bookings.sql in Supabase SQL Editor.
 *   2. Ensure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set in .env or shell.
 *
 * Usage:
 *   node scripts/seed-services-owners.js
 */
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in .env or environment.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false }
});

async function seedServicesAndOwners() {
  const servicesPath = path.join(__dirname, '..', 'public', 'data', 'services.json');
  const ownersPath = path.join(__dirname, '..', 'public', 'data', 'shop-owners.json');

  const services = fs.existsSync(servicesPath) ? JSON.parse(fs.readFileSync(servicesPath, 'utf8')) : [];
  const owners = fs.existsSync(ownersPath) ? JSON.parse(fs.readFileSync(ownersPath, 'utf8')) : [];

  console.log(`Loaded ${services.length} services and ${owners.length} shop owners from public/data.`);

  if (services.length > 0) {
    const serviceRows = services.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      starting_price: Number(s.startingPrice || 0),
      estimated_time: s.estimatedTime || '',
      warranty_period: s.warrantyPeriod || '',
      description: s.description || '',
      icon: s.icon || 'screen',
      is_popular: !!s.isPopular,
      available: s.available !== false,
      included_points: Array.isArray(s.includedPoints) ? s.includedPoints : []
    }));

    const { error: srvErr } = await supabase
      .from('services')
      .upsert(serviceRows, { onConflict: 'id' });

    if (srvErr) {
      console.error('Failed seeding services:', srvErr.message);
      process.exit(1);
    }
    console.log(`Seeded ${serviceRows.length} repair services cleanly.`);
  }

  if (owners.length > 0) {
    const ownerRows = owners.map((o) => ({
      id: o.id,
      email: o.email,
      password_hash: o.passwordHash || null,
      default_password_plain: o.defaultPasswordPlain || '',
      role: o.role || 'shopowner',
      shop_name: o.shopName,
      owner_name: o.ownerName,
      phone: o.phone,
      location: o.location,
      shop_photo: o.shopPhoto || '',
      gst_number: o.gstNumber || '',
      status: o.status || 'pending',
      registered_date: o.registeredDate || new Date().toISOString().split('T')[0],
      bulk_discount_tier: o.bulkDiscountTier || 'Silver (10% OFF)'
    }));

    const { error: ownerErr } = await supabase
      .from('shop_owners')
      .upsert(ownerRows, { onConflict: 'id' });

    if (ownerErr) {
      console.error('Failed seeding shop_owners:', ownerErr.message);
      process.exit(1);
    }
    console.log(`Seeded ${ownerRows.length} shop owners cleanly.`);
  }

  console.log('Services & Shop Owners Supabase seeding completed!');
}

seedServicesAndOwners().catch((err) => {
  console.error('Unexpected seeding failure:', err);
  process.exit(1);
});
