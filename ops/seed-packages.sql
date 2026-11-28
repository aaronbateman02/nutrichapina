-- Staging-only demo catalog for the M4 customer journey (fictional prices).
-- NEVER apply to production. Real packages are created by the owner via the
-- future admin editor; these rows exist so enrollment can be walked end to end.
-- Prices mirror the owner-approved homepage rates (2026-11-26).
DO $$
DECLARE
  p28 UUID; pInit UUID; pCont UUID; pComp UUID;
BEGIN
  INSERT INTO service_packages DEFAULT VALUES RETURNING id INTO p28;
  INSERT INTO service_packages DEFAULT VALUES RETURNING id INTO pInit;
  INSERT INTO service_packages DEFAULT VALUES RETURNING id INTO pCont;
  INSERT INTO service_packages DEFAULT VALUES RETURNING id INTO pComp;
  INSERT INTO package_versions(package_id,locale_data,product_type,duration_days,credit_grant,price_minor,currency,sale_status) VALUES
    (p28,  '{"en":{"name":"28-Day Menu","description":"A flexible 28-day menu to follow on your own."},"es":{"name":"Menú de 28 días","description":"Un menú flexible de 28 días a tu ritmo."}}',
     'one_time',28,0,1900,'USD','published'),
    (pInit,'{"en":{"name":"Initial Support","description":"One consultation plus the 28-day menu."},"es":{"name":"Apoyo inicial","description":"Una consulta más el menú de 28 días."}}',
     'recurring',30,1,3900,'USD','published'),
    (pCont,'{"en":{"name":"Continuous Support","description":"Three months, a consultation each month."},"es":{"name":"Apoyo continuo","description":"Tres meses, una consulta al mes."}}',
     'one_time',90,3,10900,'USD','published'),
    (pComp,'{"en":{"name":"Comprehensive","description":"Six months of guided support, your schedule."},"es":{"name":"Acompañamiento integral","description":"Seis meses de acompañamiento, a tu ritmo."}}',
     'one_time',180,6,19900,'USD','published');
END $$;
SELECT id, price_minor, sale_status FROM package_versions WHERE sale_status='published';
