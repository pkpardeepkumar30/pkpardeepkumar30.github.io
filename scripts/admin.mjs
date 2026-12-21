// Lock your private pages behind the Admin password.  Run:  npm run admin:lock
//
// Encrypts every .html file in the private/ folder into public/admin/vault.json.
// A subfolder becomes a section on the admin page (private/hiring/... → "Hiring").
// The private/ folder is git-ignored; only the encrypted vault is published.
// Running it again re-locks everything, so it is also how you change the password.
// Optional: set ADMIN_PASSWORD to skip the prompt.

import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { sealVault, openVault, vaultKey } from '../src/lib/vault.mjs';

const USERNAME = 'Admin';
const SOURCE = 'private';
const OUTPUT = join('public', 'admin', 'vault.json');
const MIN_LENGTH = 12;

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

async function findPages(folder) {
  const found = [];
  const entries = await readdir(folder, { withFileTypes: true, recursive: true }).catch(() => null);
  if (!entries) return found;
  for (const entry of entries) {
    if (!entry.isFile() || !/\.html?$/i.test(entry.name)) continue;
    const path = join(entry.parentPath ?? entry.path, entry.name);
    const parts = relative(folder, path).split(sep);
    found.push({ path, file: entry.name, section: parts.length > 1 ? parts[0] : '' });
  }
  return found.sort((a, b) => (a.section + a.file).localeCompare(b.section + b.file));
}

function askHidden(question) {
  return new Promise((resolve) => {
    const input = process.stdin;
    process.stdout.write(question);
    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');
    let value = '';
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          input.setRawMode(false);
          input.pause();
          input.off('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (char === '\u0003') {
          process.stdout.write('\n');
          process.exit(130);
        }
        if (char === '\u0008' || char === '\u007f') value = value.slice(0, -1);
        else value += char;
      }
    };
    input.on('data', onData);
  });
}

async function choosePassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  if (!process.stdin.isTTY) fail('Run this in a terminal so it can ask for the password (or set ADMIN_PASSWORD).');
  console.log(`\nChoose the password for the "${USERNAME}" user.`);
  console.log(`Use at least ${MIN_LENGTH} characters; a few random words (e.g. "lantern river mango pencil") is strongest.`);
  const first = await askHidden('Password: ');
  if (first.length < MIN_LENGTH) fail(`Too short: use at least ${MIN_LENGTH} characters.`);
  const second = await askHidden('Repeat password: ');
  if (first !== second) fail('The two passwords do not match. Nothing was changed.');
  return first;
}

const pages = await findPages(SOURCE);
if (!pages.length) {
  fail(`No .html files found in ${SOURCE}/.\nPut your private pages there, for example ${join(SOURCE, 'hiring', 'IB_Recruitment_Palwal_Tohana.html')}`);
}

console.log(`\nPages to lock (${pages.length}):`);
for (const page of pages) console.log(`  • ${page.section ? `${page.section}/` : ''}${page.file}`);

const password = await choosePassword();
if (password.length < MIN_LENGTH) fail(`Too short: use at least ${MIN_LENGTH} characters.`);

const payload = {
  lockedAt: new Date().toISOString(),
  pages: await Promise.all(
    pages.map(async (page) => ({ section: page.section, file: page.file, html: await readFile(page.path, 'utf8') }))
  )
};

process.stdout.write('Encrypting… ');
const vault = await sealVault(USERNAME, password, payload);
const check = await openVault(vault, await vaultKey(vault, USERNAME, password));
if (check.pages.length !== pages.length) fail('Self-check failed. Nothing was written.');

await mkdir(join('public', 'admin'), { recursive: true });
await writeFile(OUTPUT, JSON.stringify(vault));
console.log('done.');
console.log(`\nWrote ${OUTPUT} (${Math.round(JSON.stringify(vault).length / 1024)} KB, encrypted).`);
console.log('Commit and push it to publish. Sign in at /admin/ with username Admin and this password.');
console.log('There is no way to recover the password: if you forget it, just run npm run admin:lock again.\n');
