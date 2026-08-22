-- M2 extension (stretch) — Quezon City's local permit chain.
--
-- ===========================================================================
-- PROVENANCE
-- ===========================================================================
-- Quezon City's own site (quezoncity.gov.ph/qcitizen-guides/opening-a-
-- business-in-qc/, HTML) confirms the Mayor's Permit is applied for online
-- through the QC E-Services "Business One Stop Shop" (BOSS) and states a
-- 1-3 day processing estimate. It explicitly does NOT cover barangay
-- clearance, health/sanitary permits, or fire safety -- those requirements
-- are modeled below on the general national pattern (same as Pasig's,
-- sourced from respicio.ph's general commentary), since QC's own official
-- BPLD Citizen's Charter PDF returned raw compressed bytes to WebFetch and
-- could not be rendered locally (same wall as Pasig and Makati).
--
-- A second, different respicio.ph page (an attorney Q&A format, still not
-- .gov.ph) gives an itemized fee breakdown: Mayor's Permit PHP 100,
-- Sanitary Fee PHP 150, Fire Safety Inspection Fee PHP 300, Garbage Fee
-- PHP 156, Building Inspection Fee PHP 200, Zoning Fee PHP 545, totaling
-- approximately PHP 1,636 -- plus a barangay clearance whose fee "varies by
-- barangay" and a cedula "based on income brackets". These figures are
-- preserved in fee_notes as reported context, NOT as confirmed facts: they
-- are secondary-sourced and have not been checked against QC's own
-- Citizen's Charter.
--
-- Quezon City's PSGC code (1381300000, "Quezon City", parent 1300000000 /
-- National Capital Region) was read directly from the already-seeded
-- psgc_entries table -- confirmed distinct from the several unrelated
-- "Quezon" province/municipality entries elsewhere in the PSGC dataset.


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
  'qc_barangay_clearance',
  'Get a barangay clearance (Quezon City)',
  'Quezon City, like other Metro Manila LGUs, requires a barangay clearance as a prerequisite for the Mayor''s Permit -- QC''s own BPLD Citizen''s Charter (the primary source for this exact requirement) could not be read in this pass, so this is modeled on the general pattern confirmed for Pasig and Makati.',
  null,
  array['1381300000'],
  array['DTI or SEC or CDA registration', 'Lease contract, land title, or tax declaration proving the business address', 'Valid ID of the owner or authorized representative', 'Barangay application form'],
  array['Business address within the barangay'],
  'Barangay office (Quezon City)',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'A secondary source (respicio.ph attorney Q&A, not the official QC BPLD Citizen''s Charter) states the barangay clearance fee "varies by barangay" with no specific figure. The Citizen''s Charter PDF that would confirm this could not be read in this pass.',
  365,
  'https://quezoncity.gov.ph/wp-content/uploads/2020/09/BPLD-Citizens-Charter-March-2023.pdf',
  'Quezon City Government',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
),

-- ---------------------------------------------------------------------------
(
  'qc_mayors_business_permit',
  'Apply for a Mayor''s / business permit (Quezon City BOSS)',
  'This is the permit that authorizes the business to operate within Quezon City, applied for online through the QC E-Services Business One Stop Shop (BOSS) -- confirmed directly from Quezon City''s own guide, which also states an estimated 1 to 3 day processing time.',
  null,
  array['1381300000'],
  array['Owner identification', 'Business registration proof (DTI for sole proprietors, SEC for corporations/partnerships, CDA for cooperatives)', 'Barangay clearance', 'Contract of lease (including TCT/property description, signed and notarized) or tax declaration'],
  array['Business address', 'Business activity description'],
  'Business Permits and Licensing Department, Quezon City',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'Quezon City''s own guide confirms the application process and a 1-3 day processing estimate but does not publish a fee. A secondary source (a different respicio.ph page, an attorney Q&A) reports a total of approximately PHP 1,636, itemized as: Mayor''s Permit PHP 100, Sanitary Fee PHP 150, Fire Safety Inspection Fee PHP 300, Garbage Fee PHP 156, Building Inspection Fee PHP 200, Zoning Fee PHP 545 -- plus a Cedula priced by income bracket. None of these line items has been verified against QC''s own Citizen''s Charter, which could not be read in this pass.',
  365,
  'https://quezoncity.gov.ph/qcitizen-guides/opening-a-business-in-qc/',
  'Quezon City Government',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
),

-- ---------------------------------------------------------------------------
(
  'qc_sanitary_health_permit',
  'Get a sanitary / health permit (food businesses, Quezon City)',
  'Food establishments in Quezon City additionally require a sanitary permit -- confirmed as a distinct line item ("Sanitary Fee") by a secondary source, though QC''s own Citizen''s Charter (the primary source) could not be read in this pass to confirm the exact process.',
  array['carinderia_eatery', 'restaurant_cafe', 'catering', 'food_home_based', 'food_processing'],
  array['1381300000'],
  array['Mayor''s / business permit'],
  array['Number of food handlers/employees'],
  'Quezon City Health Department',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'A secondary source (respicio.ph attorney Q&A) reports a "Sanitary Fee" of PHP 150 as part of an itemized ~PHP 1,636 total. Not verified against QC''s own Citizen''s Charter, which could not be read in this pass.',
  365,
  'https://www.respicio.ph/dear-attorney/understanding-the-fees-for-securing-a-business-permit-in-quezon-city',
  'Quezon City Government',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
);


insert into public.requirement_dependencies (requirement_code, depends_on_code) values
  ('qc_barangay_clearance', 'dti_business_name_registration'),
  ('qc_mayors_business_permit', 'qc_barangay_clearance'),
  ('qc_sanitary_health_permit', 'qc_mayors_business_permit');
