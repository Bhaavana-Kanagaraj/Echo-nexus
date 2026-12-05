# ECHO NEXUS — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Workspace Isolation**: Every document, knowledge unit, decision, contradiction, discovery, graph node, graph edge, and activity event belongs to an existing `/workspaces/{workspaceId}` and can only be read or mutated by verified members of that workspace.
2. **PII Isolation**: User email addresses and account preferences reside strictly in `/users/{userId}` and are readable and writable only by `request.auth.uid == userId`.
3. **Identity Integrity**: Every created document must bind `ownerId == request.auth.uid`, and `ownerId` + `workspaceId` + `createdAt` are immutable once created.
4. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`.
5. **Verified Identity**: All writes require an authenticated user with `request.auth.token.email_verified == true`.
6. **Path & Size Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` (max 128 chars), and every string, list, and status enum (including discovery feedback, reviewed conflict alerts, and AI provider metadata) enforces explicit field-allowlists and size bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Write**: Creating a document in `/workspaces/ws1/documents/doc1` without `request.auth`. -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Creating a workspace with `email_verified: false`. -> `PERMISSION_DENIED`.
3. **Cross-Workspace Read**: User B (not a member of `ws1`) attempts `get` or `list` on `/workspaces/ws1/documents`. -> `PERMISSION_DENIED`.
4. **PII Scrape**: User B attempts `get` on `/users/userA`. -> `PERMISSION_DENIED`.
5. **Identity Spoofing**: User A creates a `VaultDocument` with `ownerId: "userB"`. -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: User A creates a `VaultDocument` with an unexpected `isApproved: true` field. -> `PERMISSION_DENIED`.
7. **Orphaned Subcollection Write**: User A writes to `/workspaces/nonexistent_ws/documents/doc1`. -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Creating a document with ID `../../etc/passwd` or a 500-char ID. -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: Updating `VaultDocument.workspaceId` or `VaultDocument.ownerId` or `VaultDocument.createdAt`. -> `PERMISSION_DENIED`.
10. **Timestamp Spoofing**: Creating a `DecisionRecord` with a backdated `createdAt` not equal to `request.time`. -> `PERMISSION_DENIED`.
11. **Array Exhaustion**: Writing a `KnowledgeUnit` with an `embedding` list exceeding 3072 entries or non-numeric element `[ "bad" ]`. -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: Listing `/workspaces` without `where('ownerId', '==', uid)`. -> `PERMISSION_DENIED`.
