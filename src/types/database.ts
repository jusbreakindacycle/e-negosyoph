/**
 * Database types.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS IS HAND-WRITTEN
 * ---------------------------------------------------------------------------
 * `supabase gen types` shells out to a postgres-meta container and therefore
 * requires Docker even when given --db-url directly. Docker is not installed
 * on this development machine, so generation fails with
 * LegacyContainerRuntimeNotFoundError.
 *
 * These types are therefore written by hand from supabase/migrations, and
 * verified against the live schema by:
 *
 *     npm run db:verify-types
 *
 * which introspects information_schema and fails on any drift in table names,
 * column names, or nullability. That check runs in CI, so drift is caught
 * mechanically rather than trusted to discipline.
 *
 * Replace this file with generated output the moment Docker is available:
 *
 *     npm run db:types:linked
 *
 * ---------------------------------------------------------------------------
 * WHY THE ROW TYPES ARE `type` AND NOT `interface`
 * ---------------------------------------------------------------------------
 * This is load-bearing, and it cost an afternoon to find. Do not "tidy" it.
 *
 * supabase-js constrains every table to `GenericTable`, whose `Row` must
 * extend `Record<string, unknown>`. A TypeScript *interface* does NOT satisfy
 * that constraint — interfaces are open to declaration merging, so they get
 * no implicit index signature. A *type alias* is closed, so it does.
 *
 * The failure mode is vicious: TypeScript does not report an error in this
 * file. `PostgrestClient` resolves `Schema` through a conditional that falls
 * back when the constraint is not met, so the entire schema is silently
 * discarded and every call site degrades instead — `.rpc()` arguments become
 * `undefined` and `.select()` results become `never`, producing a dozen
 * confusing errors in files that are perfectly correct.
 *
 * Same reason `ReadOnly<Row>` below is a type alias.
 *
 * `Insert` and `Update` are `Record<string, never>` rather than the row type:
 * that satisfies the constraint while making any accidental `.insert()` or
 * `.update()` a compile error — which is correct, because `authenticated`
 * holds no write grant on any of these tables.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export type BusinessRole = "owner";

export type AuditDomain =
  | "shared"
  | "onboarding"
  | "classification"
  | "location"
  | "business_state"
  | "requirements"
  | "bmbe";

export type ReferenceCoverageDb = "none" | "partial" | "complete";
export type ReferenceVerificationDb = "unverified" | "spot_checked" | "verified";
export type PsicLevelDb = "section" | "division" | "group" | "class" | "subclass";
export type PsgcLevelDb =
  | "region"
  | "province"
  | "city"
  | "municipality"
  | "sub_municipality"
  | "barangay";

export type ClassificationSourceDb = "rule_suggested" | "ai_suggested" | "owner_selected";

export type PsicStatusDb =
  | "not_attempted"
  | "awaiting_reference_data"
  | "suggested"
  | "owner_confirmed"
  | "needs_clarification";

export type LocationResolutionStatusDb =
  | "not_attempted"
  | "resolved"
  | "ambiguous"
  | "unresolved"
  | "reference_unavailable"
  | "owner_selected";

export type BusinessLifecycleDb =
  | "idea"
  | "preparing"
  | "registering"
  | "operating"
  | "inactive"
  | "closed";

export type RegistrationStatusDb = "unknown" | "not_registered" | "in_progress" | "registered";
export type FactAnswerDb = "unknown" | "yes" | "no";
export type DetectedLanguageDb = "en" | "fil" | "taglish" | "unknown";

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

export type ProfileRow = {
  id: string;
  display_name: string | null;
  preferred_language: string;
  created_at: string;
  updated_at: string;
}

export type BusinessRow = {
  id: string;
  name: string;
  created_by: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type BusinessMembershipRow = {
  id: string;
  business_id: string;
  user_id: string;
  role: BusinessRole;
  created_at: string;
  updated_at: string;
}

export type BusinessActivityRow = {
  business_id: string;
  description: string;
  detected_language: DetectedLanguageDb;
  created_at: string;
  updated_at: string;
}

export type BusinessClassificationRow = {
  business_id: string;
  category_code: string | null;
  category_source: ClassificationSourceDb | null;
  category_confidence: number | null;
  category_confirmed_at: string | null;
  psic_status: PsicStatusDb;
  psic_code: string | null;
  psic_level: PsicLevelDb | null;
  psic_source: ClassificationSourceDb | null;
  psic_dataset_id: string | null;
  psic_confirmed_at: string | null;
  classifier_version: string | null;
  created_at: string;
  updated_at: string;
}

export type BusinessLocationRow = {
  business_id: string;
  raw_input: string;
  normalized_address: string | null;
  region_code: string | null;
  province_code: string | null;
  city_municipality_code: string | null;
  barangay_code: string | null;
  barangay_text: string | null;
  resolution_status: LocationResolutionStatusDb;
  barangay_resolution_status: LocationResolutionStatusDb;
  resolution_source: string | null;
  resolution_confidence: number | null;
  reference_dataset_id: string | null;
  resolved_at: string | null;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type BusinessStateRow = {
  business_id: string;
  lifecycle: BusinessLifecycleDb;
  registration: RegistrationStatusDb;
  has_dti_or_sec_registration: FactAnswerDb;
  has_mayors_permit: FactAnswerDb;
  has_bir_registration: FactAnswerDb;
  has_employees: FactAnswerDb;
  version: number;
  onboarding_completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type BusinessCategoryRow = {
  code: string;
  label_en: string;
  label_fil: string;
  description_en: string;
  psic_section_hint: string | null;
  sort_order: number;
  is_active: boolean;
}

export type ReferenceDatasetRow = {
  id: string;
  key: string;
  revision: string;
  title: string;
  authority: string;
  source_url: string;
  license: string | null;
  effective_from: string | null;
  retrieved_at: string;
  coverage: ReferenceCoverageDb;
  verification: ReferenceVerificationDb;
  known_gaps: string | null;
  is_active: boolean;
  created_at: string;
}

export type PsicEntryRow = {
  dataset_id: string;
  code: string;
  level: PsicLevelDb;
  title: string;
  parent_code: string | null;
}

export type PsgcEntryRow = {
  dataset_id: string;
  code: string;
  level: PsgcLevelDb;
  name: string;
  parent_code: string | null;
}

export type PlanRow = {
  code: string;
  name: string;
  max_active_businesses: number | null;
  entitlements: Json;
  is_active: boolean;
  created_at: string;
}

export type UserSubscriptionRow = {
  user_id: string;
  plan_code: string;
  started_at: string;
  updated_at: string;
}

export type AuditEventRow = {
  id: number;
  business_id: string | null;
  actor_user_id: string | null;
  domain: AuditDomain;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Json;
  occurred_at: string;
}

// --- M2: requirement graph --------------------------------------------------

export type RequirementFeeStatusDb = "known_fixed" | "known_by_scope" | "research_required";
export type RequirementReviewStatusDb = "current" | "outdated" | "research_required";
export type RequirementProgressDb = "not_started" | "in_progress" | "completed" | "archived";

export type RequirementRow = {
  code: string;
  title: string;
  why_matters: string;
  applies_activity_categories: string[] | null;
  applies_municipality_codes: string[] | null;
  required_documents: string[];
  required_information: string[];
  submitted_to_agency: string;
  authorized_actors: string[];
  fee_status: RequirementFeeStatusDb;
  fee_php: number | null;
  fee_notes: string | null;
  validity_days: number | null;
  source_url: string;
  source_agency: string;
  effective_from: string | null;
  rule_version: string;
  last_reviewed: string;
  review_status: RequirementReviewStatusDb;
  created_at: string;
  updated_at: string;
}

export type RequirementDependencyRow = {
  requirement_code: string;
  depends_on_code: string;
}

export type RequirementStatusRow = {
  business_id: string;
  requirement_code: string;
  status: RequirementProgressDb;
  completed_at: string | null;
  owner_notes: string | null;
  // Phase C.1 (M2 closure follow-up): owner-entered, optional, never
  // auto-calculated. See the migration's own reasoning for why
  // expiration_date is not derived the way BMBE's is.
  identifier_number: string | null;
  issued_date: string | null;
  expiration_date: string | null;
  evidence_source: EvidenceSourceDb;
  created_at: string;
  updated_at: string;
}

// --- M3: BMBE screening ------------------------------------------------------

export type BmbeLegalFormDb = "sole_proprietor" | "corporation" | "partnership" | "cooperative";
export type BmbeEligibilityStatusDb =
  | "unknown"
  | "potentially_eligible"
  | "not_eligible_based_on_known_facts"
  | "application_in_progress"
  | "verified"
  | "expired_needs_review";
export type EvidenceSourceDb =
  | "user_entered"
  | "document_provided"
  | "authority_verified"
  | "integration_verified";

export type BusinessBmbeStatusRow = {
  business_id: string;
  legal_form: BmbeLegalFormDb | null;
  estimated_total_assets_php: number | null;
  is_branch_or_subsidiary_of_large_enterprise: FactAnswerDb;
  eligibility_status: BmbeEligibilityStatusDb;
  certificate_number: string | null;
  issued_at: string | null;
  evidence_source: EvidenceSourceDb;
  version: number;
  created_at: string;
  updated_at: string;
}

// --- M4: Stocks & Operations (smallest vertical slice) ----------------------

export type BusinessStockItemRow = {
  business_id: string;
  item_name: string;
  current_quantity: number | null;
  minimum_quantity: number | null;
  supplier_name: string | null;
  supplier_lead_time_days: number | null;
  version: number;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

/** Readable, never writable. See the note at the top of this file. */
type ReadOnly<Row> = {
  Row: Row;
  Insert: Record<string, never>;
  Update: Record<string, never>;
  Relationships: [];
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: Record<string, never>;
        // The only table the client may write directly, and only its own row,
        // enforced by the profiles_update_own policy.
        Update: Partial<Pick<ProfileRow, "display_name" | "preferred_language">>;
        Relationships: [];
      };
      businesses: ReadOnly<BusinessRow>;
      business_memberships: ReadOnly<BusinessMembershipRow>;
      business_activity: ReadOnly<BusinessActivityRow>;
      business_classification: ReadOnly<BusinessClassificationRow>;
      business_location: ReadOnly<BusinessLocationRow>;
      business_state: ReadOnly<BusinessStateRow>;
      business_categories: ReadOnly<BusinessCategoryRow>;
      reference_datasets: ReadOnly<ReferenceDatasetRow>;
      psic_entries: ReadOnly<PsicEntryRow>;
      psgc_entries: ReadOnly<PsgcEntryRow>;
      plans: ReadOnly<PlanRow>;
      user_subscriptions: ReadOnly<UserSubscriptionRow>;
      audit_events: ReadOnly<AuditEventRow>;
      requirements: ReadOnly<RequirementRow>;
      requirement_dependencies: ReadOnly<RequirementDependencyRow>;
      requirement_status: ReadOnly<RequirementStatusRow>;
      business_bmbe_status: ReadOnly<BusinessBmbeStatusRow>;
      business_stock_items: ReadOnly<BusinessStockItemRow>;
    };
    Views: Record<string, never>;
    Functions: {
      create_business: {
        Args: { p_name: string; p_idempotency_key: string };
        Returns: BusinessRow;
      };
      save_business_activity: {
        Args: { p_business_id: string; p_description: string; p_detected_language: string };
        Returns: BusinessActivityRow;
      };
      confirm_business_category: {
        Args: {
          p_business_id: string;
          p_category_code: string;
          p_source: ClassificationSourceDb;
          p_confidence: number | null;
          p_classifier_version: string | null;
        };
        Returns: BusinessClassificationRow;
      };
      confirm_business_psic: {
        Args: {
          p_business_id: string;
          p_psic_code: string;
          p_source: ClassificationSourceDb;
        };
        Returns: BusinessClassificationRow;
      };
      save_business_location: {
        Args: {
          p_business_id: string;
          p_raw_input: string;
          p_normalized_address: string | null;
          p_region_code: string | null;
          p_province_code: string | null;
          p_city_municipality_code: string | null;
          p_barangay_text: string | null;
          p_resolution_status: LocationResolutionStatusDb;
          p_resolution_source: string | null;
          p_confidence: number | null;
          p_confirm: boolean;
        };
        Returns: BusinessLocationRow;
      };
      save_business_state: {
        Args: {
          p_business_id: string;
          p_expected_version: number;
          p_lifecycle: BusinessLifecycleDb | null;
          p_registration: RegistrationStatusDb | null;
          p_has_dti_or_sec_registration: FactAnswerDb | null;
          p_has_mayors_permit: FactAnswerDb | null;
          p_has_bir_registration: FactAnswerDb | null;
          p_has_employees: FactAnswerDb | null;
          p_complete_onboarding: boolean;
        };
        Returns: BusinessStateRow;
      };
      update_requirement_status: {
        Args: {
          p_business_id: string;
          p_requirement_code: string;
          p_status: RequirementProgressDb;
          p_owner_notes: string | null;
        };
        Returns: RequirementStatusRow;
      };
      record_requirement_evidence: {
        Args: {
          p_business_id: string;
          p_requirement_code: string;
          p_identifier_number: string | null;
          p_issued_date: string | null;
          p_expiration_date: string | null;
        };
        Returns: RequirementStatusRow;
      };
      save_bmbe_facts: {
        Args: {
          p_business_id: string;
          p_expected_version: number;
          p_legal_form: BmbeLegalFormDb | null;
          p_estimated_total_assets_php: number | null;
          p_is_branch_or_subsidiary_of_large_enterprise: FactAnswerDb;
          p_eligibility_status: BmbeEligibilityStatusDb;
        };
        Returns: BusinessBmbeStatusRow;
      };
      record_bmbe_progress: {
        Args: {
          p_business_id: string;
          p_expected_version: number;
          p_eligibility_status: BmbeEligibilityStatusDb;
          p_certificate_number: string | null;
          p_issued_at: string | null;
        };
        Returns: BusinessBmbeStatusRow;
      };
      current_server_time: {
        Args: Record<string, never>;
        Returns: string;
      };
      save_stock_item: {
        Args: {
          p_business_id: string;
          p_item_name: string;
          p_expected_version: number;
          p_current_quantity: number | null;
          p_minimum_quantity: number | null;
          p_supplier_name: string | null;
          p_supplier_lead_time_days: number | null;
        };
        Returns: BusinessStockItemRow;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
