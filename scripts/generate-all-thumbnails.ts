import fs from "fs";
import path from "path";
import { generateMissingThumbnailsForPhotos } from "../lib/photo-thumbnail-generator";
import { generateMissingThumbnailsForVideos } from "../lib/video-thumbnail-generator";

const PHOTO_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".avif",
  ".heic",
  ".svg",
]);

const VIDEO_EXTENSIONS = new Set([
  ".mp4",
  ".mov",
  ".webm",
  ".mkv",
  ".m4v",
  ".avi",
  ".3gp",
  ".ogv",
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
  console.log("  🚀 Complete Media Thumbnail Generator");
  console.log("=========================================");
  console.log(`Target directory: ${targetRoot}\n`);

  if (!fs.existsSync(targetRoot)) {
    console.error(`Error: Directory not found: ${targetRoot}`);
    process.exit(1);
  }

  const photoTasks: { photoPath: string; outputThumbPath: string }[] = [];
  const videoTasks: { videoPath: string; outputThumbPath: string }[] = [];

  let totalPhotos = 0;
  let totalVideos = 0;

  function scanDir(currentDir: string) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        const lower = entry.name.toLowerCase();
        if (THUMB_FOLDER_NAMES.has(lower)) continue;

        const albumFiles = fs.readdirSync(full, { withFileTypes: true });

        // Detect if album already has Photo_Thumbs / Thumbs folder
        let photoThumbSubdir = "Thumbs";
        let videoThumbSubdir = "Video_Thumbs";

        for (const f of albumFiles) {
          if (f.isDirectory()) {
            const fLower = f.name.toLowerCase();
            if (fLower === "photo_thumbs" || fLower === "photothumbs") {
              photoThumbSubdir = f.name;
            } else if (fLower === "thumbs") {
              photoThumbSubdir = f.name;
            } else if (fLower === "video_thumbs" || fLower === "videothumbs") {
              videoThumbSubdir = f.name;
            }
          }
        }

        const photoThumbDir = path.join(full, photoThumbSubdir);
        const videoThumbDir = path.join(full, videoThumbSubdir);

        for (const file of albumFiles) {
          if (!file.isFile() || file.name.startsWith(".")) continue;
          const ext = path.extname(file.name).toLowerCase();

          if (PHOTO_EXTENSIONS.has(ext)) {
            totalPhotos++;
            const base = path.basename(file.name, ext);
            const targetFilename = ext === ".svg" ? `${base}.svg` : `${base}.jpg`;
            const outThumb = path.join(photoThumbDir, targetFilename);

            if (!fs.existsSync(outThumb) || fs.statSync(outThumb).size === 0) {
              photoTasks.push({
                photoPath: path.join(full, file.name),
                outputThumbPath: outThumb,
              });
            }
          } else if (VIDEO_EXTENSIONS.has(ext)) {
            totalVideos++;
            const base = path.basename(file.name, ext);
            const outThumb = path.join(videoThumbDir, `${base}.jpg`);

            if (!fs.existsSync(outThumb) || fs.statSync(outThumb).size === 0) {
              videoTasks.push({
                videoPath: path.join(full, file.name),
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

  console.log(`📊 Scanned Total: ${totalPhotos} photos, ${totalVideos} videos`);
  console.log(`📸 Missing photo thumbnails: ${photoTasks.length}`);
  console.log(`🎬 Missing video thumbnails: ${videoTasks.length}\n`);

  let photoSuccess = 0;
  let videoSuccess = 0;

  if (photoTasks.length > 0) {
    console.log(`⏳ Generating ${photoTasks.length} photo thumbnails in parallel (concurrency: 8)...`);
    photoSuccess = await generateMissingThumbnailsForPhotos(photoTasks, 8);
    console.log(`✅ Completed ${photoSuccess}/${photoTasks.length} photo thumbnails.`);
  } else {
    console.log("✅ All photo thumbnails already up to date.");
  }

  if (videoTasks.length > 0) {
    console.log(`\n⏳ Generating ${videoTasks.length} video thumbnails (concurrency: 4)...`);
    videoSuccess = await generateMissingThumbnailsForVideos(videoTasks, 4);
    console.log(`✅ Completed ${videoSuccess}/${videoTasks.length} video thumbnails.`);
  } else {
    console.log("✅ All video thumbnails already up to date.");
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log("\n=========================================");
  console.log(`🎉 All thumbnails processed in ${elapsed}s!`);
  console.log("=========================================");
}

main().catch((err) => {
  console.error("Fatal error in thumbnail generator:", err);
  process.exit(1);
});
