"use client";

import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import { Link, useParams, useNavigate } from "react-router";
import { YearGroup, EventFolder, MediaItem } from "@/lib/types";
import LightboxModal from "@/components/LightboxModal";
import MusicToggle from "@/components/MusicToggle";
import SystemControlsMenu from "@/components/SystemControlsMenu";
import MemorySpotlight from "@/components/MemorySpotlight";
import { useBackgroundMusic } from "@/components/BackgroundMusicProvider";
import PhotoAlbumGrid from "@/components/PhotoAlbumGrid";
import AlbumPhotosView from "@/components/AlbumPhotosView";
import LegacyEventCarousels from "@/components/LegacyEventCarousels";
import { usePortfolio } from "@/components/PortfolioProvider";
import { withViewTransition } from "@/lib/view-transition";
import {
  ArrowLeft,
  FolderOpen,
  Search,
  Play,
  Users,
} from "lucide-react";

function formatShortMilestonePill(ev: EventFolder): string {
  if (ev.monthNumber !== undefined && ev.monthNumber > 0) {
    if (ev.monthNumber === 12) return "1 Year";
    if (ev.monthNumber === 24) return "2 Years";
    if (ev.monthNumber === 36) return "3 Years";
    return `Month ${ev.monthNumber}`;
  }
  return ev.displayAge ? ev.displayAge.replace(/\s+Old$/i, "") : ev.title;
}

function formatCleanDateRange(range: string): string {
  return range.replace(/\s*[–—-]\s*/g, " to ");
}

function YearPageContent() {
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

  const activeYear: YearGroup | undefined = useMemo(() => {
    if (!data?.years || data.years.length === 0) return undefined;
    return (
      data.years.find((y) => y.slug === slug || y.id === slug || String(y.yearNumber) === slug) ||
      data.years[0]
    );
  }, [data, slug]);

  const selectedEvent = useMemo(() => {
    if (!selectedFolderId || !activeYear) return null;
    return activeYear.events.find((e) => e.id === selectedFolderId) || null;
  }, [selectedFolderId, activeYear]);

  const displayedEvents = useMemo(() => {
    if (!activeYear) return [];
    if (!searchQuery.trim()) return activeYear.events;
    const q = searchQuery.toLowerCase().trim();
    return activeYear.events.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        (e.displayAge && e.displayAge.toLowerCase().includes(q)) ||
        (e.subtitle && e.subtitle.toLowerCase().includes(q)) ||
        e.formattedDate.toLowerCase().includes(q) ||
        e.items.some((i) => i.title.toLowerCase().includes(q) || i.filename.toLowerCase().includes(q))
    );
  }, [activeYear, searchQuery]);

  // Restore album and media from URL on mount or when switching years
  const hasRestoredUrlRef = useRef(false);
  useEffect(() => {
    hasRestoredUrlRef.current = false;
    setSelectedFolderId(null);
    setLightboxOpen(false);
  }, [slug]);

  useEffect(() => {
    if (!activeYear || hasRestoredUrlRef.current) return;
    if (typeof window === "undefined") return;

    const search = new URLSearchParams(window.location.search);
    const albumParam = search.get("album");
    const mediaParam = search.get("media");

    if (albumParam) {
      const foundEvent = activeYear.events.find((e) => e.id === albumParam);
      if (foundEvent) {
        setSelectedFolderId(foundEvent.id);
        hasRestoredUrlRef.current = true;
        if (mediaParam) {
          const itemIdx = foundEvent.items.findIndex((i) => i.id === mediaParam);
          if (itemIdx >= 0) {
            const it = foundEvent.items[itemIdx];
            if (it.type === "video") pauseMusic();
            setActiveEvent(foundEvent);
            setLightboxItems(foundEvent.items);
            setLightboxIndex(itemIdx);
            setLightboxSlideshow(false);
            setLightboxOpen(true);
          }
        }
      }
    }
  }, [activeYear, pauseMusic]);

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

  const handleSelectFolder = (folderId: string) => {
    withViewTransition(() => {
      setSelectedFolderId(folderId);
    });
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("album", folderId);
      url.searchParams.delete("media");
      window.history.pushState({ folderId }, "", url.toString());
      window.scrollTo({ top: 0, behavior: "smooth" });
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
      if (selectedFolderId) {
        url.searchParams.set("album", selectedFolderId);
      }
      window.history.replaceState({ folderId: selectedFolderId }, "", url.toString());
    }
  };

  const handleLightboxItemChange = (item: MediaItem) => {
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (selectedFolderId) {
        url.searchParams.set("album", selectedFolderId);
      }
      url.searchParams.set("media", item.id);
      window.history.replaceState({ folderId: selectedFolderId, mediaId: item.id }, "", url.toString());
    }
  };

  const handleOpenLightbox = (item: MediaItem, itemsList: MediaItem[], event?: EventFolder) => {
    if (item.type === "video") {
      pauseMusic();
    }
    const idx = itemsList.findIndex((i) => i.id === item.id);
    withViewTransition(() => {
      setLightboxItems(itemsList);
      setLightboxIndex(idx >= 0 ? idx : 0);
      setLightboxSlideshow(false);
      setActiveEvent(event || selectedEvent);
      setLightboxOpen(true);
    });

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      const targetFolderId = event?.id || selectedFolderId;
      if (targetFolderId) {
        url.searchParams.set("album", targetFolderId);
      }
      url.searchParams.set("media", item.id);
      lightboxPushedHistoryRef.current = true;
      window.history.pushState({ folderId: targetFolderId, mediaId: item.id }, "", url.toString());
    }
  };

  const handleStartSlideshow = (customItems?: MediaItem[] | unknown) => {
    let targetItems: MediaItem[] = [];
    let targetEvent: EventFolder | null = null;

    if (Array.isArray(customItems) && customItems.length > 0) {
      targetItems = customItems;
      targetEvent = selectedEvent;
    } else if (selectedEvent && selectedEvent.items.length > 0) {
      targetItems = selectedEvent.items;
      targetEvent = selectedEvent;
    } else if (activeYear) {
      const fullYearMedia = activeYear.events.flatMap((e) => e.items);
      targetItems = fullYearMedia.length > 0 ? fullYearMedia : activeYear.allMedia;
      targetEvent = null;
    }

    if (targetItems.length === 0) return;

    if (targetItems[0]?.type === "video") {
      pauseMusic();
    }

    withViewTransition(() => {
      setLightboxItems(targetItems);
      setLightboxIndex(0);
      setLightboxSlideshow(true);
      setActiveEvent(targetEvent);
      setLightboxOpen(true);
    });

    if (typeof window !== "undefined" && targetItems[0]) {
      const url = new URL(window.location.href);
      if (targetEvent?.id) {
        url.searchParams.set("album", targetEvent.id);
      }
      url.searchParams.set("media", targetItems[0].id);
      lightboxPushedHistoryRef.current = true;
      window.history.pushState(
        { folderId: targetEvent?.id || null, mediaId: targetItems[0].id },
        "",
        url.toString()
      );
    }
  };

  if (loading || !data) {
    return (
      <div className="min-h-dvh w-full flex flex-col items-center justify-center bg-[#f6f7f8] dark:bg-[#09090b] text-[#111317] dark:text-[#fafaf9] px-6 text-center">
        <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em]">
          Loading milestone albums
        </h1>
        <p className="text-[15px] text-[#525866] dark:text-[#a8a29e] mt-2">
          Preparing photographs and videos for {slug}...
        </p>
      </div>
    );
  }

  if (!activeYear) {
    return (
      <div className="min-h-dvh w-full flex flex-col items-center justify-center bg-[#f6f7f8] dark:bg-[#09090b] text-[#111317] dark:text-[#fafaf9] p-6 text-center">
        <FolderOpen className="w-10 h-10 text-[#525866] dark:text-[#a8a29e] mb-4" />
        <h1 className="font-display text-[24px] font-semibold mb-2">Year not found</h1>
        <p className="text-[15px] text-[#525866] dark:text-[#a8a29e] mb-6 max-w-md">
          Could not find milestone albums for &ldquo;{slug}&rdquo;.
        </p>
        <Link
          to="/"
          className="px-6 py-3 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-[15px] transition-colors duration-200"
        >
          Return to all years
        </Link>
      </div>
    );
  }

  const years = data.years || [];
  const cleanDateRange = formatCleanDateRange(activeYear.dateRange);

  return (
    <div className="relative min-h-dvh bg-[#f6f7f8] dark:bg-[#09090b] text-[#111317] dark:text-[#fafaf9] flex flex-col justify-between select-none transition-[background-color,color] duration-200">
      {/* Single-Line Editorial Sticky Navigation */}
      <header className="sticky top-0 z-30 px-5 sm:px-10 py-3.5 backdrop-blur-xl bg-[#f6f7f8]/92 dark:bg-[#09090b]/88 border-b border-zinc-900/10 dark:border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-[13px] font-medium text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-[#fafaf9] transition-colors duration-150 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Home</span>
          </Link>

          <span className="h-4 w-px bg-zinc-900/15 dark:bg-white/15 shrink-0" aria-hidden="true" />

          <Link
            to="/"
            className="font-display font-semibold text-[19px] sm:text-[21px] tracking-[-0.025em] text-[#111317] dark:text-[#fafaf9] hover:text-amber-600 dark:hover:text-amber-400 transition-colors duration-150 truncate"
          >
            Ruben&apos;s Moments of Joy
          </Link>

          {/* Desktop Connected Segmented Year Switcher */}
          {years.length > 1 && (
            <div
              role="tablist"
              aria-label="Select milestone year"
              className="hidden lg:inline-flex items-center p-1 rounded-full bg-zinc-900/[0.06] dark:bg-white/[0.07] border border-zinc-900/10 dark:border-white/10 ml-2"
            >
              {years.map((yr) => {
                const isCurrent = yr.slug === activeYear.slug;
                return (
                  <button
                    key={yr.id}
                    type="button"
                    role="tab"
                    aria-selected={isCurrent}
                    onClick={() => {
                      setSelectedFolderId(null);
                      navigate(`/year/${yr.slug}`);
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-[background-color,color] duration-150 cursor-pointer whitespace-nowrap ${
                      isCurrent
                        ? "bg-white dark:bg-[#fafaf9] text-[#111317] shadow-sm font-semibold"
                        : "text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-white"
                    }`}
                  >
                    {yr.title}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/people"
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full bg-white/90 hover:bg-white dark:bg-white/10 dark:hover:bg-white/15 text-[#111317] dark:text-[#fafaf9] text-[13px] font-medium border border-zinc-900/12 dark:border-white/15 transition-[background-color,border-color] duration-150 whitespace-nowrap"
            title="Identify people and auto-tag photos for name search"
          >
            <Users className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
            <span className="hidden md:inline">People</span>
          </Link>

          <button
            type="button"
            onClick={() => openSearch(searchQuery)}
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-full bg-white/90 hover:bg-white dark:bg-white/10 dark:hover:bg-white/15 text-[#111317] dark:text-[#fafaf9] text-[13px] font-medium border border-zinc-900/12 dark:border-white/15 transition-[background-color,border-color] duration-150 cursor-pointer"
            title="Search memories (Cmd+K)"
          >
            <Search className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
            <span className="hidden md:inline">Search</span>
            <kbd className="hidden xl:inline text-[13px] text-[#525866] dark:text-[#a8a29e] tabular-nums">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => handleStartSlideshow()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[13px] font-semibold transition-colors duration-150 cursor-pointer"
            title="Play full-screen slideshow"
          >
            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
            <span className="hidden xl:inline">Slideshow</span>
          </button>

          <MusicToggle variant="adaptive" />

          <SystemControlsMenu
            variant="adaptive"
            isRefreshing={isRefreshing}
            onSync={() => refreshPortfolio(true)}
            layoutMode={layoutMode}
            onToggleLayoutMode={() =>
              setLayoutMode((prev) => (prev === "grid" ? "carousels" : "grid"))
            }
          />
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 max-w-7xl mx-auto px-5 sm:px-10 py-8 sm:py-12 w-full">
        {layoutMode === "grid" && selectedFolderId && selectedEvent ? (
          <AlbumPhotosView
            event={selectedEvent}
            categoryName={`${activeYear.title} Albums`}
            onBack={handleBackToFolders}
            onOpenPhoto={(item, _index, customList) =>
              handleOpenLightbox(item, customList || selectedEvent.items, selectedEvent)
            }
            onStartSlideshow={handleStartSlideshow}
            accentColor={activeYear.accentColor}
          />
        ) : (
          <div>
            {/* Editorial Year Masthead (Direct H1, Zero Eyebrow Pills or Stat Boxes) */}
            <div className="pb-8 border-b border-zinc-900/10 dark:border-white/10">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-[32px] sm:text-[46px] font-semibold text-[#111317] dark:text-[#fafaf9] tracking-[-0.03em] leading-[1.05]">
                    {activeYear.title}
                  </h1>
                  <p className="mt-2.5 text-[15px] text-[#525866] dark:text-[#a8a29e] max-w-[56ch]">
                    {activeYear.description}
                  </p>
                </div>

                <div className="text-[13px] text-[#525866] dark:text-[#a8a29e] tabular-nums md:text-right shrink-0">
                  <div className="font-medium text-[#111317] dark:text-[#fafaf9]">
                    {cleanDateRange}
                  </div>
                  <div className="mt-1">
                    {activeYear.events.length} monthly albums · {activeYear.totalPhotos.toLocaleString()} photos · {activeYear.totalVideos.toLocaleString()} videos
                  </div>
                </div>
              </div>

              {/* Mobile / Tablet Connected Segmented Year Switcher */}
              {years.length > 1 && (
                <div
                  role="tablist"
                  aria-label="Select milestone year"
                  className="inline-flex lg:hidden items-center p-1 rounded-full bg-zinc-900/[0.06] dark:bg-white/[0.07] border border-zinc-900/10 dark:border-white/10 mt-6 overflow-x-auto max-w-full no-scrollbar"
                >
                  {years.map((yr) => {
                    const isCurrent = yr.slug === activeYear.slug;
                    return (
                      <button
                        key={yr.id}
                        type="button"
                        role="tab"
                        aria-selected={isCurrent}
                        onClick={() => {
                          setSelectedFolderId(null);
                          navigate(`/year/${yr.slug}`);
                        }}
                        className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-[background-color,color] duration-150 cursor-pointer whitespace-nowrap ${
                          isCurrent
                            ? "bg-white dark:bg-[#fafaf9] text-[#111317] shadow-sm font-semibold"
                            : "text-[#525866] dark:text-[#a8a29e]"
                        }`}
                      >
                        {yr.title}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Minimalist Timeline Jump Rail (Hairline Strip, Zero Decorative Pills) */}
            {layoutMode === "grid" && displayedEvents.length > 2 && (
              <nav
                aria-label="Monthly milestone chapters"
                className="py-3.5 border-b border-zinc-900/10 dark:border-white/10 mb-8"
              >
                <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
                  {displayedEvents.map((ev) => {
                    const label = formatShortMilestonePill(ev);
                    return (
                      <button
                        key={`scrubber-${ev.id}`}
                        type="button"
                        onClick={() => handleSelectFolder(ev.id)}
                        title={ev.subtitle ? `${label}: ${ev.subtitle}` : `${label} (${ev.items.length} items)`}
                        className="text-[13px] font-medium text-[#525866] dark:text-[#a8a29e] hover:text-amber-600 dark:hover:text-amber-400 transition-colors duration-150 shrink-0 py-1 cursor-pointer whitespace-nowrap"
                      >
                        <span>{label}</span>
                        {ev.subtitle && (
                          <span className="hidden sm:inline text-amber-600/90 dark:text-amber-400/90 ml-1.5">
                            ({ev.subtitle})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </nav>
            )}

            {/* Seasonal / Curated Memory Spotlight */}
            {layoutMode === "grid" && !searchQuery.trim() && displayedEvents.length >= 3 && (
              <MemorySpotlight
                events={displayedEvents}
                onSelectEvent={(ev) => handleSelectFolder(ev.id)}
              />
            )}

            {/* Monthly Milestone Albums (Grid or Carousel Mode) */}
            {layoutMode === "carousels" ? (
              <LegacyEventCarousels
                events={displayedEvents}
                searchQuery={searchQuery}
                onClearSearch={() => setSearchQuery("")}
                onOpenMedia={(item, ev) => handleOpenLightbox(item, ev.items, ev)}
                onOpenFullEvent={(ev) => {
                  if (ev.items.length > 0) {
                    handleOpenLightbox(ev.items[0], ev.items, ev);
                  }
                }}
              />
            ) : displayedEvents.length > 0 ? (
              <PhotoAlbumGrid
                events={displayedEvents}
                onSelectAlbum={(folder) => handleSelectFolder(folder.id)}
                accentColor={activeYear.accentColor}
                title="Monthly albums"
                subtitle="Select any chapter to view every photo and video from that month."
              />
            ) : (
              <div className="py-20 text-center text-[#525866] dark:text-[#a8a29e]">
                <FolderOpen className="w-10 h-10 mx-auto mb-3 opacity-45" />
                <h2 className="font-display text-[24px] font-semibold text-[#111317] dark:text-[#fafaf9] mb-1">
                  No albums found
                </h2>
                <p className="text-[15px] max-w-sm mx-auto">
                  {searchQuery ? "No monthly albums matched your search." : "No albums found in this year yet."}
                </p>
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="mt-5 px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[13px] font-semibold transition-colors duration-150 cursor-pointer"
                  >
                    Clear search
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      <LightboxModal
        isOpen={lightboxOpen}
        onClose={handleCloseLightbox}
        onItemChange={handleLightboxItemChange}
        items={lightboxItems}
        initialIndex={lightboxIndex}
        event={activeEvent || selectedEvent || null}
        initialSlideshow={lightboxSlideshow}
      />

      {/* Editorial Footer */}
      <footer className="relative z-10 max-w-7xl mx-auto w-full px-5 sm:px-10 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[13px] text-[#525866] dark:text-[#a8a29e] border-t border-zinc-900/10 dark:border-white/10 mt-12">
        <span className="font-display font-medium text-[#111317] dark:text-[#fafaf9]">
          Ruben&apos;s Moments of Joy · {activeYear.title}
        </span>

        <span className="tabular-nums">
          {activeYear.events.length} albums · {activeYear.totalItems.toLocaleString()} memories
        </span>
      </footer>
    </div>
  );
}

export default function YearPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh w-full flex flex-col items-center justify-center bg-[#f6f7f8] dark:bg-[#09090b] text-[#111317] dark:text-[#fafaf9]">
          <h1 className="font-display font-semibold text-[24px]">Loading milestone albums...</h1>
        </div>
      }
    >
      <YearPageContent />
    </Suspense>
  );
}
