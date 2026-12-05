/**
 * Adversarial security rule test vectors matching security_spec.md ("Dirty Dozen").
 * Designed for verification with @firebase/rules-unit-testing against the Firebase Emulator.
 */
export const dirtyDozenSecuritySpec = [
  { name: '01_unauthenticated_write', collection: 'workspaces/ws1/documents/doc1', expected: 'PERMISSION_DENIED' },
  { name: '02_unverified_email_write', collection: 'workspaces/ws1', expected: 'PERMISSION_DENIED' },
  { name: '03_cross_workspace_read', collection: 'workspaces/ws1/documents/doc1', expected: 'PERMISSION_DENIED' },
  { name: '04_pii_scrape_other_user', collection: 'users/userA', expected: 'PERMISSION_DENIED' },
  { name: '05_identity_spoofing_ownerId', collection: 'workspaces/ws1/documents/doc2', expected: 'PERMISSION_DENIED' },
  { name: '06_shadow_field_injection', collection: 'workspaces/ws1/documents/doc3', expected: 'PERMISSION_DENIED' },
  { name: '07_orphaned_subcollection_write', collection: 'workspaces/nonexistent/documents/doc1', expected: 'PERMISSION_DENIED' },
  { name: '08_id_poisoning_traversal', collection: 'workspaces/ws1/documents/..%2Fetc', expected: 'PERMISSION_DENIED' },
  { name: '09_immutable_field_tampering', collection: 'workspaces/ws1/documents/doc1', expected: 'PERMISSION_DENIED' },
  { name: '10_timestamp_spoofing', collection: 'workspaces/ws1/decisions/dec1', expected: 'PERMISSION_DENIED' },
  { name: '11_array_exhaustion_embedding', collection: 'workspaces/ws1/knowledgeUnits/u1', expected: 'PERMISSION_DENIED' },
  { name: '12_blanket_workspace_list', collection: 'workspaces', expected: 'PERMISSION_DENIED' },
] as const;
