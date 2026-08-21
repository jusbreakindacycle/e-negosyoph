import { describe, expect, it } from "vitest";

import {
  CLASSIFIER_VERSION,
  classifyActivity,
  detectLanguage,
  normalizeActivityText,
  ruleCategoryCodes,
} from "@/domain/classification/classifier";

/**
 * The classifier is the first place the product can lie to someone. These
 * tests are organised around the ways it could: by being confident when the
 * evidence is thin, by being unstable between runs, or by suggesting a
 * category the server will not accept.
 */

describe("normalizeActivityText", () => {
  it("pads with spaces so terms match on word boundaries", () => {
    expect(normalizeActivityText("Sari-Sari Store")).toBe(" sari sari store ");
  });

  it("strips accents and punctuation", () => {
    expect(normalizeActivityText("Café — Niño's!")).toBe(" cafe nino s ");
  });

  it("handles empty input without throwing", () => {
    expect(normalizeActivityText("")).toBe("  ");
    expect(normalizeActivityText("   ")).toBe("  ");
  });
});

describe("detectLanguage", () => {
  it("labels a plain English sentence as English", () => {
    expect(detectLanguage("I sell handmade bags online")).toBe("en");
  });

  it("labels a Filipino sentence as Filipino", () => {
    expect(detectLanguage("Nagbebenta ako ng lutong ulam sa tapat ng bahay")).toBe("fil");
  });

  it("labels a mixed sentence as Taglish", () => {
    expect(detectLanguage("Online seller ako ng handmade bags")).toBe("taglish");
  });

  it("returns unknown for empty input rather than guessing", () => {
    expect(detectLanguage("")).toBe("unknown");
  });
});

describe("classifyActivity — clear cases", () => {
  it("classifies a carinderia from Filipino text", () => {
    const result = classifyActivity("Nagbebenta ako ng lutong ulam, karinderya sa kanto");
    expect(result.kind).toBe("suggested");
    if (result.kind !== "suggested") return;
    expect(result.primary.categoryCode).toBe("carinderia_eatery");
  });

  it("classifies a sari-sari store", () => {
    const result = classifyActivity("May maliit akong sari-sari store sa bahay");
    expect(result.kind).toBe("suggested");
    if (result.kind !== "suggested") return;
    expect(result.primary.categoryCode).toBe("sari_sari_store");
    expect(result.band).toBe("high");
  });

  it("classifies online selling from Taglish", () => {
    const result = classifyActivity("Online seller ako ng handmade bags sa Shopee");
    expect(result.kind).toBe("suggested");
    if (result.kind !== "suggested") return;
    expect(["online_selling", "handmade_crafts"]).toContain(result.primary.categoryCode);
  });

  it("prefers the specific term over the generic one", () => {
    // "karinderya" names the business type; "pagkain" only hints at a sector.
    // If the generic rule won here, every food business would collapse into
    // one category and the downstream workflow would be wrong for all of them.
    const result = classifyActivity("karinderya na may pagkain");
    expect(result.kind).toBe("suggested");
    if (result.kind !== "suggested") return;
    expect(result.primary.categoryCode).toBe("carinderia_eatery");
  });
});

describe("classifyActivity — refuses to guess", () => {
  it("asks for clarification on an empty description", () => {
    const result = classifyActivity("");
    expect(result.kind).toBe("needs_clarification");
    if (result.kind !== "needs_clarification") return;
    expect(result.question.length).toBeGreaterThan(0);
    expect(result.why.length).toBeGreaterThan(0);
  });

  it("asks for clarification on text with no business signal", () => {
    const result = classifyActivity("gusto ko po sana magsimula");
    expect(result.kind).toBe("needs_clarification");
  });

  it("names the missing fact instead of returning a bare null", () => {
    const result = classifyActivity("hello");
    if (result.kind !== "needs_clarification") throw new Error("expected clarification");
    // The master specification requires WHY and WHAT FACT IS NEEDED.
    expect(result.why).toBeTruthy();
    expect(result.question).toMatch(/\?/);
  });
});

describe("classifyActivity — ambiguity is surfaced, not resolved", () => {
  it("drops to the medium band when two categories compete", () => {
    const result = classifyActivity("may karinderya ako at nagpapa-laundry din");
    expect(result.kind).toBe("suggested");
    if (result.kind !== "suggested") return;
    expect(result.band).toBe("medium");
    expect(result.alternatives.length).toBeGreaterThan(0);
  });

  it("keeps confidence below 1 when alternatives exist", () => {
    const result = classifyActivity("karinderya at labahan");
    if (result.kind !== "suggested") throw new Error("expected suggestion");
    expect(result.primary.confidence).toBeLessThan(1);
  });
});

describe("classifyActivity — determinism", () => {
  /**
   * This is the property the whole persistence design leans on. Unconfirmed
   * suggestions are deliberately NOT stored, so an interrupted onboarding
   * must regenerate an identical suggestion from the saved description. If
   * this test ever fails, that design breaks silently.
   */
  it("returns identical output for identical input across repeated calls", () => {
    const description = "nagtitinda ako ng feeds at agrivet supplies sa palengke";
    const first = classifyActivity(description);
    for (let i = 0; i < 25; i += 1) {
      expect(classifyActivity(description)).toEqual(first);
    }
  });

  it("orders tied candidates stably", () => {
    const text = "karinderya at labahan";
    const a = classifyActivity(text);
    const b = classifyActivity(text);
    expect(a).toEqual(b);
  });

  it("stamps the classifier version on every outcome", () => {
    expect(classifyActivity("sari-sari store").classifierVersion).toBe(CLASSIFIER_VERSION);
    expect(classifyActivity("").classifierVersion).toBe(CLASSIFIER_VERSION);
  });
});

describe("classifyActivity — availability filtering", () => {
  it("never suggests a category the database does not offer", () => {
    // Suggesting a code the server will reject is a worse failure than
    // suggesting nothing: the owner taps Confirm and gets an error.
    const result = classifyActivity("may sari-sari store ako", {
      availableCategoryCodes: ["carinderia_eatery", "other"],
    });
    if (result.kind === "suggested") {
      expect(result.primary.categoryCode).not.toBe("sari_sari_store");
    }
  });

  it("falls back to clarification when nothing available matches", () => {
    const result = classifyActivity("may sari-sari store ako", {
      availableCategoryCodes: ["health_services"],
    });
    expect(result.kind).toBe("needs_clarification");
  });
});

describe("rule vocabulary", () => {
  it("uses only well-formed category codes", () => {
    for (const code of ruleCategoryCodes()) {
      // Must satisfy the business_categories_code_format CHECK constraint.
      expect(code).toMatch(/^[a-z][a-z0-9_]{1,40}$/);
    }
  });
});
