import { MediaSearchRecord, SearchIndexData, SearchFilterCriteria, Season } from "./search-types";

/**
 * Splits query string by semicolons, commas, or quotes.
 * Supports: '"Ruben"; "France"; "Chelles"; "3 months old"'
 */
export function parseSearchTokens(input: string): string[] {
  if (!input || !input.trim()) return [];

  // If query contains semicolons, split strictly by semicolon
  if (input.includes(";")) {
    return input
      .split(";")
      .map((part) => part.replace(/^["'\s]+|["'\s]+$/g, "").trim())
      .filter((part) => part.length > 0);
  }

  // Parse quoted terms like "3 months old" or standalone words
  const tokens: string[] = [];
  const regex = /"([^"]+)"|'([^']+)'|([^\s,]+)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    const token = match[1] || match[2] || match[3];
    if (token && token.trim()) {
      tokens.push(token.trim());
    }
  }

  return tokens;
}

/**
 * Normalizes string for case-insensitive and accent-insensitive comparison.
 */
export function normalize(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export const FAMILY_CANONICAL_MAP: Record<string, string> = {
  ruben: "Ruben",
  bibi: "Ruben",
  thomas: "Thomas",
  melissa: "Melissa",
  nicole: "Nicole",
  alicia: "Alicia",
  eva: "Eva",
  lino: "Lino",
  elie: "Elie",
  helene: "Helene Dib",
  "helene dib": "Helene Dib",
  alexandra: "Alexandra Marinakis",
  "alexandra marinakis": "Alexandra Marinakis",
  dave: "Dave Harbath",
  "dave harbath": "Dave Harbath",
  "school friend": "School Friend",
  "school friends": "School Friend",
  lola: "Lola Marques",
  "lola marques": "Lola Marques",
  melanie: "Melanie Marques",
  "melanie marques": "Melanie Marques",
  yann: "Yann Lecoq",
  "yann lecoq": "Yann Lecoq",
  celine: "Celine Marques",
  "celine marques": "Celine Marques",
};

/**
 * Parses user search query string into structured criteria.
 */
export function parseCriteriaFromQuery(
  queryString: string,
  searchIndex?: SearchIndexData
): { criteria: SearchFilterCriteria; tokens: string[] } {
  const tokens = parseSearchTokens(queryString);
  const criteria: SearchFilterCriteria = {
    persons: [],
    activities: [],
    objects: [],
  };

  const knownPersons = new Set(searchIndex?.facets?.persons?.map((p) => normalize(p.name)) || []);
  const knownLocations = new Set(searchIndex?.facets?.locations?.map((l) => normalize(l.name)) || []);
  const seasons = new Set(["spring", "summer", "autumn", "fall", "winter"]);

  const freeTokens: string[] = [];

  for (const rawToken of tokens) {
    const t = normalize(rawToken);

    // 1. Season check
    if (seasons.has(t)) {
      criteria.season = t === "fall" ? "Autumn" : (rawToken.charAt(0).toUpperCase() + rawToken.slice(1).toLowerCase()) as Season;
      continue;
    }

    // 2. Year check (4-digit number)
    if (/^\d{4}$/.test(t)) {
      criteria.year = parseInt(t, 10);
      continue;
    }

    // 3. Month check
    const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
    const monthIdx = months.indexOf(t);
    if (monthIdx !== -1) {
      criteria.month = monthIdx + 1;
      continue;
    }

    // 4. Age check (e.g. "3 months old", "1 year old", "newborn", "4-6 years old")
    if (t.includes("month") || t.includes("year") || t.includes("old") || t.includes("newborn") || t.includes("age") || /^\d+m$/i.test(t)) {
      criteria.age = rawToken;
      continue;
    }

    // 5. Person check (strictly facial recognition mapped, Bibi is alias of Ruben)
    if (FAMILY_CANONICAL_MAP[t]) {
      criteria.persons?.push(FAMILY_CANONICAL_MAP[t]);
      continue;
    }
    if (knownPersons.has(t)) {
      const matchedPerson = searchIndex?.facets?.persons?.find((p) => normalize(p.name) === t);
      criteria.persons?.push(matchedPerson ? matchedPerson.name : rawToken);
      continue;
    }

    // 6. Location check
    if (knownLocations.has(t)) {
      const matchedLoc = searchIndex?.facets?.locations?.find((l) => normalize(l.name) === t);
      if (matchedLoc?.type === "country") {
        criteria.country = matchedLoc.name;
      } else if (matchedLoc?.type === "city") {
        criteria.city = matchedLoc.name;
      } else {
        criteria.country = rawToken;
        criteria.city = rawToken;
      }
      continue;
    }

    // Free token for activity/objects or general keyword matching
    freeTokens.push(rawToken);
  }

  if (freeTokens.length > 0) {
    criteria.freeText = freeTokens.join(" ");
  }

  return { criteria, tokens };
}

/**
 * Filter records using multi-criteria intersection (Boolean AND across all dimensions).
 */
export function filterMediaRecords(
  records: MediaSearchRecord[],
  criteria: SearchFilterCriteria,
  rawTokens?: string[]
): MediaSearchRecord[] {
  return records.filter((record) => {
    // 1 & 8: Person Co-occurrence (ALL specified persons must be present in the photo)
    if (criteria.persons && criteria.persons.length > 0) {
      const recordPersonsNorm = record.persons.map((p) => normalize(p));
      const allPersonsMatch = criteria.persons.every((p) => recordPersonsNorm.includes(normalize(p)));
      if (!allPersonsMatch) return false;
    }

    // 2: Activities
    if (criteria.activities && criteria.activities.length > 0) {
      const recordActs = record.activities.map((a) => normalize(a));
      const actMatch = criteria.activities.some((act) =>
        recordActs.some((ra) => ra.includes(normalize(act)))
      );
      if (!actMatch) return false;
    }

    // 3: Objects
    if (criteria.objects && criteria.objects.length > 0) {
      const recordObjs = record.objects.map((o) => normalize(o));
      const objMatch = criteria.objects.some((obj) =>
        recordObjs.some((ro) => ro.includes(normalize(obj)))
      );
      if (!objMatch) return false;
    }

    // 4: Location (Country & City) - support unified search when country & city criteria match
    if (criteria.country && criteria.city && criteria.country === criteria.city) {
      const targetLoc = normalize(criteria.country);
      const recCountry = record.location.country ? normalize(record.location.country) : "";
      const recCity = record.location.city ? normalize(record.location.city) : "";
      const recPlace = record.location.placeName ? normalize(record.location.placeName) : "";
      if (!recCountry.includes(targetLoc) && !recCity.includes(targetLoc) && !recPlace.includes(targetLoc)) {
        return false;
      }
    } else {
      if (criteria.country) {
        const targetCountry = normalize(criteria.country);
        const recCountry = record.location.country ? normalize(record.location.country) : "";
        const recPlace = record.location.placeName ? normalize(record.location.placeName) : "";
        if (!recCountry.includes(targetCountry) && !recPlace.includes(targetCountry)) {
          return false;
        }
      }
      if (criteria.city) {
        const targetCity = normalize(criteria.city);
        const recCity = record.location.city ? normalize(record.location.city) : "";
        const recPlace = record.location.placeName ? normalize(record.location.placeName) : "";
        if (!recCity.includes(targetCity) && !recPlace.includes(targetCity)) {
          return false;
        }
      }
    }

    // 5: Season
    if (criteria.season) {
      if (normalize(record.season) !== normalize(criteria.season)) {
        return false;
      }
    }

    // 6: Date (Year & Month)
    if (criteria.year) {
      if (record.date.year !== criteria.year) {
        return false;
      }
    }
    if (criteria.month) {
      if (record.date.month !== criteria.month) {
        return false;
      }
    }

    // 7: Age
    if (criteria.age) {
      const targetAge = normalize(criteria.age);
      const mMatch = targetAge.match(/(\d+)\s*m/);
      const targetMonthNum = mMatch ? parseInt(mMatch[1], 10) : undefined;

      const ageMatch = record.ages.some((a) => {
        const normDisplay = normalize(a.displayAge);
        if (normDisplay.includes(targetAge) || targetAge.includes(normDisplay)) return true;
        if (targetMonthNum !== undefined && a.ageMonths === targetMonthNum) return true;
        if (targetAge.includes("newborn") && (a.ageMonths === 1 || normDisplay.includes("newborn"))) return true;
        return false;
      });

      if (!ageMatch) {
        // Also check if rawTokens match any age tokens
        const hasTokenMatch = record.searchTokens.some((tok) => tok.includes(targetAge));
        if (!hasTokenMatch) return false;
      }
    }

    // Media type filter
    if (criteria.mediaType && criteria.mediaType !== "all") {
      if (record.type !== criteria.mediaType) return false;
    }

    // Free text tokens (must match across title, filename, tags, or description)
    // PERSON MATCHES: Strictly from biometric facial recognition, never from folder or filename tokens
    if (criteria.freeText) {
      const freeTokens = parseSearchTokens(criteria.freeText).map((t) => normalize(t));
      for (const tok of freeTokens) {
        if (FAMILY_CANONICAL_MAP[tok]) {
          const canonicalName = FAMILY_CANONICAL_MAP[tok];
          const hasFace = record.persons.some((p) => normalize(p) === normalize(canonicalName));
          if (!hasFace) return false;
          continue;
        }
        const matchesToken = record.searchTokens.some((t) => t.includes(tok));
        if (!matchesToken) return false;
      }
    }

    // If raw tokens were supplied (e.g. from semicolon string `"Ruben"; "France"; "Chelles"; "3 months old"`),
    // ensure every token is satisfied either via structured match or token inclusion.
    // For PERSONS: MUST be satisfied strictly via biometric facial recognition (personInRecord),
    // NEVER by folder/filename string matches!
    if (rawTokens && rawTokens.length > 0) {
      const monthNames = [
        "january", "february", "march", "april", "may", "june",
        "july", "august", "september", "october", "november", "december",
      ];
      const knownPersonsNorm = new Set([
        ...Object.keys(FAMILY_CANONICAL_MAP),
        ...record.persons.map((p) => normalize(p))
      ]);
      for (const rawTok of rawTokens) {
        const normTok = normalize(rawTok);
        const isPersonToken = Boolean(FAMILY_CANONICAL_MAP[normTok] || knownPersonsNorm.has(normTok));
        const canonicalName = FAMILY_CANONICAL_MAP[normTok] || normTok;
        const personInRecord = record.persons.some((p) => normalize(p) === normalize(canonicalName));

        // Person matches MUST come strictly from facial recognition:
        if (isPersonToken) {
          if (!personInRecord) return false;
          continue;
        }

        // Check structured month/season/year/age tokens so e.g. "September", "fall", "newborn", "3m" match reliably
        const monthIdx = monthNames.indexOf(normTok);
        if (monthIdx !== -1) {
          if (record.date.month !== monthIdx + 1) return false;
          continue;
        }
        if (normTok === "fall" && normalize(record.season) === "autumn") {
          continue;
        }
        if (/^\d{4}$/.test(normTok)) {
          if (record.date.year !== parseInt(normTok, 10)) return false;
          continue;
        }

        const tokenInRecord = record.searchTokens.some((t) => t.includes(normTok));
        const locInRecord =
          (record.location.country && normalize(record.location.country).includes(normTok)) ||
          (record.location.city && normalize(record.location.city).includes(normTok)) ||
          (record.location.placeName && normalize(record.location.placeName).includes(normTok));
        const seasonInRecord = normalize(record.season).includes(normTok);
        const mMatch = normTok.match(/^(\d+)\s*m$/);
        const targetMonthNum = mMatch ? parseInt(mMatch[1], 10) : undefined;
        const ageInRecord = record.ages.some((a) => {
          const normDisplay = normalize(a.displayAge);
          if (normDisplay.includes(normTok) || normTok.includes(normDisplay)) return true;
          if (targetMonthNum !== undefined && a.ageMonths === targetMonthNum) return true;
          if (normTok.includes("newborn") && (a.ageMonths === 1 || normDisplay.includes("newborn"))) return true;
          return false;
        });

        if (!tokenInRecord && !locInRecord && !seasonInRecord && !ageInRecord) {
          return false;
        }
      }
    }

    return true;
  });
}
