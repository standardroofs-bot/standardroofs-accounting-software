# SR-Books ERP — Antigravity Project Rules

1. **Read `UPGRADES.md` First:**
   - Before starting any task, read `UPGRADES.md` to understand recent completed features and the current architecture.

2. **Token-Saving Workspace Boundaries:**
   - Never scan, list, or read `.next/`, `.pgdata/`, `node_modules/`, `assets/`, `public/`, `backups/`, or `package-lock.json`.
   - Only inspect files explicitly tagged with `@` or directly required by the user's request.

3. **Security, Schema & RBAC Preservation:**
   - Preserve existing database schemas, multi-tenant (`companyId`) isolation, authentication, and RBAC rules unless explicitly asked to change them.

4. **Update `UPGRADES.md` After Every Change:**
   - After completing any feature, UI fix, or bug fix, automatically append a concise 3-line entry (`Date | Feature/Fix | Files Modified`) to the top of `UPGRADES.md` (right below the log header) so the next new chat stays up to date.
