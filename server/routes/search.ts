import { Hono } from "hono";
import fs from "fs";
import path from "path";
import type { SearchFilterCriteria, Season } from "@/lib/search-types";
import { filterMediaRecords, parseCriteriaFromQuery } from "@/lib/search-engine";
import { getSearchIndex, clearSearchIndexMemoryCache } from "@/lib/search-index-loader";

const searchRoutes = new Hono();

let isSearchIndexForkRunning = false;

searchRoutes.get("/", async (c) => {
  const forceRefresh = c.req.query("refresh") === "true";
  if (forceRefresh) {
    clearSearchIndexMemoryCache();
    if (!isSearchIndexForkRunning) {
      try {
        const scriptPath = path.join(process.cwd(), "scripts", "generate-search-index.js");
        if (fs.existsSync(scriptPath)) {
          const { fork } = await import("child_process");
          isSearchIndexForkRunning = true;
          const child = fork(scriptPath, [], { stdio: "ignore" });
          child.on("exit", () => {
            isSearchIndexForkRunning = false;
          });
          child.on("error", () => {
            isSearchIndexForkRunning = false;
          });
        }
      } catch (err) {
        isSearchIndexForkRunning = false;
        console.error("[api/search] Failed to regenerate search index on refresh:", err);
      }
    }
  }

  const query = c.req.query("q") || "";
  const person = c.req.query("person");
  const country = c.req.query("country");
  const city = c.req.query("city");
  const season = (c.req.query("season") as Season | undefined) || null;
  const year = c.req.query("year");
  const month = c.req.query("month");
  const age = c.req.query("age");
  const activity = c.req.query("activity");
  const object = c.req.query("object");
  const mediaType = (c.req.query("mediaType") as "all" | "photo" | "video" | undefined) || null;

  const index = await getSearchIndex(forceRefresh);

  if (!index) {
    return c.json({
      version: "1.0",
      generatedAt: new Date().toISOString(),
      totalRecords: 0,
      total: 0,
      facets: {
        persons: [],
        locations: [],
        seasons: [],
        years: [],
        ages: [],
        activities: [],
        objects: [],
      },
      records: [],
      message: "Search index not yet generated",
    });
  }

  const { criteria: parsedCriteria, tokens: rawTokens } = parseCriteriaFromQuery(query, index);

  const effectiveCriteria: SearchFilterCriteria = {
    ...parsedCriteria,
    mediaType: mediaType && mediaType !== "all" ? mediaType : parsedCriteria.mediaType || "all",
  };

  if (person) {
    effectiveCriteria.persons = Array.from(
      new Set([...(effectiveCriteria.persons || []), person])
    );
  }
  if (country) effectiveCriteria.country = country;
  if (city) effectiveCriteria.city = city;
  if (season) effectiveCriteria.season = season;
  if (year) {
    const parsedYear = parseInt(year, 10);
    if (!Number.isNaN(parsedYear)) effectiveCriteria.year = parsedYear;
  }
  if (month) {
    const parsedMonth = parseInt(month, 10);
    if (!Number.isNaN(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12) {
      effectiveCriteria.month = parsedMonth;
    }
  }
  if (age) effectiveCriteria.age = age;
  if (activity) {
    effectiveCriteria.activities = Array.from(
      new Set([...(effectiveCriteria.activities || []), activity])
    );
  }
  if (object) {
    effectiveCriteria.objects = Array.from(
      new Set([...(effectiveCriteria.objects || []), object])
    );
  }

  const isSearchActive =
    Boolean(query.trim()) ||
    Boolean(person) ||
    Boolean(country) ||
    Boolean(city) ||
    Boolean(season) ||
    Boolean(year) ||
    Boolean(month) ||
    Boolean(age) ||
    Boolean(activity) ||
    Boolean(object) ||
    Boolean(mediaType && mediaType !== "all");

  const results = isSearchActive
    ? filterMediaRecords(index.records, effectiveCriteria, rawTokens)
    : index.records;

  return c.json({
    version: index.version || "1.0",
    generatedAt: index.generatedAt || new Date().toISOString(),
    totalRecords: index.totalRecords || index.records.length,
    total: results.length,
    facets: index.facets,
    records: results,
    activeCriteria: effectiveCriteria,
    rawTokens,
  });
});

export default searchRoutes;
