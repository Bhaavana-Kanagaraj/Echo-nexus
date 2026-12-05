import type { DocumentType, SourceType } from '../types/echo.ts';

export interface DemoSeedInput {
  title: string;
  projectName: string;
  documentType: DocumentType;
  contentDate: string;
  sourceType: SourceType;
  sourceName: string;
  extractedText: string;
}

/**
 * Synthetic historical knowledge for the Nexora Technologies demonstration workspace.
 * Note: The live demonstration incident transcript and its Echo Radar discovery are
 * intentionally NOT pre-seeded; the user uploads the new transcript live to trigger Echo Radar.
 */
export const NEXORA_HISTORICAL_DOCUMENTS: DemoSeedInput[] = [
  {
    title: 'Postmortem: Redis Connection Pool Exhaustion & Cascading Checkout Timeout',
    projectName: 'Atlas',
    documentType: 'postmortem',
    contentDate: '2025-11-14',
    sourceType: 'md',
    sourceName: 'atlas-postmortem-2025-11-14.md',
    extractedText: `[Page 1]
Incident Summary — Project Atlas (2025-11-14)
During the November promotional traffic surge (4.8x baseline RPS), the Atlas Checkout & Session Gateway experienced p99 latency spikes exceeding 12.4 seconds and a 27% rate of HTTP 504 Gateway Timeout errors over 42 minutes. Telemetry showed worker pods exhausting TCP file descriptors and throwing ECONNRESET errors against the shared Redis session cluster, even though Redis CPU utilization remained below 38% and memory usage was under 45%.

Root Cause Analysis
Investigation revealed that the Atlas session middleware instantiated a fresh ioredis client inside every serverless request handler instead of reusing a module-scoped singleton pool. Furthermore, the default retry strategy retried immediately without jitter, creating a thundering herd that hit the Redis maxclients ceiling of 10,000 concurrent sockets during burst traffic.

[Page 2]
Documented Solution & Remediation (Atlas Engineering, 2025-11-16)
1. Replaced per-request Redis client instantiation with a module-scoped singleton connection pool capped at 12 connections per worker instance, fronted by a lightweight Redis proxy (Twemproxy/cluster pooler) with idleTimeoutMillis set to 30,000 ms.
2. Configured jittered exponential backoff on transient socket failures: delay = min(50 * 2^attempt, 2000) + random(0..100) ms, with maxRetriesPerRequest: 2 so failing pods fail fast instead of piling up open sockets.
3. Added an in-memory bounded LRU TTL cache (5-second TTL, 10,000 keys) as a circuit-breaker fallback for read-only session metadata when the cache proxy exceeds 80% connection saturation.

[Page 3]
Decision Record (2025-11-16)
Decision: Adopt Singleton Pooled Cache Client & Jittered Circuit Breaker for High-Concurrency Services.
Reasoning: Scaling Redis RAM or vertical instance size does not resolve TCP socket exhaustion caused by unpooled per-request clients and unjittered retries. Enforcing pooled singletons, idle socket eviction, and bounded circuit breakers eliminated p99 tail timeouts across Atlas load tests at 6x traffic.`,
  },
  {
    title: 'ADR-019: Event-Driven Webhook Idempotency & Dead-Letter Replay',
    projectName: 'Nova',
    documentType: 'adr',
    contentDate: '2026-02-08',
    sourceType: 'md',
    sourceName: 'nova-adr-019-webhook-idempotency.md',
    extractedText: `[Page 1]
Architecture Decision Record — Project Nova (2026-02-08)
Context: Billing partner webhook deliveries experienced intermittent TLS timeouts, causing partners to retry payloads up to 5 times. Without deduplication, Nova processed duplicate invoice settlement events.

Decision: Mandate 24-Hour Idempotency Keys and Dead-Letter Queue Replay on All External Webhooks.
Reasoning: Every inbound webhook handler in Nova must require an X-Idempotency-Key header stored atomically with SET NX EX 86400 before business state mutation. Failed downstream jobs move to a dead-letter queue with manual and scheduled replay instrumentation rather than blocking synchronous HTTP responses.`,
  },
  {
    title: 'Runbook: Multi-Region Read Replica Lag & Stale Inventory Mitigation',
    projectName: 'Orion',
    documentType: 'runbook',
    contentDate: '2026-05-22',
    sourceType: 'txt',
    sourceName: 'orion-replica-lag-runbook.txt',
    extractedText: `[Page 1]
Operational Runbook — Project Orion (2026-05-22)
Problem: Under heavy warehouse batch imports, PostgreSQL cross-region read replicas in eu-west lagged behind the us-east primary by up to 4.2 seconds. Users updating fulfillment status immediately saw stale inventory counts upon page reload.

Mitigation & Solution: Implemented a 10-second read-your-writes consistency window using a signed session cookie (x-orion-primary-until) set after any mutating POST/PATCH request. Read queries inspect this window and route strictly to the primary pool for 10 seconds before returning to regional read replicas.

[Page 2]
Decision (2026-05-23): Route Post-Mutation User Reads to Primary DB for 10-Second Consistency Window.
Reasoning: Switching the entire application to synchronous multi-region commits added 180ms to all writes, whereas session-scoped primary pinning eliminated stale UI reads with less than 4% extra primary read load.`,
  },
  {
    title: 'RFC-042: Zero-Downtime Schema Migration & CDC Cutover Standard',
    projectName: 'Atlas',
    documentType: 'rfc',
    contentDate: '2026-08-19',
    sourceType: 'md',
    sourceName: 'atlas-rfc-042-cdc-migrations.md',
    extractedText: `[Page 1]
RFC-042 — Project Atlas (2026-08-19)
Problem: Splitting the monolithic ledger table caused lock contention when attempting synchronous application-level dual-writes during peak hours.

Decision: Standardize Expand-and-Contract Migrations with Debezium CDC Backfill over Application Dual-Writes.
Reasoning: Application dual-writes introduced partial failure modes when one commit succeeded and the secondary write timed out. Using expand-and-contract DDL paired with asynchronous Change Data Capture (CDC) backfill guarantees transactional integrity and zero table-locking downtime.`,
  },
];

/**
 * Sample meeting transcript provided strictly as an optional user-triggered upload helper
 * to demonstrate live Echo Radar discovery against Nexora historical knowledge.
 */
export const SAMPLE_DEMO_TRANSCRIPT: DemoSeedInput = {
  title: 'Nova Gateway Incident Sync — Worker Timeout & Cache Store Saturation',
  projectName: 'Nova',
  documentType: 'meeting_transcript',
  contentDate: '2026-12-03',
  sourceType: 'transcript',
  sourceName: 'nova-incident-sync-transcript.txt',
  extractedText: `[Page 1]
Meeting: Project Nova Weekly Reliability & Incident Sync
Date: 2026-12-03
Attendees: Priya (Tech Lead), Marcus (Backend), Elena (SRE)

Marcus: Since Tuesday's partner campaign launch, our Nova API gateway workers are hitting p99 latencies between 9 and 14 seconds during traffic bursts, followed by 504 timeouts. Looking at logs, worker instances are throwing ECONNRESET errors against our shared Redis cache store.

Elena: What's weird is the cache cluster itself shows only 35% CPU and plenty of free RAM. Yet active client connections shoot straight up to the 10,000 maxclients limit right when burst traffic arrives, and then every pod retries at the exact same millisecond.

Priya: Each serverless handler in Nova initializes a fresh cache client on request right now, right? We were debating whether to upgrade the Redis node to double the RAM or rewrite the entire auth session layer from scratch, because nobody remembers if another team at Nexora already hit this socket saturation pattern. Let's capture this before we commit to a full rewrite.`,
};
