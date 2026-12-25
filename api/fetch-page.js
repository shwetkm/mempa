const MAX_BYTES = 5_500_000;
const BLOCK_MATH_START = '@@MEMPA_MATH_BLOCK_START@@';
const BLOCK_MATH_END = '@@MEMPA_MATH_BLOCK_END@@';

const CHART_HINT_PATTERN =
  /\b(chart|graph|diagram|figure|fig\.?\s*\d|plot|infographic|benchmark|architecture|flowchart|heatmap|distribution|scatter|histogram|timeline|comparison|table|datawrapper|flourish|tableau|ourworldindata|ltx_figure|ltx_graphics)\b/i;
const CHART_EMBED_HOSTS =
  /(datawrapper\.dwcdn\.net|flo\.uri\.sh|ourworldindata\.org|public\.tableau\.com|infogram\.com|plotly\.com|chart-studio\.plotly\.com|observablehq\.com|highcharts\.com)/i;
const IGNORED_IMAGE_PATTERN =
  /(favicon|avatar|gravatar|emoji|pixel|spacer|tracking|beacon|1x1|blank\.gif|sprite|icon-\d+|share-button|social-icon|arxiv-logo)/i;

function isBlockedHost(hostname) {
  const host = hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\.|^10\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&rsquo;|&lsquo;/gi, '’')
    .replace(/&rdquo;|&ldquo;/gi, '”')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanHtmlText(html) {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' '));
}

function readAttr(attrs, name) {
  const pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = String(attrs || '').match(pattern);
  const val = match?.[1] ?? match?.[2] ?? match?.[3];
  return val ? decodeHtmlEntities(val) : undefined;
}

function numericAttr(attrs, name) {
  const raw = readAttr(attrs, name);
  if (!raw) return undefined;
  const val = Number.parseFloat(raw);
  return Number.isFinite(val) ? val : undefined;
}

function resolveUrl(raw, baseUrl) {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('javascript:')) return undefined;
  if (trimmed.startsWith('data:image/')) return trimmed;
  try {
    return new URL(trimmed, baseUrl).toString();
  } catch {
    return undefined;
  }
}

function normalizeReaderImageUrl(url) {
  if (!url) return url;
  if (url.includes('/cdn-cgi/image/') && url.includes('format=auto')) {
    return url.replace(/format=auto/g, 'format=jpeg');
  }
  return url;
}

function isIgnoredImageUrl(url) {
  if (!url || url.startsWith('data:image/gif')) return true;
  return IGNORED_IMAGE_PATTERN.test(url);
}

function clampAspectRatio(ratio) {
  return Math.min(2.6, Math.max(0.55, Number(ratio.toFixed(3))));
}

function parseStyleAspectRatio(style) {
  if (!style) return undefined;
  const m = /aspect-ratio\s*:\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/i.exec(style);
  if (!m) return undefined;
  const w = Number(m[1]);
  const h = Number(m[2]);
  return w > 0 && h > 0 ? clampAspectRatio(w / h) : undefined;
}

/**
 * Safely parses srcset even when CDN URLs contain embedded commas
 * (e.g., Substack `substackcdn.com/image/fetch/w_1272,c_limit,f_webp/... 1272w, https://...`).
 */
function parseBestSrcsetUrl(srcset) {
  if (!srcset) return undefined;
  // Split only at commas that precede a new URL candidate
  const entries = srcset.trim().split(/,\s+(?=(?:https?:\/\/|\/\/|\/|data:))/i);
  let bestUrl;
  let bestScore = -1;
  for (const part of entries) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const spaceIdx = trimmed.lastIndexOf(' ');
    let url = trimmed;
    let descriptor = '';
    if (spaceIdx > 0) {
      const maybeDesc = trimmed.slice(spaceIdx + 1).trim();
      if (/^\d+(?:\.\d+)?[wx]$/i.test(maybeDesc)) {
        url = trimmed.slice(0, spaceIdx).trim();
        descriptor = maybeDesc;
      }
    }
    if (!url || url.startsWith('data:image/gif')) continue;
    const score = descriptor.endsWith('w')
      ? Number.parseFloat(descriptor)
      : descriptor.endsWith('x')
        ? Number.parseFloat(descriptor) * 600
        : 500;
    if (Number.isFinite(score) && score >= bestScore) {
      bestScore = score;
      bestUrl = url;
    }
  }
  return bestUrl;
}

function extractSubstackDataAttrsSrc(attrs) {
  const raw = readAttr(attrs, 'data-attrs');
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    return parsed?.src || parsed?.srcNoWatermark || undefined;
  } catch {
    return undefined;
  }
}

function pickBestImageUrl(attrs, figureInner = '') {
  // 1. Substack data-attrs original high-res S3/CDN image
  const substackSrc = extractSubstackDataAttrsSrc(attrs);
  if (substackSrc && /^https?:\/\//i.test(substackSrc)) return substackSrc;

  // 2. Substack <a class="image-link" href="https://substackcdn.com/...">
  if (figureInner) {
    const linkMatch = figureInner.match(/<a\b[^>]*class=["'][^"']*image-link[^"']*["'][^>]*href=["']([^"']+)["']/i)
      || figureInner.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*image-link[^"']*["']/i);
    if (linkMatch?.[1] && /\.(?:png|jpe?g|webp|gif)|substackcdn\.com\/image/i.test(linkMatch[1])) {
      return decodeHtmlEntities(linkMatch[1]);
    }
    // Check <picture><source srcset="...">
    const sourceMatch = figureInner.match(/<source\b[^>]*srcset=["']([^"']+)["']/i);
    if (sourceMatch?.[1]) {
      const bestSource = parseBestSrcsetUrl(decodeHtmlEntities(sourceMatch[1]));
      if (bestSource) return bestSource;
    }
  }

  // 3. Standard lazy/high-res attributes
  const srcset = readAttr(attrs, 'data-srcset') ?? readAttr(attrs, 'srcset');
  if (srcset) {
    const best = parseBestSrcsetUrl(srcset);
    if (best) return best;
  }
  const candidates = [
    readAttr(attrs, 'data-original'),
    readAttr(attrs, 'data-lazy-src'),
    readAttr(attrs, 'data-actualsrc'),
    readAttr(attrs, 'data-src'),
    readAttr(attrs, 'src'),
  ];
  return candidates.find((c) => Boolean(c && !c.trim().startsWith('data:image/gif')));
}

function canonicalImageKey(url) {
  if (!url) return '';
  // Normalize Substack CDN variants of the same underlying media URL so heroImage + figure don't falsely dedupe or duplicate
  const m = url.match(/substack-post-media\.s3\.amazonaws\.com(?:%2F|\/)public(?:%2F|\/)images(?:%2F|\/)([^?&#"']+)/i);
  if (m?.[1]) return decodeURIComponent(m[1]).toLowerCase();
  return url.split('?')[0].toLowerCase();
}

function preprocessMathHtml(html) {
  let out = html;
  const wrapBlock = (tex) => `\n<p>${BLOCK_MATH_START}${tex.replace(/</g, '&lt;').replace(/>/g, '&gt;')}${BLOCK_MATH_END}</p>\n`;

  // MathJax <script type="math/tex">
  out = out.replace(
    /<script\b([^>]*)type\s*=\s*["']math\/tex([^"']*)["'][^>]*>([\s\S]*?)<\/script>/gi,
    (_m, _attrs, subtype, body) => {
      const latex = decodeHtmlEntities(body).trim();
      if (!latex) return ' ';
      return /mode\s*=\s*display/i.test(subtype) ? wrapBlock(latex) : ` \\(${latex}\\) `;
    },
  );

  // KaTeX display blocks
  out = out.replace(
    /<(?:span|div)\b[^>]*class\s*=\s*["'][^"']*katex-display[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div)>/gi,
    (full, inner) => {
      const ann = inner.match(/<annotation\b[^>]*encoding\s*=\s*["']application\/x-tex["'][^>]*>([\s\S]*?)<\/annotation>/i)?.[1];
      if (!ann) return full;
      return wrapBlock(decodeHtmlEntities(ann).trim());
    },
  );

  // MathML <math>
  out = out.replace(/<math\b([^>]*)>([\s\S]*?)<\/math>/gi, (_full, attrs, inner) => {
    const ann = inner.match(/<annotation\b[^>]*encoding\s*=\s*["']application\/x-tex["'][^>]*>([\s\S]*?)<\/annotation>/i)?.[1];
    const alt = readAttr(attrs, 'alttext');
    const latex = decodeHtmlEntities(ann || alt || '').trim();
    if (!latex) {
      const stripped = cleanHtmlText(inner.replace(/<annotation\b[\s\S]*?<\/annotation>/gi, ' '));
      return stripped ? ` ${stripped} ` : ' ';
    }
    return /display\s*=\s*["']block["']/i.test(attrs) ? wrapBlock(latex) : ` \\(${latex}\\) `;
  });

  return out;
}

function buildImageBlock(attrs, baseUrl, caption, parentClass, seenKeys, index, figureInner = '') {
  const width = numericAttr(attrs, 'width');
  const height = numericAttr(attrs, 'height');
  if ((width !== undefined && width > 0 && width < 72) || (height !== undefined && height > 0 && height < 56)) {
    return null;
  }

  const rawUrl = pickBestImageUrl(attrs, figureInner);
  const resolved = resolveUrl(rawUrl, baseUrl);
  const imageUrl = resolved ? normalizeReaderImageUrl(resolved) : undefined;
  if (!imageUrl || isIgnoredImageUrl(imageUrl)) return null;

  const key = canonicalImageKey(imageUrl);
  if (seenKeys.has(key)) return null;
  seenKeys.add(key);

  const alt = readAttr(attrs, 'alt') || '';
  const titleAttr = readAttr(attrs, 'title') || '';
  const classAttr = `${parentClass} ${readAttr(attrs, 'class') || ''}`;
  const resolvedCaption = caption || (titleAttr && titleAttr !== alt ? titleAttr : undefined);
  const isChart = CHART_HINT_PATTERN.test([alt, resolvedCaption, classAttr, imageUrl].filter(Boolean).join(' '));
  const aspectRatio =
    width && height && width > 0 && height > 0
      ? clampAspectRatio(width / height)
      : parseStyleAspectRatio(readAttr(attrs, 'style'));

  return {
    id: `web-b-${index}`,
    type: isChart ? 'chart' : 'image',
    text: resolvedCaption || alt || (isChart ? 'Figure' : 'Article image'),
    imageUrl,
    alt: alt || undefined,
    caption: resolvedCaption,
    aspectRatio,
  };
}

function buildObjectVisualBlock(attrs, baseUrl, caption, parentClass, seenKeys, index) {
  const mime = (readAttr(attrs, 'type') || '').toLowerCase();
  const rawUrl = readAttr(attrs, 'data') || readAttr(attrs, 'src');
  if (!rawUrl) return null;
  if (!mime.startsWith('image/') && !/\.(?:svg|png|jpe?g|webp|gif)(?:$|\?)/i.test(rawUrl)) return null;

  const imageUrl = resolveUrl(rawUrl, baseUrl);
  if (!imageUrl || isIgnoredImageUrl(imageUrl)) return null;
  const key = canonicalImageKey(imageUrl);
  if (seenKeys.has(key)) return null;
  seenKeys.add(key);

  const alt = readAttr(attrs, 'aria-label') || readAttr(attrs, 'title') || '';
  const isChart = mime.includes('svg') || /\.svg(?:$|\?)/i.test(imageUrl) || CHART_HINT_PATTERN.test(`${alt} ${caption || ''} ${parentClass}`);
  return {
    id: `web-b-${index}`,
    type: isChart ? 'chart' : 'image',
    text: caption || alt || 'Figure',
    imageUrl,
    alt: alt || undefined,
    caption,
  };
}

function buildIframeChartBlock(attrs, baseUrl, caption, index) {
  const src = resolveUrl(readAttr(attrs, 'src') || readAttr(attrs, 'data-src'), baseUrl);
  if (!src || !CHART_EMBED_HOSTS.test(src)) return null;
  const title = readAttr(attrs, 'title') || readAttr(attrs, 'aria-label') || '';
  return {
    id: `web-b-${index}`,
    type: 'chart',
    text: caption || title || 'Interactive chart',
    alt: title || undefined,
    caption: caption || title || undefined,
    embedUrl: src,
  };
}

function buildSvgChartBlock(attrs, inner, caption, index) {
  const viewBox = readAttr(attrs, 'viewBox');
  let w = numericAttr(attrs, 'width');
  let h = numericAttr(attrs, 'height');
  if (viewBox) {
    const p = viewBox.trim().split(/[\s,]+/).map(Number);
    if (p.length === 4 && p[2] > 0 && p[3] > 0) {
      w = p[2];
      h = p[3];
    }
  }
  if (!w || !h || w < 160 || h < 100) return null;
  const primitives = (inner.match(/<(path|rect|circle|line|polyline|polygon|text)\b/gi) || []).length;
  if (primitives < 4) return null;
  const normalizedAttrs = attrs.includes('xmlns=') ? attrs : ` xmlns="http://www.w3.org/2000/svg"${attrs}`;
  const svgMarkup = `<svg${normalizedAttrs}>${inner}</svg>`;
  if (svgMarkup.length > 120_000) return null;
  return {
    id: `web-b-${index}`,
    type: 'chart',
    text: caption || readAttr(attrs, 'aria-label') || 'Embedded diagram',
    imageUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`,
    caption,
    aspectRatio: clampAspectRatio(w / h),
  };
}

function extractReadableArticle(html, pageUrl, hostLabel) {
  const baseTag = html.match(/<base\b[^>]*>/i)?.[0];
  const baseHref = baseTag ? readAttr(baseTag, 'href') : undefined;
  const effectiveBaseUrl = baseHref ? resolveUrl(baseHref, pageUrl) || pageUrl : pageUrl;

  const titleMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i) ||
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const authorMatch =
    html.match(/<meta[^>]+name=["']author["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+property=["']article:author["'][^>]+content=["']([^"']+)["']/i);
  const heroMatch =
    html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i);

  const title = decodeHtmlEntities(titleMatch?.[1] || hostLabel).slice(0, 160);
  const author = decodeHtmlEntities(authorMatch?.[1] || hostLabel);
  const rawHero = heroMatch?.[1] ? resolveUrl(decodeHtmlEntities(heroMatch[1]), effectiveBaseUrl) : undefined;
  const heroImage = rawHero && !isIgnoredImageUrl(rawHero) ? normalizeReaderImageUrl(rawHero) : undefined;

  const withMath = preprocessMathHtml(html);
  const cleaned = withMath.replace(/<(script|style|noscript|canvas|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ');

  // Substack puts the actual post inside `<div class="available-content">` or `<article>`
  const substackBody = cleaned.match(/<div\b[^>]*class=["'][^"']*body\s+markup[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<div[^>]*class=["'][^"']*(?:post-footer|subscription-widget)/i)?.[1];
  const scope =
    substackBody ||
    cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ||
    cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ||
    cleaned.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ||
    cleaned;

  const blocks = [];
  const seenKeys = new Set();

  const tokenPattern =
    /<p>@@MEMPA_MATH_BLOCK_START@@([\s\S]*?)@@MEMPA_MATH_BLOCK_END@@<\/p>|<(figure)\b([^>]*)>([\s\S]*?)<\/figure>|<(h[1-6]|p|blockquote|li|pre)\b([^>]*)>([\s\S]*?)<\/\5>|<(img)\b([^>]*)\/?>|<(object|embed)\b([^>]*)\/?>(?:[\s\S]*?<\/\10>)?|<(iframe)\b([^>]*)>[\s\S]*?<\/iframe>|<(svg)\b([^>]*)>([\s\S]*?)<\/svg>/gi;

  for (const match of scope.matchAll(tokenPattern)) {
    if (blocks.length >= 350) break;

    // 0. Display math equation
    if (match[1] !== undefined) {
      const latex = cleanHtmlText(match[1]);
      if (latex) {
        blocks.push({ id: `web-b-${blocks.length + 1}`, type: 'math', text: latex, latex });
      }
      continue;
    }

    // 1. <figure> (Substack images, arXiv figures, captions, embedded charts)
    if (match[2]) {
      const figureAttrs = match[3];
      const figureInner = match[4];
      const capMatch = figureInner.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
      const caption = capMatch ? cleanHtmlText(capMatch[1]) : undefined;
      const figureClass = readAttr(figureAttrs, 'class') || '';
      let addedVisual = false;

      for (const ifr of figureInner.matchAll(/<iframe\b([^>]*)>/gi)) {
        const cb = buildIframeChartBlock(ifr[1], effectiveBaseUrl, caption, blocks.length + 1);
        if (cb) { blocks.push(cb); addedVisual = true; }
      }
      for (const obj of figureInner.matchAll(/<(?:object|embed)\b([^>]*)\/?>/gi)) {
        const ob = buildObjectVisualBlock(obj[1], effectiveBaseUrl, caption, figureClass, seenKeys, blocks.length + 1);
        if (ob) { blocks.push(ob); addedVisual = true; }
      }
      for (const img of figureInner.matchAll(/<img\b([^>]*)\/?>/gi)) {
        const ib = buildImageBlock(img[1], effectiveBaseUrl, caption, figureClass, seenKeys, blocks.length + 1, figureInner);
        if (ib) { blocks.push(ib); addedVisual = true; }
      }
      if (!addedVisual) {
        const svgM = figureInner.match(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/i);
        if (svgM) {
          const sb = buildSvgChartBlock(svgM[1], svgM[2], caption, blocks.length + 1);
          if (sb) blocks.push(sb);
        }
      }
      continue;
    }

    // 2. Text / Code / List / Heading blocks
    if (match[5]) {
      const tag = match[5].toLowerCase();
      const inner = match[7];

      if (tag === 'p') {
        const inlineImg = inner.match(/<img\b([^>]*)\/?>/i);
        if (inlineImg) {
          const surrounding = cleanHtmlText(inner.replace(/<img\b[^>]*\/?>/gi, ' '));
          const ib = buildImageBlock(
            inlineImg[1],
            effectiveBaseUrl,
            surrounding.length > 0 && surrounding.length <= 160 ? surrounding : undefined,
            '',
            seenKeys,
            blocks.length + 1,
            inner,
          );
          if (ib) {
            blocks.push(ib);
            if (surrounding.length <= 160) continue;
          }
        }
      }

      const text = tag === 'pre'
        ? decodeHtmlEntities(inner.replace(/<[^>]+>/g, ''))
        : cleanHtmlText(inner);
      if (text.includes(BLOCK_MATH_START) && text.includes(BLOCK_MATH_END)) {
        const latex = text.replace(BLOCK_MATH_START, '').replace(BLOCK_MATH_END, '').trim();
        if (latex) blocks.push({ id: `web-b-${blocks.length + 1}`, type: 'math', text: latex, latex });
        continue;
      }
      if (text.length < (tag === 'p' ? 20 : 2) || text.toLowerCase() === '[edit]') continue;
      if (/^(subscribe|sign in|log in|share this post|ready for more|leave a comment|discussion about this post)/i.test(text)) continue;

      const type = tag.startsWith('h')
        ? 'heading'
        : tag === 'blockquote'
          ? 'quote'
          : tag === 'li'
            ? 'list-item'
            : tag === 'pre'
              ? 'code'
              : 'paragraph';
      if (blocks.at(-1)?.text === text) continue;
      blocks.push({
        id: `web-b-${blocks.length + 1}`,
        type,
        text,
        ...(tag.startsWith('h') ? { level: Number(tag.slice(1)) } : {}),
      });
      continue;
    }

    // 3. Standalone <img>
    if (match[8]) {
      const ib = buildImageBlock(match[9], effectiveBaseUrl, undefined, '', seenKeys, blocks.length + 1);
      if (ib) blocks.push(ib);
      continue;
    }

    // 4. Standalone <object>/<embed>
    if (match[10]) {
      const ob = buildObjectVisualBlock(match[11], effectiveBaseUrl, undefined, '', seenKeys, blocks.length + 1);
      if (ob) blocks.push(ob);
      continue;
    }

    // 5. Standalone chart <iframe>
    if (match[12]) {
      const cb = buildIframeChartBlock(match[13], effectiveBaseUrl, undefined, blocks.length + 1);
      if (cb) blocks.push(cb);
      continue;
    }

    // 6. Standalone <svg>
    if (match[14]) {
      const sb = buildSvgChartBlock(match[15], match[16], undefined, blocks.length + 1);
      if (sb) blocks.push(sb);
    }
  }

  // Fallback for classic HTML pages using <br><br> (e.g. Paul Graham essays)
  if (blocks.filter((b) => b.type === 'paragraph').length < 2) {
    const seenText = new Set(blocks.map((b) => b.text.slice(0, 80).toLowerCase()));
    const brChunks = scope
      .replace(/<br\s*\/?>\s*<br\s*\/?>/gi, '\n\n')
      .replace(/<\/(?:div|tr|td|p)>/gi, '\n\n')
      .replace(/<[^>]+>/g, ' ')
      .split(/\n{2,}/)
      .map((c) => decodeHtmlEntities(c))
      .filter((c) => c.length >= 45 && !/^(cookie|subscribe|copyright|home|essays|bio)/i.test(c));
    for (const text of brChunks.slice(0, 60)) {
      const key = text.slice(0, 80).toLowerCase();
      if (seenText.has(key)) continue;
      seenText.add(key);
      blocks.push({ id: `web-b-${blocks.length + 1}`, type: 'paragraph', text });
    }
  }

  // Only show separate heroImage if it isn't already identical to the first inline figure
  const firstInlineImg = blocks.find((b) => b.type === 'image' || b.type === 'chart')?.imageUrl;
  const distinctHero =
    heroImage && canonicalImageKey(heroImage) !== canonicalImageKey(firstInlineImg)
      ? heroImage
      : heroImage;

  return {
    title,
    author,
    heroImage: distinctHero,
    coverImage: heroImage || firstInlineImg,
    blocks,
  };
}

function parseTweetStatusUrl(rawUrl) {
  try {
    const parsed = new URL(/^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`);
    const host = parsed.hostname.replace(/^(?:www\.|mobile\.)/i, '').toLowerCase();
    if (!['x.com', 'twitter.com', 'fxtwitter.com', 'vxtwitter.com'].includes(host)) return null;
    const match = parsed.pathname.match(/^\/([^/]+)\/status(?:es)?\/(\d+)/i);
    return match ? { user: match[1], id: match[2] } : null;
  } catch {
    return null;
  }
}

async function fetchTweetPost(tweetRef, rawUrl) {
  const r = await fetch(
    `https://api.fxtwitter.com/${encodeURIComponent(tweetRef.user)}/status/${encodeURIComponent(tweetRef.id)}`,
    { headers: { Accept: 'application/json' } },
  );
  if (!r.ok) throw new Error(`Could not load this X post (HTTP ${r.status}).`);
  const payload = await r.json();
  const tweet = payload?.tweet;
  if (!tweet) throw new Error('Could not read this X post.');

  const blocks = [];
  let title = tweet.article?.title?.trim() || '';
  const articleBlocks = tweet.article?.content?.blocks || [];
  if (articleBlocks.length > 0) {
    for (const item of articleBlocks) {
      const text = String(item.text || '').trim();
      if (!text) continue;
      const t = String(item.type || '').toLowerCase();
      const type = t.includes('header') ? 'heading' : t.includes('quote') ? 'quote' : t.includes('list') ? 'list-item' : t.includes('code') ? 'code' : 'paragraph';
      blocks.push({ id: `x-b-${blocks.length + 1}`, type, text, ...(type === 'heading' ? { level: 2 } : {}) });
    }
  } else if (tweet.text) {
    const chunks = tweet.text.replace(/\r\n/g, '\n').split(/\n{2,}/).map((c) => c.trim()).filter(Boolean);
    chunks.forEach((chunk, i) => {
      const clean = chunk.replace(/\*\*([^*]+)\*\*/g, '$1').trim();
      if (i === 0 && !title && clean.length <= 140 && chunks.length > 1) {
        title = clean;
        return;
      }
      blocks.push({ id: `x-b-${blocks.length + 1}`, type: 'paragraph', text: clean });
    });
  }

  const mediaItems = tweet.media?.all?.length
    ? tweet.media.all
    : [...(tweet.media?.photos || []).map((p) => ({ ...p, type: 'photo' })), ...(tweet.media?.videos || []).map((v) => ({ ...v, type: 'video' }))];

  let heroImage = tweet.article?.cover_media?.media_info?.original_img_url;
  for (const item of mediaItems) {
    const imgUrl = item.type === 'video' ? item.thumbnail_url : item.url;
    if (!imgUrl) continue;
    if (!heroImage) heroImage = imgUrl;
    blocks.push({
      id: `x-b-${blocks.length + 1}`,
      type: 'image',
      text: item.altText || 'Post image',
      imageUrl: imgUrl,
      caption: item.altText || undefined,
      aspectRatio: item.width && item.height ? clampAspectRatio(item.width / item.height) : undefined,
    });
  }
  if (tweet.quote?.text) {
    const qa = tweet.quote.author?.screen_name ? `@${tweet.quote.author.screen_name}: ` : '';
    blocks.push({ id: `x-b-${blocks.length + 1}`, type: 'quote', text: `${qa}${tweet.quote.text.trim()}` });
  }

  const author = tweet.author?.name
    ? `${tweet.author.name}${tweet.author.screen_name ? ` (@${tweet.author.screen_name})` : ''}`
    : `@${tweetRef.user}`;

  return {
    url: tweet.url || rawUrl,
    title: title || `Post by ${author}`,
    author,
    heroImage,
    coverImage: heroImage,
    blocks,
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const rawUrl = String(req.body?.url || req.query?.url || '').trim();
  if (!rawUrl) return res.status(400).json({ error: 'Please enter a valid web URL.' });

  const tweetRef = parseTweetStatusUrl(rawUrl);
  if (tweetRef) {
    try {
      const post = await fetchTweetPost(tweetRef, rawUrl);
      return res.status(200).json(post);
    } catch (err) {
      return res.status(502).json({ error: err instanceof Error ? err.message : 'Could not fetch X post.' });
    }
  }

  let parsed;
  try {
    parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
  } catch {
    return res.status(400).json({ error: 'That does not look like a valid URL.' });
  }

  if (!['http:', 'https:'].includes(parsed.protocol) || isBlockedHost(parsed.hostname)) {
    return res.status(400).json({ error: 'Unsupported URL host.' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16_000);
  try {
    const upstream = await fetch(parsed.toString(), {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });
    if (!upstream.ok) {
      return res.status(502).json({ error: `The page returned HTTP ${upstream.status}.` });
    }
    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const raw = await upstream.text();
    if (raw.length > MAX_BYTES) {
      return res.status(413).json({ error: 'Page is too large to parse directly.' });
    }

    const hostLabel = parsed.hostname.replace(/^www\./, '');
    if (contentType.includes('text/plain')) {
      const paras = raw
        .split(/\n{2,}/)
        .map((p) => p.replace(/\s+/g, ' ').trim())
        .filter((p) => p.length > 20)
        .slice(0, 80)
        .map((text, i) => ({ id: `txt-b-${i + 1}`, type: 'paragraph', text }));
      return res.status(200).json({
        url: upstream.url || parsed.toString(),
        title: hostLabel,
        author: hostLabel,
        blocks: paras,
      });
    }

    const article = extractReadableArticle(raw, upstream.url || parsed.toString(), hostLabel);
    if (article.blocks.length === 0) {
      return res.status(422).json({
        error: 'Could not extract readable content from this link. Try pasting the text instead.',
      });
    }

    return res.status(200).json({
      url: upstream.url || parsed.toString(),
      ...article,
    });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to fetch this URL.',
    });
  } finally {
    clearTimeout(timer);
  }
}
