-- Every generalize step and mask type on fixed values; test_dbt.py checks them
-- against scrubpii.risk.generalize and scrubpii.recipe.mask_value.
select
  {{ scrubpii.generalize("'94110-1234'", 'zip3') }} as zip3,
  {{ scrubpii.generalize("'94110'", 'zip2') }} as zip2,
  {{ scrubpii.generalize("'1957-01-14'", 'year') }} as year,
  {{ scrubpii.generalize("'1957-01-14'", 'month') }} as month,
  {{ scrubpii.generalize("'1957-01-14'", 'decade') }} as decade,
  {{ scrubpii.generalize("'67'", 'band10') }} as band10,
  {{ scrubpii.generalize("'1,234'", 'band5') }} as band5,
  {{ scrubpii.generalize("'x'", 'drop') }} as dropped,
  {{ scrubpii.mask("'ann@example.com'", 'EMAIL') }} as m_email,
  {{ scrubpii.mask("'203.0.113.42'", 'IP_ADDRESS') }} as m_ip,
  {{ scrubpii.mask("'4111 1111 1111 1111'", 'CREDIT_CARD') }} as m_card,
  {{ scrubpii.mask("'Maria Lopez'", 'PERSON') }} as m_person,
  {{ scrubpii.mask("'AB-12'", none) }} as m_other,
  {{ scrubpii.scrub("'mail ann@example.com, SSN 123-45-6789, call (415) 555-0137'") }} as scrubbed
