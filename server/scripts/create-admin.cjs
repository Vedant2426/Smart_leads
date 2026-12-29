#!/usr/bin/env node
/**
 * Controlled local-only admin creation script.
 *
 * Requires ADMIN_EMAIL and ADMIN_PASSWORD (optionally ADMIN_NAME) in the environment.
 * Refuses production mode and non-local MongoDB connection strings.
 * Never prints the supplied password.
 */
const path = require('path');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 72;
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function fail(message) {
  console.error(`Admin creation failed: ${message}`);
  process.exit(1);
}

function validateCredentials() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const name = (process.env.ADMIN_NAME || 'Administrator').trim();

  if (!email || !/^\S+@\S+\.\S+$/.test(email) || email.length > 254) {
    fail('ADMIN_EMAIL must be a valid email address.');
  }
  if (name.length < 2 || name.length > 100) {
    fail('ADMIN_NAME must be between 2 and 100 characters.');
  }
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    fail(
      `ADMIN_PASSWORD must be between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters.`
    );
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    fail('ADMIN_PASSWORD must include at least one letter and one number.');
  }

  return { name, email, password };
}

function getLocalMongoUri() {
  if ((process.env.NODE_ENV || '').trim() === 'production') {
    fail('This script refuses to run when NODE_ENV=production.');
  }

  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) {
    fail('MONGODB_URI must be set (local development database).');
  }
  if (!uri.startsWith('mongodb://')) {
    fail('MONGODB_URI must be a local mongodb:// connection string.');
  }

  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    fail('MONGODB_URI is not a valid MongoDB connection string.');
  }

  if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    fail('This script only connects to a local MongoDB host (127.0.0.1, localhost, or ::1).');
  }

  return uri;
}

async function main() {
  const { name, email, password } = validateCredentials();
  const uri = getLocalMongoUri();

  const userSchema = new mongoose.Schema(
    {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, unique: true, lowercase: true, trim: true },
      password: { type: String, required: true, select: false },
      role: { type: String, enum: ['admin', 'sales'], required: true, default: 'sales' },
    },
    { timestamps: true }
  );
  const User = mongoose.model('User', userSchema, 'users');

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
    await User.init();

    const existing = await User.findOne({ email });
    if (existing) {
      fail(`A user with email ${email} already exists.`);
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await User.create({ name, email, password: passwordHash, role: 'admin' });
    console.log(`Admin user created for ${email}`);
  } catch (error) {
    const code = error && typeof error === 'object' ? error.code : undefined;
    if (code === 11000) {
      fail(`A user with email ${email} already exists.`);
    }
    console.error(
      'Admin creation failed:',
      error instanceof Error ? error.message : 'Unknown error'
    );
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => undefined);
  }
}

main();
