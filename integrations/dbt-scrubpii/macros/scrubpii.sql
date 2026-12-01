{#-
  scrubpii for dbt: build a safe SELECT from the column metadata the privacy-tools
  Data Map writes into schema.yml (meta.scrubpii.action, .step, .type).

    -- models/customers_safe.sql
    {{ scrubpii.safe_select(ref('customers')) }}

  The salt comes from var('scrubpii_salt'), so keep it out of the project:
    dbt build --vars '{scrubpii_salt: "..."}'   (or env_var in dbt_project.yml)

  Actions: keep, drop, hash (sha256 of salt || trim(value), hex, or of lower(trim(value)) with
  normalize: lower, the same as
  the Data Map's DuckDB SQL and `scrubpii recipe run`), mask, generalize (zip3, zip2,
  month, year, decade, bandN) and scrub (emails, SSNs, card and phone numbers inside
  text; names in text need the Python package). A column with no meta.scrubpii is
  an error, so a new column can't slip through unclassified: pass
  unlisted='keep' to allow it.
-#}

{% macro safe_select(relation, unlisted='error') -%}
  {%- set name = relation.identifier if relation.identifier is defined else relation -%}
  {%- set meta_cols = scrubpii.columns_meta(name) -%}
  {%- set cols = adapter.get_columns_in_relation(relation) -%}
  {%- set out = [] -%}
  {%- for c in cols -%}
    {%- set m = meta_cols.get(c.name | lower) -%}
    {%- if m is none -%}
      {%- if unlisted == 'error' and execute -%}
        {{ exceptions.raise_compiler_error("scrubpii: column " ~ name ~ "." ~ c.name ~ " has no meta.scrubpii in schema.yml. Classify it (the Data Map writes this) or pass unlisted='keep'.") }}
      {%- endif -%}
      {%- set m = {'action': unlisted if unlisted != 'error' else 'keep'} -%}
    {%- endif -%}
    {%- set expr = scrubpii.column_sql(adapter.quote(c.name), m) -%}
    {%- if expr is not none -%}{%- do out.append(expr ~ ' as ' ~ adapter.quote(c.name)) -%}{%- endif -%}
  {%- endfor -%}
select
  {{ out | join(',\n  ') if out else 'null as no_columns_kept' }}
from {{ relation }}
{%- endmacro %}

{# meta.scrubpii by lower-cased column name, for the model, seed or source called `name`. #}
{% macro columns_meta(name) -%}
  {%- set found = {} -%}
  {%- if execute -%}
    {%- for node in graph.nodes.values() | list + graph.sources.values() | list -%}
      {%- if node.name == name or node.identifier == name -%}
        {%- for cname, col in node.columns.items() -%}
          {%- set m = (col.meta or {}).get('scrubpii') or (col.config.meta if col.config is defined and col.config.meta is defined else {}).get('scrubpii') -%}
          {%- if m -%}{%- do found.update({cname | lower: m}) -%}{%- endif -%}
        {%- endfor -%}
      {%- endif -%}
    {%- endfor -%}
  {%- endif -%}
  {{ return(found) }}
{%- endmacro %}

{% macro column_sql(col, m) -%}
  {%- set action = m.get('action', 'keep') -%}
  {%- set v = 'cast(' ~ col ~ ' as ' ~ dbt.type_string() ~ ')' -%}
  {%- if action == 'drop' -%}{{ return(none) }}
  {%- elif action == 'hash' -%}{{ return(scrubpii.hash(v, m.get('normalize'))) }}
  {%- elif action == 'mask' -%}{{ return(scrubpii.mask(v, m.get('type'))) }}
  {%- elif action == 'generalize' -%}{{ return(scrubpii.generalize(v, m.get('step', 'drop'))) }}
  {%- elif action == 'scrub' -%}{{ return(scrubpii.scrub(v)) }}
  {%- else -%}{{ return(col) }}
  {%- endif -%}
{%- endmacro %}

{% macro salt() -%}{{ return("'" ~ (var('scrubpii_salt', '') | replace("'", "''")) ~ "'") }}{%- endmacro %}

{# ---------- hash: salted SHA-256, hex; empty stays empty ---------- #}
{# Exact by default ("AbC123" and "abc123" stay two IDs); normalize: lower for emails. #}
{% macro hash(v, normalize=none) -%}{{ return(adapter.dispatch('hash', 'scrubpii')(v, normalize)) }}{%- endmacro %}
{% macro hash_input(v, normalize) -%}{{ return(("lower(trim(" ~ v ~ "))") if normalize == 'lower' else ("trim(" ~ v ~ ")")) }}{%- endmacro %}
{% macro default__hash(v, normalize=none) -%}
  {{ return("case when trim(coalesce(" ~ v ~ ", '')) = '' then null else sha256(" ~ scrubpii.salt() ~ " || " ~ scrubpii.hash_input(v, normalize) ~ ") end") }}
{%- endmacro %}
{% macro snowflake__hash(v, normalize=none) -%}
  {{ return("case when trim(coalesce(" ~ v ~ ", '')) = '' then null else sha2(" ~ scrubpii.salt() ~ " || " ~ scrubpii.hash_input(v, normalize) ~ ", 256) end") }}
{%- endmacro %}
{% macro bigquery__hash(v, normalize=none) -%}
  {{ return("case when trim(coalesce(" ~ v ~ ", '')) = '' then null else to_hex(sha256(" ~ scrubpii.salt() ~ " || " ~ scrubpii.hash_input(v, normalize) ~ ")) end") }}
{%- endmacro %}
{% macro postgres__hash(v, normalize=none) -%}
  {{ return("case when trim(coalesce(" ~ v ~ ", '')) = '' then null else encode(sha256(convert_to(" ~ scrubpii.salt() ~ " || " ~ scrubpii.hash_input(v, normalize) ~ ", 'UTF8')), 'hex') end") }}
{%- endmacro %}

{# ---------- mask ---------- #}
{% macro mask(v, type) -%}
  {%- set t = (type or '') | upper -%}
  {%- set digits = "regexp_replace(" ~ v ~ ", '[^0-9]', '', 'g')" -%}
  {%- if t == 'EMAIL' -%}{{ return("'***@' || split_part(" ~ v ~ ", '@', 2)") }}
  {%- elif t == 'IP_ADDRESS' -%}{{ return("regexp_replace(" ~ v ~ ", '[.:][0-9a-fA-F]+$', '.0')") }}
  {%- elif t in ['PHONE', 'CREDIT_CARD', 'SSN', 'IBAN', 'ID_NUMBER', 'ACCOUNT_NUMBER'] -%}{{ return("case when " ~ v ~ " is null then null else '****' || right(" ~ digits ~ ", 4) end") }}
  {%- elif 'PERSON' in t -%}{{ return("left(" ~ v ~ ", 1) || '***'") }}
  {%- else -%}{{ return("regexp_replace(" ~ v ~ ", '[A-Za-z0-9]', '*', 'g')") }}
  {%- endif -%}
{%- endmacro %}

{# ---------- generalize (the same steps as scrubpii.risk) ---------- #}
{% macro generalize(v, step) -%}
  {%- set digits = "regexp_replace(" ~ v ~ ", '[^0-9]', '', 'g')" -%}
  {%- if step == 'drop' -%}{{ return("'*'") }}
  {%- elif step in ['zip3', 'zip2'] -%}
    {%- set n = 3 if step == 'zip3' else 2 -%}
    {{ return("case when length(" ~ digits ~ ") >= " ~ n ~ " then left(" ~ digits ~ ", " ~ n ~ ") || '" ~ ('**' if n == 3 else '***') ~ "' else " ~ v ~ " end") }}
  {%- elif step in ['year', 'month', 'decade'] -%}
    {%- set d = "try_cast(" ~ v ~ " as date)" -%}
    {%- if step == 'year' -%}{{ return("cast(extract(year from " ~ d ~ ") as " ~ dbt.type_string() ~ ")") }}
    {%- elif step == 'month' -%}{{ return("strftime(" ~ d ~ ", '%Y-%m')") }}
    {%- else -%}{{ return("cast(cast(floor(extract(year from " ~ d ~ ") / 10) * 10 as integer) as " ~ dbt.type_string() ~ ") || 's'") }}
    {%- endif -%}
  {%- elif step.startswith('band') -%}
    {%- set w = step[4:] | int -%}
    {%- set lo = "cast(floor(try_cast(replace(" ~ v ~ ", ',', '') as double) / " ~ w ~ ") * " ~ w ~ " as bigint)" -%}
    {{ return("cast(" ~ lo ~ " as " ~ dbt.type_string() ~ ") || '-' || cast(" ~ lo ~ " + " ~ (w - 1) ~ " as " ~ dbt.type_string() ~ ")") }}
  {%- else -%}{{ return(v) }}
  {%- endif -%}
{%- endmacro %}

{# ---------- scrub: formats inside text ---------- #}
{% macro scrub(v) -%}
  {%- set e = "regexp_replace(" ~ v ~ ", '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}', '[EMAIL]', 'g')" -%}
  {%- set e = "regexp_replace(" ~ e ~ ", '\\b[0-9]{3}-[0-9]{2}-[0-9]{4}\\b', '[SSN]', 'g')" -%}
  {%- set e = "regexp_replace(" ~ e ~ ", '\\b(?:[0-9][ -]?){13,19}\\b', '[CREDIT_CARD]', 'g')" -%}
  {%- set e = "regexp_replace(" ~ e ~ ", '(?:\\+?1[ .-]?)?\\(?[0-9]{3}\\)?[ .-]?[0-9]{3}[ .-][0-9]{4}', '[PHONE]', 'g')" -%}
  {{ return(e) }}
{%- endmacro %}
