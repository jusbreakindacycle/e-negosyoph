-- M2 extension — Makati City's local permit chain, mirroring the Pasig
-- workflow's shape, to test whether the requirement graph architecture
-- generalises across LGUs without schema changes.
--
-- ===========================================================================
-- PROVENANCE
-- ===========================================================================
-- makati_barangay_clearance
--   Requirement to secure barangay clearance before the Mayor's Permit is
--   confirmed by Makati's own permit-securing document
--   (makati.gov.ph/assets/uploads/staticmenu/docs/1581041920752.pdf) and by
--   a legal-commentary page (respicio.ph/commentaries/business-registration-
--   in-makati-costs-and-requirements), which is the SOURCE for the fee
--   estimate below ("PHP 200-500, varies by barangay") -- that page is not
--   .gov.ph, so the fee stays research_required even though a figure is
--   quoted in fee_notes for context.
--
-- makati_mayors_business_permit
--   The Mayor's Permit fee is NOT a flat number: respicio.ph describes it as
--   "PHP 500 fixed plus a business-size multiplier", separate from an
--   Initial Business Tax of "0.10% of paid-up capital" for new entities.
--   Neither figure was verified against Makati's own primary fee schedule
--   (Makati eBOSS "Chapter IV: Permit and Regulatory Fees" and the 2023
--   Citizen's Charter, both PDFs that returned raw compressed bytes to
--   WebFetch and could not be rendered locally -- poppler-utils is not
--   installed). fee_status is therefore research_required, with the
--   secondary-sourced figures preserved in fee_notes for context, not
--   presented as confirmed.
--
-- makati_sanitary_health_permit
--   Makati's City Health Department requires per-WORKER health clearance
--   certificates (an Inquirer news report cites "PHP 100 for food-related
--   establishment workers" plus a "PHP 50" processing/seminar fee), which is
--   a different mechanism from a single establishment-level sanitary permit
--   fee -- no confirmed figure for the latter was found. Both facts are
--   recorded in fee_notes; the requirement's own fee_status stays
--   research_required.
--
-- Makati's PSGC code (1380300000, "City of Makati", parent 1300000000 /
-- National Capital Region) was read directly from the already-seeded
-- psgc_entries table, not guessed.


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
  'makati_barangay_clearance',
  'Get a barangay clearance (Makati)',
  'Makati requires a barangay clearance before it will accept a business/Mayor''s permit application -- it confirms your barangay is aware of the business.',
  null,
  array['1380300000'],
  array['DTI business name certificate', 'Lease contract or proof of ownership', 'Valid ID of the owner or authorized representative', 'Barangay application form', 'Cedula (Community Tax Certificate)'],
  array['Business address within the barangay'],
  'Barangay office (Makati City)',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'A secondary source (respicio.ph, not the official Makati eBOSS charter) reports PHP 200-500, varying by barangay. Not verified against a primary source; the official fee schedule PDF could not be read in this pass.',
  365,
  'https://makati-eboss.ph/files/references/CHAPTER%20IV.%20PERMIT%20AND%20REGULATORY%20FEES.pdf',
  'City of Makati',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
),

-- ---------------------------------------------------------------------------
(
  'makati_mayors_business_permit',
  'Apply for a Mayor''s / business permit (Makati BPLO)',
  'This is the permit that authorizes the business to operate within Makati City, issued by the Business Permits and Licensing Office.',
  null,
  array['1380300000'],
  array['Accomplished business permit application form', 'DTI business name certificate', 'Barangay clearance', 'Lease contract or proof of ownership', 'Fire safety inspection certificate', 'Locational / zoning clearance', 'Public liability insurance (for customer-facing venues)'],
  array['Business address', 'Business activity description', 'Paid-up capital (for the initial business tax computation)'],
  'Business Permits and Licensing Office, City of Makati',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'This fee is NOT a flat amount. A secondary source (respicio.ph) describes it as "PHP 500 fixed plus a business-size multiplier", separate from an Initial Business Tax reported as "0.10% of paid-up capital" for new businesses. Neither figure is verified against Makati''s own primary fee schedule (the Makati eBOSS charter PDF could not be read in this pass), and this app does not compute the amount for you.',
  365,
  'https://makati-eboss.ph/files/references/CHAPTER%20IV.%20PERMIT%20AND%20REGULATORY%20FEES.pdf',
  'City of Makati',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
),

-- ---------------------------------------------------------------------------
(
  'makati_sanitary_health_permit',
  'Get a sanitary / health permit (food businesses, Makati)',
  'Food establishments in Makati additionally need City Health Department clearance -- both an establishment-level sanitary permit and, separately, health clearance certificates for food-handling workers.',
  array['carinderia_eatery', 'restaurant_cafe', 'catering', 'food_home_based', 'food_processing'],
  array['1380300000'],
  array['Mayor''s / business permit', 'Health clearance certificates for food handlers (chest X-ray and stool exam results submitted to the Makati Health Department)'],
  array['Number of food handlers/employees'],
  'Makati City Health Department',
  array['business_owner', 'business_owner_or_authorized_representative'],
  'research_required',
  null,
  'A news report (Inquirer) cites per-WORKER health clearance fees -- PHP 100 for food-related establishment workers plus a PHP 50 processing/seminar fee -- which is a different mechanism from a single establishment sanitary permit fee. No confirmed establishment-level fee was found; treat both figures as unverified against a primary source.',
  365,
  'https://newsinfo.inquirer.net/1730864/makati-city-unveils-online-health-clearance-application-system',
  'City of Makati',
  null,
  '2026-08-22',
  '2026-08-22',
  'research_required'
);


insert into public.requirement_dependencies (requirement_code, depends_on_code) values
  ('makati_barangay_clearance', 'dti_business_name_registration'),
  ('makati_mayors_business_permit', 'makati_barangay_clearance'),
  ('makati_sanitary_health_permit', 'makati_mayors_business_permit');
