const fs = require("fs");
const path = require("path");

let sharp = null;
try {
  sharp = require("sharp");
} catch (err) {
  console.error("Warning: sharp is not available:", err.message);
}

const PHOTO_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".avif",
  ".heic",
  ".svg",
]);

const THUMB_FOLDER_NAMES = new Set([
  "thumbs",
  "photo_thumbs",
  "photothumbs",
  "video_thumbs",
  "videothumbs",
  "thumbnails",
  ".thumbs",
]);

function normalizeThumbKey(name) {
  return name
    .normalize("NFC")
    .replace(/\.[^/.]+$/, "")
    .replace(/[\s_.-]+/g, "_")
    .toLowerCase()
    .trim();
}

function normalizeThumbKeyWithoutDate(name) {
  const norm = normalizeThumbKey(name);
  return norm.replace(/^\d{4}_\d{2}(_\d{2})?_?/, "").trim() || norm;
}

async function generateSingleThumbnail(photoPath, outputThumbPath) {
  const dir = path.dirname(outputThumbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const ext = path.extname(photoPath).toLowerCase();
  if (ext === ".svg") {
    try {
      fs.copyFileSync(photoPath, outputThumbPath);
      return true;
    } catch {
      return false;
    }
  }

  if (sharp) {
    try {
      await sharp(photoPath, { failOn: "none" })
        .rotate()
        .resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82, mozjpeg: true })
        .toFile(outputThumbPath);
      return fs.existsSync(outputThumbPath) && fs.statSync(outputThumbPath).size > 0;
    } catch (err) {
      try {
        await sharp(photoPath, { failOn: "none" })
          .rotate()
          .resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toFile(outputThumbPath);
        return fs.existsSync(outputThumbPath) && fs.statSync(outputThumbPath).size > 0;
      } catch (err2) {
        console.error(`Error generating thumbnail for ${path.basename(photoPath)}:`, err2.message);
        return false;
      }
    }
  }
  return false;
}

async function processTasksPool(tasks, concurrency = 8) {
  let completed = 0;
  let successCount = 0;
  const total = tasks.length;
  const executing = [];

  for (const task of tasks) {
    const p = generateSingleThumbnail(task.photoPath, task.outputThumbPath).then((ok) => {
      completed++;
      if (ok) successCount++;
      if (completed % 25 === 0 || completed === total) {
        const pct = Math.round((completed / total) * 100);
        console.log(`⏳ Progress: ${completed}/${total} (${pct}%) photo thumbnails generated...`);
      }
      const idx = executing.indexOf(p);
      if (idx !== -1) executing.splice(idx, 1);
    });

    executing.push(p);

    if (executing.length >= concurrency) {
      await Promise.race(executing);
    }
  }

  await Promise.all(executing);
  return successCount;
}

async function main() {
  const startTime = Date.now();
  const targetRoot =
    process.argv[2] ||
    (process.env.ASSETS_PATH && fs.existsSync(process.env.ASSETS_PATH)
      ? process.env.ASSETS_PATH
      : path.join(process.cwd(), "public", "assets"));

  console.log("=========================================");
  console.log("  📸 Batch Photo Thumbnail Generator");
  console.log("=========================================");
  console.log(`Target directory: ${targetRoot}\n`);

  if (!fs.existsSync(targetRoot)) {
    console.error(`Error: Directory not found: ${targetRoot}`);
    process.exit(1);
  }

  const tasks = [];
  let totalPhotosScanned = 0;
  let alreadyUpToDate = 0;

  function scanDir(currentDir) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        const lower = entry.name.toLowerCase();
        if (THUMB_FOLDER_NAMES.has(lower)) continue;

        let albumFiles;
        try {
          albumFiles = fs.readdirSync(full, { withFileTypes: true });
        } catch {
          continue;
        }

        let thumbSubdirName = "Thumbs";
        for (const f of albumFiles) {
          if (f.isDirectory()) {
            const fLower = f.name.toLowerCase();
            if (fLower === "photo_thumbs" || fLower === "photothumbs") {
              thumbSubdirName = f.name;
              break;
            } else if (fLower === "thumbs") {
              thumbSubdirName = f.name;
              break;
            }
          }
        }

        const thumbDir = path.join(full, thumbSubdirName);

        // Automatically clean up orphaned thumbnails if photos were deleted from this album
        if (fs.existsSync(thumbDir)) {
          const validPhotoKeys = new Set(
            albumFiles
              .filter((f) => f.isFile() && PHOTO_EXTENSIONS.has(path.extname(f.name).toLowerCase()))
              .flatMap((f) => [
                normalizeThumbKey(f.name),
                f.name.replace(/\.[^/.]+$/, "").toLowerCase(),
                f.name.toLowerCase(),
              ])
          );

          try {
            const currentThumbs = fs.readdirSync(thumbDir);
            for (const tFile of currentThumbs) {
              if (tFile.startsWith(".")) continue;
              const tNorm = normalizeThumbKey(tFile);
              const tBase = tFile.replace(/\.[^/.]+$/, "").toLowerCase();
              if (!validPhotoKeys.has(tNorm) && !validPhotoKeys.has(tBase)) {
                fs.unlinkSync(path.join(thumbDir, tFile));
                console.log(`🗑️  Cleaned orphaned thumbnail: ${entry.name}/${thumbSubdirName}/${tFile}`);
              }
            }
          } catch {}
        }

        for (const file of albumFiles) {
          if (!file.isFile() || file.name.startsWith(".")) continue;
          const ext = path.extname(file.name).toLowerCase();

          if (PHOTO_EXTENSIONS.has(ext)) {
            totalPhotosScanned++;
            const base = path.basename(file.name, path.extname(file.name));
            const targetFilename = ext === ".svg" ? `${base}.svg` : `${base}.jpg`;
            const outThumb = path.join(thumbDir, targetFilename);

            if (fs.existsSync(outThumb) && fs.statSync(outThumb).size > 0) {
              alreadyUpToDate++;
            } else {
              tasks.push({
                photoPath: path.join(full, file.name),
                outputThumbPath: outThumb,
              });
            }
          }
        }

        scanDir(full);
      }
    }
  }

  scanDir(targetRoot);

  console.log(`📊 Scanned Total Photos: ${totalPhotosScanned}`);
  console.log(`✨ Already up to date:   ${alreadyUpToDate}`);
  console.log(`⚙️  Missing to generate:   ${tasks.length}\n`);

  if (tasks.length === 0) {
    console.log("✅ All photo thumbnails are already generated!");
    return;
  }

  console.log(`🚀 Generating ${tasks.length} photo thumbnails with 8 parallel workers...`);
  const successCount = await processTasksPool(tasks, 8);
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  console.log("\n=========================================");
  console.log(`🎉 Finished: ${successCount}/${tasks.length} photo thumbnails created in ${elapsed}s!`);
  console.log("=========================================");
}

main().catch((err) => {
  console.error("Fatal error in photo thumbnail generator:", err);
  process.exit(1);
});
