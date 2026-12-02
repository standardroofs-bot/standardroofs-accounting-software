# SR-Books Day-1 Production Go-Live Checklist (`erp.standardroofs.in`)

## Prerequisites (3 Credentials Needed After MD Approval)
1. **Hostinger KVM 2 VPS (Mumbai)** — Ubuntu 24.04 LTS IPv4 & root SSH access.
2. **Neon PostgreSQL (Singapore, Launch Plan)** — `DATABASE_URL` (pooled) & `DIRECT_URL` (direct).
3. **Cloudflare R2 (`srbooks-vault` private bucket)** — `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.

---

## Stage 1: Provision & Harden VPS (Day 1 — 30 min)
1. In **Hostinger DNS**, add an `A` record: `erp` -> `<VPS_IPv4>` (do not alter existing website or email MX records).
2. SSH as root and run the bootstrap script:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/Srimani26/standardroof-accounting-software/main/deploy/setup-vps.sh | bash
   ```
3. Copy your SSH public key to `/home/deploy/.ssh/authorized_keys` (`chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys`).
4. Disable root SSH & password login in `/etc/ssh/sshd_config` (`PermitRootLogin no`, `PasswordAuthentication no`) and run `systemctl reload ssh`.

## Stage 2: Configure Environment, Nginx & SSL (Day 1 — 30 min)
1. Create `/srv/srbooks/shared/.env` from `deploy/.env.production.example` with:
   - `DATABASE_URL` & `DIRECT_URL` (Neon Singapore)
   - `AUTH_SECRET` & `SESSION_SECRET` (`openssl rand -hex 32`)
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET=srbooks-vault`
   - `APP_URL=https://erp.standardroofs.in` & `NEXT_PUBLIC_APP_URL=https://erp.standardroofs.in`
2. As `deploy`, run first deployment:
   ```bash
   bash <(curl -fsSL https://raw.githubusercontent.com/Srimani26/standardroof-accounting-software/main/deploy/deploy.sh) main
   ```
3. As `root`, install Nginx config & obtain free Let's Encrypt SSL:
   ```bash
   cp /srv/srbooks/current/deploy/nginx-erp.standardroofs.in.conf /etc/nginx/sites-available/erp.standardroofs.in
   ln -sfn /etc/nginx/sites-available/erp.standardroofs.in /etc/nginx/sites-enabled/erp.standardroofs.in
   rm -f /etc/nginx/sites-enabled/default
   certbot --nginx -d erp.standardroofs.in
   nginx -t && systemctl reload nginx
   ```

## Stage 3: Nightly R2 Backups & Verification (Day 2 — 30 min)
1. Add the nightly `02:00 IST` cron job as `deploy`:
   ```bash
   crontab -e
   # Add:
   0 2 * * * /srv/srbooks/current/deploy/backup-db.sh
   ```
2. Run a manual backup test: `bash /srv/srbooks/current/deploy/backup-db.sh` and check `/srv/srbooks/shared/logs/backup.log`.
3. Verify `curl -fsS https://erp.standardroofs.in/api/health` returns `{"status":"ok","db":"connected",...}`.
4. Verify MD (`gowrishanker.g@standardroofs.in`), HR (`monika@standardroofs.in`), and Super Admin (`srimanikandan@standardroofs.in`) logins + `/change-password` flow + WhatsApp E-Sign link.
