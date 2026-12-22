const MAX_SVG_INPUT_CHARS = 100_000;
const MAX_SVG_ELEMENTS = 500;

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'mask',
  'pattern',
  'title',
  'desc',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'xmlns',
  'viewbox',
  'width',
  'height',
  'preserveaspectratio',
  'id',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'dx',
  'dy',
  'points',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-opacity',
  'opacity',
  'transform',
  'gradientunits',
  'gradienttransform',
  'spreadmethod',
  'offset',
  'stop-color',
  'stop-opacity',
  'clip-path',
  'clip-rule',
  'mask',
  'patternunits',
  'patterntransform',
  'font-family',
  'font-size',
  'font-weight',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
  'role',
  'aria-label',
  'aria-hidden',
]);

const UNSAFE_VALUE_PATTERN =
  /(javascript:|vbscript:|data:|https?:|\/\/|expression\s*\(|@import)/i;
const LOCAL_URL_REF_PATTERN = /^url\(\s*#[-a-zA-Z0-9_]+\s*\)$/;

export interface SanitizedSvgResult {
  ok: boolean;
  svg: string;
  dataUrl: string | null;
  removedCount: number;
  reason?: string;
}

function isSafeAttributeValue(attrName: string, rawVal: string): boolean {
  const val = rawVal.trim();
  if (!val) return true;

  if (UNSAFE_VALUE_PATTERN.test(val)) {
    return false;
  }

  // Only local fragment url(#id) references are allowed inside url(...)
  if (/url\s*\(/i.test(val) && !LOCAL_URL_REF_PATTERN.test(val)) {
    return false;
  }

  if (attrName === 'id') {
    return /^[-a-zA-Z0-9_]+$/.test(val);
  }

  if (attrName === 'xmlns') {
    return val === 'http://www.w3.org/2000/svg';
  }

  if (attrName === 'viewbox') {
    return /^-?\d+(\.\d+)?(\s+|,)-?\d+(\.\d+)?(\s+|,)\d+(\.\d+)?(\s+|,)\d+(\.\d+)?$/.test(
      val
    );
  }

  return true;
}

function sanitizeNodeTree(
  el: Element,
  counter: { elements: number; removed: number }
): Element | null {
  counter.elements += 1;
  if (counter.elements > MAX_SVG_ELEMENTS) {
    counter.removed += 1;
    return null;
  }

  const tagLower = el.tagName.toLowerCase();
  if (!ALLOWED_SVG_TAGS.has(tagLower)) {
    counter.removed += 1;
    return null;
  }

  // Strip unsafe attributes and event handlers
  const attrs = Array.from(el.attributes);
  for (const attr of attrs) {
    const nameLower = attr.name.toLowerCase();
    if (nameLower.startsWith('on') || nameLower === 'style') {
      el.removeAttribute(attr.name);
      counter.removed += 1;
      continue;
    }
    if (nameLower === 'href' || nameLower === 'xlink:href') {
      el.removeAttribute(attr.name);
      counter.removed += 1;
      continue;
    }
    if (!ALLOWED_SVG_ATTRS.has(nameLower)) {
      el.removeAttribute(attr.name);
      counter.removed += 1;
      continue;
    }
    if (!isSafeAttributeValue(nameLower, attr.value)) {
      el.removeAttribute(attr.name);
      counter.removed += 1;
    }
  }

  const children = Array.from(el.childNodes);
  for (const child of children) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const kept = sanitizeNodeTree(child as Element, counter);
      if (!kept) {
        el.removeChild(child);
      }
    } else if (child.nodeType === Node.COMMENT_NODE) {
      el.removeChild(child);
    } else if (child.nodeType === Node.TEXT_NODE) {
      // Only allow text inside <text>, <tspan>, <title>, <desc>
      if (
        tagLower !== 'text' &&
        tagLower !== 'tspan' &&
        tagLower !== 'title' &&
        tagLower !== 'desc'
      ) {
        if ((child.textContent || '').trim()) {
          child.textContent = '';
        }
      }
    } else {
      el.removeChild(child);
    }
  }

  return el;
}

export function sanitizeSvg(rawSvg: string): SanitizedSvgResult {
  if (typeof rawSvg !== 'string' || !rawSvg.trim()) {
    return { ok: false, svg: '', dataUrl: null, removedCount: 0, reason: 'Empty SVG input.' };
  }
  if (rawSvg.length > MAX_SVG_INPUT_CHARS) {
    return {
      ok: false,
      svg: '',
      dataUrl: null,
      removedCount: 0,
      reason: 'SVG exceeds maximum allowed size.',
    };
  }

  const trimmed = rawSvg.trim();
  const parser = new DOMParser();
  const doc = parser.parseFromString(trimmed, 'image/svg+xml');
  const parserError = doc.querySelector('parsererror');
  const root = doc.documentElement;

  if (parserError || !root || root.tagName.toLowerCase() !== 'svg') {
    return {
      ok: false,
      svg: '',
      dataUrl: null,
      removedCount: 0,
      reason: 'Invalid SVG document structure.',
    };
  }

  const counter = { elements: 0, removed: 0 };
  const cleaned = sanitizeNodeTree(root, counter);
  if (!cleaned) {
    return {
      ok: false,
      svg: '',
      dataUrl: null,
      removedCount: counter.removed,
      reason: 'SVG blocked by security allowlist.',
    };
  }

  cleaned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  if (!cleaned.getAttribute('viewBox')) {
    cleaned.setAttribute('viewBox', '0 0 400 300');
  }

  const serializer = new XMLSerializer();
  const safeSvg = serializer.serializeToString(cleaned);
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`;

  return {
    ok: true,
    svg: safeSvg,
    dataUrl,
    removedCount: counter.removed,
  };
}
