# SR-Books (v2.6.0-enterprise)

Stack: Next.js 15.5.29, Prisma, Neon PostgreSQL, Node 24.
Workspace: `E:\standardroof accounting software` only.

## Hard boundaries

- Do not read, edit, or print `.env`, `.env.*`, or database URLs.
- Do not SSH into `200.97.178.87` or touch `/opt/sr-books`.
- Do not run `git push`, `git add .`, or `npx prisma db push`.
- Local DB must stay on a Neon dev branch, not production `neondb`.

## Invariants to preserve

- Keep `src/middleware.ts` redirects on forwarded host / `APP_URL`, not `localhost:3000`.
- Keep `src/app/api/labour/route.ts` allocating the next free `SRE-` / `SRL-` code.
- Keep `deploy/deploy-sr-books.sh` using `npm ci --include=dev`.
- Do not reintroduce Invi in Standard People or Attendance.

## Verification before stopping

1. Run `npx tsc --noEmit`.
2. Run `npm run build`.
3. If `.next/standalone` exists, copy `.next/static` and `public` into `.next/standalone` (do not touch `.env`), restart `localhost:3000`, and check `.next/BUILD_ID` matches the new build.
4. Report exact modified file paths, commands run, and what still needs manual testing.
