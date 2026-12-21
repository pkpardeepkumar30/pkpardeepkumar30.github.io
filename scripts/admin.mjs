// Private admin pages: lock them behind the Admin password and publish them.
//
//   npm run admin:publish   Lock the pages in private/ (if they changed), commit the encrypted vault, push.
//                           This is the one command to run after updating a private page.
//   npm run admin:lock      Only lock (no commit or push). Use it to change the password, then publish.
//
// Every .html file in private/ is encrypted into public/admin/vault.json.
// A subfolder becomes a section on the admin page (private/hiring/... → "Hiring").
// The private/ folder is git-ignored; only the encrypted vault is ever committed.
// Optional: set ADMIN_PASSWORD to skip the password prompt.

import { readdir, readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join, relative, sep } from 'node:path';
import { sealVault, openVault, vaultKey } from '../src/lib/vault.mjs';

const USERNAME = 'Admin';
const SOURCE = 'private';
const OUTPUT = join('public', 'admin', 'vault.json');
const OUTPUT_GIT = 'public/admin/vault.json';
const FINGERPRINT = join(SOURCE, '.last-lock');
const DEPLOY_BRANCH = 'main';
const SITE_ADMIN_URL = 'https://kumarpardeep.com/admin/';
const MIN_LENGTH = 12;

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

// ---------- finding and locking pages ----------

async function findPages() {
  const found = [];
  const entries = await readdir(SOURCE, { withFileTypes: true, recursive: true }).catch(() => null);
  if (!entries) return found;
  for (const entry of entries) {
    if (!entry.isFile() || !/\.html?$/i.test(entry.name)) continue;
    const path = join(entry.parentPath ?? entry.path, entry.name);
    const parts = relative(SOURCE, path).split(sep);
    found.push({ path, file: entry.name, section: parts.length > 1 ? parts[0] : '' });
  }
  return found.sort((a, b) => (a.section + a.file).localeCompare(b.section + b.file));
}

async function readPages(pages) {
  return Promise.all(pages.map(async (page) => ({ section: page.section, file: page.file, html: await readFile(page.path, 'utf8') })));
}

function fingerprintOf(contents) {
  const hash = createHash('sha256');
  for (const page of contents) hash.update(`${page.section}/${page.file}\n${page.html}\n`);
  return hash.digest('hex');
}

// Stop if a newer copy of a private page was saved in the main website folder by mistake.
async function checkForStrayCopies(pages) {
  for (const page of pages) {
    if (!existsSync(page.file)) continue;
    const [stray, kept] = await Promise.all([stat(page.file), stat(page.path)]);
    if (stray.mtimeMs <= kept.mtimeMs) continue;
    const [a, b] = await Promise.all([readFile(page.file), readFile(page.path)]);
    if (a.equals(b)) continue;
    fail(
      `There is a newer ${page.file} in the main website folder.\n` +
        `The site only uses the copy in ${page.path}.\n` +
        `Move the newer file into ${join(SOURCE, page.section)} (replace the old one), then run this again.`
    );
  }
}

function askHidden(question) {
  return new Promise((resolve) => {
    const input = process.stdin;
    input.setRawMode(true); // hide typing before the prompt appears
    process.stdout.write(question);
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
  console.log(`\nEnter the password for the "${USERNAME}" user (the same one as before, or a new one).`);
  console.log(`At least ${MIN_LENGTH} characters; a few random words (e.g. "lantern river mango pencil") is strongest.`);
  const first = await askHidden('Password: ');
  if (first.length < MIN_LENGTH) fail(`Too short: use at least ${MIN_LENGTH} characters.`);
  const second = await askHidden('Repeat password: ');
  if (first !== second) fail('The two passwords do not match. Nothing was changed.');
  return first;
}

async function lock(pages, contents) {
  console.log(`\nPages to lock (${pages.length}):`);
  for (const page of pages) console.log(`  • ${page.section ? `${page.section}/` : ''}${page.file}`);
  const password = await choosePassword();
  if (password.length < MIN_LENGTH) fail(`Too short: use at least ${MIN_LENGTH} characters.`);

  process.stdout.write('Encrypting… ');
  const vault = await sealVault(USERNAME, password, { lockedAt: new Date().toISOString(), pages: contents });
  const check = await openVault(vault, await vaultKey(vault, USERNAME, password));
  if (check.pages.length !== pages.length) fail('Self-check failed. Nothing was written.');

  await mkdir(join('public', 'admin'), { recursive: true });
  await writeFile(OUTPUT, JSON.stringify(vault));
  await writeFile(FINGERPRINT, fingerprintOf(contents));
  console.log(`done (${Math.round(JSON.stringify(vault).length / 1024)} KB, encrypted).`);
}

async function preparePages() {
  const pages = await findPages();
  if (!pages.length) {
    fail(`No .html files found in ${SOURCE}/.\nPut your private pages there, for example ${join(SOURCE, 'hiring', 'IB_Recruitment_Palwal_Tohana.html')}`);
  }
  await checkForStrayCopies(pages);
  return { pages, contents: await readPages(pages) };
}

// ---------- git ----------

function git(args, { show = false } = {}) {
  const result = spawnSync('git', args, { encoding: 'utf8', stdio: show ? 'inherit' : 'pipe' });
  if (result.error) fail('Git is not available here. Install Git, or commit and push public/admin/vault.json yourself.');
  return { ok: result.status === 0, out: (result.stdout ?? '').trim(), err: (result.stderr ?? '').trim() };
}

// ---------- commands ----------

const command = process.argv[2] ?? 'lock';

if (command === 'lock') {
  const { pages, contents } = await preparePages();
  await lock(pages, contents);
  console.log(`\nWrote ${OUTPUT}. Run "npm run admin:publish" to put it online.`);
  console.log('There is no way to recover the password: if you forget it, just lock again with a new one.\n');
} else if (command === 'publish') {
  if (!git(['rev-parse', '--is-inside-work-tree']).ok) fail('This folder is not a git repository.');
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).out;
  if (branch !== DEPLOY_BRANCH) {
    fail(`You are on the "${branch}" branch, but the site is published from "${DEPLOY_BRANCH}".\nSwitch with: git checkout ${DEPLOY_BRANCH}`);
  }

  const { pages, contents } = await preparePages();
  const saved = existsSync(FINGERPRINT) ? (await readFile(FINGERPRINT, 'utf8')).trim() : '';
  if (existsSync(OUTPUT) && saved === fingerprintOf(contents)) {
    console.log('\nYour private pages have not changed since they were last locked.');
  } else {
    await lock(pages, contents);
  }

  git(['add', '--', OUTPUT_GIT]);
  if (!git(['diff', '--cached', '--quiet', '--', OUTPUT_GIT]).ok) {
    const commit = git(['commit', '-m', 'Update private admin pages', '--', OUTPUT_GIT]);
    if (!commit.ok) fail(`Could not commit the vault:\n${commit.err || commit.out}`);
    console.log('Committed the encrypted vault (only that file).');
  }

  const upstream = git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
  const ahead = upstream.ok ? Number(git(['rev-list', '--count', '@{u}..HEAD']).out) : 1;
  if (!ahead) {
    console.log('Nothing new to publish: the site already has the latest version.\n');
    process.exit(0);
  }

  console.log('Pushing to GitHub…');
  const push = upstream.ok ? git(['push'], { show: true }) : git(['push', '-u', 'origin', DEPLOY_BRANCH], { show: true });
  if (!push.ok) {
    fail(
      'The push did not go through (your update is saved locally as a commit).\n' +
        'If GitHub has newer commits, run:  git pull --rebase   and then run "npm run admin:publish" again.'
    );
  }
  console.log(`\nPublished. GitHub is rebuilding the site; the update appears at ${SITE_ADMIN_URL} in a minute or two.\n`);
} else {
  fail('Usage: npm run admin:publish   or   npm run admin:lock');
}
