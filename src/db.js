import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { hashPassword } from './auth.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  role TEXT PRIMARY KEY CHECK (role IN ('owner', 'developer')),
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  role TEXT NOT NULL REFERENCES users(role),
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cars (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  plate TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL,
  color TEXT NOT NULL,
  transmission TEXT NOT NULL,
  seats INTEGER NOT NULL,
  price_per_day REAL NOT NULL,
  deposit REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'available'
);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  car_id INTEGER NOT NULL REFERENCES cars(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  licence_no TEXT NOT NULL,
  licence_class TEXT NOT NULL,
  licence_expiry TEXT NOT NULL,
  pickup_at TEXT NOT NULL,
  return_at TEXT NOT NULL,
  days INTEGER NOT NULL,
  destination TEXT NOT NULL,
  pickup_location TEXT NOT NULL,
  dropoff_location TEXT NOT NULL,
  extra TEXT NOT NULL DEFAULT '[]',
  price_per_day REAL NOT NULL,
  discount REAL NOT NULL,
  deposit REAL NOT NULL,
  total REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  licence_checked INTEGER NOT NULL DEFAULT 0,
  paid INTEGER NOT NULL DEFAULT 0,
  deposit_returned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS bookings_by_car ON bookings (car_id, pickup_at);
CREATE TABLE IF NOT EXISTS fields (
  id INTEGER PRIMARY KEY,
  label TEXT NOT NULL,
  type TEXT NOT NULL,
  options TEXT NOT NULL DEFAULT '[]',
  required INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL
);
`;

export const DEFAULT_SETTINGS = {
  // Dikawal oleh developer
  site_name: 'Kereta Siswa',
  announcement: '',
  maintenance_on: false,
  maintenance_message: 'Kami sedang menaik taraf laman ini. Sila cuba semula sebentar lagi.',
  feature_status_check: true,
  feature_whatsapp: true,
  feature_weekly_discount: false,
  // Dikawal oleh owner
  weekly_discount_percent: 10,
  contact_phone: '',
  payment_info: '',
  locations: ['Pintu utama kampus', 'Kolej kediaman', 'Stesen bas', 'Pejabat kami'],
};

// Contoh sahaja. Owner boleh ubah semuanya di halaman /owner.
const SAMPLE_CARS = [
  ['Perodua Axia', 'SWA 101', 'hatchback', '#D8322B', 'auto', 5, 80, 100],
  ['Perodua Myvi', 'SWA 202', 'hatchback', '#F2B705', 'auto', 5, 100, 100],
  ['Proton Saga', 'SWA 303', 'sedan', '#E9EDF0', 'manual', 5, 85, 100],
  ['Perodua Alza', 'SWA 404', 'mpv', '#3E7CB8', 'auto', 7, 150, 200],
];

export function openDb(dataDir, { ownerPassword, developerPassword, log = console.log } = {}) {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'app.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);

  const addSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    addSetting.run(key, JSON.stringify(value));
  }

  // Kali pertama dijalankan: cipta akaun dan kereta contoh.
  const firstRun = db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
  if (firstRun) {
    const addUser = db.prepare('INSERT INTO users (role, password_hash) VALUES (?, ?)');
    for (const [role, given] of [['owner', ownerPassword], ['developer', developerPassword]]) {
      const password = given || randomBytes(9).toString('base64url');
      addUser.run(role, hashPassword(password));
      if (!given) log(`Kata laluan ${role} (dipapar sekali sahaja): ${password}`);
    }
    const addCar = db.prepare(
      `INSERT INTO cars (name, plate, body, color, transmission, seats, price_per_day, deposit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const car of SAMPLE_CARS) addCar.run(...car);
  }
  return db;
}

export function getSettings(db) {
  const settings = { ...DEFAULT_SETTINGS };
  for (const { key, value } of db.prepare('SELECT key, value FROM settings').all()) {
    if (key in settings) settings[key] = JSON.parse(value);
  }
  return settings;
}

export function saveSettings(db, changes) {
  const save = db.prepare('UPDATE settings SET value = ? WHERE key = ?');
  for (const [key, value] of Object.entries(changes)) save.run(JSON.stringify(value), key);
}

export function logActivity(db, actor, action) {
  db.prepare('INSERT INTO activity (at, actor, action) VALUES (?, ?, ?)').run(
    new Date().toISOString(), actor, action,
  );
}
