import { withCredits } from '../_lib/creditGuard.js';
import { unzipSync, strFromU8 } from 'fflate';
import { getSarvamConfig, handlePreflight, readJsonBody, sarvamFetchJson } from '../_lib/sarvamClient.js';

const VISUAL_TAG_RE = /(?:image|img|fig|chart|graph|plot|diag|pic|illus|visual|graphic|map|infographic)/i;

function mimeFromExt(filename) {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

function uint8ToBase64(bytes) {
  return Buffer.from(bytes).toString('base64');
}

function extractOrderedMarkdownImages(mdText, zipFiles = {}) {
  const images = [];
  const usedFiles = new Set();
  const re = /!\[([^\]]*)\]\(([^)\s]+)\)/g;
  let m;
  while ((m = re.exec(String(mdText || ''))) !== null) {
    const alt = m[1] || '';
    const ref = m[2].trim();
    if (ref.startsWith('data:image/')) {
      if (ref.length <= 2_800_000) images.push({ alt, dataUri: ref });
      continue;
    }
    // Resolve relative image paths stored inside the Vision download ZIP (e.g. images/fig1.png)
    const cleanRef = ref.replace(/^\.?\//, '');
    const matchKey = Object.keys(zipFiles).find(
      (k) => k === cleanRef || k.endsWith(`/${cleanRef}`) || k.toLowerCase().endsWith(`/${cleanRef.toLowerCase()}`),
    );
    if (matchKey && zipFiles[matchKey]) {
      usedFiles.add(matchKey);
      const dataUri = `data:${mimeFromExt(matchKey)};base64,${uint8ToBase64(zipFiles[matchKey])}`;
      if (dataUri.length <= 2_800_000) images.push({ alt, dataUri });
    }
  }

  // Also pick up any standalone cropped image files in the ZIP not referenced in .md
  const looseImgKeys = Object.keys(zipFiles)
    .filter((k) => !usedFiles.has(k) && /\.(?:png|jpe?g|webp|gif)$/i.test(k) && !/page_\d+\.(?:png|jpe?g)$/i.test(k))
    .sort((a, b) => a.localeCompare(b));
  for (const key of looseImgKeys) {
    const dataUri = `data:${mimeFromExt(key)};base64,${uint8ToBase64(zipFiles[key])}`;
    if (dataUri.length <= 2_800_000) images.push({ alt: 'Document figure', dataUri });
  }

  return images;
}

async function fetchCroppedImagesFromDownloadZip(baseUrl, jobId, apiKey) {
  try {
    const dlResp = await sarvamFetchJson(
      `${baseUrl}/doc-ai/v1/job/${encodeURIComponent(jobId)}/download-url`,
      { method: 'GET' },
      apiKey,
      12_000,
    );
    const zipUrl = dlResp.data?.url || dlResp.data?.download_url;
    if (!dlResp.ok || !zipUrl) return { images: [], zipMarkdown: '', zipFileNames: [] };

    const zipRes = await fetch(zipUrl);
    if (!zipRes.ok) return { images: [], zipMarkdown: '', zipFileNames: [] };
    const zipBytes = new Uint8Array(await zipRes.arrayBuffer());
    const files = unzipSync(zipBytes);
    const zipFileNames = Object.keys(files);

    const mdEntries = Object.entries(files)
      .filter(([name]) => name.toLowerCase().endsWith('.md'))
      .sort(([a], [b]) => a.localeCompare(b));

    const zipMarkdown = mdEntries.map(([, bytes]) => strFromU8(bytes)).join('\n\n');
    const images = extractOrderedMarkdownImages(zipMarkdown, files);
    return { images, zipMarkdown, zipFileNames };
  } catch {
    return { images: [], zipMarkdown: '', zipFileNames: [] };
  }
}

function decodeEntities(str) {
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
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

function cleanInlineMarkup(raw) {
  return decodeEntities(
    String(raw || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi, '**$1**')
      .replace(/<(?:i|em)\b[^>]*>([\s\S]*?)<\/(?:i|em)>/gi, '*$1*')
      .replace(/<\/?(?:p|div|span|sup|sub|u|font|a|small|mark)\b[^>]*>/gi, '')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function detectScriptLanguage(text, fallback = 'en-IN') {
  const s = String(text || '');
  const devanagari = (s.match(/[\u0900-\u097F]/g) || []).length;
  const tamil = (s.match(/[\u0B80-\u0BFF]/g) || []).length;
  const bengali = (s.match(/[\u0980-\u09FF]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  if (devanagari >= 8 && devanagari >= latin * 0.25) return 'hi-IN';
  if (tamil >= 8 && tamil >= latin * 0.25) return 'ta-IN';
  if (bengali >= 8 && bengali >= latin * 0.25) return 'bn-IN';
  return fallback === 'auto' ? 'en-IN' : fallback;
}

function parseHtmlTable(html) {
  const headers = [];
  const rows = [];

  const rowMatches = [...String(html || '').matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  for (let rIdx = 0; rIdx < rowMatches.length; rIdx += 1) {
    const rowHtml = rowMatches[rIdx][1];
    const ths = [...rowHtml.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map((m) =>
      cleanInlineMarkup(m[1]).replace(/\n+/g, ' ').trim(),
    );
    const tds = [...rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
      cleanInlineMarkup(m[1]).replace(/\n+/g, ' ').trim(),
    );

    if (ths.length > 0 && headers.length === 0 && tds.length === 0) {
      headers.push(...ths);
    } else if (ths.length > 0 && tds.length > 0) {
      rows.push([...ths, ...tds]);
    } else if (tds.length > 0) {
      if (rIdx === 0 && headers.length === 0 && /<thead\b/i.test(html)) {
        headers.push(...tds);
      } else {
        rows.push(tds);
      }
    }
  }

  // If no explicit <th>, promote first row to header when there are 2+ rows
  if (headers.length === 0 && rows.length >= 2) {
    headers.push(...rows.shift());
  }

  if (headers.length === 0 && rows.length === 0) return null;
  const summaryText = [
    headers.join(' · '),
    ...rows.slice(0, 6).map((r) => r.join(' — ')),
  ]
    .filter(Boolean)
    .join('. ');

  return { tableHeaders: headers, tableRows: rows, text: summaryText };
}

function parseMarkdownTable(md) {
  const lines = String(md || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.includes('|'));
  if (lines.length < 2) return null;

  const splitRow = (line) =>
    line
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cleanInlineMarkup(cell).trim());

  const parsedRows = [];
  for (const line of lines) {
    if (/^\|?[\s:-]+(?:\|[\s:-]+)+\|?$/.test(line)) continue; // separator row |---|---|
    const cells = splitRow(line);
    if (cells.some(Boolean)) parsedRows.push(cells);
  }
  if (parsedRows.length === 0) return null;
  const headers = parsedRows.length >= 2 ? parsedRows[0] : [];
  const rows = parsedRows.length >= 2 ? parsedRows.slice(1) : parsedRows;
  const summaryText = [
    headers.join(' · '),
    ...rows.slice(0, 6).map((r) => r.join(' — ')),
  ]
    .filter(Boolean)
    .join('. ');
  return { tableHeaders: headers, tableRows: rows, text: summaryText };
}

function markdownToReaderBlocks(markdown) {
  const lines = String(markdown || '').split(/\r?\n/);
  const blocks = [];
  const marginNotes = [];
  let paragraphBuf = [];
  let tableBuf = [];
  let idx = 0;

  const flushParagraph = () => {
    if (paragraphBuf.length === 0) return;
    const text = cleanInlineMarkup(paragraphBuf.join(' '));
    paragraphBuf = [];
    if (!text) return;
    if (/^(?:note|margin note|handwritten|my note)\s*[:—-]/i.test(text)) {
      marginNotes.push({
        id: `scan-note-${++idx}`,
        text: text.replace(/^(?:note|margin note|handwritten|my note)\s*[:—-]\s*/i, '').trim(),
        source: 'handwritten-margin',
      });
      return;
    }
    blocks.push({ id: `scan-b-${++idx}`, type: 'paragraph', text });
  };

  const flushTable = () => {
    if (tableBuf.length === 0) return;
    const parsed = parseMarkdownTable(tableBuf.join('\n'));
    tableBuf = [];
    if (parsed) {
      blocks.push({ id: `scan-b-${++idx}`, type: 'table', ...parsed });
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushParagraph();
      flushTable();
      continue;
    }
    if (line.startsWith('|') && line.includes('|', 1)) {
      flushParagraph();
      tableBuf.push(line);
      continue;
    }
    flushTable();
    if (/^#{1,4}\s+/.test(line)) {
      flushParagraph();
      const level = Math.min(3, (line.match(/^#+/) || ['#'])[0].length);
      blocks.push({
        id: `scan-b-${++idx}`,
        type: 'heading',
        level,
        text: cleanInlineMarkup(line.replace(/^#{1,4}\s+/, '')),
      });
      continue;
    }
    if (/^>\s+/.test(line)) {
      flushParagraph();
      blocks.push({
        id: `scan-b-${++idx}`,
        type: 'quote',
        text: cleanInlineMarkup(line.replace(/^>\s+/, '')),
      });
      continue;
    }
    if (/^(?:[-*•▪▸‣]|(?:\d+|[१-९]+)[.)])\s+/.test(line)) {
      flushParagraph();
      blocks.push({
        id: `scan-b-${++idx}`,
        type: 'list-item',
        text: cleanInlineMarkup(line.replace(/^(?:[-*•▪▸‣])\s+/, '')),
      });
      continue;
    }
    paragraphBuf.push(line);
  }
  flushParagraph();
  flushTable();

  return { blocks, marginNotes };
}

function extractStructuredBlocksFromDocAi(
  payload,
  opts = { allowRightMarginDetection: false, croppedImages: [] },
) {
  if (!payload) return { blocks: [], marginNotes: [], rawMarkdown: '', pageCount: 1 };
  const docs = Array.isArray(payload.documents) ? payload.documents : [];
  const docBlocks = [];
  const marginNotes = [];
  const croppedImages = Array.isArray(opts.croppedImages) ? opts.croppedImages : [];
  let croppedCursor = 0;
  let totalPages = 0;
  let idx = 0;

  for (const doc of docs) {
    const pages = Array.isArray(doc?.pages) ? doc.pages : [];
    totalPages += pages.length;
    for (const page of pages) {
      const pageBlocks = Array.isArray(page?.blocks)
        ? [...page.blocks].sort((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0))
        : [];
      for (const b of pageBlocks) {
        const rawText = String(b?.text || '').trim();
        const tag = String(b?.layout_tag || '').toLowerCase();

        // 0. Embedded PDF Images / Figures / Charts! Attach real cropped image from Vision ZIP
        if (VISUAL_TAG_RE.test(tag) && !tag.includes('caption')) {
          const cropped = croppedImages[croppedCursor] || null;
          if (cropped) croppedCursor += 1;
          if (cropped?.dataUri) {
            const shortAlt = rawText ? cleanInlineMarkup(rawText).split(/(?<=[.!?])\s+/)[0].slice(0, 140) : 'Document figure';
            docBlocks.push({
              id: b.block_id || `scan-img-${++idx}`,
              type: /chart|graph|plot|diag/i.test(tag) ? 'chart' : 'image',
              text: shortAlt,
              imageUrl: cropped.dataUri,
              alt: shortAlt,
            });
            continue;
          }
          if (!rawText) continue;
        }

        if (!rawText) continue;

        // Attach image-caption directly to the preceding image/chart block!
        if (tag === 'image-caption' || tag === 'figure-caption' || tag === 'caption') {
          const captionText = cleanInlineMarkup(rawText).replace(/\n+/g, ' ').trim();
          const prev = docBlocks[docBlocks.length - 1];
          if (prev && (prev.type === 'image' || prev.type === 'chart')) {
            prev.caption = captionText;
            prev.text = captionText;
            continue;
          }
        }

        // Skip tiny running page numbers / running headers / footers (keep main title headers on page 1)
        if (tag === 'page-number' || tag === 'page_number' || tag === 'footer') {
          if (rawText.length < 48) continue;
        }
        if (tag === 'header' && docBlocks.length > 0 && rawText.length < 48) {
          continue;
        }

        // 1. HTML or Markdown Tables!
        if (tag.includes('table') || /<table\b/i.test(rawText)) {
          const parsedHtml = /<table\b/i.test(rawText) ? parseHtmlTable(rawText) : null;
          const parsedMd = !parsedHtml && rawText.includes('|') ? parseMarkdownTable(rawText) : null;
          const tableData = parsedHtml || parsedMd;
          if (tableData) {
            docBlocks.push({
              id: b.block_id || `scan-b-${++idx}`,
              type: 'table',
              ...tableData,
            });
            continue;
          }
        }

        const cleaned = cleanInlineMarkup(rawText);
        if (!cleaned) continue;

        // 2. Handwritten margin notes (ONLY on book photos/mixed scans, never stealing PDF columns!)
        const bbox = Array.isArray(b?.bbox_norm) ? b.bbox_norm : null;
        const isRightMargin =
          opts.allowRightMarginDetection &&
          bbox &&
          bbox.length >= 4 &&
          Number(bbox[0]) >= 0.64 &&
          Number(bbox[2]) - Number(bbox[0]) <= 0.36 &&
          cleaned.length <= 260;
        const isMarginLabel = /^(?:note|margin note|handwritten|my note)\s*[:—-]/i.test(cleaned);
        if (isMarginLabel || tag.includes('margin') || tag.includes('handwrit') || isRightMargin) {
          marginNotes.push({
            id: `scan-note-${++idx}`,
            blockId: docBlocks[docBlocks.length - 1]?.id || 'scan-b-1',
            text: cleaned.replace(/^(?:note|margin note|handwritten|my note)\s*[:—-]\s*/i, '').trim(),
            source: 'handwritten-margin',
          });
          continue;
        }

        // 3. Multi-line bullet / list blocks
        const subLines = cleaned
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean);
        const looksLikeBulletList =
          tag.includes('list') ||
          (subLines.length >= 1 && subLines.every((l) => /^(?:[-*•▪▸‣]|(?:\d+|[१-९]+)[.)])\s+/.test(l)));

        if (looksLikeBulletList) {
          for (const line of subLines) {
            docBlocks.push({
              id: `scan-b-${++idx}`,
              type: 'list-item',
              text: line.replace(/^[-*•▪▸‣]\s+/, '').trim(),
            });
          }
          continue;
        }

        // 4. Headings, Quotes, Footnotes, Paragraphs
        const isHeading =
          tag.includes('title') ||
          tag.includes('head') ||
          /^#{1,4}\s+/.test(cleaned);
        const isQuote = tag.includes('quote') || tag.includes('callout') || /^>\s+/.test(cleaned);

        const finalText = cleaned
          .replace(/^#{1,4}\s+/, '')
          .replace(/^>\s+/, '')
          .replace(/\n+/g, ' ')
          .trim();

        if (!finalText) continue;
        docBlocks.push({
          id: b.block_id || `scan-b-${++idx}`,
          type: isHeading ? 'heading' : isQuote ? 'quote' : 'paragraph',
          ...(isHeading ? { level: tag === 'title' ? 1 : 2 } : {}),
          text: finalText,
        });
      }
    }
  }

  // If the ZIP contained cropped images that didn't match a layout_tag above, include them cleanly
  while (croppedCursor < croppedImages.length) {
    const leftover = croppedImages[croppedCursor++];
    if (leftover?.dataUri) {
      docBlocks.push({
        id: `scan-img-extra-${++idx}`,
        type: 'image',
        text: leftover.alt || 'Document figure',
        imageUrl: leftover.dataUri,
        alt: leftover.alt || 'Document figure',
      });
    }
  }

  if (docBlocks.length > 0 || marginNotes.length > 0) {
    const rawMarkdown = docBlocks
      .map((b) => (b.type === 'heading' ? `## ${b.text}` : b.type === 'quote' ? `> ${b.text}` : b.text))
      .join('\n\n');
    return { blocks: docBlocks, marginNotes, rawMarkdown, pageCount: Math.max(1, totalPages) };
  }

  // Fallback for markdown/string shapes
  let rawMarkdown = '';
  if (typeof payload === 'string') rawMarkdown = payload;
  else if (typeof payload.markdown === 'string') rawMarkdown = payload.markdown;
  else if (typeof payload.text === 'string') rawMarkdown = payload.text;
  else if (Array.isArray(payload.pages)) {
    rawMarkdown = payload.pages
      .map((p) => p.markdown || p.text || (Array.isArray(p.blocks) ? p.blocks.map((b) => b.text || '').join('\n\n') : ''))
      .filter(Boolean)
      .join('\n\n');
  }
  const parsed = markdownToReaderBlocks(rawMarkdown);
  return { ...parsed, rawMarkdown, pageCount: Math.max(1, totalPages) };
}

async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const {
    fileBase64 = '',
    filename = 'book-page.png',
    mimeType = 'image/png',
    language = 'auto',
    contentType = 'printed',
    isSampleDemo = false,
  } = body;

  const isPdf = mimeType === 'application/pdf' || /\.pdf$/i.test(filename);
  const resolvedContentType = isPdf && contentType === 'mixed' ? 'printed' : contentType;
  const filenameHintLang = detectScriptLanguage(filename, language);
  const started = Date.now();

  if (!cfg.hasKey || (isSampleDemo && !fileBase64)) {
    const sampleTitle = isSampleDemo
      ? 'Chapter 4: Leverage & Specific Knowledge'
      : filename.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
    const blocks = [
      { id: 'scan-b-1', type: 'heading', level: 2, text: sampleTitle },
      {
        id: 'scan-b-2',
        type: 'paragraph',
        text: 'Specific knowledge is knowledge that you cannot be trained for. If society can train you, it can train someone else, and replace you. Specific knowledge is found by pursuing your genuine curiosity and passion rather than whatever is hot right now.',
      },
      {
        id: 'scan-b-3',
        type: 'quote',
        text: 'Play long-term games with long-term people. All returns in life, whether in wealth, relationships, or knowledge, come from compound interest.',
      },
    ];
    const marginNotes = [
      {
        id: 'scan-note-1',
        blockId: 'scan-b-3',
        text: 'Compounding in reading works the same way — link ideas across books instead of chasing summaries.',
        source: 'handwritten-margin',
      },
    ];
    return res.status(200).json({
      mode: 'preview',
      awaitingKey: true,
      model: 'sarvam-vision',
      endpoint: '/doc-ai/v1/job/parse',
      latencyMs: Math.max(240, Date.now() - started),
      title: sampleTitle,
      language: filenameHintLang,
      detectedLanguage: filenameHintLang,
      pageCount: 1,
      contentType: resolvedContentType,
      blocks,
      marginNotes,
      highlights: [
        'All returns in life, whether in wealth, relationships, or knowledge, come from compound interest.',
      ],
    });
  }

  if (!fileBase64) {
    return res.status(400).json({ error: 'Missing file payload.' });
  }

  try {
    const cleanB64 = String(fileBase64).replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanB64, 'base64');
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType }), filename);
    // Only send explicit language when chosen or detected from filename script; omitting lets Vision auto-detect across 23 languages!
    if (language && language !== 'auto') {
      form.append('language', language);
    } else if (filenameHintLang !== 'en-IN') {
      form.append('language', filenameHintLang);
    }
    form.append('output_format', 'md');
    form.append('content_type', resolvedContentType);

    const submit = await sarvamFetchJson(
      `${cfg.baseUrl}/doc-ai/v1/job/parse`,
      { method: 'POST', body: form },
      cfg.apiKey,
      25_000,
    );

    if (!submit.ok || !submit.data?.job_id) {
      return res.status(submit.status || 502).json({
        error: submit.data?.message || submit.data?.detail || 'Document parsing could not be started.',
        upstream: submit.data,
      });
    }

    const jobId = submit.data.job_id;
    let state = 'pending';
    const deadline = Date.now() + 55_000;
    while (Date.now() < deadline && (state === 'pending' || state === 'running' || state === 'queued' || state === 'processing')) {
      await new Promise((r) => setTimeout(r, 1200));
      const statusResp = await sarvamFetchJson(
        `${cfg.baseUrl}/doc-ai/v1/job/${encodeURIComponent(jobId)}/status`,
        { method: 'GET' },
        cfg.apiKey,
        12_000,
      );
      state = String(statusResp.data?.job_state || statusResp.data?.status || 'failed').toLowerCase();
      if (state === 'completed' || state === 'partially_completed' || state === 'succeeded') break;
      if (state === 'failed' || state === 'rejected' || state === 'error') {
        return res.status(502).json({
          error: statusResp.data?.error || 'Could not parse this document. Try splitting into fewer pages or checking PDF protection.',
          jobId,
        });
      }
    }

    if (state !== 'completed' && state !== 'partially_completed' && state !== 'succeeded') {
      return res.status(504).json({
        error: 'This PDF is quite large and still processing. Try uploading a single chapter (5–15 pages) for fastest extraction.',
        jobId,
        state,
      });
    }

    const [resultsResp, zipAssets] = await Promise.all([
      sarvamFetchJson(
        `${cfg.baseUrl}/doc-ai/v1/job/${encodeURIComponent(jobId)}/results`,
        { method: 'GET' },
        cfg.apiKey,
        20_000,
      ),
      fetchCroppedImagesFromDownloadZip(cfg.baseUrl, jobId, cfg.apiKey),
    ]);
    const { blocks, marginNotes, rawMarkdown, pageCount } = extractStructuredBlocksFromDocAi(
      resultsResp.data,
      {
        allowRightMarginDetection: !isPdf && resolvedContentType !== 'printed',
        croppedImages: zipAssets.images,
      },
    );

    const tagCounts = {};
    for (const d of resultsResp.data?.documents || []) {
      for (const p of d?.pages || []) {
        for (const b of p?.blocks || []) {
          const t = String(b?.layout_tag || 'unknown');
          tagCounts[t] = (tagCounts[t] || 0) + 1;
        }
      }
    }
    console.log(
      `[vision] file="${filename}" pages=${pageCount} tags=${JSON.stringify(tagCounts)} zipFiles=${JSON.stringify(zipAssets.zipFileNames)} croppedImages=${zipAssets.images.length}`,
    );

    const sampleText = blocks
      .filter((b) => b.type !== 'image' && b.type !== 'chart')
      .slice(0, 12)
      .map((b) => b.text)
      .join(' ');
    const detectedLanguage = detectScriptLanguage(sampleText, filenameHintLang);
    const firstHeading = blocks.find((b) => b.type === 'heading')?.text;
    const firstVisual = blocks.find((b) => (b.type === 'image' || b.type === 'chart') && b.imageUrl)?.imageUrl;

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-vision',
      endpoint: '/doc-ai/v1/job/parse',
      latencyMs: Date.now() - started,
      jobId,
      title: firstHeading || filename.replace(/\.[^.]+$/, ''),
      language: detectedLanguage,
      detectedLanguage,
      pageCount,
      coverImage: firstVisual || undefined,
      contentType: resolvedContentType,
      blocks: blocks.length > 0 ? blocks : [{ id: 'scan-b-1', type: 'paragraph', text: rawMarkdown || 'No readable text found in document.' }],
      marginNotes,
      highlights: [],
      rawMarkdown,
    });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'Document parsing error',
    });
  }
}

export default withCredits(handler, { membersOnly: true });
