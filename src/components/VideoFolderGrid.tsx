"use client";

import React, { useState } from "react";
import { EventFolder } from "@/lib/types";
import { Calendar, Film, ArrowRight, Play, FolderOpen } from "lucide-react";
import AlbumSortControls, { useAlbumSort } from "@/components/AlbumSortControls";
import { getAlbumTotalBytes, formatMediaFileSize } from "@/components/MediaSortMenu";
import { isVideoAssetUrl, resolveCardThumbSrc } from "@/lib/media-display";

interface VideoFolderGridProps {
  events: EventFolder[];
  onSelectFolder: (event: EventFolder) => void;
  accentColor?: string;
}

function VideoFolderCard({
  event,
  showAlbumSize = false,
  onSelect,
}: {
  event: EventFolder;
  showAlbumSize?: boolean;
  onSelect: () => void;
}) {
  const [isHovered, setIsHovered] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [gifLoaded, setGifLoaded] = useState(false);

  const safeFolderThumb =
    event.folderThumbSrc && !isVideoAssetUrl(event.folderThumbSrc)
      ? event.folderThumbSrc
      : "";
  const fallbackCover = resolveCardThumbSrc(event.coverMedia);
  const staticThumb = safeFolderThumb || fallbackCover;
  const previewVideoSrc =
    event.folderPreviewVideoSrc ||
    event.items.find((i) => i.type === "video" && i.previewVideoSrc)?.previewVideoSrc;
  const gifThumb = event.folderGifSrc;
  const totalSizeLabel = showAlbumSize ? formatMediaFileSize(getAlbumTotalBytes(event)) : "";

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open video album ${event.title}`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setPreviewReady(false);
      }}
      style={{
        contentVisibility: "auto",
        containIntrinsicSize: "320px 230px",
      }}
      className="scroll-reveal-card card-hover-glow group relative bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-white/15 overflow-hidden shadow-sm dark:shadow-black/40 hover:-translate-y-1.5 hover:scale-[1.015] cursor-pointer flex flex-col justify-between select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-joy-400"
    >
      {/* Media Container: 16:9 aspect ratio standard for video */}
      <div className="relative aspect-video w-full bg-slate-950 overflow-hidden flex items-center justify-center">
        {/* Base Static Thumbnail */}
        {staticThumb ? (
          <img
            src={staticThumb}
            alt={event.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
            onError={(e) => {
              const img = e.target as HTMLImageElement;
              if (fallbackCover && img.src !== fallbackCover) {
                img.src = fallbackCover;
              }
            }}
          />
        ) : (
          <Film className="w-8 h-8 text-slate-600 opacity-50" />
        )}

        {/* Hardware-Decoded 4s Muted MP4 Hover Loop (preferred over GIF) */}
        {isHovered && previewVideoSrc ? (
          <video
            src={previewVideoSrc}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            onCanPlay={() => setPreviewReady(true)}
            className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-200 z-[2] ${
              previewReady ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : isHovered && gifThumb ? (
          <img
            src={gifThumb}
            alt=""
            aria-hidden="true"
            decoding="async"
            onLoad={() => setGifLoaded(true)}
            className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-200 z-[2] ${
              gifLoaded ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : null}

        {/* Ambient Dark Gradient */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/25 pointer-events-none z-[3]" />

        {/* Center Play Button Overlay on Hover */}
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

        {/* Date Pill Top-Right */}
        {event.formattedDate && (
          <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white text-[10px] font-semibold shadow-sm">
            <Calendar className="w-3 h-3 text-amber-300" />
            <span>{event.formattedDate}</span>
          </div>
        )}

        {/* Video Count Badge Bottom-Left */}
        <div className="absolute bottom-2.5 left-2.5 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-white text-[11px] font-bold shadow-md">
          <Film className="w-3.5 h-3.5 text-joy-300" />
          <span>
            {event.videoCount} {event.videoCount === 1 ? "video" : "videos"}
            {totalSizeLabel ? ` • ${totalSizeLabel}` : ""}
          </span>
        </div>
      </div>

      {/* Folder Info Bar (clean human-readable title without raw NAS folder slug) */}
      <div className="px-3.5 py-3 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-white/10">
        <div className="min-w-0 flex-1">
          <h3 className="font-display font-bold text-sm text-slate-800 dark:text-white group-hover:text-joy-600 dark:group-hover:text-joy-300 transition-colors truncate">
            {event.title}
          </h3>
          {event.subtitle && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {event.subtitle}
            </p>
          )}
        </div>

        <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-white/10 group-hover:bg-joy-500 group-hover:text-white text-slate-500 dark:text-slate-300 flex items-center justify-center transition-all duration-200 shrink-0">
          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform duration-200" />
        </div>
      </div>
    </div>
  );
}

export default function VideoFolderGrid({
  events,
  onSelectFolder,
}: VideoFolderGridProps) {
  const { sortMode, sortedEvents, handleSelectSort, handleReshuffle } = useAlbumSort(events);
  const showAlbumSize = sortMode === "size-desc" || sortMode === "size-asc";

  if (events.length === 0) {
    return (
      <div className="p-12 text-center bg-white dark:bg-slate-900/80 rounded-3xl border border-slate-200 dark:border-white/10 shadow-sm max-w-md mx-auto my-8">
        <FolderOpen className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h3 className="font-display font-bold text-lg text-slate-800 dark:text-white">
          No video albums found
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          No video albums matched your criteria.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* Video Folders Header & Sort/Shuffle Controls */}
      <div className="relative z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h2 className="font-display font-bold text-xl sm:text-2xl text-slate-900 dark:text-white tracking-tight">
            Video Collections
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Hover over any album for a live motion preview • Click to explore videos
          </p>
        </div>

        <AlbumSortControls
          sortMode={sortMode}
          onSelectSort={handleSelectSort}
          onShuffle={handleReshuffle}
          count={sortedEvents.length}
        />
      </div>

      {/* Responsive Video Folders Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-5 gap-5 sm:gap-6">
        {sortedEvents.map((event) => (
          <VideoFolderCard
            key={event.id}
            event={event}
            showAlbumSize={showAlbumSize}
            onSelect={() => onSelectFolder(event)}
          />
        ))}
      </div>
    </div>
  );
}
