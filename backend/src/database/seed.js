// Creates the first admin user and a few OEMs/products. Safe to re-run.
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { pool } = require('../config/db');

const DEFAULT_PASSWORD = 'ChangeMe@123'; // published in the repo, so local use only

const ADMIN = {
  name: process.env.SEED_ADMIN_NAME || 'Admin',
  email: (process.env.SEED_ADMIN_EMAIL || 'admin@resqrity.local').toLowerCase(),
  password: process.env.SEED_ADMIN_PASSWORD || DEFAULT_PASSWORD,
};

const OEMS = [
  { name: 'KnowBe4', products: ['Security Awareness Training', 'PhishER'] },
  { name: 'CrowdStrike', products: ['Falcon EDR', 'Falcon XDR'] },
];

async function seed() {
  const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [ADMIN.email]);
  if (existing.length === 0) {
    if (env.isProd && (ADMIN.password === DEFAULT_PASSWORD || ADMIN.password.length < 12)) {
      throw new Error('Set SEED_ADMIN_PASSWORD to your own password of at least 12 characters');
    }
    const hash = await bcrypt.hash(ADMIN.password, 12);
    await pool.query(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')",
      [ADMIN.name, ADMIN.email, hash]
    );
    console.log(`[seed] admin created -> ${ADMIN.email} (password: SEED_ADMIN_PASSWORD)`);
  } else {
    console.log(`[seed] admin ${ADMIN.email} already exists`);
  }

  for (const oem of OEMS) {
    await pool.query('INSERT IGNORE INTO oems (name) VALUES (?)', [oem.name]);
    const [[row]] = await pool.query('SELECT id FROM oems WHERE name = ?', [oem.name]);
    for (const product of oem.products) {
      await pool.query('INSERT IGNORE INTO products (oem_id, name) VALUES (?, ?)', [row.id, product]);
    }
  }
  console.log('[seed] OEMs and products ready');

  await pool.end();
}

seed().catch((err) => {
  console.error('[seed] failed:', err.message);
  process.exit(1);
});
