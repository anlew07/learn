import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { verifyPages } from '../scripts/verify-pages.mjs';

const site = 'https://example.invalid/learn';
const entries = [
  ['index.html', '/learn/', 'text/html', '<title>Home</title>'],
  ['experiments/dungeon-space-combat/index.html', '/learn/experiments/dungeon-space-combat/', 'text/html', '<title>Dungeon</title>'],
  ['assets/dungeon-A.js', '/learn/assets/dungeon-A.js', 'application/javascript', 'start();'],
  ['assets/theme.css', '/learn/assets/theme.css', 'text/css', 'main{}'],
];
let root;
let server;
let request;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'h5-pages-'));
  server = new Map();
  for (const [file, route, type, body] of entries) {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body);
    server.set(route, { type, body, status: 200 });
  }
  request = vi.fn(async url => {
    const entry = server.get(url.pathname);
    return entry
      ? new Response(entry.body, { status: entry.status, headers: { 'content-type': entry.type + '; charset=utf-8' } })
      : new Response(null, { status: 404 });
  });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it('checks both actual directory routes and the built JS/CSS without a cache-busting route', async () => {
  expect(await verifyPages(root, site, request)).toBe(entries.length);
  expect(request.mock.calls.map(([url]) => url.href).sort()).toEqual(entries.map(([, route]) => 'https://example.invalid' + route).sort());
  for (const [, options] of request.mock.calls) expect(options.redirect).toBe('error');
});

it.each([
  ['/learn/experiments/dungeon-space-combat/', { body: 'stale dungeon' }, /expected SHA-256/],
  ['/learn/assets/dungeon-A.js', { body: 'oldCode()' }, /expected SHA-256/],
  ['/learn/assets/dungeon-A.js', { type: 'text/html' }, /unexpected MIME/],
  ['/learn/assets/theme.css', { status: 404 }, /HTTP 404/],
])('rejects a bad response from %s', async (route, change, reason) => {
  Object.assign(server.get(route), change);
  await expect(verifyPages(root, site, request)).rejects.toThrow(reason);
});

it('rejects an incomplete build without contacting the public site', async () => {
  rmSync(join(root, 'experiments'), { recursive: true });
  await expect(verifyPages(root, site, request)).rejects.toThrow('Missing build entry');
  expect(request).not.toHaveBeenCalled();
});
