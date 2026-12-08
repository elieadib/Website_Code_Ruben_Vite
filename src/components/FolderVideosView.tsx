"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { EventFolder, MediaItem } from "@/lib/types";
import {
  ArrowLeft,
  Calendar,
  Film,
  Play,
  Search,
  X,
  Maximize2,
  Shuffle,
  RotateCw,
} from "lucide-react";
import MediaSortMenu, {
  MediaSortMode,
  shuffleMediaItems,
  sortMediaItems,
  formatMediaFileSize,
} from "@/components/MediaSortMenu";
import { usePortfolio } from "@/components/PortfolioProvider";
import { resolveCardThumbSrc } from "@/lib/media-display";

interface FolderVideosViewProps {
  event: EventFolder;
  categoryName: string;
  onBack: () => void;
  onOpenVideo: (item: MediaItem, index: number, itemsList?: MediaItem[]) => void;
  accentColor?: string;
  backButtonLabel?: string;
  hideFolderSubtitle?: boolean;
}

function VideoItemCard({
  item,
  onOpen,
}: {
  item: MediaItem;
  onOpen: () => void;
}) {
  const { updateMediaRotation } = usePortfolio();
  const [isHovered, setIsHovered] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [gifLoaded, setGifLoaded] = useState(false);
  const [isPortrait, setIsPortrait] = useState(item.aspectRatio === "portrait");
  const [rotation, setRotation] = useState<number>(() => {
    if (typeof window !== "undefined") {
      try {
        const cached =
          localStorage.getItem(`media_rot_${item.id}`) ||
          localStorage.getItem(`media_rot_${item.src}`);
        if (cached !== null) {
          return parseInt(cached, 10) || 0;
        }
      } catch {}
    }
    return item.rotation || 0;
  });

  useEffect(() => {
    setIsPortrait(item.aspectRatio === "portrait");
    if (typeof window !== "undefined") {
      try {
        const cached =
          localStorage.getItem(`media_rot_${item.id}`) ||
          localStorage.getItem(`media_rot_${item.src}`);
        if (cached !== null) {
          setRotation(parseInt(cached, 10) || 0);
          return;
        }
      } catch {}
    }
    setRotation(item.rotation || 0);
  }, [item.id, item.src, item.rotation, item.aspectRatio]);

  useEffect(() => {
    const handleRotUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ id?: string; filename?: string; rotation: number }>;
      const matches = customEvent.detail.id
        ? customEvent.detail.id === item.id
        : Boolean(customEvent.detail.filename && customEvent.detail.filename === item.filename);
      if (matches) {
        setRotation(customEvent.detail.rotation);
      }
    };
    window.addEventListener("media-rotation-updated", handleRotUpdate);
    return () => window.removeEventListener("media-rotation-updated", handleRotUpdate);
  }, [item.id, item.filename]);

  const handleQuickRotate = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    if (typeof window !== "undefined") {
      try {
        if (nextRot === 0) {
          localStorage.removeItem(`media_rot_${item.id}`);
          localStorage.removeItem(`media_rot_${item.src}`);
        } else {
          localStorage.setItem(`media_rot_${item.id}`, String(nextRot));
          localStorage.setItem(`media_rot_${item.src}`, String(nextRot));
        }
      } catch {}
    }
    updateMediaRotation(item.id, item.filename, nextRot);
    try {
      await fetch("/api/media/rotate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: item.id,
          id: item.id,
          filename: item.filename,
          rotation: nextRot,
        }),
      });
    } catch (err) {
      console.error("[VideoItemCard] Failed to save rotation:", err);
    }
  };

  const staticThumb = resolveCardThumbSrc(item);
  const previewVideoSrc = item.previewVideoSrc;
  const gifThumb = item.gifSrc;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Play video ${item.title}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setPreviewReady(false);
        setGifLoaded(false);
      }}
      style={{
        contentVisibility: "auto",
        containIntrinsicSize: "280px 160px",
      }}
      className="scroll-reveal-card card-hover-glow group relative aspect-video rounded-2xl bg-slate-950 border border-slate-200/80 dark:border-white/15 overflow-hidden shadow-sm dark:shadow-black/40 hover:-translate-y-1.5 hover:scale-[1.015] cursor-pointer select-none flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-joy-400"
    >
      {/* Base Video 8s Thumbnail (clean single <img> without duplicate GPU blur) */}
      <div className="w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 group-hover:scale-105 transition-transform duration-500 ease-out">
        {staticThumb ? (
          <img
            src={staticThumb}
            alt={item.title}
            loading="lazy"
            decoding="async"
            style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
            onLoad={(e) => {
              if (e.currentTarget.naturalHeight > e.currentTarget.naturalWidth) {
                setIsPortrait(true);
              }
            }}
            className={
              isPortrait
                ? "max-w-full max-h-full object-contain relative z-[1]"
                : "w-full h-full object-cover"
            }
            onError={(e) => {
              const img = e.target as HTMLImageElement;
              if (gifThumb && img.src !== gifThumb) {
                img.src = gifThumb;
              } else {
                img.style.opacity = "0";
              }
            }}
          />
        ) : (
          <Film className="w-8 h-8 text-slate-600 opacity-50" />
        )}
      </div>

      {/* Hardware-Decoded 4s Muted MP4 Hover Preview (or GIF fallback) */}
      {isHovered && previewVideoSrc ? (
        <video
          src={previewVideoSrc}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          onCanPlay={() => setPreviewReady(true)}
          style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
          className={`absolute inset-0 w-full h-full ${
            isPortrait ? "object-contain" : "object-cover"
          } pointer-events-none transition-opacity duration-200 z-[2] ${
            previewReady ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : isHovered && gifThumb ? (
        <img
          src={gifThumb}
          alt=""
          aria-hidden="true"
          decoding="async"
          style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
          onLoad={() => setGifLoaded(true)}
          className={`absolute inset-0 w-full h-full ${
            isPortrait ? "object-contain" : "object-cover"
          } pointer-events-none transition-opacity duration-200 z-[2] ${
            gifLoaded ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : null}

      {/* Quick Rotate Button */}
      <div className="absolute top-2.5 left-2.5 z-20 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200">
        <button
          type="button"
          onClick={handleQuickRotate}
          className="w-7 h-7 rounded-full bg-black/65 hover:bg-black/90 text-white hover:text-joy-300 backdrop-blur-md border border-white/20 flex items-center justify-center shadow-md transition-transform hover:scale-110 active:scale-95"
          title="Rotate 90° clockwise"
          aria-label={`Rotate ${item.title} 90 degrees`}
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Subtle Gradient Overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/25 pointer-events-none z-[3]" />

      {/* Center Play Button Icon */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-[4]">
        <div
          className={`w-11 h-11 rounded-full bg-joy-500/90 text-white flex items-center justify-center shadow-lg shadow-joy-500/40 transition-all duration-200 ${
            isHovered && (previewReady || gifLoaded)
              ? "scale-75 opacity-0"
              : isHovered
              ? "scale-110 opacity-100"
              : "scale-90 opacity-75"
          }`}
        >
          <Play className="w-4 h-4 fill-current ml-0.5" />
        </div>
      </div>

      {/* Video Title & Capture Metadata Bottom Info */}
      <div className="absolute bottom-0 inset-x-0 p-2.5 z-10 pointer-events-none flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-bold text-white truncate drop-shadow-md">
            {item.title}
          </p>
          {(item.date || item.sizeBytes) && (
            <p className="text-[10px] text-white/80 truncate drop-shadow-sm flex items-center gap-1 mt-0.5">
              {item.date && <span className="truncate">{item.date}</span>}
              {item.date && item.sizeBytes ? <span>•</span> : null}
              {item.sizeBytes ? <span className="shrink-0">{formatMediaFileSize(item.sizeBytes)}</span> : null}
            </p>
          )}
        </div>

        <div className="w-6 h-6 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
          <Maximize2 className="w-3 h-3" />
        </div>
      </div>
    </div>
  );
}

export default function FolderVideosView({
  event,
  categoryName,
  onBack,
  onOpenVideo,
  backButtonLabel,
}: FolderVideosViewProps) {
  const [videoSearch, setVideoSearch] = useState("");
  const [sortMode, setSortMode] = useState<MediaSortMode>("random");

  const videos = useMemo(
    () => event.items.filter((item) => item.type === "video"),
    [event.items]
  );

  const videosSignature = useMemo(
    () => videos.map((v) => v.id).join("|"),
    [videos]
  );

  const [randomizedVideos, setRandomizedVideos] = useState<MediaItem[]>(() =>
    shuffleMediaItems(videos)
  );
  const lastEventIdRef = useRef(event.id);
  const lastSignatureRef = useRef(videosSignature);

  useEffect(() => {
    if (lastEventIdRef.current !== event.id) {
      lastEventIdRef.current = event.id;
      lastSignatureRef.current = videosSignature;
      setSortMode("random");
      setRandomizedVideos(shuffleMediaItems(videos));
    } else if (lastSignatureRef.current !== videosSignature) {
      lastSignatureRef.current = videosSignature;
      setRandomizedVideos(shuffleMediaItems(videos));
    }
  }, [event.id, videos, videosSignature]);

  const handleReshuffle = () => {
    setSortMode("random");
    setRandomizedVideos(shuffleMediaItems(videos));
  };

  const orderedVideos = useMemo(
    () => sortMediaItems(videos, sortMode, randomizedVideos),
    [videos, sortMode, randomizedVideos]
  );

  const filteredVideos = useMemo(() => {
    return orderedVideos.filter((item) => {
      if (!videoSearch.trim()) return true;
      const q = videoSearch.toLowerCase();
      return item.title.toLowerCase().includes(q) || item.filename.toLowerCase().includes(q);
    });
  }, [orderedVideos, videoSearch]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Breadcrumb & Folder Header Card */}
      <div className="relative z-20 bg-white dark:bg-slate-900/80 dark:backdrop-blur-xl rounded-3xl border border-slate-200/90 dark:border-white/10 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-4">
          {/* Back Button & Folder Title (Full-Width 1-Line Row Above Options Menu) */}
          <div className="w-full min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-joy-600 dark:hover:text-joy-400 transition-colors mb-2 group whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0 group-hover:-translate-x-1 transition-transform" />
              <span>{backButtonLabel || `Back to ${categoryName}`}</span>
            </button>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 sm:gap-3 min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                {event.title}
              </h1>

              {event.formattedDate && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 text-xs font-bold whitespace-nowrap shrink-0">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>{event.formattedDate}</span>
                </span>
              )}
            </div>
          </div>

          {/* Action Area: Filter, Sort, Shuffle & Video Count */}
          <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-200/70 dark:border-white/10">
            {videos.length > 6 && (
              <div className="relative flex items-center w-36 sm:w-48">
                <input
                  type="text"
                  placeholder="Filter videos..."
                  value={videoSearch}
                  onChange={(e) => setVideoSearch(e.target.value)}
                  className="w-full pl-7 pr-6 py-1.5 rounded-full text-xs bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-slate-800 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-joy-400 outline-none transition-all"
                />
                <Search className="w-3 h-3 text-slate-400 absolute left-2.5 pointer-events-none" />
                {videoSearch && (
                  <button
                    type="button"
                    onClick={() => setVideoSearch("")}
                    className="absolute right-2 text-slate-400 hover:text-slate-600 dark:hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            {videos.length > 1 && (
              <>
                <MediaSortMenu sortMode={sortMode} onSelectSort={setSortMode} />

                <button
                  type="button"
                  onClick={handleReshuffle}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-white/15 shadow-sm transition-all hover:scale-105 active:scale-95 cursor-pointer"
                  title="Shuffle video order"
                >
                  <Shuffle className="w-3.5 h-3.5 text-joy-500 dark:text-joy-400" />
                  <span className="hidden sm:inline">Shuffle</span>
                </button>
              </>
            )}

            <span className="text-xs font-semibold px-3 py-2 rounded-full bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/15">
              {videos.length} {videos.length === 1 ? "Video" : "Videos"}
            </span>
          </div>
        </div>
      </div>

      {/* Videos Thumbnail Grid */}
      {filteredVideos.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
          {filteredVideos.map((item, index) => (
            <VideoItemCard
              key={item.id}
              item={item}
              onOpen={() => onOpenVideo(item, index, filteredVideos)}
            />
          ))}
        </div>
      ) : (
        <div className="p-12 text-center bg-white dark:bg-slate-900/80 rounded-3xl border border-slate-200 dark:border-white/10 shadow-sm max-w-md mx-auto my-8">
          <Film className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h3 className="font-display font-bold text-lg text-slate-800 dark:text-white">
            No matching videos
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {videoSearch
              ? `No videos matched "${videoSearch}".`
              : "This collection currently has no videos."}
          </p>
          {videoSearch && (
            <button
              type="button"
              onClick={() => setVideoSearch("")}
              className="mt-4 px-4 py-1.5 rounded-full bg-joy-500 text-white text-xs font-bold shadow-md hover:bg-joy-600 transition-all"
            >
              Clear Filter
            </button>
          )}
        </div>
      )}
    </div>
  );
}
