import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const mimeTypes = {
  ".html": ["text/html"],
  ".css": ["text/css"],
  ".js": ["text/javascript", "application/javascript"],
};

function digest(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

// Compare player-facing directory URLs, not just their index.html aliases.
export async function verifyPages(directory, site, request = fetch) {
  const base = new URL(site);
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  const paths = readdirSync(directory, { recursive: true })
    .map((path) => path.split(sep).join("/"))
    .filter((path) => Object.hasOwn(mimeTypes, extname(path)))
    .sort();
  for (const entry of ["index.html", "experiments/dungeon-space-combat/index.html"]) {
    if (!paths.includes(entry)) throw new Error(`Missing build entry: ${entry}`);
  }
  if (!paths.some((path) => path.endsWith(".js"))) throw new Error("No JavaScript in build");

  for (const path of paths) {
    const route = path.replace(/(^|\/)index\.html$/, "$1");
    const url = new URL(route.split("/").map(encodeURIComponent).join("/"), base);
    const response = await request(url, {
      cache: "no-cache",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status !== 200) throw new Error(`${url}: HTTP ${response.status}`);
    const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (!mimeTypes[extname(path)].includes(mime)) {
      throw new Error(`${url}: unexpected MIME ${mime}`);
    }
    const expected = digest(readFileSync(join(directory, path)));
    const actual = digest(Buffer.from(await response.arrayBuffer()));
    if (actual !== expected) {
      throw new Error(`${url}: expected SHA-256 ${expected}, got ${actual}`);
    }
  }
  return paths.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [, , directory, site] = process.argv;
    if (!directory || !site) throw new Error("Usage: node verify-pages.mjs DIST SITE_URL");
    const count = await verifyPages(directory, site);
    console.log(`Public release verified: ${count} files at ${site}`);
  } catch (error) {
    console.error(error.message, error.cause?.message ?? "");
    process.exitCode = 1;
  }
}
