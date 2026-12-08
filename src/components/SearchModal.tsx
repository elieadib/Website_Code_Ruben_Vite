"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router";
import {
  Search,
  X,
  User,
  Users,
  MapPin,
  Calendar,
  Sparkles,
  Sun,
  Cake,
  Activity,
  Box,
  Film,
  Image as ImageIcon,
  Check,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Compass
} from "lucide-react";
import { SearchIndexData, SearchFilterCriteria, Season } from "@/lib/search-types";
import { filterMediaRecords, parseCriteriaFromQuery } from "@/lib/search-engine";
import LightboxModal from "./LightboxModal";
import { MediaItem } from "@/lib/types";
import { usePortfolio } from "./PortfolioProvider";
import { useBackgroundMusic } from "./BackgroundMusicProvider";
import { resolveCardThumbSrc } from "@/lib/media-display";

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
}

export default function SearchModal({ isOpen, onClose, initialQuery = "" }: SearchModalProps) {
  const [indexData, setIndexData] = useState<SearchIndexData | null>(null);
  const [loading, setLoading] = useState(false);
  const [inputQuery, setInputQuery] = useState(initialQuery);
  const [selectedMediaType, setSelectedMediaType] = useState<"all" | "photo" | "video">("all");
  const [selectedPersons, setSelectedPersons] = useState<string[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<string>("");
  const [selectedSeason, setSelectedSeason] = useState<Season | "">("");
  const [selectedYear, setSelectedYear] = useState<number | undefined>(undefined);
  const [selectedAge, setSelectedAge] = useState<string>("");
  const [selectedActivity, setSelectedActivity] = useState<string>("");
  const [selectedObject, setSelectedObject] = useState<string>("");
  const [visibleCount, setVisibleCount] = useState<number>(60);

  const [filtersOpen, setFiltersOpen] = useState(false);

  // Lightbox view state for search results
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Track media IDs whose thumbnail/image failed to load to display sleek fallback
  const [failedThumbIds, setFailedThumbIds] = useState<Set<string>>(new Set());

  const { searchVersion } = usePortfolio();
  const { pauseMusic, resumeMusic } = useBackgroundMusic();
  const inputRef = useRef<HTMLInputElement>(null);
  const loadedVersionRef = useRef<number | null>(null);

  // Focus search input cleanly only when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(focusTimer);
  }, [isOpen]);

  // Fetch search index once and reuse across opens unless searchVersion updates
  useEffect(() => {
    if (!isOpen) return;

    if (loadedVersionRef.current === searchVersion) {
      return;
    }

    let cancelled = false;
    setLoading(true);
    fetch("/api/search")
      .then((res) => {
        if (!res.ok) throw new Error(`Search API error: ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const records = data.records || data.results;
        if (records && Array.isArray(records)) {
          setIndexData({
            version: data.version || "1.0",
            generatedAt: data.generatedAt || new Date().toISOString(),
            totalRecords: data.totalRecords || records.length,
            facets: data.facets || {
              persons: [],
              locations: [],
              seasons: [],
              years: [],
              ages: [],
              activities: [],
              objects: []
            },
            records
          });
          loadedVersionRef.current = searchVersion;
        }
      })
      .catch((err) => {
        if (!cancelled) console.error("Failed to load search index:", err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, searchVersion]);

  // Reset pagination when search criteria change
  useEffect(() => {
    setVisibleCount(60);
  }, [
    inputQuery,
    selectedPersons,
    selectedLocation,
    selectedSeason,
    selectedYear,
    selectedAge,
    selectedActivity,
    selectedObject,
    selectedMediaType,
  ]);

  // Sync initial query
  useEffect(() => {
    if (initialQuery) {
      setInputQuery(initialQuery);
    }
  }, [initialQuery]);

  // Keyboard shortcut listener (Escape to close)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === "Escape" && lightboxIndex === null) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, lightboxIndex]);

  // Evaluate query string and manual facet filters
  const results = useMemo(() => {
    if (!indexData) return [];

    const { criteria: parsedCriteria, tokens: rawTokens } = parseCriteriaFromQuery(
      inputQuery,
      indexData
    );

    // Merge manual UI selections with parsed criteria
    const combinedPersons = Array.from(
      new Set([...(parsedCriteria.persons || []), ...selectedPersons])
    );

    const mergedCriteria: SearchFilterCriteria = {
      ...parsedCriteria,
      persons: combinedPersons,
      country: selectedLocation || parsedCriteria.country,
      city: selectedLocation || parsedCriteria.city,
      season: (selectedSeason as Season) || parsedCriteria.season,
      year: selectedYear || parsedCriteria.year,
      age: selectedAge || parsedCriteria.age,
      activities: selectedActivity
        ? Array.from(new Set([...(parsedCriteria.activities || []), selectedActivity]))
        : parsedCriteria.activities,
      objects: selectedObject
        ? Array.from(new Set([...(parsedCriteria.objects || []), selectedObject]))
        : parsedCriteria.objects,
      mediaType: selectedMediaType,
    };

    const isFilterApplied =
      Boolean(inputQuery.trim()) ||
      combinedPersons.length > 0 ||
      Boolean(selectedLocation) ||
      Boolean(selectedSeason) ||
      Boolean(selectedYear) ||
      Boolean(selectedAge) ||
      Boolean(selectedActivity) ||
      Boolean(selectedObject) ||
      selectedMediaType !== "all";

    return isFilterApplied
      ? filterMediaRecords(indexData.records, mergedCriteria, rawTokens)
      : indexData.records;
  }, [
    indexData,
    inputQuery,
    selectedPersons,
    selectedLocation,
    selectedSeason,
    selectedYear,
    selectedAge,
    selectedActivity,
    selectedObject,
    selectedMediaType,
  ]);

  // Toggle person selection (multi-select supports co-occurrence!)
  const togglePerson = (name: string) => {
    setSelectedPersons((prev) =>
      prev.includes(name) ? prev.filter((p) => p !== name) : [...prev, name]
    );
  };

  const clearAllFilters = () => {
    setInputQuery("");
    setSelectedPersons([]);
    setSelectedLocation("");
    setSelectedSeason("");
    setSelectedYear(undefined);
    setSelectedAge("");
    setSelectedActivity("");
    setSelectedObject("");
    setSelectedMediaType("all");
    inputRef.current?.focus();
  };

  // Convert search records to Lightbox-compatible MediaItems
  const lightboxItems: MediaItem[] = useMemo(() => {
    return results.map((r) => {
      const dotIdx = r.filename.lastIndexOf(".");
      return {
        id: r.id,
        filename: r.filename,
        title: r.title,
        src: r.src,
        thumbSrc: r.thumbSrc,
        type: r.type,
        extension: dotIdx >= 0 ? r.filename.substring(dotIdx) : "",
        date: r.date.rawDate,
        categorySlug: r.categorySlug,
        categoryName: r.categoryName,
        eventId: r.eventId,
        eventTitle: r.eventTitle,
        rotation: r.rotation,
      };
    });
  }, [results]);

  if (!isOpen) return null;

  const hasActiveFilters =
    Boolean(inputQuery.trim()) ||
    selectedPersons.length > 0 ||
    Boolean(selectedLocation) ||
    Boolean(selectedSeason) ||
    Boolean(selectedYear) ||
    Boolean(selectedAge) ||
    Boolean(selectedActivity) ||
    Boolean(selectedObject) ||
    selectedMediaType !== "all";

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-6 overflow-y-auto bg-black/80 backdrop-blur-xl animate-in fade-in duration-200"
        role="dialog"
        aria-modal="true"
        onClick={onClose}
      >
        <div
          className="relative w-full max-w-4xl bg-slate-900/95 border border-white/20 rounded-3xl shadow-2xl overflow-hidden flex flex-col my-4 sm:my-8 text-white min-h-[500px] max-h-[90vh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Search Header Bar */}
          <div className="relative p-4 sm:p-5 border-b border-white/10 bg-slate-950/60 flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-joy-500/20 border border-joy-500/40 flex items-center justify-center text-joy-400 shrink-0">
              <Search className="w-5 h-5" />
            </div>

            <div className="flex-1 relative">
              <input
                ref={inputRef}
                type="text"
                placeholder='Search: "Ruben"; "France"; "Chelles"; "3 months old", nature, snow...'
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
                className="w-full bg-transparent text-white placeholder-slate-400 text-sm sm:text-base font-medium outline-none pr-8"
              />
              {inputQuery && (
                <button
                  onClick={() => setInputQuery("")}
                  className="absolute right-0 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Filter Drawer Toggle Button */}
            <button
              onClick={() => setFiltersOpen(!filtersOpen)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                filtersOpen || hasActiveFilters
                  ? "bg-joy-500 text-white border-joy-400"
                  : "bg-white/10 hover:bg-white/15 text-slate-300 border-white/10"
              }`}
              title="Toggle filter drawer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Filters</span>
              {filtersOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {/* Close Button */}
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-rose-500 text-slate-300 hover:text-white transition-colors"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Active Filter Pills Strip */}
          <div className="px-4 py-2.5 bg-slate-950/40 border-b border-white/5 flex items-center gap-2 flex-wrap text-xs">
            {/* Media Type Tabs */}
            <div className="inline-flex p-0.5 rounded-lg bg-white/10 border border-white/10">
              <button
                onClick={() => setSelectedMediaType("all")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                  selectedMediaType === "all" ? "bg-joy-500 text-white shadow-sm" : "text-slate-300 hover:text-white"
                }`}
              >
                All
              </button>
              <button
                onClick={() => setSelectedMediaType("photo")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all flex items-center gap-1 ${
                  selectedMediaType === "photo" ? "bg-joy-500 text-white shadow-sm" : "text-slate-300 hover:text-white"
                }`}
              >
                <ImageIcon className="w-3 h-3" />
                Photos
              </button>
              <button
                onClick={() => setSelectedMediaType("video")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all flex items-center gap-1 ${
                  selectedMediaType === "video" ? "bg-joy-500 text-white shadow-sm" : "text-slate-300 hover:text-white"
                }`}
              >
                <Film className="w-3 h-3" />
                Videos
              </button>
            </div>

            {/* Selected Person Pills */}
            {selectedPersons.map((p) => (
              <span
                key={p}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-joy-500/25 border border-joy-500/40 text-joy-300 text-xs font-semibold"
              >
                <User className="w-3 h-3 text-joy-400" />
                {p}
                <button onClick={() => togglePerson(p)} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {/* Selected Location Pill */}
            {selectedLocation && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold">
                <MapPin className="w-3 h-3 text-emerald-400" />
                {selectedLocation}
                <button onClick={() => setSelectedLocation("")} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {/* Selected Season Pill */}
            {selectedSeason && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold">
                <Sun className="w-3 h-3 text-amber-400" />
                {selectedSeason}
                <button onClick={() => setSelectedSeason("")} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {/* Selected Age Pill */}
            {selectedAge && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-fuchsia-500/25 border border-fuchsia-500/40 text-fuchsia-300 text-xs font-semibold">
                <Cake className="w-3 h-3 text-fuchsia-400" />
                {selectedAge}
                <button onClick={() => setSelectedAge("")} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {/* Selected Year Pill */}
            {selectedYear && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-semibold">
                <Calendar className="w-3 h-3 text-sky-400" />
                {selectedYear}
                <button onClick={() => setSelectedYear(undefined)} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {/* Selected Activity Pill */}
            {selectedActivity && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/25 border border-indigo-500/40 text-indigo-300 text-xs font-semibold">
                <Activity className="w-3 h-3 text-indigo-400" />
                {selectedActivity}
                <button onClick={() => setSelectedActivity("")} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {/* Selected Object Pill */}
            {selectedObject && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-500/25 border border-teal-500/40 text-teal-300 text-xs font-semibold">
                <Box className="w-3 h-3 text-teal-400" />
                {selectedObject}
                <button onClick={() => setSelectedObject("")} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {hasActiveFilters && (
              <button
                onClick={clearAllFilters}
                className="text-[11px] text-slate-400 hover:text-rose-400 underline underline-offset-2 ml-auto"
              >
                Clear all
              </button>
            )}
          </div>

          {/* Collapsible Filter Facet Drawer */}
          {filtersOpen && indexData?.facets && (
            <div className="p-4 sm:p-5 bg-slate-950/80 border-b border-white/10 space-y-4 max-h-72 overflow-y-auto no-scrollbar animate-in slide-in-from-top-2 duration-200">
              {/* Persons Selection (Co-occurrence) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-joy-400" />
                    <span>Persons (Select multiple to find photos together)</span>
                  </div>
                  <Link
                    to="/people"
                    onClick={onClose}
                    className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2 transition-colors whitespace-nowrap"
                  >
                    Manage People &amp; Faces
                  </Link>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {indexData.facets.persons.map((p) => {
                    const isSelected = selectedPersons.includes(p.name);
                    return (
                      <button
                        key={p.name}
                        onClick={() => togglePerson(p.name)}
                        className={`px-3 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1.5 border ${
                          isSelected
                            ? "bg-joy-500 text-white border-joy-400 shadow-md shadow-joy-500/20"
                            : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                        <span>{p.name}</span>
                        <span className="text-[10px] opacity-60">({p.count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Locations & Seasons Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Locations */}
                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Locations</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {indexData.facets.locations.slice(0, 8).map((loc) => {
                      const isSelected = selectedLocation === loc.name;
                      return (
                        <button
                          key={loc.name}
                          onClick={() => setSelectedLocation(isSelected ? "" : loc.name)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border ${
                            isSelected
                              ? "bg-emerald-500 text-white border-emerald-400"
                              : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                          }`}
                        >
                          <span>{loc.name}</span>
                          <span className="text-[10px] opacity-60">({loc.count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Seasons */}
                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span>Seasons</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {indexData.facets.seasons.map((s) => {
                      const isSelected = selectedSeason === s.season;
                      return (
                        <button
                          key={s.season}
                          onClick={() => setSelectedSeason(isSelected ? "" : s.season)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border ${
                            isSelected
                              ? "bg-amber-500 text-white border-amber-400"
                              : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                          }`}
                        >
                          <span>{s.season}</span>
                          <span className="text-[10px] opacity-60">({s.count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Ages & Years Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Ages */}
                {indexData.facets.ages.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <Cake className="w-3.5 h-3.5 text-fuchsia-400" />
                      <span>Ages & Milestones</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {indexData.facets.ages.slice(0, 8).map((a) => {
                        const isSelected = selectedAge === a.age;
                        return (
                          <button
                            key={a.age}
                            onClick={() => setSelectedAge(isSelected ? "" : a.age)}
                            className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border ${
                              isSelected
                                ? "bg-fuchsia-500 text-white border-fuchsia-400"
                                : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                            }`}
                          >
                            <span>{a.age}</span>
                            <span className="text-[10px] opacity-60">({a.count})</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Years */}
                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-sky-400" />
                    <span>Years</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {indexData.facets.years.map((y) => {
                      const isSelected = selectedYear === y.year;
                      return (
                        <button
                          key={y.year}
                          onClick={() => setSelectedYear(isSelected ? undefined : y.year)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border ${
                            isSelected
                              ? "bg-sky-500 text-white border-sky-400"
                              : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                          }`}
                        >
                          <span>{y.year}</span>
                          <span className="text-[10px] opacity-60">({y.count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Activities & Objects */}
              {(indexData.facets.activities.length > 0 || indexData.facets.objects.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Activities */}
                  {indexData.facets.activities.length > 0 && (
                    <div>
                      <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Activities</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {indexData.facets.activities.slice(0, 8).map((act) => {
                          const isSelected = selectedActivity === act.activity;
                          return (
                            <button
                              key={act.activity}
                              onClick={() => setSelectedActivity(isSelected ? "" : act.activity)}
                              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border capitalize ${
                                isSelected
                                  ? "bg-indigo-500 text-white border-indigo-400"
                                  : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                              }`}
                            >
                              <span>{act.activity}</span>
                              <span className="text-[10px] opacity-60">({act.count})</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Objects */}
                  {indexData.facets.objects.length > 0 && (
                    <div>
                      <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <Box className="w-3.5 h-3.5 text-teal-400" />
                        <span>Objects & Scenes</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {indexData.facets.objects.slice(0, 8).map((obj) => {
                          const isSelected = selectedObject === obj.object;
                          return (
                            <button
                              key={obj.object}
                              onClick={() => setSelectedObject(isSelected ? "" : obj.object)}
                              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border capitalize ${
                                isSelected
                                  ? "bg-teal-500 text-white border-teal-400"
                                  : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                              }`}
                            >
                              <span>{obj.object}</span>
                              <span className="text-[10px] opacity-60">({obj.count})</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Results Header */}
          <div className="px-4 py-2.5 bg-slate-900 flex items-center justify-between text-xs text-slate-400 border-b border-white/5">
            <span className="font-medium">
              Found <strong className="text-white">{results.length}</strong> matching {results.length === 1 ? "item" : "items"}
            </span>
            <span className="text-[11px] opacity-60 hidden sm:inline">
              Tip: Click any photo to view in full resolution Lightbox
            </span>
          </div>

          {/* Results Grid Container */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 no-scrollbar min-h-0">
            {loading ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                <Sparkles className="w-8 h-8 text-joy-400 animate-spin mb-3" />
                <span>Loading media index...</span>
              </div>
            ) : results.length > 0 ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
                  {results.slice(0, visibleCount).map((item, idx) => {
                    const cardThumbSrc = lightboxItems[idx] ? resolveCardThumbSrc(lightboxItems[idx]) : "";
                    return (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (item.type === "video") {
                          pauseMusic();
                        }
                        setLightboxIndex(idx);
                      }}
                      className="group relative rounded-2xl overflow-hidden bg-slate-950 border border-white/10 hover:border-joy-400/60 transition-all duration-300 hover:scale-[1.02] cursor-pointer shadow-md hover:shadow-glow flex flex-col justify-between"
                    >
                      {/* Media Thumbnail */}
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/40 flex items-center justify-center">
                        {failedThumbIds.has(item.id) || !cardThumbSrc ? (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950 p-3 text-center select-none">
                            {item.type === "video" ? (
                              <>
                                <div className="w-10 h-10 rounded-full bg-joy-500/20 border border-joy-500/40 flex items-center justify-center text-joy-400 mb-1.5 shadow-sm">
                                  <Film className="w-5 h-5" />
                                </div>
                                <span className="text-[10px] font-medium text-slate-300 line-clamp-1">{item.title}</span>
                                <span className="text-[9px] text-joy-400/80 font-semibold uppercase tracking-wider mt-0.5">Video</span>
                              </>
                            ) : (
                              <>
                                <div className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-slate-400 mb-1.5">
                                  <Sparkles className="w-5 h-5 text-joy-400" />
                                </div>
                                <span className="text-[10px] font-medium text-slate-400 line-clamp-1">{item.title}</span>
                              </>
                            )}
                          </div>
                        ) : (
                          <img
                            src={cardThumbSrc}
                            alt={item.title}
                            loading="lazy"
                            decoding="async"
                            style={item.rotation ? { transform: `rotate(${item.rotation}deg)` } : undefined}
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                            onError={(e) => {
                              const target = e.currentTarget;
                              // For photos: try falling back to full original image once
                              if (item.type === "photo" && item.src && target.getAttribute("data-tried-orig") !== "true") {
                                target.setAttribute("data-tried-orig", "true");
                                target.src = item.src;
                              } else {
                                // If already tried original or it is a video, render clean placeholder
                                setFailedThumbIds((prev) => new Set(prev).add(item.id));
                              }
                            }}
                          />
                        )}

                        {/* Video Indicator */}
                        {item.type === "video" && (
                          <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/60 backdrop-blur-md flex items-center justify-center text-white">
                            <Film className="w-3 h-3 text-joy-400" />
                          </div>
                        )}

                        {/* Season & Age Badge */}
                        <div className="absolute bottom-2 left-2 flex items-center gap-1 flex-wrap">
                          {item.ages.length > 0 && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-joy-300 border border-white/10">
                              {item.ages[0].displayAge}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Card Caption Info */}
                      <div className="p-2.5 text-xs bg-slate-950/80">
                        <h4 className="font-semibold text-white truncate text-[11px] group-hover:text-joy-300 transition-colors">
                          {item.title}
                        </h4>

                        <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1">
                          <span className="truncate">{item.date.formatted}</span>
                          {item.location.city && (
                            <span className="truncate text-slate-400 flex items-center gap-0.5">
                              <MapPin className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                              {item.location.city}
                            </span>
                          )}
                        </div>

                        {/* Persons Tags */}
                        {item.persons.length > 0 && (
                          <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                            {item.persons.map((p) => (
                              <span
                                key={p}
                                className="text-[9px] px-1.5 py-0.2 rounded bg-white/10 text-slate-300 font-medium"
                              >
                                {p}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    );
                  })}
                </div>

                {/* Load More Button */}
                {results.length > visibleCount && (
                  <div className="flex justify-center mt-6 mb-2">
                    <button
                      onClick={() => setVisibleCount((prev) => prev + 60)}
                      className="px-6 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold tracking-wide border border-white/15 transition-all shadow-sm hover:scale-105"
                    >
                      Load more ({results.length - visibleCount} remaining)
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-20 text-center max-w-sm mx-auto">
                <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 mb-3">
                  <Compass className="w-6 h-6" />
                </div>
                <h3 className="font-bold text-base text-white">No matching media found</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Try combining different keywords or removing filters to broaden your search.
                </p>
                {hasActiveFilters && (
                  <button
                    onClick={clearAllFilters}
                    className="mt-4 px-4 py-1.5 rounded-full bg-joy-500 hover:bg-joy-600 text-white text-xs font-semibold shadow-md transition-all"
                  >
                    Clear All Filters
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox for clicked search result */}
      {lightboxIndex !== null && (
        <LightboxModal
          isOpen={true}
          allowOverSearch={true}
          onClose={() => {
            setLightboxIndex(null);
            resumeMusic();
          }}
          items={lightboxItems}
          initialIndex={lightboxIndex}
        />
      )}
    </>
  );
}
