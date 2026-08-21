/**
 * Deterministic business-activity classifier.
 *
 * Input:  what the owner typed, in English, Filipino, or Taglish.
 * Output: a suggested e-NegosyoPH category, a confidence band, and the
 *         alternatives -- or an explicit request for clarification.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS IS NOT AN AI CALL
 * ---------------------------------------------------------------------------
 * Three reasons, in order of importance:
 *
 *   1. The result must be reproducible. The RPC layer deliberately does not
 *      persist an unconfirmed suggestion, which means an interrupted
 *      onboarding has to regenerate the identical suggestion from the stored
 *      description. A model cannot promise that; a pure function can.
 *
 *   2. The app must work without AI (master specification section 31). This
 *      runs offline, on a cheap phone, in under a millisecond.
 *
 *   3. Cost. Calling a model to decide that "karinderya" is a carinderia is
 *      the exact pattern section 121 forbids.
 *
 * A model may later be added as a SECOND opinion for descriptions this
 * classifier scores as low-confidence. It would produce `ai_suggested`
 * candidates the owner still has to confirm -- it would not replace this.
 *
 * ---------------------------------------------------------------------------
 * VERSIONING
 * ---------------------------------------------------------------------------
 * CLASSIFIER_VERSION is written alongside every confirmed category. When
 * these rules change, an existing business's recorded classification still
 * says which logic produced the suggestion the owner accepted.
 */

export const CLASSIFIER_VERSION = "activity-classifier@1.0.0";

export type ConfidenceBand = "high" | "medium" | "low";

export interface CategoryCandidate {
  categoryCode: string;
  /** 0..1. Share of matched evidence this category accounts for. */
  confidence: number;
  /** The words in the owner's text that produced this candidate. */
  matchedTerms: string[];
}

export type ClassificationOutcome =
  | {
      kind: "suggested";
      band: "high" | "medium";
      primary: CategoryCandidate;
      alternatives: CategoryCandidate[];
      classifierVersion: string;
    }
  | {
      kind: "needs_clarification";
      /** Why the text was not enough. Shown to the owner verbatim. */
      why: string;
      /** A specific question, not "please provide more detail". */
      question: string;
      /** Weak candidates, if any, offered as a starting point. */
      alternatives: CategoryCandidate[];
      classifierVersion: string;
    };

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

interface Rule {
  category: string;
  /**
   * Higher weight = more decisive. A term that names the business type
   * outright ("karinderya") outranks one that merely hints at a sector
   * ("pagkain"), so a carinderia is not classified as generic food selling.
   */
  weight: number;
  terms: string[];
}

/**
 * Terms are matched on a normalised string with word boundaries, so "kape"
 * does not match "kapehan" by accident and "bag" does not match "bagoong".
 * Where a Tagalog root takes affixes, the affixed forms are listed
 * explicitly rather than stemmed: Tagalog infixation ("t-in-inda") defeats
 * naive suffix stripping, and a wrong stem is worse than a missing one.
 */
const RULES: Rule[] = [
  // --- Food ---------------------------------------------------------------
  {
    category: "carinderia_eatery",
    weight: 10,
    terms: [
      "karinderya", "carinderia", "karinderia", "kainan", "eatery", "turo turo",
      "turo-turo", "canteen", "kantina", "lugawan", "silogan", "gotohan",
      "lutong ulam", "lutong bahay", "ulam",
    ],
  },
  {
    category: "restaurant_cafe",
    weight: 10,
    terms: [
      "restaurant", "restawran", "cafe", "kapehan", "coffee shop", "milk tea",
      "milktea", "bar", "bistro", "diner", "pizzeria",
    ],
  },
  {
    category: "catering",
    weight: 10,
    terms: ["catering", "caterer", "handaan", "party food", "food package"],
  },
  {
    category: "food_home_based",
    weight: 7,
    terms: [
      "home based food", "homebased food", "baked goods", "bakery", "panaderya",
      "pastry", "cake", "cupcake", "kakanin", "frozen food", "frozen goods",
      "siomai", "siopao", "lumpia", "sisig", "pagkain", "meryenda", "snacks",
      "graham", "leche flan", "puto", "biko",
    ],
  },

  // --- Retail / trade -----------------------------------------------------
  {
    category: "sari_sari_store",
    weight: 10,
    terms: ["sari sari", "sari-sari", "sarisari", "variety store", "neighborhood store"],
  },
  {
    category: "online_selling",
    weight: 9,
    terms: [
      "online selling", "online seller", "online shop", "onlineshop", "shopee",
      "lazada", "tiktok shop", "facebook page", "fb page", "dropship",
      "dropshipping", "reseller", "e commerce", "ecommerce", "online store",
    ],
  },
  {
    category: "market_vendor",
    weight: 9,
    terms: [
      "palengke", "market stall", "puwesto", "pwesto", "talipapa", "vendor sa palengke",
      "bangketa", "sidewalk vendor", "market vendor",
    ],
  },
  {
    category: "wholesale_trading",
    weight: 9,
    terms: ["wholesale", "bulk", "distributor", "trading", "supplier ng", "bodega"],
  },
  {
    category: "retail_store",
    weight: 5,
    terms: [
      "tindahan", "nagtitinda", "nagtinda", "tindera", "tindero", "nagbebenta",
      "nagbenta", "benta", "retail", "store", "shop", "botika", "hardware",
      "bookstore", "pet shop", "feeds", "agrivet",
    ],
  },

  // --- Agriculture --------------------------------------------------------
  {
    category: "agriculture_fishing",
    weight: 10,
    terms: [
      "sakahan", "pagsasaka", "magsasaka", "farm", "farming", "bukid", "palayan",
      "gulayan", "pangingisda", "mangingisda", "fishing", "fishpond", "palaisdaan",
      "rice farm", "vegetable farm", "hydroponics",
    ],
  },
  {
    category: "livestock_poultry",
    weight: 10,
    terms: [
      "manukan", "poultry", "piggery", "babuyan", "livestock", "alagang hayop",
      "kambingan", "hog raising", "broiler", "layer farm", "itlog", "egg farm",
    ],
  },

  // --- Manufacturing ------------------------------------------------------
  {
    category: "food_processing",
    weight: 9,
    terms: [
      "food processing", "gumagawa ng pagkain", "bottled", "sauce", "bagoong",
      "tuyo", "tinapa", "chichirya", "peanut butter", "atsara", "processed food",
    ],
  },
  {
    category: "handmade_crafts",
    weight: 9,
    terms: [
      "handmade", "handicraft", "craft", "gawang kamay", "candle making", "soap making",
      "accessories", "beads", "woodwork", "rattan", "banig", "souvenir",
    ],
  },
  {
    category: "garments_sewing",
    weight: 9,
    terms: [
      "sewing", "pananahi", "mananahi", "sastre", "modista", "garments", "damit",
      "uniform", "tailoring", "dressmaking", "embroidery", "burda",
    ],
  },

  // --- Construction / repair ---------------------------------------------
  {
    category: "construction_services",
    weight: 10,
    terms: [
      "construction", "konstruksyon", "kontraktor", "contractor", "carpentry",
      "karpintero", "masonry", "kantero", "plumbing", "tubero", "electrical works",
      "elektrisyan", "welding", "welder", "paint job", "renovation", "aircon installation",
    ],
  },
  {
    category: "vehicle_repair",
    weight: 10,
    terms: [
      "talyer", "auto repair", "car repair", "motor repair", "vulcanizing",
      "vulcanize", "change oil", "car wash", "carwash", "auto shop", "motorcycle repair",
    ],
  },
  {
    category: "appliance_electronics_repair",
    weight: 10,
    terms: [
      "appliance repair", "cellphone repair", "phone repair", "computer repair",
      "laptop repair", "gadget repair", "tv repair", "electronics repair",
      "nagpapagawa ng aircon", "aircon cleaning", "aircon repair", "refrigeration repair",
    ],
  },

  // --- Transport ----------------------------------------------------------
  {
    category: "transport_delivery",
    weight: 10,
    terms: [
      "delivery", "courier", "padala", "hatid sundo", "tricycle", "jeepney",
      "trucking", "hauling", "grab", "angkas", "lalamove", "transport service",
      "shuttle", "van rental with driver", "habal habal",
    ],
  },

  // --- Personal services --------------------------------------------------
  {
    category: "beauty_wellness",
    weight: 10,
    terms: [
      "parlor", "salon", "barbero", "barbershop", "spa", "massage", "masahe",
      "nail art", "manicure", "pedicure", "hair rebond", "makeup artist",
      "facial", "wellness",
    ],
  },
  {
    category: "laundry_services",
    weight: 10,
    terms: ["labahan", "laundry", "laundromat", "labada", "dry cleaning", "wash and fold"],
  },

  // --- Rentals ------------------------------------------------------------
  {
    category: "rental_services",
    weight: 9,
    terms: [
      "rental ng", "equipment rental", "sound system rental", "tent rental",
      "gown rental", "party needs", "chairs and tables", "videoke rental",
    ],
  },
  {
    category: "property_rental",
    weight: 9,
    terms: [
      "apartment rental", "boarding house", "bedspace", "bedspacer", "dormitory",
      "paupahan", "renta ng kwarto", "room rental", "commercial space rental",
      "warehouse rental",
    ],
  },

  // --- Knowledge services -------------------------------------------------
  {
    category: "professional_services",
    weight: 9,
    terms: [
      "consulting", "consultancy", "accounting services", "bookkeeping", "bookkeeper",
      "legal services", "architect", "engineering services", "surveying",
      "interior design", "audit",
    ],
  },
  {
    category: "it_digital_services",
    weight: 9,
    terms: [
      "web development", "website", "software", "programmer", "developer",
      "virtual assistant", "graphic design", "video editing", "social media management",
      "it services", "app development", "freelancer online", "data entry",
    ],
  },
  {
    category: "education_tutorial",
    weight: 10,
    terms: [
      "tutorial", "tutor", "review center", "reviewer center", "training center",
      "driving school", "computer school", "eskwelahan", "paaralan", "daycare",
      "learning center", "music lessons",
    ],
  },
  {
    category: "health_services",
    weight: 10,
    terms: [
      "clinic", "klinika", "dental clinic", "dentist", "therapy", "physical therapy",
      "caregiving", "home care", "midwife", "hilot", "optical clinic", "laboratory",
    ],
  },
  {
    category: "events_entertainment",
    weight: 9,
    terms: [
      "events", "event planner", "photography", "photographer", "videography",
      "photo booth", "band", "performer", "dj services", "billiard hall",
      "computer shop", "internet cafe", "resort",
    ],
  },
  {
    category: "printing_advertising",
    weight: 10,
    terms: [
      "printing", "tarpaulin", "tarpaulin printing", "signage", "sublimation",
      "t shirt printing", "tshirt printing", "advertising", "layout services",
      "photocopy", "xerox",
    ],
  },
  {
    category: "junkshop_recycling",
    weight: 10,
    terms: ["junk shop", "junkshop", "scrap", "recycling", "bakal", "bote at dyaryo"],
  },
];

// ---------------------------------------------------------------------------
// Normalisation
// ---------------------------------------------------------------------------

/**
 * Lowercases, strips accents, and reduces everything that is not a letter or
 * digit to a single space. The result is padded with spaces so a term can be
 * matched with its own boundaries included -- the cheapest correct way to
 * avoid "bag" matching inside "bagoong" without building a tokeniser.
 */
export function normalizeActivityText(input: string): string {
  const stripped = input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  return ` ${stripped} `;
}

const FILIPINO_MARKERS = [
  "ako", "ng", "ang", "nag", "sa", "mga", "ko", "namin", "po", "yung",
  "meron", "may", "gusto", "para", "iyong", "kami",
];

/**
 * Best-effort language label, used only to pick which side of the UI copy to
 * lead with. It is not a claim about the owner and is never persisted as one.
 */
export function detectLanguage(input: string): "en" | "fil" | "taglish" | "unknown" {
  const normalized = normalizeActivityText(input);
  const words = normalized.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "unknown";

  const filipinoHits = words.filter((w) => FILIPINO_MARKERS.includes(w)).length;
  const ratio = filipinoHits / words.length;

  if (ratio === 0) return "en";
  if (ratio >= 0.34) return "fil";
  return "taglish";
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

/** Below this total weight there is not enough evidence to suggest anything. */
const MIN_EVIDENCE_WEIGHT = 5;

/**
 * A top candidate must hold this share of total matched weight to be offered
 * on its own. Below it, the owner is shown the candidates side by side rather
 * than nudged toward one the text does not actually support.
 */
const HIGH_CONFIDENCE_SHARE = 0.6;

export interface ClassifyOptions {
  /**
   * Category codes the database currently offers. The classifier's rules and
   * the seeded vocabulary are maintained together, but if they ever drift,
   * suggesting a code the server will reject is a worse failure than
   * suggesting nothing. Candidates outside this set are dropped.
   */
  availableCategoryCodes?: readonly string[];
}

export function classifyActivity(
  description: string,
  options: ClassifyOptions = {},
): ClassificationOutcome {
  const text = normalizeActivityText(description);
  const available = options.availableCategoryCodes
    ? new Set(options.availableCategoryCodes)
    : null;

  const scores = new Map<string, { weight: number; terms: string[] }>();

  for (const rule of RULES) {
    if (available && !available.has(rule.category)) continue;

    for (const term of rule.terms) {
      // The term is normalised the same way as the input so multi-word
      // entries like "sari sari" match regardless of the original punctuation.
      const needle = normalizeActivityText(term);
      if (needle.trim() === "") continue;

      if (text.includes(needle)) {
        const current = scores.get(rule.category) ?? { weight: 0, terms: [] };
        current.weight += rule.weight;
        current.terms.push(term);
        scores.set(rule.category, current);
      }
    }
  }

  const total = [...scores.values()].reduce((sum, s) => sum + s.weight, 0);

  const ranked: CategoryCandidate[] = [...scores.entries()]
    .map(([categoryCode, s]) => ({
      categoryCode,
      confidence: total === 0 ? 0 : Number((s.weight / total).toFixed(2)),
      matchedTerms: s.terms,
      _weight: s.weight,
    }))
    // Ties are broken by category code so the ordering is deterministic
    // across runs and platforms, not dependent on Map insertion order.
    .sort((a, b) => b._weight - a._weight || a.categoryCode.localeCompare(b.categoryCode))
    .map(({ _weight, ...candidate }) => candidate);

  const [primary, ...alternatives] = ranked;

  if (!primary || total < MIN_EVIDENCE_WEIGHT) {
    return {
      kind: "needs_clarification",
      why:
        ranked.length === 0
          ? "The description does not yet say what the business sells or does."
          : "The description hints at more than one kind of business, but not clearly enough to suggest one.",
      question:
        "Ano ang pangunahing binebenta o serbisyo ninyo? / What is the main thing you sell or do?",
      alternatives: ranked.slice(0, 3),
      classifierVersion: CLASSIFIER_VERSION,
    };
  }

  const band = primary.confidence >= HIGH_CONFIDENCE_SHARE ? "high" : "medium";

  return {
    kind: "suggested",
    band,
    primary,
    alternatives: alternatives.slice(0, 3),
    classifierVersion: CLASSIFIER_VERSION,
  };
}

/** Every category code the rules can produce. Used by tests to catch drift. */
export function ruleCategoryCodes(): string[] {
  return [...new Set(RULES.map((r) => r.category))].sort();
}
