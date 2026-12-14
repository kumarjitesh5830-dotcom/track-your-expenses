# Security Specification & Threat Model

## 1. Core Data Invariants

1. **Strict Tenant Isolation**: Every document under `/users/{uid}/...` must belong exclusively to `uid == request.auth.uid`, and `uid` inside the document payload must match both the path `{uid}` and `request.auth.uid`.
2. **Verified Identity**: Financial subcollection writes and profile updates require `request.auth != null && request.auth.token.email_verified == true` (except initial `users/{uid}` registration so newly signed-up email/password users can store their profile and trigger email verification).
3. **Immutable Ownership & Timestamps**: `uid` and `createdAt` cannot be modified after document creation; `createdAt` and `updatedAt` must equal `request.time`.
4. **Admin Privilege Separation**: Normal users cannot self-assign `role: "admin"` or write to `admins/{uid}` or `appConfig/{configId}`. Only verified admins (via `admins/{uid}` or verified bootstrap owner email) can mutate global branding (`appConfig/branding`) or global feature flags (`appConfig/features`).
5. **Bounded Types & Sizes**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), all strings have strict `.size()` bounds, arrays are bounded (`<= 20` items), and monetary minor units are validated integers (`int`).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)

1. Unauthenticated read on `/users/userA/transactions/tx1` -> `PERMISSION_DENIED`
2. Cross-tenant read by `userB` on `/users/userA/transactions/tx1` -> `PERMISSION_DENIED`
3. Cross-tenant list query by `userB` on `/users/userA/accounts` -> `PERMISSION_DENIED`
4. Identity spoofing create by `userB` in `/users/userB/transactions/tx1` with `uid: "userA"` -> `PERMISSION_DENIED`
5. Self-escalation create by `userB` on `/users/userB` with `role: "admin"` -> `PERMISSION_DENIED`
6. Self-escalation update by `userB` on `/users/userB` changing `role` from `"user"` to `"admin"` -> `PERMISSION_DENIED`
7. Shadow field injection on `/users/userB/accounts/acc1` containing undocumented `"isVerified": true` -> `PERMISSION_DENIED`
8. Spoofed timestamp create on `/users/userB/transactions/tx1` with backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`
9. Normal user `userB` attempting to update `/appConfig/branding` -> `PERMISSION_DENIED`
10. Unverified email user with spoofed email claim attempting to update `/appConfig/branding` (`email_verified: false`) -> `PERMISSION_DENIED`
11. Resource exhaustion ID poisoning: writing document ID of length 250 chars with invalid characters -> `PERMISSION_DENIED`
12. Unbounded string / array payload: transaction `notes` > 600 chars or `tags` > 15 items -> `PERMISSION_DENIED`
