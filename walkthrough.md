# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 2

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Verified Email Check | `server/auth.ts` | 48 | `requireAuth` only rejected when `decoded.email_verified === false`, which could allow a token whose `email_verified` claim was `undefined`. | Medium | Fixed | Changed the guard to `decoded.email_verified !== true` to match `firestore.rules`. |
| HTTP Response Headers | `server.ts` | 12 | Express responses did not set baseline browser MIME-sniffing or referrer headers. | Low | Fixed | Added `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` middleware. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Server-Side Auth & Workspace Isolation | `server/auth.ts`, `server/firestoreRest.ts` | Every protected `/api/*` endpoint verifies the Firebase ID token via `verifyIdToken` and enforces workspace membership via Firestore REST API using the caller's token. |
| Firestore Rules & PII Isolation | `firestore.rules` | Default-deny catch-all, strict field allowlists (`hasOnly`), size bounds on all strings/arrays, verified email requirement, and strict owner-only access on `/users/{userId}`. |
| Path & ID Validation | `server/firestoreRest.ts`, `server/routes.ts` | All workspace and document IDs are validated against `^[a-zA-Z0-9_-]{1,128}$` before URL interpolation or database queries. |
| Safe Rendering | `src/components/*.tsx` | Uses React JSX text bindings throughout; zero `dangerouslySetInnerHTML`, `innerHTML`, or `eval`. |
| Transitive Dependency Notice | `package.json`, `bun.lock` | `bun audit` flagged a transitive `@grpc/grpc-js` advisory inside `firebase` / `firebase-admin` (`@google-cloud/firestore`), which is unused at runtime because server Firestore access uses the Firestore REST API. | `Needs Follow-Up` |

## PoC Verification

### Verified Email Claim Bypass on Missing Claim

#### Summary
| Field | Value |
|---|---|
| Issue Type | Incomplete Identity Claim Check |
| Impact | Medium |
| Affected File | `server/auth.ts:48` |
| Test Scenario | A Firebase ID token with `uid` set and `email_verified: undefined` sent to `POST /api/ask`. |

#### How It Was Fixed
Updated `requireAuth` to require strict equality (`decoded.email_verified !== true`) before attaching `req.authContext`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request with `Authorization: Bearer <token>` reaches `requireAuth` in `server/auth.ts` | Token is decoded via `getAdminAuth().verifyIdToken(idToken)` |
| 2 | Execution reaches `if (decoded.email_verified !== true)` at `server/auth.ts:48` | Condition evaluates to `true` for `false` or `undefined` |
| 3 | Response returns `403` JSON `{ error: 'Verified email identity is required.' }` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Tokens lacking an explicit `email_verified: true` claim are rejected before any API route handler executes.
