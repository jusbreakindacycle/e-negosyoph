-- M2 — seed data for one concrete, sourced requirement workflow:
-- DTI Business Name Registration, then Pasig City's local permit chain for a
-- food/beverage business.
--
-- ===========================================================================
-- PROVENANCE
-- ===========================================================================
-- dti_business_name_registration
--   Source: bnrs.dti.gov.ph/faq and bnrs.dti.gov.ph/resources/registration-guide
--   (official DTI portal, .gov.ph). Retrieved 2026-08-22.
--   Fee schedule, 5-year validity, and representative-filing rule are quoted
--   directly from the FAQ page. This requirement is NATIONAL: it does not
--   depend on the business's PSGC location. The fee instead depends on the
--   TERRITORIAL SCOPE the owner chooses for the business name itself
--   (barangay/city/regional/national marketing reach) -- a different concept
--   from where the business physically operates, which is why
--   applies_municipality_codes is NULL here rather than set to Pasig.
--
-- pasig_barangay_clearance, pasig_mayors_business_permit
--   General document-list pattern sourced from a legal-commentary page
--   (respicio.ph/commentaries/business-permit-requirements-for-new-
--   businesses-in-the-philippines), which describes the standard Local
--   Government Code-derived sequence. This is a SECONDARY source describing
--   generally-applicable national practice, not a Pasig-specific primary
--   source.
--
--   The actual primary source for Pasig-specific fees and exact local
--   document requirements is the Pasig City BPLO Citizen's Charter
--   (assets.pasigcity.gov.ph/.../Citizen_s Charter English.pdf). That PDF
--   could not be extracted as text in this environment (WebFetch returned
--   raw compressed bytes; local PDF rendering requires poppler-utils, not
--   installed). Its fee figures are therefore fee_status = research_required
--   rather than a guessed number -- the source_url is preserved so a founder
--   or a future session with PDF extraction available can complete this
--   without re-deriving the citation.
--
-- pasig_sanitary_health_permit
--   Same respicio.ph source for the general rule that sanitary/health
--   permits for food businesses are issued by local health offices; Pasig-
--   specific detail again pending the Citizen's Charter.
--
-- Pasig City's PSGC code (1381200000, "City of Pasig", parent 1300000000 /
-- National Capital Region) was read directly from the already-seeded
-- psgc_entries table at migration-authoring time, not guessed.
--
-- rule_version / last_reviewed use the retrieval date. review_status is
-- 'current' for the DTI facts (verified against the primary source) and
-- 'research_required' for every fact that depends on the unread Pasig PDF.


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
  'dti_business_name_registration',
  'Register your business name with DTI',
  'A sole proprietor needs a registered business name before a local government unit will issue a business/Mayor''s permit. DTI registration establishes the name is yours to use; it does not itself certify the business as legal to operate.',
  null,  -- any activity
  null,  -- national -- see provenance note above
  array['Valid government-issued ID', 'Proof of business address (utility bill, lease contract, or barangay certificate)'],
  array['Owner full name', 'Business address', 'Two to three proposed business names'],
  'DTI (Department of Trade and Industry)',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'known_by_scope',
  null,
  'PHP 200 (barangay scope), PHP 500 (city/municipality), PHP 1,000 (regional), or PHP 2,000 (national), each plus a PHP 30 documentary stamp tax. The scope is the owner''s choice of how widely the name is protected, not the business''s physical location.',
  1826, -- 5 years
  'https://bnrs.dti.gov.ph/faq',
  'DTI',
  '2020-01-01',
  '2026-08-22',
  '2026-08-22',
  'current'
),

-- ---------------------------------------------------------------------------
(
  'pasig_barangay_clearance',
  'Get a barangay clearance (Pasig)',
  'Pasig City''s Business Permits and Licensing Office requires a barangay clearance before it will accept a business/Mayor''s permit application -- it confirms your barangay is aware of the business and that barangay fees are paid.',
  null,
  array['1381200000'],
  array['DTI business name certificate', 'Lease contract, land title, or tax declaration proving the business address', 'Valid ID of the owner or authorized representative', 'Barangay application form'],
  array['Business address within the barangay'],
  'Barangay office (Pasig City)',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'The exact Pasig barangay clearance fee is published in the Pasig City BPLO Citizen''s Charter, which could not be read in this pass (PDF text extraction unavailable). Do not treat any fee figure for this requirement as confirmed until that source is read.',
  365,
  'https://assets.pasigcity.gov.ph/storage/attachments/business_permit_and_licensing_department/686768e6a0f0a1751607526Citizen_s%20Charter%20English.pdf',
  'City of Pasig',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
),

-- ---------------------------------------------------------------------------
(
  'pasig_mayors_business_permit',
  'Apply for a Mayor''s / business permit (Pasig BPLO)',
  'This is the permit that actually authorizes the business to operate within Pasig City. It is issued by the Business Permits and Licensing Office and is the document most other local requirements (health, fire) are checked against.',
  null,
  array['1381200000'],
  array['Accomplished business permit application form', 'DTI business name certificate', 'Barangay clearance', 'Lease contract, title, or tax declaration for the business premises', 'Fire safety inspection certificate', 'Zoning/locational clearance'],
  array['Business address', 'Business activity description'],
  'Business Permits and Licensing Office, City of Pasig',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'The exact Pasig Mayor''s permit fee schedule is published in the Pasig City BPLO Citizen''s Charter, which could not be read in this pass. Do not treat any fee figure for this requirement as confirmed until that source is read.',
  365,
  'https://assets.pasigcity.gov.ph/storage/attachments/business_permit_and_licensing_department/686768e6a0f0a1751607526Citizen_s%20Charter%20English.pdf',
  'City of Pasig',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
),

-- ---------------------------------------------------------------------------
(
  'pasig_sanitary_health_permit',
  'Get a sanitary / health permit (food businesses, Pasig)',
  'Businesses that prepare or serve food are additionally required to hold a sanitary permit from the local health office before operating -- this is separate from, and in addition to, the general business/Mayor''s permit.',
  array['carinderia_eatery', 'restaurant_cafe', 'catering', 'food_home_based', 'food_processing'],
  array['1381200000'],
  array['Mayor''s / business permit', 'Health certificates for food handlers'],
  array['Number of food handlers/employees'],
  'City Health Office, City of Pasig',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'The exact Pasig sanitary/health permit fee is published in the Pasig City BPLO Citizen''s Charter, which could not be read in this pass. Do not treat any fee figure for this requirement as confirmed until that source is read.',
  365,
  'https://assets.pasigcity.gov.ph/storage/attachments/business_permit_and_licensing_department/686768e6a0f0a1751607526Citizen_s%20Charter%20English.pdf',
  'City of Pasig',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
);


insert into public.requirement_dependencies (requirement_code, depends_on_code) values
  ('pasig_barangay_clearance', 'dti_business_name_registration'),
  ('pasig_mayors_business_permit', 'pasig_barangay_clearance'),
  ('pasig_sanitary_health_permit', 'pasig_mayors_business_permit');
