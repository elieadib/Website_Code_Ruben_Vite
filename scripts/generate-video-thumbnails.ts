import fs from "fs";
import path from "path";
import { generateMissingThumbnailsForVideos } from "../lib/video-thumbnail-generator";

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

async function main() {
  const targetRoot =
    process.argv[2] || path.join(__dirname, "..", "public", "assets");
  console.log(`=== Auto Video Thumbnail Generator ===`);
  console.log(`Target directory: ${targetRoot}`);

  if (!fs.existsSync(targetRoot)) {
    console.error(`Error: Directory not found: ${targetRoot}`);
    process.exit(1);
  }

  const tasks: { videoPath: string; outputThumbPath: string }[] = [];

  function scanDir(currentDir: string) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        const lower = entry.name.toLowerCase();
        if (
          lower === "video_thumbs" ||
          lower === "thumbs" ||
          lower === "photothumbs" ||
          lower === "thumbnails"
        )
          continue;

        const albumFiles = fs.readdirSync(full, { withFileTypes: true });
        const thumbDir = path.join(full, "Video_Thumbs");

        for (const file of albumFiles) {
          if (!file.isFile() || file.name.startsWith(".")) continue;
          const ext = path.extname(file.name).toLowerCase();
          if (VIDEO_EXTENSIONS.has(ext)) {
            const base = path.basename(file.name, ext);
            const outThumb = path.join(thumbDir, `${base}.jpg`);

            if (!fs.existsSync(outThumb) || fs.statSync(outThumb).size === 0) {
              tasks.push({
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

  console.log(`Found ${tasks.length} videos requiring thumbnails in album Video_Thumbs folders.`);
  if (tasks.length === 0) {
    console.log("All video thumbnails are up to date!");
    return;
  }

  const successCount = await generateMissingThumbnailsForVideos(tasks, 4);
  console.log(
    `\n=== Finished: ${successCount}/${tasks.length} thumbnails generated successfully in album Video_Thumbs folders! ===`
  );
}

main().catch(console.error);
