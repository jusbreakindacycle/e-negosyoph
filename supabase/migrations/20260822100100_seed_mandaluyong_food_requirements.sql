-- M2 extension — Mandaluyong City's local permit chain.
--
-- ===========================================================================
-- PROVENANCE
-- ===========================================================================
-- All three requirements' document lists are sourced directly from
-- Mandaluyong City's own site
-- (mandaluyong.gov.ph/business/business-licensing-requirements-2/), which is
-- HTML, not a PDF, and was fully readable -- unlike Pasig's and Makati's
-- Citizen's Charters. This is the strongest document-list provenance of the
-- three LGUs seeded so far. No fee amounts or processing times are published
-- on that page, so every fee_status here is research_required regardless.
--
-- mandaluyong_barangay_clearance
--   Document list (application form, barangay clearance, zoning clearance,
--   DTI/SEC registration, lease contract or proof of ownership, photos of
--   the establishment, cedula) is quoted directly from the primary source.
--   A secondary source (barangaydirectory.com) suggests "PHP 100 to
--   PHP 1,000" depending on business size -- unverified, kept in fee_notes
--   for context only.
--
-- mandaluyong_mayors_business_permit
--   Sourced from the same primary page: the barangay clearance, DTI/SEC
--   registration, lease contract, and establishment photos are submitted
--   together with the Mayor's Permit application at the BPLO. No fee
--   published.
--
-- mandaluyong_health_moa
--   A genuine cross-LGU structural difference, worth keeping visible rather
--   than flattened into a generic "sanitary permit" label: Mandaluyong's own
--   primary source lists a food/restaurant-specific requirement as a
--   "Memorandum of Agreement (MOA) Stamped 'Registered' by Health Dept" --
--   not a permit application, an MOA. The underlying obligation (health
--   department sign-off before a food business operates) is the same thing
--   Pasig and Makati call a sanitary/health permit; the FORM Mandaluyong
--   uses for it is different, which is exactly the kind of jurisdictional
--   variation this extension exists to surface.
--
-- Mandaluyong's PSGC code (1380500000, "City of Mandaluyong", parent
-- 1300000000 / National Capital Region) was read directly from the
-- already-seeded psgc_entries table, not guessed.


insert into public.requirements (
  code, title, why_matters,
  applies_activity_categories, applies_municipality_codes,
  required_documents, required_information,
  submitted_to_agency, authorized_actors,
  fee_status, fee_php, fee_notes,
  validity_days,
  source_url, source_agency, effective_from,
  rule_version, last_reviewed, review_status
) values

-- ---------------------------------------------------------------------------
(
  'mandaluyong_barangay_clearance',
  'Get a barangay clearance (Mandaluyong)',
  'Mandaluyong requires a current-year barangay clearance before it will accept a business permit application -- it confirms your barangay is aware of the business.',
  null,
  array['1380500000'],
  array['Completed application form', 'Barangay Clearance (current year)', 'Zoning Clearance (except peddlers and businesses in malls)', 'DTI or SEC registration', 'Lease contract, lessor''s Mayor''s Permit, or land title', 'Pictures of the establishment (front, showing neighbors, and inside)', 'Community Tax Certificate (Cedula, current year)'],
  array['Business address within the barangay'],
  'Barangay office (Mandaluyong City)',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'No fee is published on Mandaluyong City''s own business-licensing page. A secondary source (barangaydirectory.com) suggests PHP 100-1,000 depending on business size; not verified against a primary source.',
  365,
  'https://mandaluyong.gov.ph/business/business-licensing-requirements-2/',
  'City of Mandaluyong',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
),

-- ---------------------------------------------------------------------------
(
  'mandaluyong_mayors_business_permit',
  'Apply for a Mayor''s / business permit (Mandaluyong BPLO)',
  'This is the permit that authorizes the business to operate within Mandaluyong City, issued by the City Business Permits and Licensing Department.',
  null,
  array['1380500000'],
  array['Completed application form', 'Barangay clearance', 'DTI or SEC registration', 'Lease contract, lessor''s Mayor''s Permit, or land title', 'Pictures of the establishment', 'Community Tax Certificate (Cedula)'],
  array['Business address', 'Business activity description'],
  'City Business Permits and Licensing Department, City of Mandaluyong',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'No fee is published on Mandaluyong City''s own business-licensing page. Do not treat any figure for this requirement as confirmed until a primary fee schedule is found.',
  365,
  'https://mandaluyong.gov.ph/business/business-licensing-requirements-2/',
  'City of Mandaluyong',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
),

-- ---------------------------------------------------------------------------
(
  'mandaluyong_health_moa',
  'Get a Health Department MOA (food businesses, Mandaluyong)',
  'Mandaluyong requires eateries and restaurants to hold a Memorandum of Agreement stamped ''Registered'' by the Health Department -- its own mechanism for the same health/sanitary sign-off Pasig and Makati require through a permit application.',
  array['carinderia_eatery', 'restaurant_cafe', 'catering', 'food_home_based', 'food_processing'],
  array['1380500000'],
  array['Memorandum of Agreement (MOA), stamped ''Registered'' by the Health Department'],
  array[]::text[],
  'City Health Department, City of Mandaluyong',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'No fee for the MOA process is published on Mandaluyong City''s own business-licensing page.',
  365,
  'https://mandaluyong.gov.ph/business/business-licensing-requirements-2/',
  'City of Mandaluyong',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
);


insert into public.requirement_dependencies (requirement_code, depends_on_code) values
  ('mandaluyong_barangay_clearance', 'dti_business_name_registration'),
  ('mandaluyong_mayors_business_permit', 'mandaluyong_barangay_clearance'),
  ('mandaluyong_health_moa', 'mandaluyong_mayors_business_permit');
