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

export interface SyntheticSeedDocument extends DemoSeedInput {
  knowledgeUnitsCount: number;
  problemSummary: string;
  solutionSummary: string;
  decisions: Array<{
    title: string;
    decisionDate: string;
    reasoning: string;
    excerpt: string;
  }>;
}

export const SYNTHETIC_DEMO_DOCUMENTS: SyntheticSeedDocument[] = [
  {
    ...NEXORA_HISTORICAL_DOCUMENTS[0],
    knowledgeUnitsCount: 6,
    problemSummary: 'Worker pods exhausted Redis TCP file descriptors with ECONNRESET and 504 timeouts during 4.8x promotional surges.',
    solutionSummary: 'Replaced per-request ioredis clients with a module-scoped singleton pool (12 conns/worker), jittered backoff, and 5s LRU circuit breaker.',
    decisions: [
      {
        title: 'Adopt Singleton Pooled Cache Client & Jittered Circuit Breaker for High-Concurrency Services',
        decisionDate: '2025-11-16',
        reasoning: 'Scaling Redis RAM does not resolve TCP socket exhaustion caused by unpooled per-request clients and unjittered retries.',
        excerpt: 'Decision: Adopt Singleton Pooled Cache Client & Jittered Circuit Breaker for High-Concurrency Services.',
      },
    ],
  },
  {
    ...NEXORA_HISTORICAL_DOCUMENTS[1],
    knowledgeUnitsCount: 6,
    problemSummary: 'Intermittent partner TLS timeouts triggered up to 5 webhook retries, causing duplicate invoice settlement mutations.',
    solutionSummary: 'Enforced atomic X-Idempotency-Key deduplication via Redis SET NX EX 86400 and routed failed jobs to a replayable dead-letter queue.',
    decisions: [
      {
        title: 'Mandate 24-Hour Idempotency Keys and Dead-Letter Queue Replay on All External Webhooks',
        decisionDate: '2026-02-08',
        reasoning: 'Atomic deduplication keys prevent duplicate financial mutations when partner webhooks retry under transient TLS timeouts.',
        excerpt: 'Decision: Mandate 24-Hour Idempotency Keys and Dead-Letter Queue Replay on All External Webhooks.',
      },
    ],
  },
  {
    ...NEXORA_HISTORICAL_DOCUMENTS[2],
    knowledgeUnitsCount: 6,
    problemSummary: 'Cross-region PostgreSQL read replicas lagged up to 4.2s during warehouse batch imports, exposing stale inventory counts.',
    solutionSummary: 'Introduced a 10-second read-your-writes consistency window via signed x-orion-primary-until session cookie routing.',
    decisions: [
      {
        title: 'Route Post-Mutation User Reads to Primary DB for 10-Second Consistency Window',
        decisionDate: '2026-05-23',
        reasoning: 'Session-scoped primary pinning eliminated stale UI reads with under 4% extra primary load instead of adding 180ms synchronous commit latency.',
        excerpt: 'Decision (2026-05-23): Route Post-Mutation User Reads to Primary DB for 10-Second Consistency Window.',
      },
    ],
  },
  {
    ...NEXORA_HISTORICAL_DOCUMENTS[3],
    knowledgeUnitsCount: 6,
    problemSummary: 'Synchronous application-level dual-writes caused ledger table lock contention and partial commit failures during peak hours.',
    solutionSummary: 'Standardized expand-and-contract DDL paired with asynchronous Debezium CDC backfill for zero-downtime cutovers.',
    decisions: [
      {
        title: 'Standardize Expand-and-Contract Migrations with Debezium CDC Backfill over Application Dual-Writes',
        decisionDate: '2026-08-19',
        reasoning: 'Asynchronous CDC backfill guarantees transactional integrity and zero table-locking downtime across large ledger splits.',
        excerpt: 'Decision: Standardize Expand-and-Contract Migrations with Debezium CDC Backfill over Application Dual-Writes.',
      },
    ],
  },
  {
    title: 'Nova Operational Handover Checklist — Telemetry & Datastores',
    projectName: 'Nova',
    documentType: 'runbook',
    contentDate: '2026-10-14',
    sourceType: 'md',
    sourceName: 'nova-handover-checklist-2026.md',
    knowledgeUnitsCount: 5,
    problemSummary: 'The operational handover checklist incorrectly states that MySQL is approved for Nova telemetry ingestion despite the PostgreSQL-only ADR.',
    solutionSummary: 'Updated CI datastore policy checks to block MySQL telemetry DSNs and align handover checklists with ADR-024 PostgreSQL 16.',
    decisions: [
      {
        title: 'Enforce Automated CI Validation Against the Approved Datastore Registry on Handover Runbooks',
        decisionDate: '2026-10-15',
        reasoning: 'Prevent stale onboarding checklists from re-introducing deprecated MySQL telemetry clusters.',
        excerpt: 'Decision: Enforce Automated CI Validation Against the Approved Datastore Registry on Handover Runbooks.',
      },
    ],
    extractedText: `[Page 1]
Operational Handover Checklist — Project Nova (2026-10-14)
Scope: On-call SRE handover for Nova event telemetry and billing gateway pipelines.
Warning Flagged: The operational handover checklist incorrectly states that MySQL is approved for Nova telemetry ingestion, contradicting ADR-024 which mandates PostgreSQL 16 with pg_partman partitioning.

[Page 2]
Decision: Enforce Automated CI Validation Against the Approved Datastore Registry on Handover Runbooks.
Reasoning: Manual runbook edits drifted from architecture decisions; automated DSN linting eliminates unapproved MySQL provisioning during incident handovers.`,
  },
  {
    title: 'ADR-024: PostgreSQL-Only Telemetry Ingestion & Partitioning Standard',
    projectName: 'Nova',
    documentType: 'adr',
    contentDate: '2026-09-02',
    sourceType: 'md',
    sourceName: 'nova-adr-024-postgresql-telemetry.md',
    knowledgeUnitsCount: 5,
    problemSummary: 'Legacy MySQL telemetry shards suffered write stalls and manual partition pruning failures during high-volume event bursts.',
    solutionSummary: 'Mandated PostgreSQL 16 with pg_partman daily partitions as the sole approved telemetry ingestion store for Project Nova.',
    decisions: [
      {
        title: 'Mandate PostgreSQL 16 as the Sole Approved Telemetry Ingestion Store for Project Nova',
        decisionDate: '2026-09-02',
        reasoning: 'PostgreSQL 16 declarative range partitioning sustains 3.5x ingestion throughput while deprecating legacy MySQL telemetry clusters.',
        excerpt: 'Decision: Mandate PostgreSQL 16 as the Sole Approved Telemetry Ingestion Store for Project Nova.',
      },
    ],
    extractedText: `[Page 1]
ADR-024 — Project Nova (2026-09-02)
Problem: Legacy MySQL telemetry tables lacked native declarative range partitioning and caused write stalls under campaign bursts.
Decision: Mandate PostgreSQL 16 as the Sole Approved Telemetry Ingestion Store for Project Nova.
Reasoning: Declarative partitioning via pg_partman sustains 3.5x throughput and replaces deprecated MySQL clusters across Nova.`,
  },
  {
    ...SAMPLE_DEMO_TRANSCRIPT,
    knowledgeUnitsCount: 5,
    problemSummary: 'Nova API gateway workers initialized unpooled Redis clients per request, hitting 10,000 maxclients and 504 timeouts.',
    solutionSummary: 'Paused full auth rewrite pending rollout of Atlas-style singleton connection pooling and jittered exponential backoff.',
    decisions: [
      {
        title: 'Defer Nova Auth Layer Rewrite Pending Pooled Cache Client Rollout',
        decisionDate: '2026-12-03',
        reasoning: 'Telemetry matched Project Atlas socket exhaustion pattern rather than Redis CPU or RAM starvation.',
        excerpt: 'Priya: Let us capture this before we commit to a full rewrite pending pooled cache client rollout.',
      },
    ],
  },
  {
    title: 'Postmortem: Kafka Consumer Rebalance Storm & Telemetry Stall',
    projectName: 'Pulse',
    documentType: 'postmortem',
    contentDate: '2026-01-27',
    sourceType: 'md',
    sourceName: 'pulse-postmortem-kafka-rebalance.md',
    knowledgeUnitsCount: 5,
    problemSummary: 'Rolling deploys triggered eager Kafka partition revocations, stalling Pulse telemetry ingestion for 19 minutes and replaying duplicate batches.',
    solutionSummary: 'Enabled CooperativeStickyAssignor with static group.instance.id membership and downstream idempotency verification.',
    decisions: [
      {
        title: 'Adopt Cooperative Sticky Partition Assignment and Static Membership for Kafka Consumers',
        decisionDate: '2026-01-29',
        reasoning: 'Incremental cooperative rebalancing avoids stop-the-world partition revocations during rolling Kubernetes deployments.',
        excerpt: 'Decision: Adopt Cooperative Sticky Partition Assignment and Static Membership for Kafka Consumers.',
      },
    ],
    extractedText: `[Page 1]
Postmortem — Project Pulse (2026-01-27)
Problem: Rolling Kubernetes updates triggered stop-the-world Kafka consumer group rebalances, stalling telemetry ingestion and causing replay duplicates.
[Page 2]
Decision: Adopt Cooperative Sticky Partition Assignment and Static Membership for Kafka Consumers.
Reasoning: CooperativeStickyAssignor plus static group.instance.id reduced rebalance pause times from 19 minutes to under 1.2 seconds.`,
  },
  {
    title: 'ADR-011: Distributed Token-Bucket Rate Limiting at Envoy Ingress',
    projectName: 'Pulse',
    documentType: 'adr',
    contentDate: '2026-03-11',
    sourceType: 'md',
    sourceName: 'pulse-adr-011-envoy-ratelimit.md',
    knowledgeUnitsCount: 5,
    problemSummary: 'Bursting internal microservices overwhelmed downstream ingestion gateways during cluster-wide pod restarts.',
    solutionSummary: 'Deployed Envoy global token-bucket rate limiting backed by local fallback counters and jittered client backoff.',
    decisions: [
      {
        title: 'Enforce Distributed Token-Bucket Rate Quotas at Envoy Ingress Layer',
        decisionDate: '2026-03-11',
        reasoning: 'Edge quota enforcement protects core data stores from thundering-herd retry bursts across internal tenants.',
        excerpt: 'Decision: Enforce Distributed Token-Bucket Rate Quotas at Envoy Ingress Layer.',
      },
    ],
    extractedText: `[Page 1]
ADR-011 — Project Pulse (2026-03-11)
Problem: Unbounded internal retries during pod restarts saturated downstream ingestion workers.
Decision: Enforce Distributed Token-Bucket Rate Quotas at Envoy Ingress Layer.
Reasoning: Central token-bucket limits paired with jittered client backoff shed excess burst load before reaching stateful tiers.`,
  },
  {
    title: 'RFC-031: Mutual TLS Rotation & Short-Lived SPIFFE Certificates',
    projectName: 'Vanguard',
    documentType: 'rfc',
    contentDate: '2026-04-06',
    sourceType: 'md',
    sourceName: 'vanguard-rfc-031-spiffe-mtls.md',
    knowledgeUnitsCount: 5,
    problemSummary: 'Static 90-day service API keys required manual emergency rotation and caused bursty SDS certificate-fetch spikes on node restarts.',
    solutionSummary: 'Adopted 4-hour SPIFFE workload identities via Envoy SDS with jittered prefetch renewal at 70% TTL.',
    decisions: [
      {
        title: 'Automate 4-Hour SPIFFE Certificate Rotation via Envoy SDS Prefetch',
        decisionDate: '2026-04-08',
        reasoning: 'Short-lived automated X.509 SVIDs eliminate manual credential rotation overhead across Vanguard workloads.',
        excerpt: 'Decision: Automate 4-Hour SPIFFE Certificate Rotation via Envoy SDS Prefetch.',
      },
      {
        title: 'Deprecate Static Long-Lived Service API Keys for Internal RPCs',
        decisionDate: '2026-04-08',
        reasoning: 'Zero-trust mTLS identities remove static bearer secret exposure from service manifests.',
        excerpt: 'Decision: Deprecate Static Long-Lived Service API Keys for Internal RPCs.',
      },
    ],
    extractedText: `[Page 1]
RFC-031 — Project Vanguard (2026-04-06)
Problem: Static 90-day API keys created rotation risk and bursty certificate-refresh calls overwhelmed Envoy SDS during cluster restarts.
Decision: Automate 4-Hour SPIFFE Certificate Rotation via Envoy SDS Prefetch.
Decision: Deprecate Static Long-Lived Service API Keys for Internal RPCs.
Reasoning: Jittered renewal at 70% TTL prevents thundering-herd SDS traffic while eliminating static bearer secrets.`,
  },
  {
    title: 'Runbook: KMS Key Alias Cutover & Envelope Encryption Failover',
    projectName: 'Vanguard',
    documentType: 'runbook',
    contentDate: '2026-06-18',
    sourceType: 'txt',
    sourceName: 'vanguard-kms-failover-runbook.txt',
    knowledgeUnitsCount: 5,
    problemSummary: 'Single-region KMS throttling caused intermittent envelope decryption failures for Vanguard vault tokens.',
    solutionSummary: 'Configured multi-region KMS replica keys with dual-key verification cache and pre-warmed DEK leases.',
    decisions: [
      {
        title: 'Pin Multi-Region KMS Replicas with Dual-Key Envelope Verification',
        decisionDate: '2026-06-18',
        reasoning: 'Regional replica keys eliminate cross-region KMS tail latency during regional control-plane brownouts.',
        excerpt: 'Decision: Pin Multi-Region KMS Replicas with Dual-Key Envelope Verification.',
      },
    ],
    extractedText: `[Page 1]
Runbook — Project Vanguard (2026-06-18)
Problem: Single-region KMS API throttling triggered decryption timeouts on vault tokens.
Decision: Pin Multi-Region KMS Replicas with Dual-Key Envelope Verification.
Reasoning: Pre-warmed DEK leases and regional replica keys maintain sub-8ms token decryption under failover.`,
  },
  {
    title: 'Postmortem: gRPC Thread-Pool Starvation During Downstream Billing Outage',
    projectName: 'Helios',
    documentType: 'postmortem',
    contentDate: '2026-07-09',
    sourceType: 'md',
    sourceName: 'helios-postmortem-grpc-starvation.md',
    knowledgeUnitsCount: 5,
    problemSummary: 'Downstream billing latency spikes caused Helios gRPC channels to queue unbounded retries and exhaust worker thread pools.',
    solutionSummary: 'Enforced adaptive concurrency limits, isolated billing gRPC channels, and fast-fail circuit breakers with jittered retry budgets.',
    decisions: [
      {
        title: 'Isolate Downstream Billing gRPC Channels with Adaptive Concurrency Limits',
        decisionDate: '2026-07-11',
        reasoning: 'Bulkhead channel isolation and retry budgets prevent single-dependency slowdowns from cascading across Helios gateways.',
        excerpt: 'Decision: Isolate Downstream Billing gRPC Channels with Adaptive Concurrency Limits.',
      },
    ],
    extractedText: `[Page 1]
Postmortem — Project Helios (2026-07-09)
Problem: Downstream billing latency spikes caused Helios workers to retry synchronously and exhaust gRPC worker threads.
[Page 2]
Decision: Isolate Downstream Billing gRPC Channels with Adaptive Concurrency Limits.
Reasoning: Bulkhead isolation and bounded retry budgets eliminated thread-pool starvation during subsequent chaos drills.`,
  },
  {
    title: 'ADR-029: Transactional Outbox Pattern for Cross-Service Ledger Events',
    projectName: 'Helios',
    documentType: 'adr',
    contentDate: '2026-09-15',
    sourceType: 'md',
    sourceName: 'helios-adr-029-transactional-outbox.md',
    knowledgeUnitsCount: 5,
    problemSummary: 'Publishing ledger events immediately after DB commits occasionally surfaced stale replica projections on immediate follow-up reads.',
    solutionSummary: 'Combined transactional outbox publishing with session-scoped primary pinning during post-mutation consistency windows.',
    decisions: [
      {
        title: 'Require Transactional Outbox Publishing for All Financial State Changes',
        decisionDate: '2026-09-15',
        reasoning: 'Atomic outbox persistence in the same ACID transaction prevents lost or out-of-order ledger projections.',
        excerpt: 'Decision: Require Transactional Outbox Publishing for All Financial State Changes.',
      },
    ],
    extractedText: `[Page 1]
ADR-029 — Project Helios (2026-09-15)
Problem: Cross-service ledger queries immediately after mutations observed stale read replica projections.
Decision: Require Transactional Outbox Publishing for All Financial State Changes.
Reasoning: Combining outbox tables with primary-pinned consistency windows guarantees monotonic ledger views.`,
  },
  {
    title: 'RFC-051: Blue-Green Vector & Search Index Alias Cutover',
    projectName: 'Orion',
    documentType: 'rfc',
    contentDate: '2026-10-28',
    sourceType: 'md',
    sourceName: 'orion-rfc-051-bluegreen-index.md',
    knowledgeUnitsCount: 5,
    problemSummary: 'In-place search schema rebuilds locked warehouse query shards and dropped recall during peak inventory lookups.',
    solutionSummary: 'Implemented blue-green shadow index backfill via CDC streams with atomic alias cutover and 72-hour rollback retention.',
    decisions: [
      {
        title: 'Use Atomic Alias Swaps for Vector & Lexical Search Reindexing',
        decisionDate: '2026-10-29',
        reasoning: 'Shadow indexing and atomic alias flips achieve zero query downtime during embedding dimension upgrades.',
        excerpt: 'Decision: Use Atomic Alias Swaps for Vector & Lexical Search Reindexing.',
      },
      {
        title: 'Retain Dual-Generation Search Index Rollback Snapshots for 72 Hours',
        decisionDate: '2026-10-29',
        reasoning: 'Preserving prior generation indices enables instant sub-second rollback if ranking regressions appear.',
        excerpt: 'Decision: Retain Dual-Generation Search Index Rollback Snapshots for 72 Hours.',
      },
    ],
    extractedText: `[Page 1]
RFC-051 — Project Orion (2026-10-28)
Problem: In-place search index schema updates risked write lock contention during warehouse peak hours.
Decision: Use Atomic Alias Swaps for Vector & Lexical Search Reindexing.
Decision: Retain Dual-Generation Search Index Rollback Snapshots for 72 Hours.
Reasoning: Shadow backfill with CDC sync eliminates downtime and protects recall metrics.`,
  },
  {
    title: 'Q4 Reliability Review — Circuit Breaker & Retry Budget Audit',
    projectName: 'Atlas',
    documentType: 'meeting_transcript',
    contentDate: '2026-11-19',
    sourceType: 'transcript',
    sourceName: 'atlas-q4-reliability-audit.txt',
    knowledgeUnitsCount: 5,
    problemSummary: 'Inconsistent client retry limits across Atlas and Nova services amplified transient cache latency into cluster-wide retries.',
    solutionSummary: 'Standardized 50% error-rate trip thresholds, max 2 retries with jitter, and shared telemetry dashboards across teams.',
    decisions: [
      {
        title: 'Standardize 50% Error-Rate Circuit Trip Window Across Core Gateways',
        decisionDate: '2026-11-19',
        reasoning: 'Unified circuit-breaker thresholds prevent asymmetric retry amplification between upstream and downstream gateways.',
        excerpt: 'Decision: Standardize 50% Error-Rate Circuit Trip Window Across Core Gateways.',
      },
    ],
    extractedText: `[Page 1]
Meeting Notes — Project Atlas Q4 Reliability Review (2026-11-19)
Problem: Divergent retry budgets across core gateways amplified transient cache latency spikes.
Decision: Standardize 50% Error-Rate Circuit Trip Window Across Core Gateways.
Reasoning: Capping retries at 2 with jittered backoff keeps p99 latency bounded under upstream degradation.`,
  },
  {
    title: 'Specification: Telemetry Stream Schema Versioning & Backpressure Guardrails',
    projectName: 'Pulse',
    documentType: 'specification',
    contentDate: '2026-11-30',
    sourceType: 'md',
    sourceName: 'pulse-telemetry-schema-spec.md',
    knowledgeUnitsCount: 5,
    problemSummary: 'Unvalidated schema field removals broke downstream Pulse metric aggregators and spiked dead-letter queue volume.',
    solutionSummary: 'Enforced Protobuf backward-compatibility linting in CI and bounded queue backpressure shedding at 85% buffer utilization.',
    decisions: [
      {
        title: 'Enforce Backward-Compatible Protobuf Schema Validation at Telemetry Ingestion',
        decisionDate: '2026-11-30',
        reasoning: 'Schema registry enforcement guarantees zero breaking payload changes across asynchronous Pulse and Nova consumers.',
        excerpt: 'Decision: Enforce Backward-Compatible Protobuf Schema Validation at Telemetry Ingestion.',
      },
    ],
    extractedText: `[Page 1]
Specification — Project Pulse (2026-11-30)
Problem: Breaking telemetry payload changes inflated DLQ backlogs during rapid feature releases.
Decision: Enforce Backward-Compatible Protobuf Schema Validation at Telemetry Ingestion.
Reasoning: Registry compatibility gates and 85% backpressure guardrails preserve continuous pipeline stability.`,
  },
];

export interface SyntheticRadarSeed {
  id: string;
  sourceDocIdx: number;
  historicalDocIdx: number;
  similarityScore: number;
  currentProblem: string;
  historicalProblem: string;
  documentedSolution: string;
  relevanceExplanation: string;
  recommendedInvestigation: string;
  supportingExcerpt: string;
  historicalPageNumber: number;
}

export const SYNTHETIC_RADAR_SEEDS: SyntheticRadarSeed[] = [
  {
    id: 'rad_seed_1',
    sourceDocIdx: 4,
    historicalDocIdx: 5,
    similarityScore: 0.73,
    currentProblem:
      'The operational handover checklist incorrectly states that MySQL is approved for Nova telemetry ingestion despite the PostgreSQL-only ADR.',
    historicalProblem:
      'Legacy MySQL telemetry shards lacked declarative partitioning and caused write stalls under campaign bursts.',
    documentedSolution:
      'Mandate PostgreSQL 16 with pg_partman as the sole approved telemetry datastore for Project Nova; update handover runbooks and block MySQL DSNs in CI.',
    relevanceExplanation:
      'Echo Radar verified a direct policy divergence between the Nova operational handover checklist and ADR-024 regarding approved telemetry datastores.',
    recommendedInvestigation:
      'Update the Nova Operational Handover Checklist to reference PostgreSQL 16 and enforce automated CI DSN validation.',
    supportingExcerpt:
      'Decision: Mandate PostgreSQL 16 as the Sole Approved Telemetry Ingestion Store for Project Nova.',
    historicalPageNumber: 1,
  },
  {
    id: 'rad_seed_2',
    sourceDocIdx: 6,
    historicalDocIdx: 0,
    similarityScore: 0.89,
    currentProblem:
      'Nova API gateway workers hit 9–14s p99 latency and 504 timeouts with Redis maxclients saturation during burst traffic.',
    historicalProblem:
      'Atlas Checkout Gateway hit 12.4s p99 latency and ECONNRESET storms from per-request Redis clients exhausting the 10,000 socket ceiling.',
    documentedSolution:
      'Replace per-request Redis client instantiation with a module-scoped singleton connection pool (12 connections/worker) and jittered exponential backoff.',
    relevanceExplanation:
      'Identical TCP socket exhaustion signature despite <40% cache CPU/RAM utilization; Atlas solved this without scaling Redis memory or rewriting auth.',
    recommendedInvestigation:
      'Review Page 2 of the Atlas Redis Postmortem and roll out the singleton pooler + bounded 5s LRU fallback before altering auth layers.',
    supportingExcerpt:
      'Replaced per-request Redis client instantiation with a module-scoped singleton connection pool capped at 12 connections per worker instance.',
    historicalPageNumber: 2,
  },
  {
    id: 'rad_seed_3',
    sourceDocIdx: 11,
    historicalDocIdx: 0,
    similarityScore: 0.84,
    currentProblem:
      'Downstream billing gRPC channel spikes caused Helios worker threads to retry synchronously and pile up open sockets.',
    historicalProblem:
      'Unbounded synchronous retries without jitter created a thundering herd that exhausted Atlas worker socket descriptors.',
    documentedSolution:
      'Apply bulkhead gRPC channel limits, maxRetriesPerRequest: 2 with jittered backoff, and fail-fast circuit breakers.',
    relevanceExplanation:
      'Both incidents escalated from synchronous unjittered retry amplification during downstream tail latency.',
    recommendedInvestigation:
      'Align Helios adaptive concurrency limits with the Atlas jittered retry formula documented on Page 2.',
    supportingExcerpt:
      'Configured jittered exponential backoff on transient socket failures with maxRetriesPerRequest: 2 so failing pods fail fast.',
    historicalPageNumber: 2,
  },
  {
    id: 'rad_seed_4',
    sourceDocIdx: 7,
    historicalDocIdx: 1,
    similarityScore: 0.81,
    currentProblem:
      'Telemetry replay batches during Kafka consumer group rebalances risked duplicate downstream billing state updates.',
    historicalProblem:
      'Partner webhook retries up to 5 times caused duplicate invoice settlement events before Nova added idempotency keys.',
    documentedSolution:
      'Combine CooperativeStickyAssignor membership with 24-hour atomic idempotency keys (SET NX EX 86400) and dead-letter replay.',
    relevanceExplanation:
      'Nova ADR-019 provides a proven atomic deduplication guard that makes Pulse consumer replay safe.',
    recommendedInvestigation:
      'Inspect ADR-019 for the Redis SET NX EX 86400 idempotency header and DLQ replay structure.',
    supportingExcerpt:
      'Every inbound webhook handler in Nova must require an X-Idempotency-Key header stored atomically with SET NX EX 86400.',
    historicalPageNumber: 1,
  },
  {
    id: 'rad_seed_5',
    sourceDocIdx: 13,
    historicalDocIdx: 3,
    similarityScore: 0.78,
    currentProblem:
      'Full-table search index rebuilds risked write lock contention during warehouse peak hours.',
    historicalProblem:
      'Monolithic ledger table splits caused lock contention and partial commit failures under synchronous application dual-writes.',
    documentedSolution:
      'Use asynchronous CDC shadow backfill with atomic alias cutover instead of synchronous in-place dual-writes.',
    relevanceExplanation:
      'Atlas RFC-042 established the zero-downtime CDC cutover blueprint applicable to Orion shadow search reindexing.',
    recommendedInvestigation:
      'Cross-check RFC-042 Debezium CDC backfill ordering guarantees before executing the next blue-green alias swap.',
    supportingExcerpt:
      'Using expand-and-contract DDL paired with asynchronous Change Data Capture (CDC) backfill guarantees transactional integrity.',
    historicalPageNumber: 1,
  },
  {
    id: 'rad_seed_6',
    sourceDocIdx: 9,
    historicalDocIdx: 8,
    similarityScore: 0.76,
    currentProblem:
      'Simultaneous pod restarts triggered bursty certificate-refresh calls that overwhelmed internal Envoy SDS endpoints.',
    historicalProblem:
      'Unbounded internal microservice bursts during pod restarts saturated Pulse ingestion gateways.',
    documentedSolution:
      'Apply jittered prefetch renewal at 70% TTL paired with Envoy ingress token-bucket rate limiting.',
    relevanceExplanation:
      'Pulse ADR-011 details the distributed token-bucket configuration needed to protect Vanguard SDS control-plane endpoints.',
    recommendedInvestigation:
      'Adopt the Envoy ingress quota profile from Pulse ADR-011 for Vanguard SDS certificate fetch routes.',
    supportingExcerpt:
      'Central token-bucket limits paired with jittered client backoff shed excess burst load before reaching stateful tiers.',
    historicalPageNumber: 1,
  },
  {
    id: 'rad_seed_7',
    sourceDocIdx: 12,
    historicalDocIdx: 2,
    similarityScore: 0.72,
    currentProblem:
      'Cross-service ledger queries immediately after state mutations occasionally observed stale read replica projections.',
    historicalProblem:
      'Users updating fulfillment status saw stale inventory counts due to 4.2s cross-region PostgreSQL read replica lag.',
    documentedSolution:
      'Route post-mutation user reads to the primary pool for a 10-second consistency window via a signed session cookie.',
    relevanceExplanation:
      'Orion solved stale post-mutation UI reads with a 10-second primary pinning cookie at under 4% primary read overhead.',
    recommendedInvestigation:
      'Review Page 2 of the Orion Replica Lag Runbook to pair x-orion-primary-until pinning with Helios outbox writes.',
    supportingExcerpt:
      'Implemented a 10-second read-your-writes consistency window using a signed session cookie set after any mutating request.',
    historicalPageNumber: 2,
  },
];
