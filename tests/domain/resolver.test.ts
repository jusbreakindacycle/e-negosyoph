import { describe, expect, it } from "vitest";

import {
  extractBarangayText,
  normalizeAddress,
  resolveAddress,
} from "@/domain/location/resolver";
import type { PsgcEntry } from "@/domain/location/resolver";

/**
 * These tests encode the single most consequential rule in the location
 * subsystem: NEVER GUESS A BARANGAY, and never silently pick between two
 * places that share a name.
 *
 * Getting this wrong does not produce an obvious bug. It produces a business
 * assigned to the wrong LGU, with every downstream permit requirement wrong
 * to match, displayed with complete confidence.
 */

const REGION_III: PsgcEntry = {
  code: "0300000000",
  level: "region",
  name: "Central Luzon",
  parentCode: null,
};
const NCR: PsgcEntry = {
  code: "1300000000",
  level: "region",
  name: "National Capital Region",
  parentCode: null,
};

const NUEVA_ECIJA: PsgcEntry = {
  code: "0304900000",
  level: "province",
  name: "Nueva Ecija",
  parentCode: "0300000000",
};
const BATANGAS: PsgcEntry = {
  code: "0401000000",
  level: "province",
  name: "Batangas",
  parentCode: "0400000000",
};

const CABANATUAN: PsgcEntry = {
  code: "0304905000",
  level: "city",
  name: "City of Cabanatuan",
  parentCode: "0304900000",
};
const SAN_ISIDRO_NE: PsgcEntry = {
  code: "0304918000",
  level: "municipality",
  name: "San Isidro",
  parentCode: "0304900000",
};
const SAN_ISIDRO_BATANGAS: PsgcEntry = {
  code: "0401030000",
  level: "municipality",
  name: "San Isidro",
  parentCode: "0401000000",
};
const SAN_JOSE_NE: PsgcEntry = {
  code: "0304919000",
  level: "city",
  name: "City of San Jose",
  parentCode: "0304900000",
};
const SAN_JOSE_DEL_MONTE: PsgcEntry = {
  code: "0301419000",
  level: "city",
  name: "City of San Jose del Monte",
  parentCode: "0301400000",
};
/** A highly urbanised city: its parent is a region, not a province. */
const QUEZON_CITY: PsgcEntry = {
  code: "1380700000",
  level: "city",
  name: "City of Quezon",
  parentCode: "1300000000",
};

const NAMES = new Map([
  ["0300000000", "Central Luzon"],
  ["0400000000", "CALABARZON"],
  ["1300000000", "National Capital Region"],
  ["0304900000", "Nueva Ecija"],
  ["0401000000", "Batangas"],
]);

describe("normalizeAddress", () => {
  it("lowercases, strips punctuation, and preserves comma structure", () => {
    // Commas survive because they separate address components; every other
    // punctuation mark collapses to a space. So "St.," becomes "st," while
    // "Brgy." — a period, not a comma — stays joined to the name after it.
    expect(normalizeAddress("123 Rizal St., Brgy. San Isidro, Cabanatuan City")).toBe(
      "123 rizal st, brgy san isidro, cabanatuan city",
    );
  });

  it("strips accents", () => {
    expect(normalizeAddress("Peñaranda")).toBe("penaranda");
  });
});

describe("extractBarangayText", () => {
  it("pulls the barangay as the owner wrote it", () => {
    expect(extractBarangayText("123 Rizal St, Brgy San Isidro, Cabanatuan City")).toBe(
      "San Isidro",
    );
  });

  it("handles the abbreviated and full spellings", () => {
    expect(extractBarangayText("Bgy. Poblacion, Talavera")).toBe("Poblacion");
    expect(extractBarangayText("Barangay 176, Caloocan")).toBe("176");
  });

  it("returns null when no barangay is written rather than inventing one", () => {
    expect(extractBarangayText("Cabanatuan City, Nueva Ecija")).toBeNull();
  });
});

describe("resolveAddress — the happy path", () => {
  it("resolves a city and reports it as resolved", () => {
    const result = resolveAddress("123 Rizal St, Cabanatuan City, Nueva Ecija", {
      entries: [CABANATUAN, NUEVA_ECIJA, REGION_III],
      namesByCode: NAMES,
    });

    expect(result.status).toBe("resolved");
    expect(result.cityMunicipality?.code).toBe("0304905000");
    expect(result.provinceCode).toBe("0304900000");
  });

  it("matches 'City of X' against an address written 'X City'", () => {
    const result = resolveAddress("Cabanatuan City", {
      entries: [CABANATUAN],
    });
    expect(result.status).toBe("resolved");
  });

  it("never claims full confidence, because the owner still has to confirm", () => {
    const result = resolveAddress("Cabanatuan City", { entries: [CABANATUAN] });
    expect(result.confidence).not.toBeNull();
    expect(result.confidence!).toBeLessThan(1);
  });
});

describe("resolveAddress — refuses to guess", () => {
  it("returns AMBIGUOUS, not a pick, when a name exists in two provinces", () => {
    const result = resolveAddress("Brgy Poblacion, San Isidro", {
      entries: [SAN_ISIDRO_NE, SAN_ISIDRO_BATANGAS],
      namesByCode: NAMES,
    });

    expect(result.status).toBe("ambiguous");
    expect(result.cityMunicipality).toBeNull();
    expect(result.candidates).toHaveLength(2);
  });

  it("returns UNRESOLVED when nothing matches", () => {
    const result = resolveAddress("somewhere in the mountains", {
      entries: [CABANATUAN, SAN_ISIDRO_NE],
    });

    expect(result.status).toBe("unresolved");
    expect(result.cityMunicipality).toBeNull();
  });

  it("reports reference_unavailable rather than failing silently", () => {
    const result = resolveAddress("Cabanatuan City", {
      entries: [],
      referenceAvailable: false,
    });

    expect(result.status).toBe("reference_unavailable");
    expect(result.explanation).toMatch(/reference data/i);
  });
});

describe("resolveAddress — disambiguation", () => {
  it("uses a province in the text to narrow a repeated city name", () => {
    const result = resolveAddress("San Isidro, Nueva Ecija", {
      entries: [SAN_ISIDRO_NE, SAN_ISIDRO_BATANGAS, NUEVA_ECIJA, BATANGAS],
      namesByCode: NAMES,
    });

    expect(result.status).toBe("resolved");
    expect(result.cityMunicipality?.code).toBe("0304918000");
  });

  it("prefers the longer, more specific place name", () => {
    // "San Jose del Monte" must not resolve to "San Jose".
    const result = resolveAddress("City of San Jose del Monte, Bulacan", {
      entries: [SAN_JOSE_NE, SAN_JOSE_DEL_MONTE],
      namesByCode: NAMES,
    });

    expect(result.status).toBe("resolved");
    expect(result.cityMunicipality?.code).toBe("0301419000");
  });

  it("handles a highly urbanised city whose parent is a region", () => {
    const result = resolveAddress("Quezon City, Metro Manila", {
      entries: [QUEZON_CITY, NCR],
      namesByCode: NAMES,
    });

    expect(result.status).toBe("resolved");
    // The province must stay null rather than being filled with the region.
    expect(result.provinceCode).toBeNull();
    expect(result.regionCode).toBe("1300000000");
  });
});

describe("resolveAddress — barangay is never resolved", () => {
  it("keeps the barangay as text and marks it reference_unavailable", () => {
    const result = resolveAddress("Brgy San Isidro, Cabanatuan City", {
      entries: [CABANATUAN],
    });

    expect(result.barangayText).toBe("San Isidro");
    expect(result.barangayStatus).toBe("reference_unavailable");
  });

  it("says so in the explanation, so the owner is not misled", () => {
    const result = resolveAddress("Brgy Poblacion, Cabanatuan City", {
      entries: [CABANATUAN],
    });

    expect(result.explanation).toMatch(/barangay/i);
  });

  it("still reports barangay status when the city itself is unresolved", () => {
    const result = resolveAddress("Brgy Poblacion, Nowhereville", { entries: [] });
    expect(result.barangayStatus).toBe("reference_unavailable");
    expect(result.barangayText).toBe("Poblacion");
  });
});

describe("resolveAddress — determinism", () => {
  it("returns identical results across repeated calls", () => {
    const entries = [SAN_ISIDRO_NE, SAN_ISIDRO_BATANGAS, NUEVA_ECIJA, BATANGAS];
    const first = resolveAddress("San Isidro", { entries, namesByCode: NAMES });
    for (let i = 0; i < 20; i += 1) {
      expect(resolveAddress("San Isidro", { entries, namesByCode: NAMES })).toEqual(first);
    }
  });
});
