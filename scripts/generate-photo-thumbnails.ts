import fs from "fs";
import path from "path";
import { generateMissingThumbnailsForPhotos } from "../lib/photo-thumbnail-generator";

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
  console.log(`Target directory: ${targetRoot}`);

  if (!fs.existsSync(targetRoot)) {
    console.error(`Error: Directory not found: ${targetRoot}`);
    process.exit(1);
  }

  const tasks: { photoPath: string; outputThumbPath: string }[] = [];
  let totalPhotosScanned = 0;
  let alreadyUpToDate = 0;

  function scanDir(currentDir: string) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        const lower = entry.name.toLowerCase();
        if (THUMB_FOLDER_NAMES.has(lower)) continue;

        const albumFiles = fs.readdirSync(full, { withFileTypes: true });

        // Detect if album already has Photo_Thumbs or Thumbs folder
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

        for (const file of albumFiles) {
          if (!file.isFile() || file.name.startsWith(".")) continue;
          const ext = path.extname(file.name).toLowerCase();

          if (PHOTO_EXTENSIONS.has(ext)) {
            totalPhotosScanned++;
            const base = path.basename(file.name, ext);
            // Thumbnail target filename is always .jpg (or .svg if original is svg)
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

  console.log(`Total photos scanned: ${totalPhotosScanned}`);
  console.log(`Already has thumbnail: ${alreadyUpToDate}`);
  console.log(`Missing thumbnails to generate: ${tasks.length}`);

  if (tasks.length === 0) {
    console.log("\n✅ All photo thumbnails are already up to date!");
    return;
  }

  console.log(`\nGenerating ${tasks.length} photo thumbnails in parallel (concurrency: 8)...`);
  const successCount = await generateMissingThumbnailsForPhotos(tasks, 8);
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  console.log("=========================================");
  console.log(
    `✅ Finished: ${successCount}/${tasks.length} photo thumbnails generated in ${elapsed}s!`
  );
  console.log("=========================================");
}

main().catch((err) => {
  console.error("Fatal error in photo thumbnail generator:", err);
  process.exit(1);
});
