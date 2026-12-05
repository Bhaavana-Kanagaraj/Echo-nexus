import { chunkPages, findBestPageNumber, parsePlainText, type ParsedPage } from './parser.ts';
import { cosineSimilarity, type AnalyzedQuery, type QueryFacet } from './intelligence.ts';
import type {
  DecisionRecord,
  KnowledgeUnit,
  ScopeMismatchInfo,
  VaultDocument,
} from '../src/types/echo.ts';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'were', 'was',
  'are', 'have', 'has', 'had', 'been', 'will', 'would', 'could', 'should',
  'about', 'there', 'their', 'which', 'when', 'where', 'what', 'how', 'why',
  'who', 'not', 'but', 'all', 'any', 'can', 'our', 'your', 'they', 'them',
  'then', 'than', 'also', 'only', 'over', 'under', 'during', 'using', 'used',
  'after', 'before', 'does', 'did', 'tell', 'show', 'explain', 'give', 'find',
  'compare', 'contrast', 'between', 'both', 'each', 'project', 'projects',
]);

function normalizeForMatch(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function stemToken(token: string): string {
  if (token.length <= 4) return token;
  return token
    .replace(/(ingly|edly|ation|ment|ness|ities|ity|ies|ing|ed|es|s)$/i, '')
    .slice(0, 12) || token;
}

export function tokenizeQuery(text: string): string[] {
  return normalizeForMatch(text)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function extractQueryPhrases(query: string): {
  quotedPhrases: string[];
  multiWordPhrases: string[];
  dates: string[];
  acronyms: string[];
} {
  const quotedPhrases: string[] = [];
  const quoteRegex = /"([^"]{4,120})"|'([^']{4,120})'/g;
  for (const m of query.matchAll(quoteRegex)) {
    const inner = normalizeForMatch(m[1] || m[2] || '');
    if (inner.split(' ').length >= 2) {
      quotedPhrases.push(inner);
    }
  }

  const dates = Array.from(new Set(query.match(/\b\d{4}-\d{2}-\d{2}\b/g) || []));
  const acronyms = Array.from(new Set(query.match(/\b[A-Z]{2,8}\b/g) || []));

  // Also capture contiguous 3-word and 2-word non-stopword sequences as phrase candidates
  const tokens = tokenizeQuery(query);
  const multiWordPhrases: string[] = [];
  for (let i = 0; i <= tokens.length - 3; i++) {
    multiWordPhrases.push(`${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`);
  }
  for (let i = 0; i <= tokens.length - 2; i++) {
    multiWordPhrases.push(`${tokens[i]} ${tokens[i + 1]}`);
  }

  return {
    quotedPhrases: Array.from(new Set(quotedPhrases)),
    multiWordPhrases: Array.from(new Set(multiWordPhrases)),
    dates,
    acronyms,
  };
}

/**
 * Deterministically identifies every workspace project explicitly mentioned in the query
 * (and optional conversation history when pronoun resolution is needed).
 */
export function extractMentionedProjects(
  question: string,
  availableProjects: string[],
  historyText = '',
): string[] {
  const uniqueProjects = Array.from(
    new Set(availableProjects.map((p) => p.trim()).filter(Boolean)),
  ).sort((a, b) => b.length - a.length);

  const matchInText = (text: string): string[] => {
    const matched: string[] = [];
    for (const proj of uniqueProjects) {
      const escaped = proj.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(text)) {
        matched.push(proj);
      }
    }
    return matched;
  };

  const direct = matchInText(question);
  if (direct.length > 0 || !historyText) {
    return direct;
  }
  return matchInText(historyText);
}

/**
 * Identifies requested analytical dimensions/facets from natural language questions.
 */
export function detectRequestedFacets(query: string): QueryFacet[] {
  const facets: QueryFacet[] = [];
  if (/\b(root\s*causes?|causes?|caused|triggers?|triggered|failures?|outages?|incidents?|problems?|issues?|bottlenecks?|why\s+did)\b/i.test(query)) {
    facets.push('root_cause');
  }
  if (/\b(remediat(?:e|ion|ions)?|mitigat(?:e|ion|ions)?|solutions?|fixes?|fixed|resolve[ds]?|resolution|actions?|workarounds?|patches?|prevent(?:ed|ion)?)\b/i.test(query)) {
    facets.push('remediation');
  }
  if (/\b(decisions?|decided|adopt(?:ed)?|standardiz(?:ed)?|mandat(?:ed)?|adr|policy|policies|choices?|chosen)\b/i.test(query)) {
    facets.push('decision');
  }
  if (/\b(reason(?:ing)?|rationale|why|trade-?offs?|alternatives?|justif(?:y|ication))\b/i.test(query)) {
    facets.push('reasoning');
  }
  if (/\b(outcomes?|results?|impacts?|lessons?|learnings?|aftermath|metrics?|recovery|effects?|status)\b/i.test(query)) {
    facets.push('outcome');
  }
  if (/\b(timeline|chronolog|sequence|dates?|when|history|evolved)\b/i.test(query)) {
    facets.push('timeline');
  }
  if (/\b(compar(?:e|ison|ing)|contrast|versus|vs\.?|differ(?:ences?|ent)?|similarit(?:y|ies)|both)\b/i.test(query)) {
    facets.push('comparison');
  }
  if (/\b(summar(?:y|ize)|overview|recap)\b/i.test(query)) {
    facets.push('summary');
  }
  return Array.from(new Set(facets));
}

export function unitMatchesFacet(unit: KnowledgeUnit, facet: QueryFacet): boolean {
  const text = unit.content || '';
  switch (facet) {
    case 'root_cause':
      return (
        unit.unitType === 'problem' ||
        /\b(root\s*cause|caused\s+by|triggered\s+by|outage|incident|exhaustion|bottleneck|failure|timeout|spike|defect|bug|saturated|cascade)\b/i.test(
          text,
        )
      );
    case 'remediation':
      return (
        unit.unitType === 'solution' ||
        /\b(remediat|mitigat|resolution|resolved|fixed|fix\b|switched\s+to|migrated|implemented|configured|rollback|capped|pooling|pooled|backoff|circuit\s+breaker|workaround|patch|action\s+item)\b/i.test(
          text,
        )
      );
    case 'decision':
      return (
        unit.unitType === 'decision' ||
        /\b(decision(?:\s+record)?|decided|adopt(?:ed)?|approved|mandat(?:ed)?|standardiz(?:ed)?|adr|architecture\s+decision|policy|chosen)\b/i.test(
          text,
        )
      );
    case 'reasoning':
      return (
        unit.unitType === 'decision' ||
        /\b(reasoning|rationale|trade-?off|because|alternative|rejected|chosen\s+over|instead\s+of|why)\b/i.test(
          text,
        )
      );
    case 'outcome':
      return /\b(outcome|result|impact|lesson|recovered|stabiliz|reduced|improved|eliminated|prevented|verified|post-fix|sla|slo|zero\s+downtime|dropped\s+to)\b/i.test(
        text,
      );
    default:
      return true;
  }
}

/**
 * Ensures retrieval strictly reflects currently active (non-deleted) completed documents,
 * syncs authoritative document metadata, repairs incomplete/missing page chunks, and
 * ensures every DecisionRecord has a searchable 'decision' unit with accurate pageNumber.
 */
export function augmentUnitsWithStoredDecisionsAndPages(params: {
  units: KnowledgeUnit[];
  documents: VaultDocument[];
  decisions: DecisionRecord[];
}): KnowledgeUnit[] {
  const pagesByDocId = new Map<string, ParsedPage[]>();
  const docMap = new Map<string, VaultDocument>();

  for (const docItem of params.documents) {
    if (
      docItem.processingStatus &&
      docItem.processingStatus !== 'completed' &&
      docItem.processingStatus !== 'awaiting_ai'
    ) {
      continue;
    }
    docMap.set(docItem.id, docItem);
    if (docItem.extractedText) {
      try {
        const parsed = parsePlainText(docItem.extractedText);
        pagesByDocId.set(docItem.id, parsed.pages);
      } catch {
        // ignore empty/unparseable document text
      }
    }
  }

  // Guard against stale/orphaned units from deleted documents and sync latest metadata
  const result: KnowledgeUnit[] = params.units
    .filter((u) => docMap.has(u.documentId))
    .map((u) => {
      const activeDoc = docMap.get(u.documentId)!;
      return {
        ...u,
        documentTitle: activeDoc.title,
        projectName: activeDoc.projectName,
        documentType: activeDoc.documentType,
        contentDate: activeDoc.contentDate,
      };
    });

  // Check character coverage per (documentId, pageNumber) and synthesize missing chunks cleanly
  const chunkCharsByDocPage = new Map<string, number>();
  for (const u of result) {
    if (u.unitType !== 'chunk') continue;
    const key = `${u.documentId}::${u.pageNumber || 1}`;
    chunkCharsByDocPage.set(key, (chunkCharsByDocPage.get(key) || 0) + (u.content?.length || 0));
  }

  for (const [docId, pages] of pagesByDocId.entries()) {
    const docItem = docMap.get(docId);
    if (!docItem) continue;
    for (const page of pages) {
      const trimmedPage = page.text.trim();
      if (trimmedPage.length <= 15) continue;
      const key = `${docId}::${page.pageNumber}`;
      const existingChars = chunkCharsByDocPage.get(key) || 0;
      if (existingChars < Math.min(trimmedPage.length * 0.65, 600)) {
        const synthesizedChunks = chunkPages([page]);
        synthesizedChunks.forEach((ch, idx) => {
          result.push({
            id: `synth_chunk_${docId}_p${page.pageNumber}_${idx}`,
            workspaceId: docItem.workspaceId,
            ownerId: docItem.ownerId,
            documentId: docId,
            documentTitle: docItem.title,
            projectName: docItem.projectName,
            documentType: docItem.documentType,
            contentDate: docItem.contentDate,
            unitType: 'chunk',
            content: ch.content.slice(0, 7800),
            pageNumber: ch.pageNumber,
            embedding: [],
          });
        });
      }
    }
  }

  // Ensure every active DecisionRecord has a searchable 'decision' unit with accurate pageNumber
  const existingDecisionUnits = result.filter((u) => u.unitType === 'decision');
  for (const dec of params.decisions) {
    const activeDoc = docMap.get(dec.documentId);
    if (!activeDoc) continue;

    const alreadyIndexed = existingDecisionUnits.some(
      (u) =>
        u.documentId === dec.documentId &&
        u.content.toLowerCase().includes(dec.title.slice(0, 40).toLowerCase()),
    );
    if (alreadyIndexed) continue;

    const pages = pagesByDocId.get(dec.documentId) || [];
    const pageNumber =
      pages.length > 0
        ? findBestPageNumber(dec.excerpt || dec.title, pages, dec.reasoning || dec.title)
        : 1;
    const content = [
      `Decision Record (${dec.decisionDate}) — ${activeDoc.projectName}`,
      `Decision: ${dec.title}`,
      dec.reasoning ? `Reasoning: ${dec.reasoning}` : '',
      dec.excerpt ? `Excerpt: ${dec.excerpt}` : '',
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 7800);

    result.push({
      id: `synth_dec_${dec.id}`,
      workspaceId: dec.workspaceId,
      ownerId: dec.ownerId,
      documentId: dec.documentId,
      documentTitle: activeDoc.title,
      projectName: activeDoc.projectName,
      documentType: 'decision',
      contentDate: dec.decisionDate,
      unitType: 'decision',
      content,
      pageNumber,
      embedding: [],
    });
  }

  return result;
}

export interface RankedKnowledgeUnit extends KnowledgeUnit {
  score: number;
  sem: number;
  lex: number;
  phraseBoost: number;
}

export function scoreKnowledgeUnits(params: {
  queryVariants: string[];
  queryVector: number[];
  units: KnowledgeUnit[];
  requestedFacets?: QueryFacet[];
}): RankedKnowledgeUnit[] {
  const combinedQueryText = params.queryVariants.join(' ');
  const facets = params.requestedFacets && params.requestedFacets.length > 0
    ? params.requestedFacets
    : detectRequestedFacets(combinedQueryText);

  const isDecisionIntent =
    facets.includes('decision') ||
    facets.includes('reasoning') ||
    /\b(decision|decisions|decided|adopt|adopted|record|mandate|standardize|rationale|why)\b/i.test(
      combinedQueryText,
    );
  const isRemediationIntent = facets.includes('remediation');
  const isRootCauseIntent = facets.includes('root_cause');
  const isOutcomeIntent = facets.includes('outcome');

  // Precompute normalized phrases and tokens across query variants
  const allQuoted = new Set<string>();
  const allMultiWord = new Set<string>();
  const allDates = new Set<string>();
  const allAcronyms = new Set<string>();
  const allTokens = new Set<string>();

  for (const q of params.queryVariants) {
    const { quotedPhrases, multiWordPhrases, dates, acronyms } = extractQueryPhrases(q);
    quotedPhrases.forEach((p) => allQuoted.add(p));
    multiWordPhrases.forEach((p) => allMultiWord.add(p));
    dates.forEach((d) => allDates.add(d));
    acronyms.forEach((a) => allAcronyms.add(a));
    tokenizeQuery(q).forEach((t) => allTokens.add(t));
  }

  const queryTokenList = Array.from(allTokens);
  const queryStemList = queryTokenList.map(stemToken);

  const scored: RankedKnowledgeUnit[] = params.units.map((unit) => {
    const hasEmbedding =
      Array.isArray(unit.embedding) &&
      unit.embedding.length === params.queryVector.length &&
      params.queryVector.length > 0;
    const sem = hasEmbedding ? Math.max(0, cosineSimilarity(params.queryVector, unit.embedding)) : 0;

    const fullText = `${unit.documentTitle} ${unit.projectName} ${unit.contentDate} ${unit.content}`;
    const normFull = normalizeForMatch(fullText);
    const normWords = new Set(normFull.split(' '));
    const normStems = new Set(Array.from(normWords).map(stemToken));

    let matched = 0;
    for (let i = 0; i < queryTokenList.length; i++) {
      const tok = queryTokenList[i];
      const st = queryStemList[i];
      if (normWords.has(tok) || normStems.has(st) || normFull.includes(tok)) {
        matched++;
      }
    }
    const lex = queryTokenList.length > 0 ? matched / queryTokenList.length : 0;

    let phraseBoost = 0;
    for (const qp of allQuoted) {
      if (normFull.includes(qp)) {
        phraseBoost = Math.max(phraseBoost, 0.48);
      }
    }
    for (const mp of allMultiWord) {
      if (normFull.includes(mp)) {
        const wc = mp.split(' ').length;
        phraseBoost = Math.max(phraseBoost, wc >= 3 ? 0.42 : 0.2);
      }
    }
    for (const dt of allDates) {
      if (fullText.includes(dt)) {
        phraseBoost = Math.max(phraseBoost, 0.28);
      }
    }
    for (const acr of allAcronyms) {
      if (new RegExp(`\\b${acr}\\b`).test(fullText)) {
        phraseBoost = Math.max(phraseBoost, 0.22);
      }
    }

    let facetBoost = 0;
    if (isDecisionIntent && unitMatchesFacet(unit, 'decision')) {
      facetBoost += unit.unitType === 'decision' ? 0.14 : 0.08;
    }
    if (isRemediationIntent && unitMatchesFacet(unit, 'remediation')) {
      facetBoost += unit.unitType === 'solution' ? 0.14 : 0.07;
    }
    if (isRootCauseIntent && unitMatchesFacet(unit, 'root_cause')) {
      facetBoost += unit.unitType === 'problem' ? 0.12 : 0.06;
    }
    if (isOutcomeIntent && unitMatchesFacet(unit, 'outcome')) {
      facetBoost += 0.06;
    }
    facetBoost = Math.min(0.24, facetBoost);

    const baseScore = hasEmbedding
      ? sem * 0.65 + lex * 0.25 + phraseBoost + facetBoost
      : lex * 0.55 + phraseBoost * 1.15 + facetBoost;

    return {
      ...unit,
      score: Number(baseScore.toFixed(5)),
      sem: Number(sem.toFixed(5)),
      lex: Number(lex.toFixed(5)),
      phraseBoost: Number(phraseBoost.toFixed(5)),
    };
  });

  return scored.sort((a, b) => b.score - a.score);
}

function unitTypePriority(unitType: KnowledgeUnit['unitType']): number {
  if (unitType === 'decision') return 4;
  if (unitType === 'solution') return 3;
  if (unitType === 'chunk') return 2;
  return 1;
}

function tokenOverlapRatio(a: string, b: string): number {
  const tokensA = new Set(tokenizeQuery(a));
  const tokensB = new Set(tokenizeQuery(b));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let shared = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) shared++;
  }
  const minSize = Math.min(tokensA.size, tokensB.size);
  return minSize === 0 ? 0 : shared / minSize;
}

export function deduplicateRankedUnits(
  ranked: RankedKnowledgeUnit[],
  options?: { permissiveThreshold?: boolean },
): RankedKnowledgeUnit[] {
  const relevant = options?.permissiveThreshold
    ? ranked.filter((u) => u.phraseBoost >= 0.1 || u.sem >= 0.22 || u.lex >= 0.25 || u.score >= 0.18)
    : ranked.filter((u) => u.phraseBoost >= 0.18 || u.sem >= 0.3 || u.lex >= 0.42 || u.score >= 0.3);

  const deduped: RankedKnowledgeUnit[] = [];
  const seenNormalized = new Set<string>();

  for (const candidate of relevant) {
    const norm = normalizeForMatch(candidate.content);
    if (!norm || seenNormalized.has(norm)) continue;

    const duplicateIdx = deduped.findIndex((existing) => {
      if (existing.documentId !== candidate.documentId) return false;
      if ((existing.pageNumber || 1) !== (candidate.pageNumber || 1)) return false;
      return tokenOverlapRatio(existing.content, candidate.content) >= 0.82;
    });

    if (duplicateIdx >= 0) {
      const existing = deduped[duplicateIdx];
      const candidateWins =
        candidate.score > existing.score + 0.03 ||
        (Math.abs(candidate.score - existing.score) <= 0.03 &&
          unitTypePriority(candidate.unitType) > unitTypePriority(existing.unitType));
      if (candidateWins) {
        deduped[duplicateIdx] = candidate;
      }
      continue;
    }

    seenNormalized.add(norm);
    deduped.push(candidate);
  }

  return deduped;
}

export function deduplicateAndSelectTopUnits(
  ranked: RankedKnowledgeUnit[],
  options?: { maxUnits?: number; maxPerDocFirstPass?: number },
): RankedKnowledgeUnit[] {
  const maxUnits = options?.maxUnits ?? 12;
  const maxPerDocFirstPass = options?.maxPerDocFirstPass ?? 5;
  const deduped = deduplicateRankedUnits(ranked);

  // Ensure cross-document diversity on first pass so no single document crowds out others
  const selected: RankedKnowledgeUnit[] = [];
  const deferred: RankedKnowledgeUnit[] = [];
  const countByDoc = new Map<string, number>();

  for (const unit of deduped) {
    const count = countByDoc.get(unit.documentId) || 0;
    if (count < maxPerDocFirstPass) {
      selected.push(unit);
      countByDoc.set(unit.documentId, count + 1);
    } else {
      deferred.push(unit);
    }
    if (selected.length >= maxUnits) break;
  }

  for (const unit of deferred) {
    if (selected.length >= maxUnits) break;
    selected.push(unit);
  }

  return selected;
}

export interface SubQueryInput {
  query: string;
  queryVector?: number[];
  targetProject?: string;
  facets?: QueryFacet[];
}

function selectFacetDiversePoolForSubset(params: {
  rankedSubset: RankedKnowledgeUnit[];
  requestedFacets: QueryFacet[];
  budget: number;
  alreadySelectedIds: Set<string>;
}): RankedKnowledgeUnit[] {
  const deduped = deduplicateRankedUnits(params.rankedSubset, { permissiveThreshold: true });
  const picked: RankedKnowledgeUnit[] = [];
  const localSeen = new Set<string>();

  const tryPick = (unit: RankedKnowledgeUnit): boolean => {
    if (params.alreadySelectedIds.has(unit.id) || localSeen.has(unit.id)) return false;
    // Avoid adding an exact text duplicate already chosen
    const norm = normalizeForMatch(unit.content);
    for (const existing of picked) {
      if (
        existing.documentId === unit.documentId &&
        (existing.pageNumber || 1) === (unit.pageNumber || 1) &&
        tokenOverlapRatio(existing.content, unit.content) >= 0.82
      ) {
        return false;
      }
      if (normalizeForMatch(existing.content) === norm) return false;
    }
    localSeen.add(unit.id);
    picked.push(unit);
    return true;
  };

  // 1. Guarantee representation for each requested analytical facet (root_cause, remediation, decision, reasoning, outcome)
  const coreFacets = params.requestedFacets.filter((f) =>
    ['root_cause', 'remediation', 'decision', 'reasoning', 'outcome'].includes(f),
  );
  for (const facet of coreFacets) {
    if (picked.length >= params.budget) break;
    const match = deduped.find(
      (u) => !localSeen.has(u.id) && !params.alreadySelectedIds.has(u.id) && unitMatchesFacet(u, facet),
    );
    if (match) tryPick(match);
  }

  // 2. Guarantee page diversity across documents in this project/subset before stacking same page
  const seenPages = new Set(picked.map((u) => `${u.documentId}::${u.pageNumber || 1}`));
  for (const u of deduped) {
    if (picked.length >= params.budget) break;
    const pageKey = `${u.documentId}::${u.pageNumber || 1}`;
    if (!seenPages.has(pageKey) && tryPick(u)) {
      seenPages.add(pageKey);
    }
  }

  // 3. Fill remaining budget by highest ranked score
  for (const u of deduped) {
    if (picked.length >= params.budget) break;
    tryPick(u);
  }

  return picked;
}

/**
 * Performs balanced, facet-aware multi-project & multi-subquery retrieval with dynamic limits.
 * Ensures complex comparisons (e.g., Project A vs Project B) retrieve sufficient root causes,
 * remediations, decisions, outcomes, and reasoning for EACH project independently.
 */
export function retrieveBalancedEvidence(params: {
  units: KnowledgeUnit[];
  globalRanked: RankedKnowledgeUnit[];
  mentionedProjects: string[];
  requestedFacets: QueryFacet[];
  subQueries: SubQueryInput[];
  fallbackQueryVector: number[];
  projectFilter: string;
  excludeUnitIds?: Set<string>;
  maxUnitsOverride?: number;
}): RankedKnowledgeUnit[] {
  const excluded = params.excludeUnitIds ?? new Set<string>();
  const activeFacets: QueryFacet[] =
    params.requestedFacets.length > 0
      ? params.requestedFacets
      : ['root_cause', 'remediation', 'decision'];

  const isMultiProject = params.mentionedProjects.length >= 2;
  const isComplexQuery =
    isMultiProject ||
    params.subQueries.length >= 2 ||
    activeFacets.filter((f) => ['root_cause', 'remediation', 'decision', 'reasoning', 'outcome'].includes(f))
      .length >= 3;

  // Dynamically scale retrieval budget for multi-project comparisons or multi-facet queries
  const dynamicMaxUnits =
    params.maxUnitsOverride ??
    (isMultiProject
      ? Math.min(26, Math.max(18, params.mentionedProjects.length * 8 + activeFacets.length * 2))
      : isComplexQuery
        ? 18
        : 12);

  const selected: RankedKnowledgeUnit[] = [];
  const selectedIds = new Set<string>(excluded);

  // Build per-project independent pools when projects are mentioned (or All Projects multi-project)
  const perProjectPools: RankedKnowledgeUnit[][] = [];
  if (params.mentionedProjects.length > 0) {
    const perProjectBudget = Math.max(
      5,
      Math.ceil(dynamicMaxUnits / params.mentionedProjects.length) + 1,
    );

    for (const proj of params.mentionedProjects) {
      const projUnits = params.units.filter(
        (u) => u.projectName.toLowerCase() === proj.toLowerCase() && !selectedIds.has(u.id),
      );
      if (projUnits.length === 0) continue;

      const matchingSubQueries = params.subQueries.filter(
        (sq) => sq.targetProject && sq.targetProject.toLowerCase() === proj.toLowerCase(),
      );
      const subQueryTexts =
        matchingSubQueries.length > 0
          ? matchingSubQueries.map((sq) => sq.query)
          : [
              `${proj} ${activeFacets.map((f) => f.replace('_', ' ')).join(' ')} solution decision root cause reasoning`,
            ];
      const subVector =
        matchingSubQueries.find((sq) => sq.queryVector && sq.queryVector.length > 0)?.queryVector ||
        params.fallbackQueryVector;

      const projRanked = scoreKnowledgeUnits({
        queryVariants: subQueryTexts,
        queryVector: subVector,
        units: projUnits,
        requestedFacets: activeFacets,
      });

      const projPicked = selectFacetDiversePoolForSubset({
        rankedSubset: projRanked,
        requestedFacets: activeFacets,
        budget: perProjectBudget,
        alreadySelectedIds: selectedIds,
      });

      if (projPicked.length > 0) {
        perProjectPools.push(projPicked);
      }
    }
  }

  // Round-robin interleave across projects so Project A never crowds out Project B
  if (perProjectPools.length > 0) {
    let cursor = 0;
    let addedInRound = true;
    while (addedInRound && selected.length < dynamicMaxUnits) {
      addedInRound = false;
      for (const pool of perProjectPools) {
        if (cursor < pool.length && selected.length < dynamicMaxUnits) {
          const unit = pool[cursor];
          if (!selectedIds.has(unit.id)) {
            selected.push(unit);
            selectedIds.add(unit.id);
          }
          addedInRound = true;
        }
      }
      cursor++;
    }
  }

  // Also execute topic/entity subQueries (non-project-specific or supplementary)
  for (const sq of params.subQueries) {
    if (selected.length >= dynamicMaxUnits) break;
    if (sq.targetProject && params.mentionedProjects.some((p) => p.toLowerCase() === sq.targetProject!.toLowerCase())) {
      continue;
    }
    const candidateUnits = params.units.filter((u) => !selectedIds.has(u.id));
    if (candidateUnits.length === 0) break;

    const sqRanked = scoreKnowledgeUnits({
      queryVariants: [sq.query],
      queryVector: sq.queryVector || params.fallbackQueryVector,
      units: candidateUnits,
      requestedFacets: sq.facets && sq.facets.length > 0 ? sq.facets : activeFacets,
    });
    const sqPicked = selectFacetDiversePoolForSubset({
      rankedSubset: sqRanked,
      requestedFacets: sq.facets && sq.facets.length > 0 ? sq.facets : activeFacets,
      budget: Math.min(4, dynamicMaxUnits - selected.length),
      alreadySelectedIds: selectedIds,
    });
    for (const u of sqPicked) {
      if (selected.length >= dynamicMaxUnits) break;
      if (!selectedIds.has(u.id)) {
        selected.push(u);
        selectedIds.add(u.id);
      }
    }
  }

  // Fill any remaining capacity using global balanced deduplicated selection
  if (selected.length < dynamicMaxUnits) {
    const remainingGlobal = deduplicateAndSelectTopUnits(
      params.globalRanked.filter((u) => !selectedIds.has(u.id)),
      {
        maxUnits: dynamicMaxUnits - selected.length,
        maxPerDocFirstPass: params.projectFilter === 'ALL' ? 5 : 8,
      },
    );
    for (const u of remainingGlobal) {
      if (selected.length >= dynamicMaxUnits) break;
      if (!selectedIds.has(u.id)) {
        selected.push(u);
        selectedIds.add(u.id);
      }
    }
  }

  return selected;
}

/**
 * Checks whether any mentioned project is missing a requested facet (e.g., remediation or decision)
 * in the current evidence pool while the underlying workspace pool still has candidate units for it.
 */
export function findUncoveredProjectFacets(params: {
  selectedUnits: RankedKnowledgeUnit[];
  allScopedUnits: KnowledgeUnit[];
  mentionedProjects: string[];
  requestedFacets: QueryFacet[];
}): Array<{ projectName: string; missingFacets: QueryFacet[] }> {
  const coreFacets = params.requestedFacets.filter((f) =>
    ['root_cause', 'remediation', 'decision', 'reasoning', 'outcome'].includes(f),
  );
  if (coreFacets.length === 0 || params.mentionedProjects.length === 0) return [];

  const selectedIds = new Set(params.selectedUnits.map((u) => u.id));
  const gaps: Array<{ projectName: string; missingFacets: QueryFacet[] }> = [];

  for (const proj of params.mentionedProjects) {
    const selectedForProj = params.selectedUnits.filter(
      (u) => u.projectName.toLowerCase() === proj.toLowerCase(),
    );
    const unselectedForProj = params.allScopedUnits.filter(
      (u) => u.projectName.toLowerCase() === proj.toLowerCase() && !selectedIds.has(u.id),
    );
    if (unselectedForProj.length === 0) continue;

    const missingFacets: QueryFacet[] = [];
    for (const facet of coreFacets) {
      const coveredInSelected = selectedForProj.some((u) => unitMatchesFacet(u, facet));
      const existsInRemaining = unselectedForProj.some((u) => unitMatchesFacet(u, facet));
      if (!coveredInSelected && existsInRemaining) {
        missingFacets.push(facet);
      }
    }

    if (missingFacets.length > 0 || (selectedForProj.length < 3 && unselectedForProj.length > 0)) {
      gaps.push({
        projectName: proj,
        missingFacets: missingFacets.length > 0 ? missingFacets : coreFacets,
      });
    }
  }

  return gaps;
}

export function detectScopeMismatch(params: {
  question: string;
  projectFilter: string;
  availableProjects: string[];
  scopedRanked: RankedKnowledgeUnit[];
  allRanked: RankedKnowledgeUnit[];
}): ScopeMismatchInfo | null {
  if (!params.projectFilter || params.projectFilter === 'ALL') {
    return null;
  }

  const lowerQuestion = params.question.toLowerCase();
  const otherProjects = params.availableProjects.filter(
    (p) => p.toLowerCase() !== params.projectFilter.toLowerCase(),
  );

  // 1. Check if the user explicitly asked about another project by name
  const explicitlyNamedProject = otherProjects.find((proj) => {
    const escaped = proj.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(lowerQuestion);
  });

  const selectedProjectAlsoNamed = new RegExp(
    `\\b${params.projectFilter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
    'i',
  ).test(lowerQuestion);

  const bestScoped = params.scopedRanked[0];
  const scopedHasStrongEvidence =
    Boolean(bestScoped) &&
    (bestScoped.phraseBoost >= 0.2 || bestScoped.sem >= 0.44 || bestScoped.score >= 0.44);

  const outsideCandidates = params.allRanked.filter(
    (u) => u.projectName.toLowerCase() !== params.projectFilter.toLowerCase(),
  );
  const bestOutside = outsideCandidates[0];
  const outsideHasStrongEvidence =
    Boolean(bestOutside) &&
    (bestOutside.phraseBoost >= 0.2 ||
      bestOutside.sem >= 0.45 ||
      bestOutside.lex >= 0.5 ||
      bestOutside.score >= 0.42);

  if (explicitlyNamedProject) {
    return {
      selectedProject: params.projectFilter,
      detectedProject: explicitlyNamedProject,
      suggestedScopes: selectedProjectAlsoNamed
        ? ['ALL', explicitlyNamedProject]
        : [explicitlyNamedProject, 'ALL'],
      reason: selectedProjectAlsoNamed
        ? `Your question compares "${params.projectFilter}" and "${explicitlyNamedProject}", but Echo Ask is currently scoped to "${params.projectFilter}".`
        : `Your question asks about "${explicitlyNamedProject}", but Echo Ask is currently scoped to "${params.projectFilter}".`,
    };
  }

  if (!scopedHasStrongEvidence && outsideHasStrongEvidence && bestOutside) {
    const detected = bestOutside.projectName;
    const suggestedScopes = Array.from(new Set([detected, 'ALL']));
    return {
      selectedProject: params.projectFilter,
      detectedProject: detected,
      suggestedScopes,
      reason: `No strong matching records were found inside "${params.projectFilter}", while relevant evidence exists under "${detected}".`,
    };
  }

  return null;
}

const LOCAL_SYNONYM_GROUPS: Array<{ trigger: RegExp; expansion: string }> = [
  { trigger: /\bsso\b/i, expansion: 'single sign-on authentication oauth saml' },
  { trigger: /\bsingle\s+sign[- ]on\b/i, expansion: 'sso authentication oauth saml' },
  { trigger: /\brbac\b/i, expansion: 'role-based access control permissions authorization' },
  { trigger: /\bmttr\b/i, expansion: 'mean time to recovery incident resolution' },
  { trigger: /\bdb\b/i, expansion: 'database postgres sql storage' },
  { trigger: /\badr\b/i, expansion: 'architecture decision record adopted' },
  { trigger: /\bsla\b|\bslo\b/i, expansion: 'service level agreement objective uptime latency' },
  { trigger: /\bcache|redis|pool\b/i, expansion: 'cache redis connection pool singleton sockets' },
  { trigger: /\broot\s*causes?|causes?|incidents?|outages?|failures?\b/i, expansion: 'root cause incident failure exhaustion bottleneck timeout' },
  { trigger: /\bremediat|mitigat|fix(?:ed|es)?|solution|resolv/i, expansion: 'remediation fix solution mitigation patch workaround action' },
  { trigger: /\bdecisions?|decided|adopt(?:ed)?|standard/i, expansion: 'decision record decided adopted approved rationale policy' },
  { trigger: /\boutcomes?|results?|lessons?|impact/i, expansion: 'outcome result impact lesson recovered stabilized latency' },
];

export function expandQueryLocally(query: string): string {
  const extras: string[] = [];
  for (const group of LOCAL_SYNONYM_GROUPS) {
    if (group.trigger.test(query)) {
      extras.push(group.expansion);
    }
  }
  return extras.length > 0 ? `${query} ${extras.join(' ')}` : query;
}

export function canSkipLlmQueryAnalysis(
  question: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
): boolean {
  if (history.length > 0) return false;
  // If the first-turn question uses unresolved demonstrative/anaphoric pronouns, allow LLM disambiguation
  if (
    /\b(it|its|they|them|their|those|these|there|former|latter|above|previous\s+one)\b/i.test(
      question,
    )
  ) {
    return false;
  }
  return true;
}

export function buildLocalQueryAnalysis(params: {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  availableProjects: string[];
}): AnalyzedQuery {
  const historyText = params.history.map((m) => m.content).join('\n');
  const mentionedProjects = extractMentionedProjects(
    params.question,
    params.availableProjects,
    historyText,
  );

  // Preserve project context for follow-ups when LLM analysis is skipped or throttled
  const questionHasExplicitProject =
    extractMentionedProjects(params.question, params.availableProjects, '').length > 0;
  const standaloneQuery =
    !questionHasExplicitProject && mentionedProjects.length > 0
      ? `${mentionedProjects.join(' and ')}: ${params.question}`
      : params.question;

  const requestedFacets = detectRequestedFacets(standaloneQuery);
  const { acronyms, quotedPhrases } = extractQueryPhrases(standaloneQuery);
  const tokens = tokenizeQuery(standaloneQuery).slice(0, 8);
  const mentionedTopics = Array.from(new Set([...quotedPhrases, ...acronyms, ...tokens])).slice(
    0,
    8,
  );

  const activeFacets: QueryFacet[] =
    requestedFacets.length > 0
      ? requestedFacets
      : ['root_cause', 'remediation', 'decision'];
  const facetKeywords = activeFacets.map((f) => f.replace('_', ' ')).join(' ');

  const subQueries: AnalyzedQuery['subQueries'] =
    mentionedProjects.length >= 2
      ? mentionedProjects.slice(0, 4).map((proj) => ({
          query: `${proj} ${tokens.slice(0, 5).join(' ')} ${facetKeywords}`.trim(),
          targetProject: proj,
          facets: activeFacets,
        }))
      : mentionedProjects.length === 1
        ? [
            {
              query: `${mentionedProjects[0]} ${standaloneQuery}`.trim(),
              targetProject: mentionedProjects[0],
              facets: activeFacets,
            },
          ]
        : [
            {
              query: standaloneQuery,
              facets: activeFacets,
            },
          ];

  return {
    standaloneQuery,
    expandedTermsQuery: expandQueryLocally(standaloneQuery),
    mentionedProjects,
    mentionedTopics,
    requestedFacets,
    subQueries,
  };
}

