/**
 * Live External Web Search Adapter for mempa Assistant ("Outside info" opt-in).
 *
 * Provider precedence (auto-detected via env vars):
 *  1. TAVILY_API_KEY       -> Tavily Research Search API
 *  2. BRAVE_SEARCH_API_KEY -> Brave Web Search API
 *  3. SERPER_API_KEY       -> Serper (Google Search) API
 *  4. SEARXNG_URL          -> Self-hosted SearXNG JSON API
 *  5. Built-in Open Public Fallback (zero API key required):
 *     Wikipedia REST Search API + OpenAlex Academic Works API.
 *
 * Every returned citation carries a verified title, https:// URL, snippet, and provider label
 * so Assistant answers cleanly separate external sources from the user's personal library.
 */

export function getWebSearchProviderInfo() {
  if ((process.env.TAVILY_API_KEY || '').trim()) return { id: 'tavily', label: 'Tavily Web Search' };
  if ((process.env.BRAVE_SEARCH_API_KEY || '').trim()) return { id: 'brave', label: 'Brave Web Search' };
  if ((process.env.SERPER_API_KEY || '').trim()) return { id: 'serper', label: 'Serper Web Search' };
  if ((process.env.SEARXNG_URL || '').trim()) return { id: 'searxng', label: 'SearXNG Metasearch' };
  return { id: 'open-web', label: 'Open Web (Wikipedia + OpenAlex)' };
}

function stripHtml(raw) {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function rebuildOpenAlexAbstract(inv) {
  if (!inv || typeof inv !== 'object') return '';
  const words = [];
  for (const [word, positions] of Object.entries(inv)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number' && pos < 60) words[pos] = word;
    }
  }
  return words.filter(Boolean).join(' ').trim();
}

async function searchTavily(query, maxResults) {
  const apiKey = (process.env.TAVILY_API_KEY || '').trim();
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: 'basic',
      max_results: maxResults,
      include_answer: false,
    }),
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data.results) ? data.results : [])
    .filter((r) => r?.url && r?.title)
    .slice(0, maxResults)
    .map((r) => ({
      title: String(r.title).slice(0, 140),
      url: String(r.url),
      snippet: stripHtml(r.content || '').slice(0, 260),
      provider: 'Tavily',
    }));
}

async function searchBrave(query, maxResults) {
  const apiKey = (process.env.BRAVE_SEARCH_API_KEY || '').trim();
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'X-Subscription-Token': apiKey,
    },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error(`Brave HTTP ${res.status}`);
  const data = await res.json();
  const list = data?.web?.results || [];
  return list
    .filter((r) => r?.url && r?.title)
    .slice(0, maxResults)
    .map((r) => ({
      title: String(r.title).slice(0, 140),
      url: String(r.url),
      snippet: stripHtml(r.description || '').slice(0, 260),
      provider: 'Brave Search',
    }));
}

async function searchSerper(query, maxResults) {
  const apiKey = (process.env.SERPER_API_KEY || '').trim();
  const res = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-KEY': apiKey,
    },
    body: JSON.stringify({ q: query, num: maxResults }),
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error(`Serper HTTP ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data.organic) ? data.organic : [])
    .filter((r) => r?.link && r?.title)
    .slice(0, maxResults)
    .map((r) => ({
      title: String(r.title).slice(0, 140),
      url: String(r.link),
      snippet: stripHtml(r.snippet || '').slice(0, 260),
      provider: 'Serper',
    }));
}

async function searchSearxng(query, maxResults) {
  const baseUrl = (process.env.SEARXNG_URL || '').trim().replace(/\/+$/, '');
  const url = `${baseUrl}/search?q=${encodeURIComponent(query)}&format=json&language=en`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error(`SearXNG HTTP ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data.results) ? data.results : [])
    .filter((r) => r?.url && r?.title)
    .slice(0, maxResults)
    .map((r) => ({
      title: String(r.title).slice(0, 140),
      url: String(r.url),
      snippet: stripHtml(r.content || '').slice(0, 260),
      provider: 'SearXNG',
    }));
}

async function searchWikipedia(query, limit) {
  const url = `https://en.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(query)}&limit=${limit}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'mempa-assistant/1.0 (https://www.mempa.online/readloop)',
    },
    signal: AbortSignal.timeout(3800),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (Array.isArray(data.pages) ? data.pages : [])
    .filter((p) => p?.key && p?.title)
    .slice(0, limit)
    .map((p) => ({
      title: `${p.title} — Wikipedia`,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.key)}`,
      snippet: stripHtml(p.excerpt || p.description || '').slice(0, 240),
      provider: 'Wikipedia',
    }));
}

async function searchOpenAlex(query, limit) {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}&select=id,doi,display_name,publication_year,abstract_inverted_index,primary_location`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'mempa-assistant/1.0 (mailto:support@mempa.online)',
    },
    signal: AbortSignal.timeout(3800),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (Array.isArray(data.results) ? data.results : [])
    .filter((w) => w?.display_name)
    .slice(0, limit)
    .map((w) => {
      const landingUrl =
        w.doi ||
        w.primary_location?.landing_page_url ||
        w.id ||
        'https://openalex.org/';
      const yearStr = w.publication_year ? ` (${w.publication_year})` : '';
      const abstractText = rebuildOpenAlexAbstract(w.abstract_inverted_index);
      return {
        title: `${String(w.display_name).slice(0, 120)}${yearStr}`,
        url: String(landingUrl),
        snippet: (abstractText || `Peer-reviewed / scholarly work indexed in OpenAlex${yearStr}.`).slice(0, 240),
        provider: 'OpenAlex',
      };
    });
}

export async function searchExternalWeb(rawQuery, { maxResults = 4, academicFocus = false } = {}) {
  const query = String(rawQuery || '')
    .replace(/[“”"?!]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);

  const info = getWebSearchProviderInfo();
  if (!query) return { provider: info.label, results: [] };

  try {
    if (info.id === 'tavily') {
      const results = await searchTavily(query, maxResults);
      if (results.length > 0) return { provider: info.label, results };
    } else if (info.id === 'brave') {
      const results = await searchBrave(query, maxResults);
      if (results.length > 0) return { provider: info.label, results };
    } else if (info.id === 'serper') {
      const results = await searchSerper(query, maxResults);
      if (results.length > 0) return { provider: info.label, results };
    } else if (info.id === 'searxng') {
      const results = await searchSearxng(query, maxResults);
      if (results.length > 0) return { provider: info.label, results };
    }
  } catch {
    // Fall through gracefully to zero-key public knowledge APIs
  }

  // Always-available open public knowledge fallback (Wikipedia + OpenAlex)
  const [wikiSettled, oaSettled] = await Promise.allSettled([
    searchWikipedia(query, academicFocus ? 2 : 3),
    searchOpenAlex(query, academicFocus ? 3 : 2),
  ]);
  const wiki = wikiSettled.status === 'fulfilled' ? wikiSettled.value : [];
  const oa = oaSettled.status === 'fulfilled' ? oaSettled.value : [];
  const combined = academicFocus ? [...oa, ...wiki] : [...wiki, ...oa];

  return {
    provider: 'Open Web (Wikipedia + OpenAlex)',
    results: combined.slice(0, maxResults),
  };
}
