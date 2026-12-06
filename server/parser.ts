import { SERVER_CONFIG } from './config.ts';

export interface ParsedPage {
  pageNumber: number;
  text: string;
}

export interface ParsedDocumentResult {
  extractedText: string;
  pages: ParsedPage[];
  pageCount: number;
}

export interface TextChunk {
  content: string;
  pageNumber: number;
}

export async function parsePdfBuffer(buffer: Buffer): Promise<ParsedDocumentResult> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    verbosity: 0,
  });

  let pdf: Awaited<typeof loadingTask.promise> | null = null;
  try {
    pdf = await loadingTask.promise;
    const pages: ParsedPage[] = [];
    const textSegments: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();

      // Reconstruct lines using PDF item hasEOL / Y-coordinate changes so tables and sections remain intact
      const lines: string[] = [];
      let currentLine: string[] = [];
      let lastY: number | null = null;

      for (const rawItem of content.items) {
        if (!('str' in rawItem)) continue;
        const item = rawItem as { str: string; hasEOL?: boolean; transform?: number[] };
        const str = item.str;
        const y = Array.isArray(item.transform) && item.transform.length >= 6 ? item.transform[5] : null;

        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4 && currentLine.length > 0) {
          lines.push(currentLine.join(' ').replace(/[ \t]+/g, ' ').trim());
          currentLine = [];
        }

        if (str.trim().length > 0) {
          currentLine.push(str);
        }
        if (y !== null) lastY = y;

        if (item.hasEOL && currentLine.length > 0) {
          lines.push(currentLine.join(' ').replace(/[ \t]+/g, ' ').trim());
          currentLine = [];
          lastY = null;
        }
      }

      if (currentLine.length > 0) {
        lines.push(currentLine.join(' ').replace(/[ \t]+/g, ' ').trim());
      }

      const pageText = lines.filter((l) => l.length > 0).join('\n').trim();
      if (pageText.length > 0) {
        pages.push({ pageNumber: pageNum, text: pageText });
        textSegments.push(`[Page ${pageNum}]\n${pageText}`);
      }
    }

    const combined = textSegments.join('\n\n').slice(0, SERVER_CONFIG.maxTextChars).trim();
    if (!combined || pages.length === 0) {
      const err = new Error(
        'Could not extract readable text from this PDF. Please ensure the PDF contains selectable text rather than scanned images only.',
      );
      (err as Error & { status?: number }).status = 422;
      throw err;
    }

    return {
      extractedText: combined,
      pages,
      pageCount: Math.max(1, pdf.numPages),
    };
  } catch (err) {
    if (err instanceof Error && 'status' in err && typeof (err as { status?: unknown }).status === 'number') {
      throw err;
    }
    const detail = err instanceof Error ? err.message : 'Invalid PDF file';
    const parseErr = new Error(`Failed to read PDF file (${detail}).`);
    (parseErr as Error & { status?: number }).status = 422;
    throw parseErr;
  } finally {
    const cleanable = pdf as unknown as { destroy?: () => Promise<void> } | null;
    if (cleanable && typeof cleanable.destroy === 'function') {
      await cleanable.destroy().catch(() => undefined);
    }
  }
}

export function parsePlainText(rawText: string): ParsedDocumentResult {
  const normalized = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .slice(0, SERVER_CONFIG.maxTextChars)
    .trim();

  if (!normalized) {
    const err = new Error('Document text cannot be empty.');
    (err as Error & { status?: number }).status = 422;
    throw err;
  }

  // Detect explicit page markers: [Page 2], [Page 2 of 5], [p. 2], --- Page 2 ---, ## Page 2
  const pageRegex =
    /(?:^|\n)[ \t]*(?:\[Page\s+(\d+)(?:\s+of\s+\d+)?\]|\[p\.?\s*(\d+)\]|[-=]{2,}\s*Page\s+(\d+)\s*[-=]{2,}|#{1,3}\s*Page\s+(\d+)\b[^\n]*)/gi;
  const matches = [...normalized.matchAll(pageRegex)];

  if (matches.length > 0) {
    const pages: ParsedPage[] = [];

    const firstMatchIdx = matches[0].index ?? 0;
    if (firstMatchIdx > 0) {
      const preamble = normalized.slice(0, firstMatchIdx).trim();
      if (preamble) {
        pages.push({ pageNumber: 1, text: preamble });
      }
    }

    for (let i = 0; i < matches.length; i++) {
      const start = (matches[i].index ?? 0) + matches[i][0].length;
      const end =
        i + 1 < matches.length ? (matches[i + 1].index ?? normalized.length) : normalized.length;
      const pageNumStr = matches[i][1] || matches[i][2] || matches[i][3] || matches[i][4];
      const pageNumber = Number(pageNumStr) || i + 1;
      const text = normalized.slice(start, end).trim();
      if (text) {
        const existingSamePage = pages.find((p) => p.pageNumber === pageNumber);
        if (existingSamePage) {
          existingSamePage.text = `${existingSamePage.text}\n\n${text}`;
        } else {
          pages.push({ pageNumber, text });
        }
      }
    }

    if (pages.length > 0) {
      return {
        extractedText: normalized,
        pages,
        pageCount: Math.max(pages.length, ...pages.map((p) => p.pageNumber)),
      };
    }
  }

  // Fallback: detect form-feed (\f) page breaks if present
  if (normalized.includes('\f')) {
    const rawPages = normalized
      .split('\f')
      .map((p) => p.trim())
      .filter(Boolean);
    if (rawPages.length > 1) {
      const pages = rawPages.map((text, idx) => ({ pageNumber: idx + 1, text }));
      return {
        extractedText: pages.map((p) => `[Page ${p.pageNumber}]\n${p.text}`).join('\n\n'),
        pages,
        pageCount: pages.length,
      };
    }
  }

  return {
    extractedText: normalized,
    pages: [{ pageNumber: 1, text: normalized }],
    pageCount: 1,
  };
}

export function chunkPages(pages: ParsedPage[], targetSize = 950, overlap = 180): TextChunk[] {
  const chunks: TextChunk[] = [];
  const maxTotalChunks = 240;

  for (const page of pages) {
    const text = page.text.trim();
    if (!text) continue;

    if (text.length <= targetSize) {
      chunks.push({ content: text, pageNumber: page.pageNumber });
      continue;
    }

    let cursor = 0;
    while (cursor < text.length && chunks.length < maxTotalChunks) {
      let end = Math.min(cursor + targetSize, text.length);
      if (end < text.length) {
        const lastBoundary = Math.max(
          text.lastIndexOf('\n\n', end),
          text.lastIndexOf('\n', end),
          text.lastIndexOf('. ', end),
        );
        if (lastBoundary > cursor + targetSize * 0.45) {
          end = lastBoundary + 1;
        }
      }
      const slice = text.slice(cursor, end).trim();
      if (slice.length > 15) {
        chunks.push({ content: slice, pageNumber: page.pageNumber });
      }
      if (end >= text.length) break;
      cursor = Math.max(end - overlap, cursor + 120);
    }
  }

  return chunks;
}

/**
 * Resolves the most likely pageNumber for an extracted decision, problem, solution, or excerpt
 * using multi-window substring matching and IDF-weighted token overlap across parsed pages.
 */
export function findBestPageNumber(
  snippet: string,
  pages: ParsedPage[],
  secondaryHint = '',
): number {
  if (!pages.length) return 1;
  const normalizeSpaces = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const cleanPrimary = normalizeSpaces(snippet);
  const cleanSecondary = normalizeSpaces(secondaryHint);
  if (!cleanPrimary && !cleanSecondary) return pages[0].pageNumber || 1;

  const normalizedPages = pages.map((p) => ({
    pageNumber: p.pageNumber,
    lower: normalizeSpaces(p.text),
  }));

  // 1. Direct substring match across multiple windows (start & middle) of primary snippet, then secondary hint
  const probes: string[] = [];
  for (const text of [cleanPrimary, cleanSecondary]) {
    if (!text) continue;
    if (text.length >= 14) {
      probes.push(text.slice(0, 64));
      if (text.length > 80) {
        const mid = Math.floor(text.length / 2) - 24;
        probes.push(text.slice(Math.max(0, mid), Math.max(0, mid) + 48));
      }
    }
  }
  for (const probe of probes) {
    if (probe.length < 14) continue;
    for (const p of normalizedPages) {
      if (p.lower.includes(probe)) {
        return p.pageNumber;
      }
    }
  }

  // 2. IDF-weighted token overlap across pages (prioritizes rare terms, numbers, and dates)
  const combined = `${cleanPrimary} ${cleanSecondary}`.trim();
  const tokens = Array.from(
    new Set(combined.split(/[^a-z0-9-]+/).filter((t) => t.length >= 3)),
  );
  if (tokens.length === 0) return pages[0].pageNumber || 1;

  const totalPages = normalizedPages.length;
  const weights = tokens.map((tok) => {
    const pageFreq = normalizedPages.reduce(
      (acc, p) => (p.lower.includes(tok) ? acc + 1 : acc),
      0,
    );
    const idf = Math.log(1 + totalPages / Math.max(1, pageFreq));
    const specificityBoost = /\d/.test(tok) || tok.includes('-') ? 1.8 : 1.0;
    return { tok, weight: idf * specificityBoost };
  });

  let bestPage = pages[0].pageNumber || 1;
  let bestScore = -1;
  for (const p of normalizedPages) {
    let score = 0;
    for (const { tok, weight } of weights) {
      if (p.lower.includes(tok)) {
        score += weight;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestPage = p.pageNumber;
    }
  }

  return bestPage;
}
