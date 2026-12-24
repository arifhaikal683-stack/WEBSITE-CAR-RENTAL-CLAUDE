// Guna jika kata laluan hilang:  npm run reset-password -- owner
//                          atau:  npm run reset-password -- developer
import { randomBytes } from 'node:crypto';
import { setPassword } from '../src/auth.js';
import { openDb } from '../src/db.js';

const role = process.argv[2];
if (!['owner', 'developer'].includes(role)) {
  console.error('Nyatakan akaun: owner atau developer');
  process.exit(1);
}
const password = randomBytes(9).toString('base64url');
setPassword(openDb(process.env.DATA_DIR || 'data'), role, password);
console.log(`Kata laluan baharu ${role}: ${password}`);
