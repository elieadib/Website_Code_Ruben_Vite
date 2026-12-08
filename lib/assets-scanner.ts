import fs from "fs";
import path from "path";
import { Category, CategoryConfig, EventFolder, MediaItem, MediaType, PortfolioData, YearGroup } from "./types";
import {
  isThumbnailFolder,
  createEventThumbnailContext,
  resolveThumbnailFromContext,
  resolveVideoGifFromContext,
  resolveVideoPreviewFromContext,
  normalizeThumbKey,
  normalizeThumbKeyWithoutDate,
  EventThumbnailContext,
} from "./thumbnail-service";
import { cleanupOrphanedVideoThumbnails, queueVideoThumbnail } from "./video-thumbnail-service";
import { cleanupOrphanedPhotoThumbnails, queuePhotoThumbnail } from "./photo-thumbnail-service";
import { MediaMetadataCache } from "./media-metadata";

const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".svg", ".heic"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".mkv", ".m4v", ".ogv"]);

const SMALL_TITLE_WORDS = new Set(["of", "the", "and", "in", "on", "at", "to", "for", "with", "a", "an"]);

function formatSubtitleText(raw: string): string {
  const words = raw
    .replace(/[-_]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && SMALL_TITLE_WORDS.has(lower)) return lower;
      return word.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

// Helper: Format folder/filename into human-readable title
export function formatTitle(name: string): string {
  // Remove file extension
  const withoutExt = name.replace(/\.[^/.]+$/, "");
  
  // Remove leading date patterns like 2024-06- or 2024-05-12-
  const withoutDate = withoutExt.replace(/^\d{4}[-_]\d{2}([-_]\d{2})?[-_]?/, "");
  
  // Replace underscores and hyphens with spaces
  const spaced = withoutDate.replace(/[-_]+/g, " ").trim();
  
  // If empty after date removal, fallback to withoutExt
  const target = spaced || withoutExt;
  
  // Capitalize words
  return target
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

// Helper: Parse date from folder name
export function parseDate(folderName: string, fallbackMtime?: Date): { rawDate: string; formattedDate: string } {
  // Match YYYY-MM-DD or YYYY-MM
  const matchFull = folderName.match(/^(\d{4})[-_](\d{2})[-_](\d{2})/);
  if (matchFull) {
    const [, year, month, day] = matchFull;
    const dateObj = new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10));
    const formatted = dateObj.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    return { rawDate: `${year}-${month}-${day}`, formattedDate: formatted };
  }

  const matchYearMonth = folderName.match(/^(\d{4})[-_](\d{2})/);
  if (matchYearMonth) {
    const [, year, month] = matchYearMonth;
    const dateObj = new Date(parseInt(year, 10), parseInt(month, 10) - 1, 1);
    const formatted = dateObj.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
    return { rawDate: `${year}-${month}-01`, formattedDate: formatted };
  }

  const matchYear = folderName.match(/\b(20\d{2}|19\d{2})\b/);
  if (matchYear) {
    return { rawDate: `${matchYear[1]}-01-01`, formattedDate: matchYear[1] };
  }

  if (fallbackMtime) {
    return {
      rawDate: fallbackMtime.toISOString().split("T")[0],
      formattedDate: fallbackMtime.toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
      }),
    };
  }

  return { rawDate: "2024-01-01", formattedDate: "Recent" };
}

/**
 * Deduce Ruben's age, milestone title, and optional custom celebration subtitle from folder name:
 * e.g. "Ruben_Month_01 (2024-03)" -> { displayAge: "1 Month Old" }
 * e.g. "Ruben_Month_12b (2025-03)_Celebrating_1_Year_of_Ruben" -> { displayAge: "1 Year Old", subtitle: "Celebrating 1 Year of Ruben" }
 */
export function deduceRubenAge(folderName: string): {
  isMilestone: boolean;
  monthNumber?: number;
  displayAge: string;
  subtitle?: string;
  formattedDate?: string;
  rawDate?: string;
} {
  const monthMatch = folderName.match(/Month[-_ ]*(\d+)[a-z]?/i);
  const dateMatch =
    folderName.match(/\((\d{4})[-_](\d{2})\)/) ||
    folderName.match(/(\d{4})[-_](\d{2})/);

  let monthNum: number | undefined;
  if (monthMatch) {
    monthNum = parseInt(monthMatch[1], 10);
  }

  // Extract any custom celebration/event suffix after the milestone & date portion
  let subtitle: string | undefined;
  if (monthMatch) {
    const cleanedSuffix = folderName
      .replace(/^.*?Month[-_ ]*\d+[a-z]?/i, "")
      .replace(/\(\s*\d{4}[-_]\d{2}(?:[-_]\d{2})?\s*\)/g, "")
      .replace(/^\s*[-_]*\d{4}[-_]\d{2}(?:[-_]\d{2})?\s*/, "")
      .replace(/^[\s\-_()]+|[\s\-_()]+$/g, "");
    if (cleanedSuffix.length >= 2) {
      subtitle = formatSubtitleText(cleanedSuffix);
    }
  }

  let rawDate: string | undefined;
  let formattedDate: string | undefined;

  if (dateMatch) {
    const year = parseInt(dateMatch[1], 10);
    const month = parseInt(dateMatch[2], 10);
    rawDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const dateObj = new Date(year, month - 1, 1);
    formattedDate = dateObj.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
  }

  // If no date was found in parentheses, but we have monthNum (born March 2024)
  if (!rawDate && monthNum) {
    const baseYear = 2024;
    const baseMonth = 2; // March is month index 2 (0-indexed)
    const targetDate = new Date(baseYear, baseMonth + (monthNum - 1), 1);
    const y = targetDate.getFullYear();
    const m = String(targetDate.getMonth() + 1).padStart(2, "0");
    rawDate = `${y}-${m}-01`;
    formattedDate = targetDate.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
  }

  if (monthNum !== undefined && monthNum > 0) {
    let displayAge = "";
    if (monthNum === 1) {
      displayAge = "1 Month Old";
    } else if (monthNum < 12) {
      displayAge = `${monthNum} Months Old`;
    } else if (monthNum === 12) {
      displayAge = "1 Year Old";
    } else {
      const years = Math.floor(monthNum / 12);
      const remainingMonths = monthNum % 12;
      const yearLabel = years === 1 ? "1 Year" : `${years} Years`;
      if (remainingMonths === 0) {
        displayAge = `${yearLabel} Old`;
      } else if (remainingMonths === 1) {
        displayAge = `${yearLabel} & 1 Month Old`;
      } else {
        displayAge = `${yearLabel} & ${remainingMonths} Months Old`;
      }
    }

    return {
      isMilestone: true,
      monthNumber: monthNum,
      displayAge,
      subtitle,
      formattedDate,
      rawDate,
    };
  }

  return {
    isMilestone: false,
    displayAge: formatTitle(folderName),
    formattedDate: undefined,
    rawDate: undefined,
  };
}

let sharp: any = null;
try {
  sharp = require("sharp");
} catch {}

// Get the base assets folder path
export function getAssetsDirectory(): string {
  // If ASSETS_PATH is set (e.g. from Docker mount on Unraid), use that, else default to public/assets
  if (process.env.ASSETS_PATH && fs.existsSync(process.env.ASSETS_PATH)) {
    return process.env.ASSETS_PATH;
  }
  return path.join(process.cwd(), "public", "assets");
}

// Helper: Case-insensitive folder scanner to find subdirectories matching any candidate names
export function findMatchingDirCaseInsensitive(parentDir: string, candidateNames: string[]): string[] {
  const matches: string[] = [];
  try {
    if (!fs.existsSync(parentDir)) return matches;
    const entries = fs.readdirSync(parentDir, { withFileTypes: true });
    const lowerCandidates = new Set(candidateNames.map((c) => c.toLowerCase()));
    for (const entry of entries) {
      if (entry.isDirectory() && lowerCandidates.has(entry.name.toLowerCase())) {
        matches.push(path.join(parentDir, entry.name));
      }
    }
  } catch {}
  return matches;
}

const PHOTO_THUMB_DIR_NAMES = [
  "Photo_Thumbs",
  "photo_thumbs",
  "Photo_thumbs",
  "photo_Thumbs",
  "PhotoThumbs",
  "photothumbs",
  "thumbnails",
  "Thumbnails",
  "thumbs",
  "Thumbs",
];

const VIDEO_THUMB_DIR_NAMES = [
  "Video_Thumbs",
  "video_thumbs",
  "Video_thumbs",
  "video_Thumbs",
  "VideoThumbs",
  "videothumbs",
];

const THUMB_DIRS_TTL_MS = 5 * 60 * 1000;
let cachedPhotoThumbDirs: { dirs: string[]; expiresAt: number } | null = null;
let cachedVideoThumbDirs: { dirs: string[]; expiresAt: number } | null = null;

// Get all candidate directories for Photo_Thumbs (handling Unraid external mounts and internal public/assets)
export function getPhotoThumbsDirectories(): string[] {
  const now = Date.now();
  if (cachedPhotoThumbDirs && now < cachedPhotoThumbDirs.expiresAt) {
    return cachedPhotoThumbDirs.dirs;
  }

  const dirs: string[] = [];
  if (process.env.PHOTO_THUMBS_PATH) dirs.push(process.env.PHOTO_THUMBS_PATH);

  const searchRoots = [
    getAssetsDirectory(),
    path.dirname(getAssetsDirectory()),
    path.join(process.cwd(), "public"),
    path.join(process.cwd(), "public", "assets"),
    process.cwd(),
    "/app/public",
    "/app/public/assets",
    "/app",
  ];

  for (const root of searchRoots) {
    dirs.push(...findMatchingDirCaseInsensitive(root, PHOTO_THUMB_DIR_NAMES));
  }

  dirs.push(path.join(getAssetsDirectory(), "Photo_Thumbs"));
  dirs.push(path.join(process.cwd(), "public", "assets", "Photo_Thumbs"));
  dirs.push(path.join(process.cwd(), "public", "Photo_Thumbs"));
  dirs.push("/app/public/assets/Photo_Thumbs");
  dirs.push("/app/public/Photo_Thumbs");

  const resolved = Array.from(new Set(dirs)).filter((d) => fs.existsSync(d));
  cachedPhotoThumbDirs = { dirs: resolved, expiresAt: now + THUMB_DIRS_TTL_MS };
  return resolved;
}

// Legacy single directory getter
export function getPhotoThumbsDirectory(): string {
  const dirs = getPhotoThumbsDirectories();
  return dirs[0] || path.join(process.cwd(), "public", "Photo_Thumbs");
}

// Get all candidate directories for Video_Thumbs (handling Unraid external mounts and internal public/assets)
export function getVideoThumbsDirectories(): string[] {
  const now = Date.now();
  if (cachedVideoThumbDirs && now < cachedVideoThumbDirs.expiresAt) {
    return cachedVideoThumbDirs.dirs;
  }

  const dirs: string[] = [];
  if (process.env.VIDEO_THUMBS_PATH) dirs.push(process.env.VIDEO_THUMBS_PATH);

  const searchRoots = [
    getAssetsDirectory(),
    path.dirname(getAssetsDirectory()),
    path.join(process.cwd(), "public"),
    path.join(process.cwd(), "public", "assets"),
    process.cwd(),
    "/app/public",
    "/app/public/assets",
    "/app",
  ];

  for (const root of searchRoots) {
    dirs.push(...findMatchingDirCaseInsensitive(root, VIDEO_THUMB_DIR_NAMES));
  }

  dirs.push(path.join(getAssetsDirectory(), "Video_Thumbs"));
  dirs.push(path.join(process.cwd(), "public", "assets", "Video_Thumbs"));
  dirs.push(path.join(process.cwd(), "public", "Video_Thumbs"));
  dirs.push("/app/public/assets/Video_Thumbs");
  dirs.push("/app/public/Video_Thumbs");

  const resolved = Array.from(new Set(dirs)).filter((d) => fs.existsSync(d));
  cachedVideoThumbDirs = { dirs: resolved, expiresAt: now + THUMB_DIRS_TTL_MS };
  return resolved;
}

// Legacy single directory getter
export function getVideoThumbsDirectory(): string {
  const dirs = getVideoThumbsDirectories();
  return dirs[0] || path.join(process.cwd(), "public", "Video_Thumbs");
}

export interface DiscoveredThumbFile {
  filename: string;
  relativePath: string;
  fullPath: string;
}

function scanFilesRecursively(dir: string, baseDir: string, allowedExtensions: Set<string>): DiscoveredThumbFile[] {
  const results: DiscoveredThumbFile[] = [];
  try {
    if (!fs.existsSync(dir)) return results;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...scanFilesRecursively(full, baseDir, allowedExtensions));
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (allowedExtensions.has(ext)) {
          const rel = path.relative(baseDir, full);
          results.push({
            filename: entry.name,
            relativePath: rel,
            fullPath: full,
          });
        }
      }
    }
  } catch {}
  return results;
}

/**
 * Fast single-pass in-memory index for all Photo_Thumbs across candidate directories and subfolders
 */
export class PhotoThumbsIndex {
  private exactMap = new Map<string, string>();
  private noDateMap = new Map<string, string>();
  private categoryMap = new Map<string, string>();

  constructor(dirs: string[]) {
    const seenPaths = new Set<string>();
    for (const dir of dirs) {
      const files = scanFilesRecursively(dir, dir, PHOTO_EXTENSIONS);
      for (const file of files) {
        if (seenPaths.has(file.fullPath)) continue;
        seenPaths.add(file.fullPath);

        const urlSegments = file.relativePath.split(path.sep).map(encodeURIComponent).join("/");
        const webUrl = `/Photo_Thumbs/${urlSegments}`;

        const normKey = normalizeThumbKey(file.filename);
        const noDateKey = normalizeThumbKeyWithoutDate(file.filename);

        if (!this.exactMap.has(normKey)) {
          this.exactMap.set(normKey, webUrl);
        }
        if (!this.noDateMap.has(noDateKey)) {
          this.noDateMap.set(noDateKey, webUrl);
        }

        const parts = file.relativePath.split(path.sep);
        if (parts.length > 1) {
          const catSubfolder = parts[0].toLowerCase();
          const catKey = `${catSubfolder}/${normKey}`;
          if (!this.categoryMap.has(catKey)) {
            this.categoryMap.set(catKey, webUrl);
          }
        }
      }
    }
  }

  findThumb(eventFolderName: string, categoryFolderName?: string): string | undefined {
    const normKey = normalizeThumbKey(eventFolderName);

    // 1. Check category-scoped map if category is known
    if (categoryFolderName) {
      const catKey = `${categoryFolderName.toLowerCase()}/${normKey}`;
      const catMatch = this.categoryMap.get(catKey);
      if (catMatch) return catMatch;
    }

    // 2. Check exact normalized key
    const exactMatch = this.exactMap.get(normKey);
    if (exactMatch) return exactMatch;

    // 3. Check without-date key
    const noDateKey = normalizeThumbKeyWithoutDate(eventFolderName);
    const noDateMatch = this.noDateMap.get(noDateKey);
    if (noDateMatch) return noDateMatch;

    return undefined;
  }
}

/**
 * Fast single-pass in-memory index for all Video_Thumbs across candidate directories and subfolders
 */
export class VideoThumbsIndex {
  private exactThumbMap = new Map<string, string>();
  private exactGifMap = new Map<string, string>();
  private exactPreviewMap = new Map<string, string>();
  private categoryThumbMap = new Map<string, string>();
  private categoryGifMap = new Map<string, string>();
  private categoryPreviewMap = new Map<string, string>();

  constructor(dirs: string[]) {
    const seenPaths = new Set<string>();
    const allowed = new Set([...Array.from(PHOTO_EXTENSIONS), ".gif", ".mp4", ".webm"]);
    for (const dir of dirs) {
      const files = scanFilesRecursively(dir, dir, allowed);
      for (const file of files) {
        if (seenPaths.has(file.fullPath)) continue;
        seenPaths.add(file.fullPath);

        const urlSegments = file.relativePath.split(path.sep).map(encodeURIComponent).join("/");
        const webUrl = `/Video_Thumbs/${urlSegments}`;
        const ext = path.extname(file.filename).toLowerCase();
        const parts = file.relativePath.split(path.sep);
        const catSubfolder = parts.length > 1 ? parts[0].toLowerCase() : null;

        if (ext === ".mp4" || ext === ".webm") {
          const stripped = file.filename.replace(/\.(mp4|webm)$/i, "").replace(/[._-]preview$/i, "");
          const normKey = normalizeThumbKey(stripped);
          if (!this.exactPreviewMap.has(normKey)) this.exactPreviewMap.set(normKey, webUrl);
          if (catSubfolder && !this.categoryPreviewMap.has(`${catSubfolder}/${normKey}`)) {
            this.categoryPreviewMap.set(`${catSubfolder}/${normKey}`, webUrl);
          }
        } else if (ext === ".gif") {
          const normKey = normalizeThumbKey(file.filename);
          if (!this.exactGifMap.has(normKey)) this.exactGifMap.set(normKey, webUrl);
          if (catSubfolder && !this.categoryGifMap.has(`${catSubfolder}/${normKey}`)) {
            this.categoryGifMap.set(`${catSubfolder}/${normKey}`, webUrl);
          }
        } else {
          const normKey = normalizeThumbKey(file.filename);
          if (!this.exactThumbMap.has(normKey)) this.exactThumbMap.set(normKey, webUrl);
          if (catSubfolder && !this.categoryThumbMap.has(`${catSubfolder}/${normKey}`)) {
            this.categoryThumbMap.set(`${catSubfolder}/${normKey}`, webUrl);
          }
        }
      }
    }
  }

  findThumbAndGif(
    eventFolderName: string,
    categoryFolderName?: string
  ): { thumbSrc?: string; gifSrc?: string; previewVideoSrc?: string } {
    const normKey = normalizeThumbKey(eventFolderName);
    let thumbSrc: string | undefined;
    let gifSrc: string | undefined;
    let previewVideoSrc: string | undefined;

    if (categoryFolderName) {
      const catKey = `${categoryFolderName.toLowerCase()}/${normKey}`;
      thumbSrc = this.categoryThumbMap.get(catKey);
      gifSrc = this.categoryGifMap.get(catKey);
      previewVideoSrc = this.categoryPreviewMap.get(catKey);
    }

    if (!thumbSrc) thumbSrc = this.exactThumbMap.get(normKey);
    if (!gifSrc) gifSrc = this.exactGifMap.get(normKey);
    if (!previewVideoSrc) previewVideoSrc = this.exactPreviewMap.get(normKey);

    return { thumbSrc, gifSrc, previewVideoSrc };
  }
}

// Find existing folder thumbnail in Photo_Thumbs directories or fallback to album's Thumbs folder
export async function resolveOrCreateFolderThumbnail(
  eventFolderName: string,
  firstPhotoPath?: string,
  eventContext?: EventThumbnailContext,
  categoryFolderName?: string,
  photoIndex?: PhotoThumbsIndex
): Promise<string | undefined> {
  const index = photoIndex || new PhotoThumbsIndex(getPhotoThumbsDirectories());

  // 1. Search in Photo_Thumbs index (covers external share, public/Photo_Thumbs, subfolders, NFC)
  const matchedThumb = index.findThumb(eventFolderName, categoryFolderName);
  if (matchedThumb) {
    return matchedThumb;
  }

  // 2. If not found in Photo_Thumbs directories, fallback to the first photo thumbnail in the album's own Thumbs folder!
  if (eventContext?.firstThumbFile && categoryFolderName) {
    let subfolder = eventContext.firstThumbFolder || eventContext.thumbFolderName || "Thumbs";
    let filename = eventContext.firstThumbFile;
    if (filename.includes("/")) {
      const slashIdx = filename.indexOf("/");
      subfolder = filename.substring(0, slashIdx);
      filename = filename.substring(slashIdx + 1);
    }
    return `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
      eventFolderName
    )}/${encodeURIComponent(subfolder)}/${encodeURIComponent(filename)}`;
  }

  // 3. If still not found and firstPhotoPath exists, auto-generate thumbnail with sharp if writable
  const dirs = getPhotoThumbsDirectories();
  if (firstPhotoPath && sharp && fs.existsSync(firstPhotoPath) && dirs.length > 0) {
    try {
      const targetDir = dirs[0];
      const targetFileName = `${eventFolderName}.jpg`;
      const targetPath = path.join(targetDir, targetFileName);
      const tmpPath = `${targetPath}.tmp.${process.pid}`;
      await sharp(firstPhotoPath)
        .rotate()
        .resize({ width: 720, height: 480, fit: "cover", withoutEnlargement: true })
        .jpeg({ quality: 82, mozjpeg: true })
        .toFile(tmpPath);
      fs.renameSync(tmpPath, targetPath);
      return `/Photo_Thumbs/${encodeURIComponent(targetFileName)}`;
    } catch {
      // Auto-generate failed, fallback gracefully without copying raw 12MB HEIC/JPEG files
    }
  }

  return undefined;
}

// Resolve static thumbnail, 4s hover MP4 preview, and animated GIF for video folders
export async function resolveVideoFolderThumbAndGif(
  eventFolderName: string,
  eventContext?: EventThumbnailContext,
  categoryFolderName?: string,
  videoIndex?: VideoThumbsIndex
): Promise<{ thumbSrc?: string; gifSrc?: string; previewVideoSrc?: string }> {
  const index = videoIndex || new VideoThumbsIndex(getVideoThumbsDirectories());

  // 1. Search across Video_Thumbs directories & subfolders
  const {
    thumbSrc: indexedThumb,
    gifSrc: indexedGif,
    previewVideoSrc: indexedPreview,
  } = index.findThumbAndGif(eventFolderName, categoryFolderName);
  let thumbSrc = indexedThumb;
  let gifSrc = indexedGif;
  let previewVideoSrc = indexedPreview;

  // 2. Fallback to first video thumbnail, preview clip, and GIF from the album's own Video_Thumbs/ folder!
  if (categoryFolderName) {
    if (!thumbSrc && eventContext?.firstThumbFile) {
      let subfolder = eventContext.firstThumbFolder || eventContext.thumbFolderName || "Video_Thumbs";
      let filename = eventContext.firstThumbFile;
      if (filename.includes("/")) {
        const slashIdx = filename.indexOf("/");
        subfolder = filename.substring(0, slashIdx);
        filename = filename.substring(slashIdx + 1);
      }
      thumbSrc = `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
        eventFolderName
      )}/${encodeURIComponent(subfolder)}/${encodeURIComponent(filename)}`;
    }
    if (!previewVideoSrc && eventContext?.firstPreviewVideoFile) {
      const subfolder = eventContext.firstPreviewVideoFolder || eventContext.videoThumbFolder || "Video_Thumbs";
      previewVideoSrc = `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
        eventFolderName
      )}/${encodeURIComponent(subfolder)}/${encodeURIComponent(eventContext.firstPreviewVideoFile)}`;
    }
    if (!gifSrc && eventContext?.firstGifFile) {
      let subfolder = eventContext.firstGifFolder || eventContext.thumbFolderName || "Video_Thumbs";
      let filename = eventContext.firstGifFile;
      if (filename.includes("/")) {
        const slashIdx = filename.indexOf("/");
        subfolder = filename.substring(0, slashIdx);
        filename = filename.substring(slashIdx + 1);
      }
      gifSrc = `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
        eventFolderName
      )}/${encodeURIComponent(subfolder)}/${encodeURIComponent(filename)}`;
    }
  }

  return { thumbSrc, gifSrc, previewVideoSrc };
}

// Load default categories config
export function loadCategoryConfigs(): CategoryConfig[] {
  try {
    const configPath = path.join(process.cwd(), "config", "categories.json");
    if (fs.existsSync(configPath)) {
      const data = fs.readFileSync(configPath, "utf-8");
      return JSON.parse(data);
    }
  } catch (error) {
    console.error("Error reading categories.json:", error);
  }
  
  return [
    {
      id: "rubens-journey",
      name: "Ruben's Journey",
      slug: "rubens-journey",
      folderName: "rubens-journey",
      description: "Cherished monthly milestones, laughter, and precious memories as Ruben grows.",
      type: "mixed",
      icon: "Heart",
      accentColor: "#0ea5e9",
      themeClass: "from-sky-500/10 via-cyan-500/5 to-amber-500/10",
      badgeColor: "bg-sky-50 text-sky-700 border-sky-200",
    },
  ];
}

// Load custom media rotation overrides
export function loadMediaRotations(): Record<string, number> {
  try {
    const configPath = path.join(process.cwd(), "config", "media-rotations.json");
    if (fs.existsSync(configPath)) {
      const data = fs.readFileSync(configPath, "utf-8");
      return JSON.parse(data);
    }
  } catch (error) {
    console.error("Error reading media-rotations.json:", error);
  }
  return {};
}

const imageDimensionCache = new Map<string, { width: number; height: number } | null>();

export function getFastImageDimensions(filePath: string): { width: number; height: number } | null {
  if (imageDimensionCache.has(filePath)) {
    return imageDimensionCache.get(filePath)!;
  }

  let fd: number | undefined;
  try {
    if (!fs.existsSync(filePath)) {
      imageDimensionCache.set(filePath, null);
      return null;
    }
    fd = fs.openSync(filePath, "r");
    // Read up to 64KB so large APP1/EXIF headers can be skipped cleanly via JPEG segment lengths
    const buffer = Buffer.alloc(65536);
    const bytesRead = fs.readSync(fd, buffer, 0, buffer.length, 0);
    if (bytesRead < 24) {
      imageDimensionCache.set(filePath, null);
      return null;
    }

    // PNG check
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) {
      const width = buffer.readUInt32BE(16);
      const height = buffer.readUInt32BE(20);
      if (width > 0 && height > 0) {
        const res = { width, height };
        imageDimensionCache.set(filePath, res);
        return res;
      }
    }

    // JPEG check — walk marker segments by declared length so EXIF embedded thumbnails are skipped
    if (buffer[0] === 0xFF && buffer[1] === 0xD8) {
      let i = 2;
      while (i + 3 < bytesRead) {
        // Advance past fill bytes (0xFF)
        if (buffer[i] !== 0xFF) {
          i++;
          continue;
        }
        while (i < bytesRead && buffer[i] === 0xFF) i++;
        if (i >= bytesRead) break;

        const marker = buffer[i++];
        // Standalone markers without length (RST0..RST7, SOI, EOI, TEM)
        if (marker === 0xD8 || marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
          continue;
        }
        // Start of Scan (entropy-coded image data follows — no more SOF headers)
        if (marker === 0xDA) break;

        if (i + 2 > bytesRead) break;
        const segmentLen = buffer.readUInt16BE(i);
        if (segmentLen < 2) break;

        // SOF0, SOF1, SOF2, SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
        const isSof =
          (marker >= 0xC0 && marker <= 0xC3) ||
          (marker >= 0xC5 && marker <= 0xC7) ||
          (marker >= 0xC9 && marker <= 0xCB) ||
          (marker >= 0xCD && marker <= 0xCF);

        if (isSof && i + 7 <= bytesRead) {
          const height = buffer.readUInt16BE(i + 3);
          const width = buffer.readUInt16BE(i + 5);
          if (width > 0 && height > 0) {
            const res = { width, height };
            imageDimensionCache.set(filePath, res);
            return res;
          }
          break;
        }

        i += segmentLen;
      }
    }

    // WebP check
    if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
      const vp8 = buffer.toString("ascii", 12, 16);
      if (vp8 === "VP8X" && bytesRead >= 30) {
        const width = 1 + buffer.readUIntLE(24, 3);
        const height = 1 + buffer.readUIntLE(27, 3);
        if (width > 0 && height > 0) {
          const res = { width, height };
          imageDimensionCache.set(filePath, res);
          return res;
        }
      } else if (vp8 === "VP8L" && bytesRead >= 25) {
        const b0 = buffer[21];
        const b1 = buffer[22];
        const b2 = buffer[23];
        const b3 = buffer[24];
        const width = 1 + (((b1 & 0x3F) << 8) | b0);
        const height = 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6));
        if (width > 0 && height > 0) {
          const res = { width, height };
          imageDimensionCache.set(filePath, res);
          return res;
        }
      } else if (vp8 === "VP8 " && bytesRead >= 30 && buffer[23] === 0x9D && buffer[24] === 0x01 && buffer[25] === 0x2A) {
        const width = buffer.readUInt16LE(26) & 0x3FFF;
        const height = buffer.readUInt16LE(28) & 0x3FFF;
        if (width > 0 && height > 0) {
          const res = { width, height };
          imageDimensionCache.set(filePath, res);
          return res;
        }
      }
    }
  } catch {} finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
  imageDimensionCache.set(filePath, null);
  return null;
}

export const getFastJpegDimensions = getFastImageDimensions;

let cachedPortfolioData: PortfolioData | null = null;
let lastScanTimestamp = 0;
let activeScanPromise: Promise<PortfolioData> | null = null;
let scanGeneration = 0;
const CACHE_TTL_MS = 1000 * 60 * 60; // 1 hour in-memory cache

export function invalidatePortfolioCache(): void {
  scanGeneration++;
  cachedPortfolioData = null;
  lastScanTimestamp = 0;
  cachedPhotoThumbDirs = null;
  cachedVideoThumbDirs = null;
  imageDimensionCache.clear();
}

// Scan the local directory dynamically with in-memory caching and single-pass disk indexing
export async function scanPortfolioAssets(forceRefresh = false, forceThumbs = false): Promise<PortfolioData> {
  const now = Date.now();
  if (!forceRefresh && !forceThumbs && cachedPortfolioData && now - lastScanTimestamp < CACHE_TTL_MS) {
    return cachedPortfolioData;
  }

  if (!forceRefresh && !forceThumbs && activeScanPromise) {
    return activeScanPromise;
  }

  if (forceRefresh || forceThumbs) {
    scanGeneration++;
  }
  const myGeneration = scanGeneration;

  const scanPromise = doScanPortfolioAssets(forceRefresh, forceThumbs, myGeneration).finally(() => {
    if (activeScanPromise === scanPromise) {
      activeScanPromise = null;
    }
  });
  activeScanPromise = scanPromise;

  return scanPromise;
}

async function doScanPortfolioAssets(
  forceRefresh = false,
  forceThumbs = false,
  myGeneration = scanGeneration
): Promise<PortfolioData> {

  const assetsDir = getAssetsDirectory();
  const definedConfigs = loadCategoryConfigs();
  const mediaRotations = loadMediaRotations();
  const metadataCache = new MediaMetadataCache();
  const configMap = new Map<string, CategoryConfig>();
  definedConfigs.forEach((c) => configMap.set(c.folderName.toLowerCase(), c));

  // Ensure assets directory exists
  if (!fs.existsSync(assetsDir)) {
    fs.mkdirSync(assetsDir, { recursive: true });
  }

  const categoryEntries = await fs.promises.readdir(assetsDir, { withFileTypes: true });
  const categories: Category[] = [];
  const allMediaItems: MediaItem[] = [];
  const allEvents: EventFolder[] = [];

  // Single-pass in-memory index for all album covers and hover GIFs
  const photoThumbsDirs = getPhotoThumbsDirectories();
  const videoThumbsDirs = getVideoThumbsDirectories();
  const photoThumbsIndex = new PhotoThumbsIndex(photoThumbsDirs);
  const videoThumbsIndex = new VideoThumbsIndex(videoThumbsDirs);

  // Group directories
  for (const catEntry of categoryEntries) {
    if (!catEntry.isDirectory() || catEntry.name.startsWith(".") || isThumbnailFolder(catEntry.name)) continue;

    const folderName = catEntry.name;
    const catPath = path.join(assetsDir, folderName);
    
    // Find or synthesize config
    let config = configMap.get(folderName.toLowerCase());
    if (!config) {
      const title = formatTitle(folderName);
      const isVideo = folderName.toLowerCase().includes("video");
      config = {
        id: folderName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name: title,
        slug: folderName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        folderName: folderName,
        description: `Galleries and events inside ${title}.`,
        type: isVideo ? "video" : "photo",
        icon: isVideo ? "Film" : "Image",
        accentColor: "#6366f1",
        themeClass: "from-indigo-500/10 via-purple-500/5 to-pink-500/10",
        badgeColor: "bg-indigo-50 text-indigo-700 border-indigo-200",
      };
    }

    const eventEntries = await fs.promises.readdir(catPath, { withFileTypes: true });
    const events: EventFolder[] = [];

    for (const eventEntry of eventEntries) {
      if (!eventEntry.isDirectory() || eventEntry.name.startsWith(".") || isThumbnailFolder(eventEntry.name)) continue;

      const eventFolderName = eventEntry.name;
      const eventPath = path.join(catPath, eventFolderName);
      const eventStat = await fs.promises.stat(eventPath);

      // Deduce milestone age and date from folder name (e.g. Ruben_Month_01 (2024-03))
      const milestone = deduceRubenAge(eventFolderName);
      const { rawDate: parsedRawDate, formattedDate: parsedFormattedDate } = parseDate(eventFolderName, eventStat.mtime);
      const rawDate = milestone.rawDate || parsedRawDate;
      const formattedDate = milestone.formattedDate || parsedFormattedDate;
      const eventTitle = milestone.isMilestone ? milestone.displayAge : formatTitle(eventFolderName);
      const eventId = `${config.slug}--${eventFolderName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

      const mediaEntries = await fs.promises.readdir(eventPath, { withFileTypes: true });

      // Automatically clean up orphaned thumbnails if media files were removed
      await cleanupOrphanedVideoThumbnails(eventPath, mediaEntries);
      await cleanupOrphanedPhotoThumbnails(eventPath, mediaEntries);

      // Build single-pass in-memory thumbnail context for this entire event folder
      const eventContext = await createEventThumbnailContext(eventPath, mediaEntries);

      const items: MediaItem[] = [];

      for (const mediaEntry of mediaEntries) {
        if (!mediaEntry.isFile() || mediaEntry.name.startsWith(".")) continue;

        const filename = mediaEntry.name;
        const rawExt = path.extname(filename);
        const ext = rawExt.toLowerCase();
        let type: MediaType | null = null;

        if (PHOTO_EXTENSIONS.has(ext)) {
          type = "photo";
        } else if (VIDEO_EXTENSIONS.has(ext)) {
          type = "video";
        }

        if (!type) continue;

        const mediaFilePath = path.join(eventPath, filename);
        const meta = await metadataCache.resolveMediaMetadata(
          `${folderName}/${eventFolderName}/${filename}`,
          mediaFilePath,
          filename,
          ext,
          type,
          rawDate
        );

        // Web accessible source URL for full-res media
        const src = `/assets/${encodeURIComponent(folderName)}/${encodeURIComponent(eventFolderName)}/${encodeURIComponent(filename)}`;

        // Fast O(1) in-memory resolution of thumbnail
        const thumbSrc = resolveThumbnailFromContext(
          folderName,
          eventFolderName,
          filename,
          type,
          eventContext
        );

        const hasResolvedThumb = Boolean(thumbSrc && thumbSrc !== src);
        const baseName = path.basename(filename, rawExt);

        let gifSrc: string | undefined;
        let previewVideoSrc: string | undefined;

        if (type === "photo") {
          if (!hasResolvedThumb && ext !== ".svg") {
            const outThumbPath = path.join(eventPath, "Thumbs", `${baseName}.jpg`);
            queuePhotoThumbnail(mediaFilePath, outThumbPath);
          }
        } else {
          gifSrc = resolveVideoGifFromContext(folderName, eventFolderName, filename, eventContext);
          previewVideoSrc = resolveVideoPreviewFromContext(folderName, eventFolderName, filename, eventContext);
          if (forceThumbs || !hasResolvedThumb || !previewVideoSrc) {
            const outThumbPath = path.join(eventPath, "Video_Thumbs", `${baseName}.jpg`);
            queueVideoThumbnail(mediaFilePath, outThumbPath, forceThumbs, true);
          }
        }

        const itemId = `${eventId}--${filename.replace(/[^a-z0-9]+/gi, "-")}`;

        let aspectRatio = "landscape";
        if (hasResolvedThumb && thumbSrc.startsWith("/assets/")) {
          const relThumb = thumbSrc
            .slice("/assets/".length)
            .split("/")
            .map(decodeURIComponent)
            .join(path.sep);
          const thumbDiskPath = path.join(assetsDir, relThumb);
          const dim = getFastImageDimensions(thumbDiskPath);
          if (dim) {
            aspectRatio =
              dim.height > dim.width
                ? "portrait"
                : dim.width === dim.height
                ? "square"
                : "landscape";
          }
        } else if (type === "photo") {
          const dim = getFastImageDimensions(mediaFilePath);
          if (dim) {
            aspectRatio =
              dim.height > dim.width
                ? "portrait"
                : dim.width === dim.height
                ? "square"
                : "landscape";
          }
        }

        const rotation = mediaRotations[itemId] ?? mediaRotations[filename] ?? 0;

        const mediaItem: MediaItem = {
          id: itemId,
          filename,
          title: formatTitle(filename),
          src,
          thumbSrc,
          type,
          extension: ext,
          sizeBytes: meta.sizeBytes,
          date: meta.formattedDate,
          timestamp: meta.timestamp,
          categorySlug: config.slug,
          categoryName: config.name,
          eventId,
          eventTitle,
          aspectRatio,
          gifSrc,
          previewVideoSrc,
          rotation,
        };

        items.push(mediaItem);
        allMediaItems.push(mediaItem);
      }

      // Sort items: cover first if named cover/thumbnail, then alphabetical
      items.sort((a, b) => {
        const isCoverA = a.filename.toLowerCase().includes("cover") || a.filename.toLowerCase().includes("thumb");
        const isCoverB = b.filename.toLowerCase().includes("cover") || b.filename.toLowerCase().includes("thumb");
        if (isCoverA && !isCoverB) return -1;
        if (!isCoverA && isCoverB) return 1;
        return a.filename.localeCompare(b.filename, undefined, { numeric: true });
      });

      if (items.length > 0) {
        const photoCount = items.filter((i) => i.type === "photo").length;
        const videoCount = items.filter((i) => i.type === "video").length;

        // Find best cover media (prefer cover image or first item)
        const coverMedia = items[0];

        // Resolve folder thumbnail, 4s hover MP4 preview, & GIF
        let folderThumbSrc: string | undefined;
        let folderGifSrc: string | undefined;
        let folderPreviewVideoSrc: string | undefined;

        if (config.type === "photo") {
          const firstPhotoItem = items.find((i) => i.type === "photo");
          const firstPhotoPath = firstPhotoItem ? path.join(eventPath, firstPhotoItem.filename) : undefined;
          folderThumbSrc = await resolveOrCreateFolderThumbnail(
            eventFolderName,
            firstPhotoPath,
            eventContext,
            folderName,
            photoThumbsIndex
          );
        } else if (config.type === "video") {
          const v = await resolveVideoFolderThumbAndGif(
            eventFolderName,
            eventContext,
            folderName,
            videoThumbsIndex
          );
          folderThumbSrc = v.thumbSrc;
          folderGifSrc = v.gifSrc;
          folderPreviewVideoSrc = v.previewVideoSrc;
        } else {
          // Mixed category (photos + videos)
          const firstPhotoItem = items.find((i) => i.type === "photo");
          const firstPhotoPath = firstPhotoItem ? path.join(eventPath, firstPhotoItem.filename) : undefined;
          folderThumbSrc = await resolveOrCreateFolderThumbnail(
            eventFolderName,
            firstPhotoPath,
            eventContext,
            folderName,
            photoThumbsIndex
          );
          const v = await resolveVideoFolderThumbAndGif(
            eventFolderName,
            eventContext,
            folderName,
            videoThumbsIndex
          );
          if (!folderThumbSrc && v.thumbSrc) {
            folderThumbSrc = v.thumbSrc;
          }
          if (v.gifSrc) {
            folderGifSrc = v.gifSrc;
          }
          if (v.previewVideoSrc) {
            folderPreviewVideoSrc = v.previewVideoSrc;
          }
        }

        const firstVideoWithPreview = items.find((i) => i.type === "video" && i.previewVideoSrc);

        const eventFolder: EventFolder = {
          id: eventId,
          folderName: eventFolderName,
          title: eventTitle,
          subtitle: milestone.subtitle,
          displayAge: milestone.displayAge,
          monthNumber: milestone.monthNumber,
          rawDate,
          formattedDate,
          categorySlug: config.slug,
          categoryName: config.name,
          coverMedia,
          items,
          photoCount,
          videoCount,
          folderThumbSrc: folderThumbSrc || coverMedia.thumbSrc || coverMedia.src,
          folderGifSrc: folderGifSrc || coverMedia.gifSrc,
          folderPreviewVideoSrc:
            folderPreviewVideoSrc ||
            coverMedia.previewVideoSrc ||
            firstVideoWithPreview?.previewVideoSrc,
        };

        events.push(eventFolder);
        allEvents.push(eventFolder);
      }
    }

    // Sort events: if milestone months are present, sort chronologically by monthNumber!
    const hasMilestones = events.some((e) => e.monthNumber !== undefined);
    if (hasMilestones) {
      events.sort((a, b) => {
        if (a.monthNumber !== undefined && b.monthNumber !== undefined) {
          if (a.monthNumber !== b.monthNumber) return a.monthNumber - b.monthNumber;
          return a.folderName.localeCompare(b.folderName, undefined, { numeric: true });
        }
        return a.rawDate.localeCompare(b.rawDate);
      });
    } else {
      events.sort((a, b) => b.rawDate.localeCompare(a.rawDate));
    }

    const totalPhotos = events.reduce((acc, e) => acc + e.photoCount, 0);
    const totalVideos = events.reduce((acc, e) => acc + e.videoCount, 0);
    const totalItems = totalPhotos + totalVideos;

    categories.push({
      ...config,
      events,
      totalItems,
      totalPhotos,
      totalVideos,
    });
  }

  // Also sort categories by defined config order if available
  const definedSlugs = definedConfigs.map((c) => c.slug);
  categories.sort((a, b) => {
    const idxA = definedSlugs.indexOf(a.slug);
    const idxB = definedSlugs.indexOf(b.slug);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.name.localeCompare(b.name);
  });

  // Dynamic Year-Based Grouping (0 to 1 Year, 1 to 2 Years, ...)
  const years = groupEventsByYear(allEvents);

  const stats = {
    totalCategories: categories.length,
    totalEvents: allEvents.length,
    totalPhotos: allMediaItems.filter((i) => i.type === "photo").length,
    totalVideos: allMediaItems.filter((i) => i.type === "video").length,
  };

  const result: PortfolioData = {
    categories,
    years,
    heroMedia: [],
    recentEvents: [],
    stats,
    lastScanned: new Date().toISOString(),
  };

  metadataCache.saveIfDirty();
  if (myGeneration === scanGeneration) {
    cachedPortfolioData = result;
    lastScanTimestamp = Date.now();
  }

  return result;
}

const YEAR_CONFIGS = [
  {
    yearNumber: 1,
    slug: "0-to-1-year",
    title: "0 to 1 Year",
    ageRange: "Birth to 1 Year Old",
    dateRange: "March 2024 – March 2025",
    description: "First smiles, tummy time, baby giggles, and precious milestone steps.",
    icon: "Baby",
    accentColor: "#0ea5e9",
    badgeColor: "bg-sky-500/20 text-sky-300 border-sky-400/30",
    themeClass: "from-sky-500/15 via-cyan-500/10 to-amber-500/10",
  },
  {
    yearNumber: 2,
    slug: "1-to-2-years",
    title: "1 to 2 Years",
    ageRange: "1 to 2 Years Old",
    dateRange: "April 2025 – March 2026",
    description: "First words, curious exploration, running around, and endless wonder.",
    icon: "Sparkles",
    accentColor: "#10b981",
    badgeColor: "bg-emerald-500/20 text-emerald-300 border-emerald-400/30",
    themeClass: "from-emerald-500/15 via-teal-500/10 to-lime-500/10",
  },
  {
    yearNumber: 3,
    slug: "2-to-3-years",
    title: "2 to 3 Years",
    ageRange: "2 to 3 Years Old",
    dateRange: "April 2026 – March 2027",
    description: "Preschool adventures, imagination, boundless energy, and playful laughter.",
    icon: "Heart",
    accentColor: "#a855f7",
    badgeColor: "bg-purple-500/20 text-purple-300 border-purple-400/30",
    themeClass: "from-purple-500/15 via-indigo-500/10 to-pink-500/10",
  },
  {
    yearNumber: 4,
    slug: "3-to-4-years",
    title: "3 to 4 Years",
    ageRange: "3 to 4 Years Old",
    dateRange: "April 2027 – March 2028",
    description: "Creative discoveries, storytelling, friendships, and milestone moments.",
    icon: "Smile",
    accentColor: "#f43f5e",
    badgeColor: "bg-rose-500/20 text-rose-300 border-rose-400/30",
    themeClass: "from-rose-500/15 via-orange-500/10 to-yellow-500/10",
  },
];

/**
 * Group monthly album events into 1-year collections (0 to 1 Year, 1 to 2 Years, ...)
 */
export function groupEventsByYear(events: EventFolder[]): YearGroup[] {
  const yearMap = new Map<number, EventFolder[]>();

  for (const event of events) {
    let yearNum = 1;
    if (event.monthNumber !== undefined && event.monthNumber > 0) {
      yearNum = Math.max(1, Math.ceil(event.monthNumber / 12));
    } else if (event.rawDate) {
      const parts = event.rawDate.split("-");
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1] || "1", 10);
      if (!isNaN(y)) {
        // Ruben born March 2024 (2024-03)
        const monthDiff = (y - 2024) * 12 + (m - 3) + 1;
        yearNum = Math.max(1, Math.ceil(monthDiff / 12));
      }
    }

    if (!yearMap.has(yearNum)) {
      yearMap.set(yearNum, []);
    }
    yearMap.get(yearNum)!.push(event);
  }

  // Always ensure at least Year 1 is present
  if (!yearMap.has(1)) {
    yearMap.set(1, []);
  }

  const sortedYearNums = Array.from(yearMap.keys()).sort((a, b) => a - b);
  const result: YearGroup[] = [];

  for (const yearNum of sortedYearNums) {
    const yearEvents = yearMap.get(yearNum) || [];

    // Sort events within the year chronologically by month
    yearEvents.sort((a, b) => {
      if (a.monthNumber !== undefined && b.monthNumber !== undefined) {
        if (a.monthNumber !== b.monthNumber) return a.monthNumber - b.monthNumber;
        return a.folderName.localeCompare(b.folderName, undefined, { numeric: true });
      }
      return a.rawDate.localeCompare(b.rawDate);
    });

    const config =
      YEAR_CONFIGS.find((c) => c.yearNumber === yearNum) || {
        yearNumber: yearNum,
        slug: `${yearNum - 1}-to-${yearNum}-years`,
        title: `${yearNum - 1} to ${yearNum} Years`,
        ageRange: `${yearNum - 1} to ${yearNum} Years Old`,
        dateRange: `Year ${yearNum} Milestones`,
        description: `Cherished growth and precious memories in Year ${yearNum}.`,
        icon: "Sparkles",
        accentColor: "#f59e0b",
        badgeColor: "bg-amber-500/20 text-amber-300 border-amber-400/30",
        themeClass: "from-amber-500/15 via-orange-500/10 to-yellow-500/10",
      };

    const totalPhotos = yearEvents.reduce((sum, e) => sum + e.photoCount, 0);
    const totalVideos = yearEvents.reduce((sum, e) => sum + e.videoCount, 0);
    const totalItems = totalPhotos + totalVideos;

    // Collect and interleave media across events in this year for circulating card preview (capped to 36 items)
    const allItems: MediaItem[] = [];
    const maxItemsPerAlbum = Math.max(...yearEvents.map((e) => e.items.length), 0);
    for (let i = 0; i < maxItemsPerAlbum; i++) {
      for (const ev of yearEvents) {
        if (ev.items[i]) {
          allItems.push(ev.items[i]);
          if (allItems.length >= 36) break;
        }
      }
      if (allItems.length >= 36) break;
    }

    result.push({
      id: `year-${yearNum}`,
      slug: config.slug,
      yearNumber: yearNum,
      title: config.title,
      ageRange: config.ageRange,
      dateRange: config.dateRange,
      description: config.description,
      icon: config.icon,
      accentColor: config.accentColor,
      badgeColor: config.badgeColor,
      themeClass: config.themeClass,
      events: yearEvents,
      eventIds: yearEvents.map((e) => e.id),
      totalItems,
      totalPhotos,
      totalVideos,
      allMedia: allItems,
    });
  }

  return result;
}

