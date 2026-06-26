import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist");
const args = new Set(process.argv.slice(2));

const sourceFiles = ["content.js", "background.js"];
const iconSizes = [16, 32, 48, 128];
const packageTargets = ["firefox", "chrome"];

const clean = async () => {
  await fs.rm(dist, { force: true, recursive: true });
};

const readJson = async (file) => {
  return JSON.parse(await fs.readFile(path.join(root, file), "utf8"));
};

const writeJson = async (file, data) => {
  await fs.writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
};

const crcTable = new Uint32Array(256);

for (let n = 0; n < 256; n++) {
  let c = n;

  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }

  crcTable[n] = c >>> 0;
}

const crc32 = (buffer) => {
  let c = 0xffffffff;

  for (const byte of buffer) {
    c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  }

  return (c ^ 0xffffffff) >>> 0;
};

const pngChunk = (type, data = Buffer.alloc(0)) => {
  const typeBuffer = Buffer.from(type);
  const lengthBuffer = Buffer.alloc(4);
  const crcBuffer = Buffer.alloc(4);

  lengthBuffer.writeUInt32BE(data.length, 0);
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);

  return Buffer.concat([lengthBuffer, typeBuffer, data, crcBuffer]);
};

const drawRect = (pixels, size, x, y, width, height, color) => {
  const [r, g, b, a] = color;
  const startX = Math.max(0, Math.floor(x));
  const startY = Math.max(0, Math.floor(y));
  const endX = Math.min(size, Math.ceil(x + width));
  const endY = Math.min(size, Math.ceil(y + height));

  for (let yy = startY; yy < endY; yy++) {
    for (let xx = startX; xx < endX; xx++) {
      const offset = (yy * size + xx) * 4;
      pixels[offset] = r;
      pixels[offset + 1] = g;
      pixels[offset + 2] = b;
      pixels[offset + 3] = a;
    }
  }
};

const drawGridRect = (pixels, size, x, y, width, height, color) => {
  const unit = size / 16;
  drawRect(pixels, size, x * unit, y * unit, width * unit, height * unit, color);
};

const createIconPng = (size) => {
  const pixels = Buffer.alloc(size * size * 4);
  const orange = [255, 102, 0, 255];
  const cream = [246, 246, 239, 255];
  const dark = [34, 34, 34, 255];

  drawRect(pixels, size, 0, 0, size, size, orange);
  drawGridRect(pixels, size, 2, 3, 12, 10, dark);
  drawGridRect(pixels, size, 2.7, 3.7, 10.6, 8.6, cream);

  drawGridRect(pixels, size, 4, 5, 1, 6, dark);
  drawGridRect(pixels, size, 7, 5, 1, 6, dark);
  drawGridRect(pixels, size, 4, 7.5, 4, 1, dark);

  drawGridRect(pixels, size, 9, 5, 1, 6, dark);
  drawGridRect(pixels, size, 12, 5, 1, 6, dark);
  drawGridRect(pixels, size, 10, 6, 1, 1.5, dark);
  drawGridRect(pixels, size, 11, 7.5, 1, 1.5, dark);
  drawGridRect(pixels, size, 12, 9, 1, 1.5, dark);

  const raw = Buffer.alloc((size * 4 + 1) * size);

  for (let y = 0; y < size; y++) {
    const rawOffset = y * (size * 4 + 1);
    raw[rawOffset] = 0;
    pixels.copy(raw, rawOffset + 1, y * size * 4, (y + 1) * size * 4);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND"),
  ]);
};

const makeManifest = (baseManifest, target) => {
  const manifest = {
    ...baseManifest,
    icons: Object.fromEntries(iconSizes.map((size) => [String(size), `icons/icon-${size}.png`])),
  };

  delete manifest.background;
  delete manifest.browser_specific_settings;

  if (target === "firefox") {
    manifest.background = {
      scripts: ["background.js"],
    };

    manifest.browser_specific_settings = {
      gecko: {
        id: "hn-keyboard-boost@jessesoo",
        data_collection_permissions: {
          required: ["none"],
        },
        strict_min_version: "109.0",
      },
    };
  } else {
    manifest.background = {
      service_worker: "background.js",
    };
  }

  return manifest;
};

const copySourceFiles = async (targetDir) => {
  for (const file of sourceFiles) {
    await fs.copyFile(path.join(root, file), path.join(targetDir, file));
  }
};

const writeIcons = async (targetDir) => {
  const iconDir = path.join(targetDir, "icons");
  await fs.mkdir(iconDir, { recursive: true });

  for (const size of iconSizes) {
    await fs.writeFile(path.join(iconDir, `icon-${size}.png`), createIconPng(size));
  }
};

const buildTarget = async (baseManifest, target, targetDir) => {
  await fs.rm(targetDir, { force: true, recursive: true });
  await fs.mkdir(targetDir, { recursive: true });
  await copySourceFiles(targetDir);
  await writeIcons(targetDir);
  await writeJson(path.join(targetDir, "manifest.json"), makeManifest(baseManifest, target));
};

const zipTarget = async (baseManifest, target, targetDir) => {
  const zipName = `hn-keyboard-boost-${target}-${baseManifest.version}.zip`;
  const zipPath = path.join(dist, zipName);

  await fs.rm(zipPath, { force: true });

  const result = spawnSync("zip", ["-qr", zipPath, "."], {
    cwd: targetDir,
    stdio: "inherit",
  });

  if (result.status !== 0) {
    throw new Error(`Failed to create ${zipName}`);
  }
};

if (args.has("--clean")) {
  await clean();
  process.exit(0);
}

for (const file of ["manifest.json", ...sourceFiles]) {
  if (!existsSync(path.join(root, file))) {
    throw new Error(`Missing required file: ${file}`);
  }
}

const baseManifest = await readJson("manifest.json");

await fs.mkdir(dist, { recursive: true });

for (const target of ["firefox", "chrome", "safari"]) {
  await buildTarget(baseManifest, target, path.join(dist, target));
}

if (args.has("--zip")) {
  for (const target of packageTargets) {
    await zipTarget(baseManifest, target, path.join(dist, target));
  }
}

console.log(`Built extension packages in ${path.relative(root, dist)}/`);
