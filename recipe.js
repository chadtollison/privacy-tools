// Recipes: a JSON file that says what to do with each column of a table, so the
// same protection runs in the browser (here), in Python (`scrubpii recipe run`,
// python/src/scrubpii/recipe.py) and in SQL (the Data Map's safe views). The
// Data Map writes one from its map; tests/fixtures/recipe.json holds cases both
// runtimes must agree on.
//
// {
//   "scrubpii_recipe": 1,
//   "salt_env": "SCRUBPII_SALT",      where the Python runner reads the salt from
//   "unlisted": "error",              a column the recipe doesn't name: error | keep | drop | scrub
//   "tables": { "customers": { "columns": { "email": { "action": "hash" }, "zip": { "action": "generalize", "step": "zip3" } } } }
// }
//
// Actions: keep, drop, hash (salted SHA-256 of the trimmed, lower-cased value, hex;
// the same as the safe-view SQL), mask (by "type"), generalize (a risk.js step),
// scrub (personal data inside text becomes [TYPE]).
import { generalize } from './risk.js?v=pt4';
import { detectRules } from './engine.js?v=pt4';

export const RECIPE_VERSION = 1;
export const RECIPE_ACTIONS = ['keep', 'drop', 'hash', 'mask', 'generalize', 'scrub'];
export const UNLISTED = ['error', 'keep', 'drop', 'scrub'];

// Problems with a recipe, as sentences. Empty when it's fine.
export function checkRecipe(r) {
  const out = [];
  if (!r || typeof r !== 'object' || Array.isArray(r)) return ['a recipe is a JSON object'];
  if (r.scrubpii_recipe !== RECIPE_VERSION) out.push(`"scrubpii_recipe" must be ${RECIPE_VERSION}`);
  if (r.unlisted != null && !UNLISTED.includes(r.unlisted)) out.push(`"unlisted" must be one of ${UNLISTED.join(', ')}`);
  if (!r.tables || typeof r.tables !== 'object' || !Object.keys(r.tables).length) out.push('"tables" must name at least one table');
  for (const [t, spec] of Object.entries(r.tables || {})) {
    for (const [c, a] of Object.entries(spec?.columns || {})) {
      if (!RECIPE_ACTIONS.includes(a?.action)) out.push(`${t}.${c}: unknown action "${a?.action}"`);
      if (a?.normalize != null && (a.action !== 'hash' || !HASH_NORMALIZE.includes(a.normalize))) out.push(`${t}.${c}: normalize is only for hash, and the only value is "lower"`);
      if (a?.action === 'generalize' && !/^(zip3|zip2|month|year|decade|band\d+|drop)$/.test(a.step || '')) out.push(`${t}.${c}: generalize needs a step (zip3, zip2, month, year, decade, bandN)`);
    }
  }
  return out;
}

// Which recipe table fits a table name: the same name, else the only table.
export function pickTable(recipe, name) {
  const names = Object.keys(recipe.tables || {});
  if (names.includes(name)) return name;
  return names.length === 1 ? names[0] : null;
}

// Columns a recipe table doesn't cover, and columns it names that aren't there.
export function coverage(recipe, tableName, cols) {
  const spec = recipe.tables?.[tableName]?.columns || {};
  return { unlisted: cols.filter((c) => !(c in spec)), missing: Object.keys(spec).filter((c) => !cols.includes(c)) };
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
// Exact by default: "AbC123" and "abc123" are two IDs and get two hashes. normalize
// 'lower' is an explicit column policy for values whose case means nothing (emails).
export const HASH_NORMALIZE = ['lower'];
export async function hashValue(v, salt, normalize = null) {
  let s = String(v ?? '').trim();
  if (!s) return '';
  if (normalize === 'lower') s = s.toLowerCase();
  return hex(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + s)));
}

export function maskValue(v, type) {
  const s = String(v ?? '');
  if (!s.trim()) return '';
  if (type === 'EMAIL') return `***@${s.split('@')[1] ?? ''}`;
  if (type === 'IP_ADDRESS') return s.replace(/[.:][0-9a-fA-F]+$/, '.0');
  if (/PHONE|CREDIT_CARD|SSN|IBAN|ID_NUMBER|ACCOUNT/.test(type || '')) return `****${s.replace(/[^0-9]/g, '').slice(-4)}`;
  if (/PERSON/.test(type || '')) return `${[...s][0]}***`;
  return s.replace(/[A-Za-z0-9]/g, '*');
}

// Personal data inside text -> [TYPE]. spans: [{ start, end, type }], sorted.
export function scrubWith(text, spans) {
  let out = '', pos = 0;
  for (const s of spans) { if (s.start < pos) continue; out += text.slice(pos, s.start) + `[${s.type}]`; pos = s.end; }
  return out + text.slice(pos);
}

// Run a recipe over { name, cols, rows }. Returns { cols, rows, unlisted }.
// salt: the hashing secret. find(text) -> spans (default: the rules only; pass the
// engine's detect for the AI model too). Throws when unlisted is "error" and a column
// isn't in the recipe.
export async function applyRecipe(recipe, table, { salt = '', find = async (t) => detectRules(t), tableName } = {}) {
  const problems = checkRecipe(recipe);
  if (problems.length) throw new Error(`bad recipe: ${problems.join('; ')}`);
  const name = pickTable(recipe, tableName ?? table.name);
  if (!name) throw new Error(`the recipe has no table called "${tableName ?? table.name}" (it has ${Object.keys(recipe.tables).join(', ')})`);
  const spec = recipe.tables[name].columns || {};
  const policy = recipe.unlisted || 'error';
  const { unlisted } = coverage(recipe, name, table.cols);
  if (unlisted.length && policy === 'error') throw new Error(`columns not in the recipe: ${unlisted.join(', ')}. Add them, or set "unlisted" to keep, drop or scrub.`);
  const plan = table.cols.map((c, j) => ({ c, j, a: spec[c] || { action: policy } })).filter((p) => p.a.action !== 'drop');
  const rows = [];
  for (const r of table.rows) {
    const out = [];
    for (const { j, a } of plan) {
      const v = r[j] == null ? '' : String(r[j]);
      switch (a.action) {
        case 'hash': out.push(await hashValue(v, salt, a.normalize)); break;
        case 'mask': out.push(maskValue(v, a.type)); break;
        case 'generalize': out.push(generalize(v, a.step)); break;
        case 'scrub': out.push(v.trim() ? scrubWith(v, await find(v)) : v); break;
        default: out.push(v);
      }
    }
    rows.push(out);
  }
  return { cols: plan.map((p) => p.c), rows, unlisted };
}
