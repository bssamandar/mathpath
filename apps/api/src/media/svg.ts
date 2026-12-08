/**
 * SVG sanitizing. An uploaded SVG is never trusted: it is read with a strict
 * tokenizer, rebuilt from an allowlist of drawing elements and attributes, and
 * only the rebuilt text is stored. Anything that can run code, load another
 * file or change the page is dropped (and reported), and a file that is not
 * well-formed XML is refused.
 */

const ELEMENTS = new Set([
  'svg',
  'g',
  'defs',
  'title',
  'desc',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'marker',
  'symbol',
  'use',
]);
/** Canonical spelling of the elements whose name is not all lowercase. */
const CASE: Record<string, string> = {
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  clippath: 'clipPath',
};
const TEXT_PARENTS = new Set(['text', 'tspan', 'title', 'desc']);

const ATTRIBUTES = new Set(
  (
    'id class x y x1 x2 y1 y2 cx cy r rx ry fx fy width height d points transform viewBox ' +
    'preserveAspectRatio fill fill-opacity fill-rule stroke stroke-width stroke-linecap ' +
    'stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity stroke-miterlimit ' +
    'opacity offset stop-color stop-opacity gradientUnits gradientTransform text-anchor ' +
    'font-size font-family font-weight font-style dx dy dominant-baseline clip-path clip-rule ' +
    'clipPathUnits marker-start marker-mid marker-end markerWidth markerHeight markerUnits refX refY ' +
    'orient role aria-label aria-hidden aria-labelledby version xml:lang lang href xlink:href'
  )
    .split(' ')
    .map((a) => a.toLowerCase()),
);
const CASED = new Map(
  (
    'viewBox preserveAspectRatio gradientUnits gradientTransform clipPathUnits markerWidth ' +
    'markerHeight markerUnits refX refY'
  )
    .split(' ')
    .map((a) => [a.toLowerCase(), a]),
);

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const MAX_ELEMENTS = 5000;
const MAX_DEPTH = 24;

export type SvgResult =
  | { ok: true; svg: string; removed: string[] }
  | { ok: false; reason: string };

const NAMED = new Set(['amp', 'lt', 'gt', 'quot', 'apos']);
/** Text and values may only use the five predefined entities. */
function entitiesOk(s: string): boolean {
  return [...s.matchAll(/&([^;\s]*);?/g)].every((m) => NAMED.has(m[1]!) && m[0].endsWith(';'));
}
const escapeText = (s: string) => s.replace(/&(?!(?:amp|lt|gt|quot|apos);)/g, '&amp;');
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, '&quot;').replace(/</g, '&lt;');

function valueOk(name: string, value: string): boolean {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) return false;
  if (!entitiesOk(value)) return false;
  const v = value.trim().toLowerCase();
  if (/javascript:|vbscript:|data:|expression\(|@import|<|\\/.test(v)) return false;
  if (name === 'href' || name === 'xlink:href') return /^#[A-Za-z_][\w.:-]*$/.test(value.trim());
  // url(...) may only point inside the file
  for (const m of v.matchAll(/url\(\s*([^)]*)\)/g)) {
    if (!/^['"]?#[a-z_][\w.:-]*['"]?$/.test(m[1]!.trim())) return false;
  }
  return true;
}

interface Tag {
  closing: boolean;
  selfClosing: boolean;
  name: string;
  attrs: [string, string][];
}

const TAG =
  /^<(\/?)([A-Za-z][\w:.-]*)((?:\s+[^\s=>/"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>/;
const ATTR = /([^\s=>/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g;

function readTag(source: string): Tag | null {
  const m = TAG.exec(source);
  if (!m) return null;
  const attrs: [string, string][] = [];
  for (const a of m[3]!.matchAll(ATTR)) attrs.push([a[1]!, a[2] ?? a[3] ?? '']);
  return { closing: m[1] === '/', selfClosing: m[4] === '/', name: m[2]!, attrs };
}

/** Rebuilds an SVG from the allowlist, or says why it cannot. */
export function sanitizeSvg(input: Buffer, maxBytes = 5 * 1024 * 1024): SvgResult {
  if (input.length > maxBytes) return { ok: false, reason: 'SVG is too large' };
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(input);
  } catch {
    return { ok: false, reason: 'SVG is not valid UTF-8' };
  }
  text = text.replace(/^\uFEFF/, '');
  // The XML declaration is the only processing instruction allowed.
  text = text.replace(/^\s*<\?xml[^>]*\?>/, '');
  if (/<!DOCTYPE|<!ENTITY|<!\[CDATA\[|<\?/i.test(text))
    return {
      ok: false,
      reason: 'SVG with a DOCTYPE, entities, CDATA or processing instructions is not allowed',
    };

  const removed: string[] = [];
  const out: string[] = [];
  const stack: { name: string; keep: boolean }[] = [];
  let skipDepth = 0;
  let elements = 0;
  let sawRoot = false;
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '<') {
      const end = text.indexOf('<', i);
      const chunk = text.slice(i, end === -1 ? text.length : end);
      i = end === -1 ? text.length : end;
      if (skipDepth > 0) continue;
      const parent = stack[stack.length - 1];
      if (chunk.trim() === '') {
        if (parent && TEXT_PARENTS.has(parent.name)) out.push(chunk);
        continue;
      }
      if (!parent || !TEXT_PARENTS.has(parent.name)) {
        removed.push('text outside text elements');
        continue;
      }
      if (!entitiesOk(chunk)) return { ok: false, reason: 'SVG text uses an unknown entity' };
      out.push(escapeText(chunk));
      continue;
    }
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      if (end === -1) return { ok: false, reason: 'SVG has an unterminated comment' };
      i = end + 3;
      continue;
    }
    const end = text.indexOf('>', i);
    if (end === -1) return { ok: false, reason: 'SVG is not well-formed' };
    const tag = readTag(text.slice(i, end + 1));
    if (!tag) return { ok: false, reason: 'SVG is not well-formed' };
    i = end + 1;
    const lower = tag.name.toLowerCase();
    if (tag.closing) {
      const top = stack.pop();
      if (!top || top.name !== lower) return { ok: false, reason: 'SVG tags do not match' };
      if (skipDepth > 0) skipDepth -= 1;
      else if (top.keep) out.push(`</${CASE[lower] ?? lower}>`);
      continue;
    }
    elements += 1;
    if (elements > MAX_ELEMENTS) return { ok: false, reason: 'SVG has too many elements' };
    if (stack.length >= MAX_DEPTH) return { ok: false, reason: 'SVG is nested too deeply' };
    if (!sawRoot) {
      if (lower !== 'svg') return { ok: false, reason: 'not an SVG file' };
      sawRoot = true;
    }
    const keep = skipDepth === 0 && ELEMENTS.has(lower);
    if (!tag.selfClosing) stack.push({ name: lower, keep });
    if (skipDepth > 0) {
      if (!tag.selfClosing) skipDepth += 1;
      continue;
    }
    if (!keep) {
      removed.push(`<${tag.name}>`);
      if (!tag.selfClosing) skipDepth = 1;
      continue;
    }
    const kept: string[] = [];
    const seen = new Set<string>();
    for (const [rawName, value] of tag.attrs) {
      const name = rawName.toLowerCase();
      if (seen.has(name)) return { ok: false, reason: 'SVG repeats an attribute' };
      seen.add(name);
      if (name === 'xmlns') {
        if (value !== SVG_NS) return { ok: false, reason: 'unexpected SVG namespace' };
        continue; // added once on the root
      }
      if (name === 'xmlns:xlink') {
        if (value !== XLINK_NS) return { ok: false, reason: 'unexpected xlink namespace' };
        continue;
      }
      if (
        name.startsWith('on') ||
        !ATTRIBUTES.has(name) ||
        ((name === 'href' || name === 'xlink:href') && lower !== 'use')
      ) {
        removed.push(`${tag.name}@${rawName}`);
        continue;
      }
      if (!valueOk(name, value)) {
        removed.push(`${tag.name}@${rawName}`);
        continue;
      }
      kept.push(`${CASED.get(name) ?? name}="${escapeAttr(value)}"`);
    }
    if (lower === 'svg' && stack.length <= 1) {
      kept.unshift(`xmlns="${SVG_NS}"`);
      if (kept.some((a) => a.startsWith('xlink:href')))
        kept.splice(1, 0, `xmlns:xlink="${XLINK_NS}"`);
    }
    const name = CASE[lower] ?? lower;
    out.push(`<${name}${kept.length ? ' ' + kept.join(' ') : ''}${tag.selfClosing ? '/' : ''}>`);
  }
  if (!sawRoot) return { ok: false, reason: 'not an SVG file' };
  if (stack.length > 0) return { ok: false, reason: 'SVG has unclosed tags' };
  return { ok: true, svg: out.join(''), removed };
}
