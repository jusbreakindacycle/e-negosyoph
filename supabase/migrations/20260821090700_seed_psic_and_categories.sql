-- M1 — PSIC Revision 5 sections, and the e-NegosyoPH category vocabulary.
--
-- ===========================================================================
-- PSIC: WHAT IS LOADED, AND WHAT IS NOT
-- ===========================================================================
-- PSIC Revision 5 is the current Philippine Standard Industrial
-- Classification, adopted under PSA Board Resolution No. 09 s. 2026 and
-- Memorandum Circular No. 2026-08. The PSA publishes it as
-- PSIC_Revision_5_Detailed_Structure_30July2026.xlsx and states its size as
-- 22 sections, 88 divisions, 260 groups, 493 classes, and 1,338 sub-classes.
--
-- Only the SECTION level is loaded here, and even that is loaded as partial
-- and unverified. Two facts justify that caution:
--
--   1. The spreadsheet and the PSA classifications API are both unreachable
--      from an automated client -- the file returns HTTP 403 to non-browser
--      requests, and the API requires an access token that has not been
--      provisioned. Worse, the API currently serves version 2019 only, so
--      even with a token it would not deliver Revision 5.
--
--   2. The section titles below were read from the PSA's own section listing
--      at psa.gov.ph/classification/psic/section on 2026-08-21. That page
--      yielded 21 sections, A through U, while the PSA's own summary states
--      22. The discrepancy is unexplained and is NOT resolved by guessing at
--      a 22nd section.
--
-- Consequences, enforced rather than merely documented:
--
--   * coverage = 'partial' and verification = 'unverified' on the dataset row;
--   * src/domain/classification reads those flags and will not describe a
--     PSIC match as confirmed reference data;
--   * confirm_business_psic() accepts only codes present in this table, so
--     no division, group, class, or sub-class can be recorded until a
--     verified dataset is loaded;
--   * the onboarding screen tells the owner that the detailed PSA
--     classification is pending, instead of inventing one.
--
-- Closing this gap is tracked as an EXTERNAL DEPENDENCY in
-- docs/RISK_REGISTER.md (R-002) and needs a founder action: request PSA API
-- access, or download the spreadsheet by hand and run the ingestion script.

insert into public.reference_datasets (
  key, revision, title, authority, source_url, license,
  effective_from, retrieved_at, coverage, verification, known_gaps, is_active
) values (
  'psic',
  'Revision 5',
  'Philippine Standard Industrial Classification',
  'Philippine Statistics Authority',
  'https://psa.gov.ph/classification/psic/section',
  'CC BY 4.0',
  null,
  '2026-08-21T00:00:00Z'::timestamptz,
  'partial',
  'unverified',
  $gaps$Section level only. Divisions, groups, classes, and sub-classes are NOT loaded.

The PSA publishes Revision 5 as a spreadsheet that returns HTTP 403 to non-browser
clients, and its classifications API requires an unprovisioned access token and
currently serves version 2019 rather than Revision 5.

Section titles were read from psa.gov.ph/classification/psic/section on 2026-08-21
and yielded 21 sections (A-U). The PSA summary states 22 sections. The discrepancy
is unresolved; no 22nd section has been invented to close it.

Until a verified dataset is loaded, no PSIC code below section level may be
recorded against a business.$gaps$,
  true
);

-- effective_from is deliberately null. Revision 5's own effective date has
-- not been read from a primary source, and a plausible-looking guess in a
-- date column is worse than an absent one.

insert into public.psic_entries (dataset_id, code, level, title, parent_code)
select d.id, v.code, 'section'::public.psic_level, v.title, null
from public.reference_datasets d
cross join (values
  ('A', 'Agriculture, Forestry and Fishing'),
  ('B', 'Mining and Quarrying'),
  ('C', 'Manufacturing'),
  ('D', 'Electricity, Gas, Steam and Air Conditioning Supply'),
  ('E', 'Water Supply; Sewerage, Waste Management and Remediation Activities'),
  ('F', 'Construction'),
  ('G', 'Wholesale and Retail Trade; Repair of Motor Vehicles and Motorcycles'),
  ('H', 'Transportation and Storage'),
  ('I', 'Accommodation and Food Service Activities'),
  ('J', 'Information and Communication'),
  ('K', 'Financial and Insurance Activities'),
  ('L', 'Real Estate Activities'),
  ('M', 'Professional, Scientific and Technical Activities'),
  ('N', 'Administrative and Support Service Activities'),
  ('O', 'Public Administration and Defense; Compulsory Social Security'),
  ('P', 'Education'),
  ('Q', 'Human Health and Social Work Activities'),
  ('R', 'Arts, Entertainment and Recreation'),
  ('S', 'Other Service Activities'),
  ('T', 'Activities of Households as Employers; Undifferentiated Goods- and Services-Producing Activities of Households for Own Use'),
  ('U', 'Activities of Extra-Territorial Organizations and Bodies')
) as v(code, title)
where d.key = 'psic' and d.revision = 'Revision 5';


-- ===========================================================================
-- e-NegosyoPH business categories
-- ===========================================================================
-- This vocabulary belongs to this product. It is not a government
-- classification and must never be presented as one.
--
-- It exists because the owner's workflow cannot depend on an external
-- dataset that may be unavailable. "Karinderya" is a category the product
-- understands completely; PSIC subclass 56101 is a statistical fact the
-- product may not have. The journey runs on the first, and offers the second
-- when it can.
--
-- psic_section_hint is the section this category usually falls under. It
-- seeds the owner's confirmation step and is never recorded as a fact
-- without that confirmation.
--
-- Filipino labels use the words owners actually use. "Karinderya" is not
-- translated to "Eatery"; the master specification (section 32) is explicit
-- that plain language beats unnatural translation.

insert into public.business_categories
  (code, label_en, label_fil, description_en, psic_section_hint, sort_order)
values
  ('carinderia_eatery', 'Carinderia / Eatery', 'Karinderya / Kainan',
   'Cooked meals sold to eat in or take out', 'I', 10),
  ('food_home_based', 'Home-based food selling', 'Pagkain na luto sa bahay',
   'Prepared food, baked goods, or frozen items sold from home or online', 'I', 20),
  ('restaurant_cafe', 'Restaurant / Café', 'Restaurant / Kapehan',
   'A dining place with its own premises and seating', 'I', 30),
  ('catering', 'Catering', 'Catering',
   'Food prepared and served for events', 'I', 40),
  ('sari_sari_store', 'Sari-sari store', 'Sari-sari store',
   'A neighbourhood retail store selling everyday goods', 'G', 50),
  ('online_selling', 'Online selling', 'Online selling',
   'Goods sold through social media, marketplaces, or messaging apps', 'G', 60),
  ('retail_store', 'Retail store', 'Tindahan',
   'A store selling goods to consumers from fixed premises', 'G', 70),
  ('market_vendor', 'Market vendor', 'Tindero / Tindera sa palengke',
   'Goods sold from a public market stall or a mobile stand', 'G', 80),
  ('wholesale_trading', 'Wholesale / Trading', 'Wholesale / Trading',
   'Goods sold in bulk to other businesses or resellers', 'G', 90),
  ('agriculture_fishing', 'Farming / Fishing', 'Pagsasaka / Pangingisda',
   'Growing crops, fishing, or aquaculture', 'A', 100),
  ('livestock_poultry', 'Livestock / Poultry', 'Alagang hayop / Manukan',
   'Raising animals or poultry for sale', 'A', 110),
  ('food_processing', 'Food processing', 'Paggawa ng pagkain',
   'Making food products for sale to others, such as preserves or snacks', 'C', 120),
  ('handmade_crafts', 'Handmade goods / Crafts', 'Handmade / Craft',
   'Items made by hand for sale, such as bags, candles, or decor', 'C', 130),
  ('garments_sewing', 'Garments / Sewing', 'Damit / Pananahi',
   'Clothing made, altered, or repaired for customers', 'C', 140),
  ('construction_services', 'Construction / Repairs', 'Konstruksyon / Pagkukumpuni',
   'Building, renovation, or installation work', 'F', 150),
  ('vehicle_repair', 'Vehicle repair', 'Talyer / Vulcanizing',
   'Repair or maintenance of motor vehicles and motorcycles', 'G', 160),
  ('appliance_electronics_repair', 'Appliance / Electronics repair', 'Repair ng appliance / gadget',
   'Repair of household appliances, phones, or computers', 'S', 170),
  ('transport_delivery', 'Transport / Delivery', 'Transportasyon / Delivery',
   'Moving people or goods for a fee', 'H', 180),
  ('beauty_wellness', 'Beauty / Wellness', 'Parlor / Barbero / Spa',
   'Salon, barbershop, spa, or massage services', 'S', 190),
  ('laundry_services', 'Laundry', 'Labahan',
   'Washing, drying, or pressing clothes for customers', 'S', 200),
  ('rental_services', 'Rentals', 'Pagpaparenta',
   'Renting out equipment, vehicles, or event supplies', 'N', 210),
  ('property_rental', 'Property rental', 'Pagpaparenta ng ari-arian',
   'Renting out rooms, apartments, or commercial space', 'L', 220),
  ('professional_services', 'Professional services', 'Propesyonal na serbisyo',
   'Consulting, accounting, legal, design, or engineering work', 'M', 230),
  ('it_digital_services', 'IT / Digital services', 'IT / Digital na serbisyo',
   'Software, web, virtual assistance, or digital content work', 'J', 240),
  ('education_tutorial', 'Tutorial / Training', 'Tutorial / Pagsasanay',
   'Teaching, review classes, or skills training', 'P', 250),
  ('health_services', 'Health services', 'Serbisyong pangkalusugan',
   'Clinic, therapy, or caregiving services', 'Q', 260),
  ('events_entertainment', 'Events / Entertainment', 'Events / Entertainment',
   'Event hosting, performances, photography, or recreation', 'R', 270),
  ('printing_advertising', 'Printing / Advertising', 'Printing / Advertising',
   'Tarpaulins, signage, printing, or marketing services', 'M', 280),
  ('junkshop_recycling', 'Junk shop / Recycling', 'Junk shop / Recycling',
   'Buying, sorting, or reselling scrap and recyclable materials', 'E', 290),
  ('other', 'Something else', 'Iba pa',
   'A business that does not fit the other categories', null, 900);
