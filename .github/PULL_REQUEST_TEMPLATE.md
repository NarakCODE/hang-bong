## Summary
<!-- Briefly describe what changed and why. -->

## Change Type
- [ ] `feature/*` -> `development`
- [ ] `fix/*` -> `development`
- [ ] `hotfix/*` -> `main` (critical production fix)
- [ ] `development` -> `main` (release promotion)

## Database & Backward Compatibility
- [ ] No database schema changes
- [ ] New Drizzle migration generated in `packages/db/drizzle/` and tested twice (`db:migrate:prod`)
- [ ] Schema change is expand-and-contract / backward compatible with currently running API & Worker
- [ ] Destructive DDL intentional (label PR `allow-destructive-migration` and describe rollback plan below)

## Production & Multi-Tenant Safety
- [ ] Tenant / store isolation (`storeId` scoping, RBAC) preserved
- [ ] Payment / Bakong KHQR / BullMQ worker idempotency preserved
- [ ] No secrets, tokens, or `.env*` values committed

## Verification
- [ ] `pnpm lint && pnpm lint:design`
- [ ] `pnpm typecheck`
- [ ] `pnpm test`
- [ ] `pnpm build`
