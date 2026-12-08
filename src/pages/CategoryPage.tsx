"use client";

import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import { Link, useParams, useNavigate } from "react-router";
import { EventFolder, MediaItem } from "@/lib/types";
import { categoryIconMap } from "@/components/Navbar";
import LightboxModal from "@/components/LightboxModal";
import SmoothCrossfadeImage from "@/components/SmoothCrossfadeImage";
import { getInterleavedCategoryMedia } from "@/lib/random-media";
import MusicToggle from "@/components/MusicToggle";
import BrandLogo from "@/components/BrandLogo";
import SystemControlsMenu from "@/components/SystemControlsMenu";
import MemorySpotlight from "@/components/MemorySpotlight";
import { useBackgroundMusic } from "@/components/BackgroundMusicProvider";
import PhotoAlbumGrid from "@/components/PhotoAlbumGrid";
import AlbumPhotosView from "@/components/AlbumPhotosView";
import VideoFolderGrid from "@/components/VideoFolderGrid";
import FolderVideosView from "@/components/FolderVideosView";
import LegacyEventCarousels from "@/components/LegacyEventCarousels";
import { withViewTransition } from "@/lib/view-transition";
import { usePortfolio } from "@/components/PortfolioProvider";
import {
  ArrowLeft,
  FolderOpen,
  Sparkles,
  Search,
  Users,
} from "lucide-react";

function CategoryPageContent() {
  const params = useParams();
  const navigate = useNavigate();
  const slug = params?.slug as string;

  const { data, loading, isRefreshing, refreshPortfolio, openSearch } = usePortfolio();
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [layoutMode, setLayoutMode] = useState<"grid" | "carousels">("grid");

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxItems, setLightboxItems] = useState<MediaItem[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxSlideshow, setLightboxSlideshow] = useState(false);
  const [activeEvent, setActiveEvent] = useState<EventFolder | null>(null);

  const { pauseMusic, resumeMusic } = useBackgroundMusic();

  const activeCategory = data?.categories.find(
    (c) => c.slug === slug || c.id === slug
  );

  const isMixedCategory = activeCategory?.type === "mixed";
  const isPhotoCategory =
    (activeCategory?.type === "photo" ||
      slug === "kids-photos" ||
      slug === "vacation-photos") &&
    !isMixedCategory;

  const isVideoCategory =
    (activeCategory?.type === "video" ||
      slug === "kids-videos" ||
      slug === "vacation-videos") &&
    !isMixedCategory;

  const isSingleLevelVideoCategory =
    isVideoCategory &&
    (slug === "vacation-videos" || activeCategory?.singleLevel === true);

  const selectedEvent = useMemo(() => {
    if (!selectedFolderId || !activeCategory) return null;
    return activeCategory.events.find((e) => e.id === selectedFolderId) || null;
  }, [selectedFolderId, activeCategory]);

  const allCategoryVideosEvent = useMemo<EventFolder | null>(() => {
    if (!activeCategory || !isSingleLevelVideoCategory) return null;
    const allVideos = activeCategory.events.flatMap((e) =>
      e.items.filter((i) => i.type === "video")
    );
    return {
      id: "all-videos",
      folderName: activeCategory.folderName,
      title: activeCategory.name,
      rawDate: "",
      formattedDate: "",
      categorySlug: activeCategory.slug,
      categoryName: activeCategory.name,
      coverMedia: allVideos[0] || activeCategory.events[0]?.coverMedia,
      items: allVideos,
      photoCount: 0,
      videoCount: allVideos.length,
    };
  }, [activeCategory, isSingleLevelVideoCategory]);

  const categoryVideos = useMemo(() => {
    if (!activeCategory || activeCategory.type !== "video") return [];
    return activeCategory.events.flatMap((e) =>
      e.items.filter((i) => i.type === "video")
    );
  }, [activeCategory]);

  const [randomBgVideo, setRandomBgVideo] = useState<MediaItem | null>(null);

  useEffect(() => {
    if (categoryVideos.length > 0) {
      const randomIndex = Math.floor(Math.random() * categoryVideos.length);
      setRandomBgVideo(categoryVideos[randomIndex]);
    } else {
      setRandomBgVideo(null);
    }
  }, [categoryVideos]);

  // Redirect Ruben's Journey category route to its exact target Year while preserving deep-link query params
  useEffect(() => {
    if (data && data.years && data.years.length > 0) {
      if (slug === "rubens-journey" || slug === "ruben") {
        const searchStr = typeof window !== "undefined" ? window.location.search : "";
        const paramsObj = new URLSearchParams(searchStr);
        const albumParam = paramsObj.get("album");
        const mediaParam = paramsObj.get("media");
        const targetYear =
          (albumParam &&
            data.years.find((y) => y.events.some((e) => e.id === albumParam))) ||
          (mediaParam &&
            data.years.find((y) =>
              y.events.some((e) => e.items.some((i) => i.id === mediaParam))
            )) ||
          data.years[0];
        navigate(`/year/${targetYear.slug}${searchStr}`, { replace: true });
      }
    }
  }, [data, slug, navigate]);

  const backgroundPhotos = useMemo(() => {
    if (!activeCategory || isVideoCategory) return [];
    const allInterleaved = getInterleavedCategoryMedia(activeCategory);
    const photos = allInterleaved.filter((item) => item.type === "photo");
    if (photos.length > 0) return photos;
    return activeCategory.events.map((e) => e.coverMedia).filter(Boolean);
  }, [activeCategory, isVideoCategory]);

  const [activeBgPhoto, setActiveBgPhoto] = useState<MediaItem | null>(null);
  const currentBgPhoto = activeBgPhoto || backgroundPhotos[0] || null;

  const hasRestoredUrlRef = useRef(false);
  useEffect(() => {
    hasRestoredUrlRef.current = false;
    setSelectedFolderId(null);
    setLightboxOpen(false);
  }, [slug]);

  useEffect(() => {
    if (!activeCategory || hasRestoredUrlRef.current) return;
    if (typeof window === "undefined") return;

    const search = new URLSearchParams(window.location.search);
    const albumParam = search.get("album");
    const mediaParam = search.get("media");

    if (isSingleLevelVideoCategory && allCategoryVideosEvent) {
      hasRestoredUrlRef.current = true;
      if (mediaParam) {
        const itemsToView = allCategoryVideosEvent.items.filter((i) => i.type === "video");
        const itemIdx = itemsToView.findIndex((i) => i.id === mediaParam);
        if (itemIdx >= 0) {
          const it = itemsToView[itemIdx];
          if (it.type === "video") pauseMusic();
          setActiveEvent(allCategoryVideosEvent);
          setLightboxItems(itemsToView);
          setLightboxIndex(itemIdx);
          setLightboxSlideshow(false);
          setLightboxOpen(true);
        }
      }
      return;
    }

    if (albumParam) {
      const foundEvent = activeCategory.events.find((e) => e.id === albumParam);
      if (foundEvent) {
        setSelectedFolderId(foundEvent.id);
        hasRestoredUrlRef.current = true;
        if (mediaParam) {
          const itemsToView = isMixedCategory
            ? foundEvent.items
            : isPhotoCategory
            ? foundEvent.items.filter((i) => i.type === "photo")
            : foundEvent.items.filter((i) => i.type === "video");
          const itemIdx = itemsToView.findIndex((i) => i.id === mediaParam);
          if (itemIdx >= 0) {
            const it = itemsToView[itemIdx];
            if (it.type === "video") pauseMusic();
            setActiveEvent(foundEvent);
            setLightboxItems(itemsToView);
            setLightboxIndex(itemIdx);
            setLightboxSlideshow(false);
            setLightboxOpen(true);
          }
        }
      }
    }
  }, [activeCategory, isMixedCategory, isPhotoCategory, isSingleLevelVideoCategory, allCategoryVideosEvent, pauseMusic]);

  const lightboxPushedHistoryRef = useRef(false);
  useEffect(() => {
    const handlePopState = () => {
      if (typeof window === "undefined") return;
      lightboxPushedHistoryRef.current = false;
      const search = new URLSearchParams(window.location.search);
      const albumParam = search.get("album");
      const mediaParam = search.get("media");

      if (!mediaParam) {
        setLightboxOpen(false);
        resumeMusic();
      }
      if (albumParam) {
        setSelectedFolderId(albumParam);
      } else {
        setSelectedFolderId(null);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [resumeMusic]);

  const handleSelectFolder = (event: EventFolder) => {
    withViewTransition(() => {
      setSelectedFolderId(event.id);
    });
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("album", event.id);
      url.searchParams.delete("media");
      window.history.pushState({ folderId: event.id }, "", url.toString());
      window.scrollTo({ top: 280, behavior: "smooth" });
    }
  };

  const handleBackToFolders = () => {
    withViewTransition(() => {
      setSelectedFolderId(null);
    });
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("album");
      url.searchParams.delete("media");
      window.history.pushState({}, "", url.toString());
    }
  };

  const handleCloseLightbox = () => {
    withViewTransition(() => {
      setLightboxOpen(false);
    });
    resumeMusic();
    if (typeof window !== "undefined") {
      if (lightboxPushedHistoryRef.current) {
        lightboxPushedHistoryRef.current = false;
        window.history.back();
        return;
      }
      const url = new URL(window.location.href);
      url.searchParams.delete("media");
      if (selectedFolderId && !isSingleLevelVideoCategory) {
        url.searchParams.set("album", selectedFolderId);
      } else {
        url.searchParams.delete("album");
      }
      window.history.replaceState({ folderId: selectedFolderId }, "", url.toString());
    }
  };

  const handleLightboxItemChange = (item: MediaItem) => {
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (selectedFolderId && !isSingleLevelVideoCategory) {
        url.searchParams.set("album", selectedFolderId);
      } else {
        url.searchParams.delete("album");
      }
      url.searchParams.set("media", item.id);
      window.history.replaceState({ folderId: selectedFolderId, mediaId: item.id }, "", url.toString());
    }
  };

  const handleOpenAlbumPhoto = (item: MediaItem, index: number, customItems?: MediaItem[]) => {
    if (!selectedEvent) return;
    if (item.type === "video") {
      pauseMusic();
    }
    const itemsToView =
      customItems ||
      (isMixedCategory
        ? selectedEvent.items
        : selectedEvent.items.filter((i) => i.type === "photo"));
    const itemIdx = itemsToView.findIndex((i) => i.id === item.id);

    withViewTransition(() => {
      setActiveEvent(selectedEvent);
      setLightboxItems(itemsToView);
      setLightboxIndex(itemIdx >= 0 ? itemIdx : index);
      setLightboxSlideshow(false);
      setLightboxOpen(true);
    });

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("album", selectedEvent.id);
      url.searchParams.set("media", item.id);
      lightboxPushedHistoryRef.current = true;
      window.history.pushState({ folderId: selectedEvent.id, mediaId: item.id }, "", url.toString());
    }
  };

  const handleStartAlbumSlideshow = (customItems?: MediaItem[] | unknown) => {
    if (!selectedEvent) return;
    const itemsToView =
      Array.isArray(customItems) && customItems.length > 0
        ? customItems
        : isMixedCategory
        ? selectedEvent.items
        : selectedEvent.items.filter((i) => i.type === "photo");
    if (itemsToView.length === 0) return;

    if (itemsToView[0]?.type === "video") {
      pauseMusic();
    }

    withViewTransition(() => {
      setActiveEvent(selectedEvent);
      setLightboxItems(itemsToView);
      setLightboxIndex(0);
      setLightboxSlideshow(true);
      setLightboxOpen(true);
    });

    if (typeof window !== "undefined" && itemsToView[0]) {
      const url = new URL(window.location.href);
      url.searchParams.set("album", selectedEvent.id);
      url.searchParams.set("media", itemsToView[0].id);
      lightboxPushedHistoryRef.current = true;
      window.history.pushState(
        { folderId: selectedEvent.id, mediaId: itemsToView[0].id },
        "",
        url.toString()
      );
    }
  };

  const handleOpenFolderVideo = (item: MediaItem, index: number, customItems?: MediaItem[]) => {
    const eventToUse = isSingleLevelVideoCategory ? allCategoryVideosEvent : selectedEvent;
    if (!eventToUse) return;
    pauseMusic();
    const videoItems =
      Array.isArray(customItems) && customItems.length > 0
        ? customItems
        : eventToUse.items.filter((i) => i.type === "video");
    const itemIdx = videoItems.findIndex((i) => i.id === item.id);

    withViewTransition(() => {
      setActiveEvent(eventToUse);
      setLightboxItems(videoItems);
      setLightboxIndex(itemIdx >= 0 ? itemIdx : index);
      setLightboxSlideshow(false);
      setLightboxOpen(true);
    });

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (!isSingleLevelVideoCategory) {
        url.searchParams.set("album", eventToUse.id);
      } else {
        url.searchParams.delete("album");
      }
      url.searchParams.set("media", item.id);
      lightboxPushedHistoryRef.current = true;
      window.history.pushState({ folderId: eventToUse.id, mediaId: item.id }, "", url.toString());
    }
  };

  const handleOpenMedia = (item: MediaItem, event: EventFolder) => {
    if (item.type === "video") {
      pauseMusic();
    }
    const index = event.items.findIndex((i) => i.id === item.id);
    withViewTransition(() => {
      setActiveEvent(event);
      setLightboxItems(event.items);
      setLightboxIndex(index >= 0 ? index : 0);
      setLightboxSlideshow(false);
      setLightboxOpen(true);
    });

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("album", event.id);
      url.searchParams.set("media", item.id);
      lightboxPushedHistoryRef.current = true;
      window.history.pushState({ folderId: event.id, mediaId: item.id }, "", url.toString());
    }
  };

  const handleOpenFullEvent = (event: EventFolder) => {
    if (event.coverMedia?.type === "video") {
      pauseMusic();
    }
    withViewTransition(() => {
      setActiveEvent(event);
      setLightboxItems(event.items);
      setLightboxIndex(0);
      setLightboxSlideshow(false);
      setLightboxOpen(true);
    });
  };

  if (loading || !data) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-[#f8fafc] dark:bg-[#0b0d13] text-slate-800 dark:text-slate-100">
        <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-joy-500 to-coral-500 flex items-center justify-center text-white shadow-xl shadow-joy-500/30 animate-bounce">
          <Sparkles className="w-8 h-8" />
        </div>
        <h3 className="font-display font-bold text-xl mt-6">
          Loading Collection...
        </h3>
      </div>
    );
  }

  if (!activeCategory) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-[#f8fafc] dark:bg-[#0b0d13] text-slate-800 dark:text-slate-100 p-6">
        <FolderOpen className="w-16 h-16 text-slate-400 dark:text-slate-600 mb-4" />
        <h2 className="text-2xl font-bold font-display">Collection Not Found</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 mb-6">
          The collection &quot;{slug}&quot; could not be found.
        </p>
        <Link
          to="/"
          className="px-6 py-2.5 rounded-full bg-joy-500 text-white text-sm font-bold shadow-md hover:bg-joy-600 transition-all flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Home</span>
        </Link>
      </div>
    );
  }

  const IconComp = categoryIconMap[activeCategory.icon] || FolderOpen;

  const filteredEvents = activeCategory.events.filter((e) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      e.title.toLowerCase().includes(q) ||
      e.formattedDate.toLowerCase().includes(q) ||
      e.items.some((i) => i.title.toLowerCase().includes(q) || i.filename.toLowerCase().includes(q))
    );
  });

  const showSpotlight =
    layoutMode === "grid" &&
    !selectedEvent &&
    !isSingleLevelVideoCategory &&
    !searchQuery.trim() &&
    filteredEvents.length >= 3;

  return (
    <div className="min-h-dvh bg-[#f8fafc] dark:bg-[#0b0d13] text-slate-900 dark:text-slate-100 flex flex-col justify-between transition-colors duration-300">
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-[#0b0d13]/85 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/10 px-4 sm:px-6 lg:px-8 py-2.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo
              isHero={false}
              subtitle={
                <span className="text-slate-500 dark:text-slate-400 font-normal">
                  ← Back to Home
                </span>
              }
            />

            <div className="h-6 w-[1px] bg-slate-200 dark:bg-white/15 hidden md:block shrink-0" />

            <div className="hidden lg:flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100/90 dark:bg-white/10 border border-slate-200 dark:border-white/15">
              <div
                className="w-5 h-5 rounded-md flex items-center justify-center text-xs shadow-sm"
                style={{
                  backgroundColor: `${activeCategory.accentColor}25`,
                  color: activeCategory.accentColor,
                }}
              >
                <IconComp className="w-3.5 h-3.5" />
              </div>
              <span className="font-display font-bold text-xs text-slate-800 dark:text-white truncate">
                {activeCategory.name}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/people"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 text-xs font-medium transition-all border border-slate-200 dark:border-white/15 whitespace-nowrap"
              title="Identify people and auto-tag photos for name search"
            >
              <Users className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
              <span className="hidden md:inline">People</span>
            </Link>

            <button
              type="button"
              onClick={() => openSearch(searchQuery)}
              className="flex items-center justify-between gap-2 px-3 py-1.5 min-h-[36px] rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 text-xs font-medium transition-all border border-slate-200 dark:border-white/15 group w-32 sm:w-52 cursor-pointer"
              title="Search memories (⌘K)"
            >
              <div className="flex items-center gap-1.5 overflow-hidden">
                <Search className="w-3.5 h-3.5 text-joy-500 dark:text-joy-400 shrink-0" />
                <span className="truncate text-slate-500 dark:text-slate-300 group-hover:text-slate-800 dark:group-hover:text-white">
                  {searchQuery ? searchQuery : "Search memories..."}
                </span>
              </div>
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[9px] font-mono rounded bg-white dark:bg-black/40 border border-slate-300 dark:border-white/20 text-slate-600 dark:text-slate-300">
                ⌘K
              </kbd>
            </button>

            <MusicToggle variant="adaptive" />

            <SystemControlsMenu
              variant="adaptive"
              isRefreshing={isRefreshing}
              onSync={() => refreshPortfolio(true)}
              layoutMode={layoutMode}
              onToggleLayoutMode={() => setLayoutMode(layoutMode === "grid" ? "carousels" : "grid")}
            />
          </div>
        </div>
      </header>

      <section className="relative w-full h-[300px] sm:h-[380px] overflow-hidden bg-[#0b0d13] flex items-center">
        <div className="absolute inset-0 w-full h-full pointer-events-none overflow-hidden">
          {isVideoCategory && randomBgVideo ? (
            <video
              key={randomBgVideo.id}
              src={randomBgVideo.previewVideoSrc || randomBgVideo.src}
              poster={randomBgVideo.thumbSrc}
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              className="w-full h-full object-cover brightness-[0.62] scale-105"
            />
          ) : backgroundPhotos.length > 0 ? (
            <SmoothCrossfadeImage
              items={backgroundPhotos}
              intervalMs={5500}
              fitMode="cover"
              useThumbnails={true}
              brightnessClass="brightness-[0.75]"
              onItemChange={setActiveBgPhoto}
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-900 to-slate-800" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d13] via-slate-950/55 to-slate-950/35 pointer-events-none" />
          <div className="absolute inset-0 bg-radial-vignette pointer-events-none" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full flex flex-col justify-end text-white">
          <div className="flex items-center gap-2 mb-3">
            <span
              className={`text-xs font-bold px-3 py-1 rounded-full border ${activeCategory.badgeColor}`}
            >
              {activeCategory.type.toUpperCase()} COLLECTION
            </span>
            <span className="text-xs text-slate-300 font-medium">
              {isSingleLevelVideoCategory
                ? `${activeCategory.totalVideos} Videos`
                : `${activeCategory.events.length} Albums • ${activeCategory.totalItems} Memories`}
            </span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white drop-shadow-md">
            {activeCategory.name}
          </h1>

          <p className="mt-2 text-sm sm:text-base text-slate-200/90 max-w-2xl font-normal leading-relaxed">
            {activeCategory.description}
          </p>
        </div>

        {isVideoCategory && randomBgVideo ? (
          <div className="absolute bottom-3 right-6 z-20 hidden md:flex items-center gap-2 px-3 py-1 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-[11px] text-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>Preview: {randomBgVideo.title}</span>
          </div>
        ) : currentBgPhoto ? (
          <div className="absolute bottom-3 right-6 z-20 hidden md:flex items-center gap-2 px-3 py-1 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-[11px] text-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-joy-400" />
            <span>Featured: {currentBgPhoto.title}</span>
          </div>
        ) : null}
      </section>

      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 w-full">
        {showSpotlight && (
          <MemorySpotlight
            events={filteredEvents}
            onSelectEvent={handleSelectFolder}
          />
        )}

        {layoutMode === "grid" ? (
          isPhotoCategory || isMixedCategory ? (
            selectedEvent ? (
              <AlbumPhotosView
                event={selectedEvent}
                categoryName={activeCategory.name}
                onBack={handleBackToFolders}
                onOpenPhoto={handleOpenAlbumPhoto}
                onStartSlideshow={handleStartAlbumSlideshow}
                accentColor={activeCategory.accentColor}
              />
            ) : (
              <PhotoAlbumGrid
                events={filteredEvents}
                onSelectAlbum={handleSelectFolder}
                accentColor={activeCategory.accentColor}
                title={isMixedCategory ? "Ruben's Monthly Milestones" : "Photo Albums"}
                subtitle={
                  isMixedCategory
                    ? "Click any monthly album to explore all photos and videos"
                    : "Click any album to explore its complete photo collection"
                }
              />
            )
          ) : isVideoCategory ? (
            isSingleLevelVideoCategory && allCategoryVideosEvent ? (
              <FolderVideosView
                event={allCategoryVideosEvent}
                categoryName={activeCategory.name}
                onBack={() => navigate("/")}
                onOpenVideo={handleOpenFolderVideo}
                accentColor={activeCategory.accentColor}
                backButtonLabel="Back to Home"
                hideFolderSubtitle={true}
              />
            ) : selectedEvent ? (
              <FolderVideosView
                event={selectedEvent}
                categoryName={activeCategory.name}
                onBack={handleBackToFolders}
                onOpenVideo={handleOpenFolderVideo}
                accentColor={activeCategory.accentColor}
              />
            ) : (
              <VideoFolderGrid
                events={filteredEvents}
                onSelectFolder={handleSelectFolder}
                accentColor={activeCategory.accentColor}
              />
            )
          ) : (
            <LegacyEventCarousels
              events={filteredEvents}
              searchQuery={searchQuery}
              onClearSearch={() => setSearchQuery("")}
              onOpenMedia={handleOpenMedia}
              onOpenFullEvent={handleOpenFullEvent}
            />
          )
        ) : (
          <LegacyEventCarousels
            events={filteredEvents}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery("")}
            onOpenMedia={handleOpenMedia}
            onOpenFullEvent={handleOpenFullEvent}
          />
        )}
      </main>

      <footer className="border-t border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-[#0b0d13]/85 backdrop-blur-md py-6 px-4 sm:px-6 lg:px-8 text-center text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <Link
            to="/"
            className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200 hover:text-joy-600 dark:hover:text-joy-400 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>
          <div>
            Viewing <strong className="text-slate-800 dark:text-white">{activeCategory.name}</strong> •{" "}
            {activeCategory.events.length} Albums
          </div>
        </div>
      </footer>

      <LightboxModal
        items={lightboxItems}
        initialIndex={lightboxIndex}
        event={activeEvent}
        isOpen={lightboxOpen}
        onClose={handleCloseLightbox}
        onItemChange={handleLightboxItemChange}
        initialSlideshow={lightboxSlideshow}
      />
    </div>
  );
}

export default function CategoryPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex flex-col items-center justify-center bg-[#f8fafc] dark:bg-[#0b0d13] text-slate-800 dark:text-slate-100">
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-joy-500 to-coral-500 flex items-center justify-center text-white shadow-xl shadow-joy-500/30 animate-bounce">
            <Sparkles className="w-8 h-8" />
          </div>
          <h3 className="font-display font-bold text-xl mt-6">
            Loading Collection...
          </h3>
        </div>
      }
    >
      <CategoryPageContent />
    </Suspense>
  );
}
