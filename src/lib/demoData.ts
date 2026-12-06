import type { DocumentType, SourceType } from '../types/echo.ts';

export interface DemoSeedDecision {
  title: string;
  decisionDate: string;
  reasoning: string;
  excerpt: string;
}

export interface DemoSeedDocument {
  title: string;
  projectName: string;
  documentType: DocumentType;
  contentDate: string;
  sourceType: SourceType;
  sourceName: string;
  extractedText: string;
  knowledgeUnitsCount: number;
  problemSummary: string;
  solutionSummary: string;
  decisions: DemoSeedDecision[];
}

export interface SyntheticRadarSeed {
  id: string;
  sourceDocIdx: number;
  historicalDocIdx: number;
  currentProblem: string;
  historicalProblem: string;
  documentedSolution: string;
  relevanceExplanation: string;
  recommendedInvestigation: string;
  supportingExcerpt: string;
  historicalPageNumber: number;
  similarityScore: number;
}

export const NEXORA_HISTORICAL_DOCUMENTS: DemoSeedDocument[] = [
  {
    title: 'Postmortem: Redis Connection Pool Exhaustion & Cascading Checkout Timeout',
    projectName: 'Atlas',
    documentType: 'postmortem',
    contentDate: '2025-11-14',
    sourceType: 'pdf',
    sourceName: 'atlas-redis-postmortem-2025.pdf',
    knowledgeUnitsCount: 8,
    problemSummary:
      'Atlas Checkout & Session Gateway hit 12.4s p99 latency and 27% HTTP 504 errors during 4.8x promo surge because serverless handlers created fresh unpooled ioredis clients per request and exhausted the 10,000 maxclients TCP socket ceiling.',
    solutionSummary:
      'Adopted a module-scoped singleton Redis pool capped at 12 connections per worker (30,000 ms idle timeout), jittered exponential backoff with maxRetriesPerRequest: 2, and a 5-second bounded LRU circuit-breaker cache.',
    extractedText: [
      '[Page 1]',
      'Incident Summary & Root Cause Analysis — Atlas Checkout & Session Gateway (2025-11-14).',
      'During the November 14, 2025 promotional flash sale (4.8x baseline traffic), the Atlas Checkout & Session Gateway suffered p99 latency spikes exceeding 12.4 seconds and a 27% HTTP 504 timeout rate for 42 minutes while Redis cluster CPU remained under 38%.',
      'Root cause analysis confirmed that Atlas session middleware instantiated a fresh ioredis client inside every serverless request handler instead of reusing a module-scoped singleton pool, hitting the Redis maxclients ceiling of 10,000 concurrent TCP sockets and triggering immediate retry storms without jitter.',
      '',
      '[Page 2]',
      'Documented Solution & Remediation.',
      'Atlas Engineering replaced per-request Redis client instantiation with a module-scoped singleton connection pool capped at 12 connections per worker instance (30,000 ms idle timeout), jittered exponential backoff (maxRetriesPerRequest: 2), and a 5-second bounded LRU TTL circuit-breaker cache that opens at 50% error rate.',
      'TCP socket count stabilized below 1,400 under 5x load replay and checkout HTTP 504 errors dropped to 0.02%.',
      '',
      '[Page 3]',
      'Architecture Governance & Follow-Up Record.',
      'Decision (2025-11-16): Adopt Singleton Pooled Cache Client & Jittered Circuit Breaker for High-Concurrency Services.',
      'Scaling Redis RAM does not resolve TCP socket exhaustion caused by unpooled per-request clients. All high-concurrency Nexora gateways must reuse singleton connection pools and jittered backoff.',
    ].join('\n'),
    decisions: [
      {
        title:
          'Adopt Singleton Pooled Cache Client & Jittered Circuit Breaker for High-Concurrency Services',
        decisionDate: '2025-11-16',
        reasoning:
          'Scaling Redis RAM does not resolve TCP socket exhaustion caused by unpooled per-request clients across serverless workers.',
        excerpt:
          'Decision (2025-11-16): Adopt Singleton Pooled Cache Client & Jittered Circuit Breaker for High-Concurrency Services.',
      },
      {
        title: 'Standardize 50% Error-Rate Circuit Trip Window Across Core Gateways',
        decisionDate: '2025-11-16',
        reasoning:
          'Prevents retry storms against shared session stores during transient network saturation.',
        excerpt:
          'Introduced a 5-second bounded LRU TTL circuit-breaker cache that opens at 50% error rate.',
      },
    ],
  },
  {
    title: 'Postmortem: Nova Billing Webhook Duplicate Retries & Worker Saturation',
    projectName: 'Nova',
    documentType: 'postmortem',
    contentDate: '2026-01-19',
    sourceType: 'pdf',
    sourceName: 'nova-billing-webhook-postmortem.pdf',
    knowledgeUnitsCount: 6,
    problemSummary:
      'Partner webhook retry storms triggered duplicate invoice settlement writes and Redis ECONNRESET socket saturation in Nova Billing Gateway.',
    solutionSummary:
      'Enforced atomic 24-hour Redis idempotency keys via the pooled client and routed transient downstream failures to an exponential-backoff dead-letter queue.',
    extractedText: [
      '[Page 1]',
      'Nova Billing & Webhook Gateway Incident Report (2026-01-19).',
      'Burst retries from external payment webhooks saturated downstream billing workers and exhausted connection sockets against shared Redis idempotency caches.',
      '[Page 2]',
      'Remediation & Policy: Mandate 24-Hour Idempotency Keys and Dead-Letter Queue Replay on All External Webhooks. Defer Nova Auth Layer Rewrite Pending Pooled Cache Client Rollout.',
    ].join('\n'),
    decisions: [
      {
        title:
          'Mandate 24-Hour Idempotency Keys and Dead-Letter Queue Replay on All External Webhooks',
        decisionDate: '2026-01-20',
        reasoning:
          'Eliminates duplicate billing mutations during partner webhook timeout retries.',
        excerpt:
          'Mandate 24-Hour Idempotency Keys and Dead-Letter Queue Replay on All External Webhooks.',
      },
      {
        title: 'Defer Nova Auth Layer Rewrite Pending Pooled Cache Client Rollout',
        decisionDate: '2026-01-21',
        reasoning:
          'Stabilizing session socket pooling eliminates the immediate saturation bottleneck prior to auth refactoring.',
        excerpt: 'Defer Nova Auth Layer Rewrite Pending Pooled Cache Client Rollout.',
      },
    ],
  },
  {
    title: 'ADR-019: Orion Search Index Sharding & Read Replica Isolation',
    projectName: 'Orion',
    documentType: 'adr',
    contentDate: '2025-10-08',
    sourceType: 'md',
    sourceName: 'adr-019-orion-sharding.md',
    knowledgeUnitsCount: 5,
    problemSummary:
      'Heavy analytical vector re-indexing degraded interactive query p95 latency on Orion search clusters.',
    solutionSummary:
      'Isolated interactive query workloads onto dedicated read-only vector shards with separate connection pools and async CDC index updates.',
    extractedText: [
      '[Page 1]',
      'ADR-019: Orion Search Index Sharding & Read Replica Isolation (2025-10-08).',
      'Bulk batch embeddings starved interactive search threads. Dedicated read shards and isolated pool limits kept interactive search p95 under 85ms.',
    ].join('\n'),
    decisions: [
      {
        title: 'Isolate Interactive Search Queries onto Dedicated Read Shards',
        decisionDate: '2025-10-08',
        reasoning: 'Prevents background embedding compaction from starving live user queries.',
        excerpt: 'Dedicated read shards and isolated pool limits kept interactive search p95 under 85ms.',
      },
    ],
  },
  {
    title: 'Postmortem: Phoenix Multi-Region Gateway Timeout & Circuit Breaker Rollout',
    projectName: 'Phoenix',
    documentType: 'postmortem',
    contentDate: '2025-12-09',
    sourceType: 'pdf',
    sourceName: 'phoenix-gateway-postmortem.pdf',
    knowledgeUnitsCount: 6,
    problemSummary:
      'Cross-region failover amplified tail latency into cascading 504 timeouts across Phoenix edge proxies.',
    solutionSummary:
      'Deployed adaptive circuit breakers, strict 800ms upstream deadlines, and health-checked regional failover routing.',
    extractedText: [
      '[Page 1]',
      'Phoenix Multi-Region Gateway Timeout Analysis (2025-12-09).',
      'Unbounded upstream wait queues caused edge proxy thread starvation during us-east packet loss.',
      '[Page 2]',
      'Remediation: Adopted 800ms per-hop deadlines, hedged read retries capped at 10%, and adaptive circuit breakers matching Atlas gateway standards.',
    ].join('\n'),
    decisions: [
      {
        title: 'Enforce 800ms Upstream Deadlines and Capped Hedged Retries in Phoenix',
        decisionDate: '2025-12-10',
        reasoning: 'Prevents cross-region packet loss from exhausting edge proxy worker threads.',
        excerpt: 'Adopted 800ms per-hop deadlines and hedged read retries capped at 10%.',
      },
    ],
  },
  {
    title: 'Nova Operational Handover Checklist',
    projectName: 'Nova',
    documentType: 'runbook',
    contentDate: '2025-09-22',
    sourceType: 'md',
    sourceName: 'nova-handover-checklist.md',
    knowledgeUnitsCount: 4,
    problemSummary:
      'Outdated handover runbook referenced MySQL telemetry ingestion shards that suffer bulk write locks during high event throughput.',
    solutionSummary:
      'Superseded by ADR-024 migrating telemetry ingestion exclusively to PostgreSQL 16 with pg_partman declarative partitioning.',
    extractedText: [
      '[Page 1]',
      'Nova Operational Handover Checklist (2025-09-22).',
      'Legacy datastore section previously approved MySQL 8.0 shards for Nova Telemetry Ingestion Service backfill and staging writes.',
      'Note: Superseded by ADR-024 (PostgreSQL 16 Standard).',
    ].join('\n'),
    decisions: [
      {
        title: 'Legacy Approval of MySQL Shards for Nova Telemetry Ingestion',
        decisionDate: '2025-09-22',
        reasoning: 'Inherited from initial prototype deployment prior to volume scaling.',
        excerpt: 'Approved MySQL 8.0 shards for Nova Telemetry Ingestion Service writes.',
      },
    ],
  },
  {
    title: 'ADR-024: Nova Telemetry Ingestion Migration from Legacy MySQL to PostgreSQL 16',
    projectName: 'Nova',
    documentType: 'adr',
    contentDate: '2026-03-11',
    sourceType: 'md',
    sourceName: 'adr-024-nova-postgres-migration.md',
    knowledgeUnitsCount: 7,
    problemSummary:
      'Legacy MySQL telemetry shards suffered severe InnoDB write stalls, lock contention during hourly retention purges, and lacked native declarative range partitioning.',
    solutionSummary:
      'Deprecated MySQL completely in Nova, mandated PostgreSQL 16 with pg_partman daily partitions, used Expand-and-Contract Debezium CDC backfill instead of dual-writes, and added CI datastore registry validation.',
    extractedText: [
      '[Page 1]',
      'ADR-024: Nova Telemetry Ingestion Migration from Legacy MySQL to PostgreSQL 16 (2026-03-11).',
      'Why MySQL was deprecated in Nova: Legacy MySQL shards suffered InnoDB gap-lock stalls during retention DELETE jobs, lacked native declarative range partitioning, and caused write amplification above 18,000 events/sec.',
      '[Page 2]',
      'Decision: Mandate PostgreSQL 16 as the Sole Approved Telemetry Ingestion Store for Project Nova using pg_partman declarative daily partitions (instant DROP TABLE partition retention) and standardizing Expand-and-Contract migrations with Debezium CDC backfill over fragile application dual-writes.',
      'Enforce Automated CI Validation Against the Approved Datastore Registry on Handover Runbooks to catch legacy MySQL references automatically.',
    ].join('\n'),
    decisions: [
      {
        title:
          'Mandate PostgreSQL 16 as the Sole Approved Telemetry Ingestion Store for Project Nova',
        decisionDate: '2026-03-11',
        reasoning:
          'PostgreSQL 16 declarative partitioning eliminates retention purge write locks and InnoDB stalls seen on Legacy MySQL.',
        excerpt:
          'Mandate PostgreSQL 16 as the Sole Approved Telemetry Ingestion Store for Project Nova using pg_partman.',
      },
      {
        title:
          'Standardize Expand-and-Contract Migrations with Debezium CDC Backfill over Application Dual-Writes',
        decisionDate: '2026-03-11',
        reasoning: 'Prevents partial drift between datastores during live zero-downtime cutovers.',
        excerpt:
          'Standardize Expand-and-Contract Migrations with Debezium CDC Backfill over Application Dual-Writes.',
      },
      {
        title:
          'Enforce Automated CI Validation Against the Approved Datastore Registry on Handover Runbooks',
        decisionDate: '2026-03-12',
        reasoning: 'Automatically flags stale MySQL deployment guidance in runbooks.',
        excerpt: 'Enforce Automated CI Validation Against the Approved Datastore Registry on Handover Runbooks.',
      },
    ],
  },
  {
    title: 'Postmortem: Nova Cache Stampede & Pooled Client Remediation',
    projectName: 'Nova',
    documentType: 'postmortem',
    contentDate: '2026-04-04',
    sourceType: 'pdf',
    sourceName: 'nova-cache-stampede.pdf',
    knowledgeUnitsCount: 5,
    problemSummary:
      'Cold cache invalidations caused synchronized thundering-herd Redis lookups across Nova edge workers.',
    solutionSummary:
      'Adopted Atlas-style singleton pooled Redis wrapper and randomized TTL jitter on hot billing keys.',
    extractedText: [
      '[Page 1]',
      'Nova Cache Stampede Incident (2026-04-04).',
      'Synchronized expiry on session validation keys drove socket exhaustion and ECONNRESET errors across Nova billing workers.',
      '[Page 2]',
      'Applied 15% TTL jitter and migrated workers to the Core Platform Pooled Redis SDK Wrapper.',
    ].join('\n'),
    decisions: [
      {
        title: 'Apply 15% Randomized TTL Jitter on High-Traffic Nova Cache Keys',
        decisionDate: '2026-04-05',
        reasoning: 'Eliminates synchronized expiry spikes that saturate Redis connection pools.',
        excerpt: 'Applied 15% TTL jitter and migrated workers to the pooled Redis SDK wrapper.',
      },
    ],
  },
  {
    title: 'ADR-026: Atlas & Nova Unified OpenTelemetry Trace Propagation',
    projectName: 'Atlas',
    documentType: 'adr',
    contentDate: '2026-05-02',
    sourceType: 'md',
    sourceName: 'adr-026-otel-propagation.md',
    knowledgeUnitsCount: 4,
    problemSummary:
      'Cross-service timeouts between Atlas Checkout and Nova Billing lacked unified W3C traceparent headers.',
    solutionSummary:
      'Mandated W3C tracecontext propagation and OpenTelemetry baggage tagging at Envoy ingress.',
    extractedText: [
      '[Page 1]',
      'ADR-026: Unified OpenTelemetry Trace Propagation (2026-05-02).',
      'Enforces W3C traceparent headers across Atlas and Nova RPC boundaries for end-to-end latency attribution.',
    ].join('\n'),
    decisions: [
      {
        title: 'Mandate W3C TraceContext Propagation Across Atlas and Nova Services',
        decisionDate: '2026-05-02',
        reasoning: 'Enables single-trace correlation across Envoy mesh hops and Redis calls.',
        excerpt: 'Enforces W3C traceparent headers across Atlas and Nova RPC boundaries.',
      },
    ],
  },
  {
    title: 'Runbook: Atlas Emergency Traffic Shedding & Feature Flag Degradation',
    projectName: 'Atlas',
    documentType: 'runbook',
    contentDate: '2026-05-19',
    sourceType: 'md',
    sourceName: 'atlas-traffic-shedding-runbook.md',
    knowledgeUnitsCount: 4,
    problemSummary:
      'Non-critical recommendation queries consumed worker capacity during peak checkout surges.',
    solutionSummary:
      'Defined load-shedding thresholds and graceful feature flag fallbacks preserving core checkout SLA.',
    extractedText: [
      '[Page 1]',
      'Atlas Emergency Traffic Shedding Runbook (2026-05-19).',
      'When p95 gateway latency exceeds 900ms, shed personalization enrichments cleanly while keeping checkout and session validation active.',
    ].join('\n'),
    decisions: [
      {
        title: 'Automate Non-Critical Enrichment Shedding Above 900ms Gateway p95',
        decisionDate: '2026-05-19',
        reasoning: 'Protects checkout conversion during unexpected promotional traffic spikes.',
        excerpt: 'Shed personalization enrichments cleanly when p95 exceeds 900ms.',
      },
    ],
  },
  {
    title: 'RFC-014: Event-Driven Reconciliation for Nova Invoice Ledger',
    projectName: 'Nova',
    documentType: 'rfc',
    contentDate: '2026-06-14',
    sourceType: 'md',
    sourceName: 'rfc-014-invoice-reconciliation.md',
    knowledgeUnitsCount: 4,
    problemSummary:
      'Nightly cron reconciliation batches lagged behind webhook volume and locked invoice rows.',
    solutionSummary:
      'Replaced nightly batch sweeps with incremental CDC stream reconciliation.',
    extractedText: [
      '[Page 1]',
      'RFC-014: Event-Driven Reconciliation for Nova Invoice Ledger (2026-06-14).',
      'Moves reconciliation from monolithic cron jobs onto partitioned Debezium change streams.',
    ].join('\n'),
    decisions: [
      {
        title: 'Transition Nova Ledger Reconciliation to Incremental CDC Streams',
        decisionDate: '2026-06-14',
        reasoning: 'Removes nightly batch row locks on PostgreSQL billing tables.',
        excerpt: 'Moves reconciliation from monolithic cron jobs onto partitioned Debezium change streams.',
      },
    ],
  },
  {
    title: 'Postmortem: Orion Embedding Worker Memory Leak & Batch Cap',
    projectName: 'Orion',
    documentType: 'postmortem',
    contentDate: '2026-07-08',
    sourceType: 'pdf',
    sourceName: 'orion-worker-oom.pdf',
    knowledgeUnitsCount: 4,
    problemSummary:
      'Unbounded PDF buffer retention caused OOM kills on Orion ingestion pods handling 150+ page specs.',
    solutionSummary:
      'Added streaming page chunking, 32-page batch bounds, and explicit buffer disposal.',
    extractedText: [
      '[Page 1]',
      'Orion Embedding Worker OOM Postmortem (2026-07-08).',
      'Large binary PDFs retained full decoded pages in memory. Streaming chunk extraction capped RSS under 512MB.',
    ].join('\n'),
    decisions: [
      {
        title: 'Bound Document Ingestion Workers to 32-Page Streaming Batches',
        decisionDate: '2026-07-09',
        reasoning: 'Prevents container OOM kills during large archive imports.',
        excerpt: 'Streaming chunk extraction capped RSS under 512MB.',
      },
    ],
  },
  {
    title: 'ADR-028: Zero-Downtime Schema Migrations with Lock Timeouts',
    projectName: 'Nova',
    documentType: 'adr',
    contentDate: '2026-08-03',
    sourceType: 'md',
    sourceName: 'adr-028-migration-lock-timeouts.md',
    knowledgeUnitsCount: 4,
    problemSummary:
      'Unbounded ALTER TABLE migrations queued behind long analytics reads and blocked live API writes.',
    solutionSummary:
      'Mandated 2-second lock_timeout, statement_timeout, and concurrent index creation across PostgreSQL fleets.',
    extractedText: [
      '[Page 1]',
      'ADR-028: Zero-Downtime Schema Migrations (2026-08-03).',
      'All DDL migrations must execute with SET lock_timeout = 2000ms and CREATE INDEX CONCURRENTLY.',
    ].join('\n'),
    decisions: [
      {
        title: 'Require 2s Lock Timeouts and Concurrent Indexes on All DDL Changes',
        decisionDate: '2026-08-03',
        reasoning: 'Stops schema migrations from blocking production transactional traffic.',
        excerpt: 'All DDL migrations must execute with SET lock_timeout = 2000ms.',
      },
    ],
  },
  {
    title: 'Specification: Atlas Edge Rate-Limiting & Token Bucket Policy',
    projectName: 'Atlas',
    documentType: 'specification',
    contentDate: '2026-08-27',
    sourceType: 'md',
    sourceName: 'atlas-rate-limit-spec.md',
    knowledgeUnitsCount: 4,
    problemSummary:
      'Unthrottled bot scraping exhausted downstream checkout gateway pools.',
    solutionSummary:
      'Configured Envoy global token-bucket rate limits backed by Core Redis Cluster.',
    extractedText: [
      '[Page 1]',
      'Atlas Edge Rate-Limiting Specification (2026-08-27).',
      'Defines per-tenant token buckets enforced at Envoy ingress prior to application worker scheduling.',
    ].join('\n'),
    decisions: [
      {
        title: 'Enforce Edge Token-Bucket Rate Limiting Prior to App Workers',
        decisionDate: '2026-08-27',
        reasoning: 'Stops scraper bursts before they allocate serverless concurrency.',
        excerpt: 'Token buckets enforced at Envoy ingress prior to application worker scheduling.',
      },
    ],
  },
  {
    title: 'Runbook: Phoenix & Orion Cross-Region Failover Verification',
    projectName: 'Phoenix',
    documentType: 'runbook',
    contentDate: '2026-09-14',
    sourceType: 'md',
    sourceName: 'phoenix-failover-runbook.md',
    knowledgeUnitsCount: 4,
    problemSummary:
      'Manual DNS failover steps previously delayed regional traffic evacuation beyond 12 minutes.',
    solutionSummary:
      'Automated health-check traffic shifting with 30-second convergence.',
    extractedText: [
      '[Page 1]',
      'Phoenix & Orion Cross-Region Failover Verification Runbook (2026-09-14).',
      'Automated active-active health probes drain degraded regions within 30 seconds.',
    ].join('\n'),
    decisions: [
      {
        title: 'Mandate Quarterly Automated 30-Second Failover GameDays',
        decisionDate: '2026-09-14',
        reasoning: 'Verifies circuit breakers and replica readiness prior to peak retail events.',
        excerpt: 'Automated active-active health probes drain degraded regions within 30 seconds.',
      },
    ],
  },
  {
    title: 'ADR-030: Standardize Shared Redis Pooler Telemetry & Socket Alerts',
    projectName: 'Atlas',
    documentType: 'adr',
    contentDate: '2026-09-29',
    sourceType: 'md',
    sourceName: 'adr-030-redis-pool-telemetry.md',
    knowledgeUnitsCount: 5,
    problemSummary:
      'Teams lacked early warning when active Redis client connections crossed 60% of the Twemproxy socket ceiling.',
    solutionSummary:
      'Added Prometheus saturation alerts at 60% and 75% socket utilization tied directly to Atlas & Nova SLO dashboards.',
    extractedText: [
      '[Page 1]',
      'ADR-030: Shared Redis Pooler Telemetry & Socket Saturation Alerts (2026-09-29).',
      'Builds on the 2025-11-14 Atlas postmortem by alerting engineers before connection pools reach maxclients saturation.',
    ].join('\n'),
    decisions: [
      {
        title: 'Alert at 60% Redis Socket Pool Saturation Across All Services',
        decisionDate: '2026-09-29',
        reasoning: 'Provides 15+ minutes of early runway before 10,000 maxclients exhaustion.',
        excerpt: 'Added Prometheus saturation alerts at 60% and 75% socket utilization.',
      },
    ],
  },
  {
    title: 'Postmortem: Nova Dead-Letter Queue Replay Poison Pill Handling',
    projectName: 'Nova',
    documentType: 'postmortem',
    contentDate: '2026-10-06',
    sourceType: 'pdf',
    sourceName: 'nova-dlq-poison-pill.pdf',
    knowledgeUnitsCount: 5,
    problemSummary:
      'Malformed partner webhook payloads blocked DLQ replay consumers in an infinite retry loop.',
    solutionSummary:
      'Added schema validation quarantine queues and bounded 5-attempt dead-letter parking.',
    extractedText: [
      '[Page 1]',
      'Nova DLQ Poison Pill Postmortem (2026-10-06).',
      'Strict Zod schema validation isolates malformed payloads into a quarantine topic after 5 retries.',
    ].join('\n'),
    decisions: [
      {
        title: 'Quarantine Malformed Webhook Payloads After 5 Bounded Retries',
        decisionDate: '2026-10-07',
        reasoning: 'Keeps healthy webhook replay pipelines flowing during partner schema bugs.',
        excerpt: 'Isolates malformed payloads into a quarantine topic after 5 retries.',
      },
    ],
  },
];

export const CORE_PLATFORM_DEMO_DOCUMENTS: DemoSeedDocument[] = [
  {
    title: 'ADR-032: Core Platform Envoy mTLS Mesh & Zero-Trust Service Identity',
    projectName: 'Core Platform',
    documentType: 'adr',
    contentDate: '2026-10-18',
    sourceType: 'md',
    sourceName: 'adr-032-core-envoy-mtls-mesh.md',
    knowledgeUnitsCount: 6,
    problemSummary:
      'Ad-hoc API key secrets and unencrypted internal HTTP calls left Atlas and Nova service-to-service traffic vulnerable to misrouted retries and manual rotation outages.',
    solutionSummary:
      'Standardized Core Envoy SPIFFE mTLS across all internal RPCs with automated 4-hour X.509 certificate rotation and edge token-bucket rate limiting.',
    extractedText: [
      '[Page 1]',
      'ADR-032: Core Platform Envoy mTLS Mesh & Zero-Trust Service Identity (2026-10-18).',
      'Every Core Platform, Atlas, and Nova microservice communicates exclusively through the Core Envoy SPIFFE mTLS Mesh using short-lived 4-hour X.509 workload identities.',
      '[Page 2]',
      'Eliminates static shared secrets, prevents rogue retry storms via uniform Envoy outlier detection, and exposes unified OpenTelemetry spans.',
    ].join('\n'),
    decisions: [
      {
        title: 'Mandate Envoy SPIFFE mTLS for All Core Platform & Downstream Service RPCs',
        decisionDate: '2026-10-18',
        reasoning:
          'Automates 4-hour zero-trust workload identity rotation and enforces uniform outlier detection across Atlas and Nova.',
        excerpt:
          'Every Core Platform, Atlas, and Nova microservice communicates exclusively through the Core Envoy SPIFFE mTLS Mesh.',
      },
    ],
  },
  {
    title: 'Runbook: Core Platform Shared Redis Session Cluster & Pooler Operations',
    projectName: 'Core Platform',
    documentType: 'runbook',
    contentDate: '2026-11-05',
    sourceType: 'md',
    sourceName: 'core-redis-session-pooler-runbook.md',
    knowledgeUnitsCount: 6,
    problemSummary:
      'Product gateways (Atlas Checkout & Nova Billing) risked hitting the shared Redis cluster 10,000 maxclients TCP socket limit when deploying unpooled clients.',
    solutionSummary:
      'Mandated the Core Platform Pooled Redis SDK Wrapper with 12-connection worker caps, Twemproxy multiplexing, jittered backoff (maxRetriesPerRequest: 2), and 5s LRU circuit-breaker fallback.',
    extractedText: [
      '[Page 1]',
      'Runbook: Core Platform Shared Redis Session Cluster & Pooler Operations (2026-11-05).',
      'Operates the shared 10,000-socket Core Redis Session Cluster fronted by Twemproxy poolers serving Atlas Checkout & Session Gateway and Nova Billing & Webhook Gateway.',
      '[Page 2]',
      'Preventing Socket Exhaustion & Emergency Mitigation.',
      'Require Core Platform Pooled Redis SDK Wrapper for All Product Gateways with 12-connection worker caps, 30,000 ms idle timeout, and maxRetriesPerRequest: 2 to prevent repeat Atlas/Nova pool exhaustion outages.',
    ].join('\n'),
    decisions: [
      {
        title: 'Require Core Platform Pooled Redis SDK Wrapper for All Product Gateways',
        decisionDate: '2026-11-05',
        reasoning:
          'Codifies the Atlas postmortem and Nova saturation lessons into a drop-in Core Platform SDK with enforced worker caps.',
        excerpt:
          'Require Core Platform Pooled Redis SDK Wrapper for All Product Gateways with 12-connection worker caps and maxRetriesPerRequest: 2.',
      },
    ],
  },
];

export const SYNTHETIC_DEMO_DOCUMENTS: DemoSeedDocument[] = [
  ...NEXORA_HISTORICAL_DOCUMENTS,
  ...CORE_PLATFORM_DEMO_DOCUMENTS,
];

export const SAMPLE_DEMO_TRANSCRIPT = {
  title: 'Nova Gateway Incident & Socket Saturation Sync',
  projectName: 'Nova',
  documentType: 'meeting_transcript' as DocumentType,
  contentDate: '2026-12-03',
  sourceType: 'transcript' as SourceType,
  sourceName: 'nova-gateway-sync-2026-12-03.txt',
  extractedText: [
    '[Page 1]',
    'Nova Engineering Incident Sync Transcript (2026-12-03).',
    'Summary: After yesterday partner campaign launch, Nova gateway workers hit Redis ECONNRESET and HTTP 504 timeouts even though Redis server CPU was only 31%.',
    'Investigation showed worker handlers were opening unpooled per-request Redis connections until hitting TCP socket limits—matching the November 2025 Atlas Checkout outage.',
    'Action Item: Switched Nova gateway workers to the Core Platform Pooled Redis singleton client with 12 max sockets per worker, jittered exponential backoff, and a 5-second circuit breaker cache.',
  ].join('\n'),
};

export const SYNTHETIC_RADAR_SEEDS: SyntheticRadarSeed[] = [
  {
    id: 'rad_seed_atlas_nova_redis',
    sourceDocIdx: 6,
    historicalDocIdx: 0,
    currentProblem:
      'Nova gateway workers encountered Redis ECONNRESET errors and socket saturation during traffic spikes.',
    historicalProblem:
      'Atlas Checkout Gateway hit 10,000 maxclients TCP socket exhaustion from unpooled per-request Redis clients.',
    documentedSolution:
      'Replace per-request Redis clients with a module-scoped singleton connection pool capped at 12 connections/worker, jittered backoff, and 5s LRU circuit breaker.',
    relevanceExplanation:
      'Both incidents stem from serverless/worker request handlers instantiating unpooled Redis sockets while server CPU stays below 40%.',
    recommendedInvestigation:
      'Verify Nova billing workers import the Core Platform Pooled Redis SDK Wrapper and enforce maxRetriesPerRequest: 2.',
    supportingExcerpt:
      'Replaced per-request Redis client instantiation with a module-scoped singleton connection pool capped at 12 connections per worker instance.',
    historicalPageNumber: 2,
    similarityScore: 0.94,
  },
  {
    id: 'rad_seed_nova_mysql_drift',
    sourceDocIdx: 4,
    historicalDocIdx: 5,
    currentProblem:
      'Nova Operational Handover Checklist still lists MySQL 8.0 shards as approved for telemetry writes.',
    historicalProblem:
      'Legacy MySQL telemetry shards caused write locks and lacked declarative partitioning prior to ADR-024.',
    documentedSolution:
      'Use PostgreSQL 16 with pg_partman declarative partitions and validate handover runbooks against the Approved Datastore Registry in CI.',
    relevanceExplanation:
      'Nova handover documentation drifted behind ADR-024 deprecating MySQL across Project Nova.',
    recommendedInvestigation:
      'Update Nova handover checklist to reference Core PostgreSQL 16 Fleet and remove Legacy MySQL connection strings.',
    supportingExcerpt:
      'Mandate PostgreSQL 16 as the Sole Approved Telemetry Ingestion Store for Project Nova using pg_partman declarative daily partitions.',
    historicalPageNumber: 2,
    similarityScore: 0.91,
  },
  {
    id: 'rad_seed_core_pooler_atlas',
    sourceDocIdx: 17,
    historicalDocIdx: 0,
    currentProblem:
      'Product gateways onboarding onto Core Redis Session Cluster risk exhausting the 10,000-socket Twemproxy pool.',
    historicalProblem:
      'Atlas promotional surge exhausted Redis TCP sockets in 42-minute HTTP 504 outage.',
    documentedSolution:
      'Mandate Core Platform Pooled Redis SDK Wrapper and Prometheus socket saturation alerts at 60%.',
    relevanceExplanation:
      'Core Platform runbook directly operationalizes the remediation proven in the Atlas Redis postmortem.',
    recommendedInvestigation:
      'Audit all Atlas & Nova gateways for singleton pool limits before seasonal traffic events.',
    supportingExcerpt:
      'Require Core Platform Pooled Redis SDK Wrapper for All Product Gateways with 12-connection worker caps.',
    historicalPageNumber: 2,
    similarityScore: 0.89,
  },
  {
    id: 'rad_seed_phoenix_atlas_cb',
    sourceDocIdx: 3,
    historicalDocIdx: 0,
    currentProblem:
      'Phoenix edge proxies suffered cascading 504 timeouts during upstream latency spikes.',
    historicalProblem:
      'Atlas Checkout suffered retry storms during Redis socket saturation.',
    documentedSolution:
      'Enforce 50% error-rate circuit breakers with jittered backoff and bounded LRU fallback cache.',
    relevanceExplanation:
      'Unbounded synchronous retries amplified partial upstream failures into full outage in both Atlas and Phoenix.',
    recommendedInvestigation:
      'Confirm Phoenix circuit-breaker trip window aligns with Atlas 5-second cooldown parameters.',
    supportingExcerpt:
      'Introduced a 5-second bounded LRU TTL circuit-breaker cache that opens at 50% error rate.',
    historicalPageNumber: 2,
    similarityScore: 0.84,
  },
  {
    id: 'rad_seed_nova_dlq_webhook',
    sourceDocIdx: 15,
    historicalDocIdx: 1,
    currentProblem:
      'Malformed partner payloads blocked Nova DLQ replay consumers.',
    historicalProblem:
      'Partner webhook retry storms triggered duplicate billing writes and queue saturation.',
    documentedSolution:
      'Combine 24-hour atomic idempotency keys with Zod quarantine topics after 5 bounded retries.',
    relevanceExplanation:
      'Both Nova webhook incidents center on resilient external webhook ingestion and replay isolation.',
    recommendedInvestigation:
      'Ensure DLQ quarantine alerts notify on-call without stalling healthy partner event processing.',
    supportingExcerpt:
      'Mandate 24-Hour Idempotency Keys and Dead-Letter Queue Replay on All External Webhooks.',
    historicalPageNumber: 2,
    similarityScore: 0.78,
  },
  {
    id: 'rad_seed_atlas_rate_envoy',
    sourceDocIdx: 12,
    historicalDocIdx: 16,
    currentProblem:
      'Scraper traffic saturated Atlas checkout worker concurrency before application throttling could trigger.',
    historicalProblem:
      'Services lacked uniform edge rate-limiting and zero-trust identity enforcement.',
    documentedSolution:
      'Enforce token-bucket limits and SPIFFE mTLS at Core Envoy ingress prior to worker dispatch.',
    relevanceExplanation:
      'Moving rate limits and identity verification into Core Envoy Mesh protects downstream Atlas and Nova pods.',
    recommendedInvestigation:
      'Confirm Atlas Checkout Gateway enforces Envoy token buckets on all unauthenticated routes.',
    supportingExcerpt:
      'Every Core Platform, Atlas, and Nova microservice communicates exclusively through the Core Envoy SPIFFE mTLS Mesh.',
    historicalPageNumber: 1,
    similarityScore: 0.76,
  },
  {
    id: 'rad_seed_nova_reconcile_cdc',
    sourceDocIdx: 9,
    historicalDocIdx: 5,
    currentProblem:
      'Monolithic invoice reconciliation cron jobs caused row locks on Nova database tables.',
    historicalProblem:
      'MySQL batch retention deletes and dual-writes created write lock contention.',
    documentedSolution:
      'Adopt Debezium CDC incremental streams over partitioned PostgreSQL 16 tables.',
    relevanceExplanation:
      'Nova standardized Debezium CDC + partitioned PostgreSQL 16 across both telemetry and billing reconciliation.',
    recommendedInvestigation:
      'Verify CDC consumer lag alerts cover both invoice ledger and telemetry partitions.',
    supportingExcerpt:
      'Standardize Expand-and-Contract Migrations with Debezium CDC Backfill over Application Dual-Writes.',
    historicalPageNumber: 2,
    similarityScore: 0.73,
  },
];
