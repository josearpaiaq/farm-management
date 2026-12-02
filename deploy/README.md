# Deploying to AWS Lightsail

One server runs two containers: the app (the API, which also serves the
built web app) and Caddy (HTTPS). The database is Neon. Everything is
configured through `deploy/.env`, so moving to another host (e.g. Google
Cloud Run) only needs the same image and env vars.

```
browser ──HTTPS──> Caddy :443 ──> app :3000 ──> Neon (Postgres)
```

Every push to `main` deploys itself (`.github/workflows/ci.yml`):

1. Tests pass, then the image is built and pushed to GitHub Container
   Registry as `ghcr.io/josearpaiaq/farm-management`, tagged `latest` and
   `sha-<commit>`.
2. Pending database migrations (`api/prisma/migrations`) are applied to Neon.
3. Over SSH, the server runs `deploy.sh sha-<commit>`: `git pull` for
   config changes, then switches to that image.

Migrations run while the previous version is still serving for a minute,
so make them backward compatible when you can: add first, and remove
columns or tables the old code still reads in a later deploy.

## 1. Database (Neon)

1. Create a project at neon.tech and copy its connection string
   (Dashboard > Connect). It looks like
   `postgresql://user:pass@ep-xxx.neon.tech/neondb?sslmode=require`.
2. Use the **direct** connection string (host without `-pooler`) for
   migrations. Create the schema from your machine:

   ```bash
   cd api && DATABASE_URL='<neon-direct-url>' pnpm db:migrate
   ```

   A database created before the migrations existed only needs to be
   marked as up to date with the baseline once:
   `DATABASE_URL='<neon-direct-url>' pnpm prisma migrate resolve --applied 0_init`.
   `pnpm db:status` shows what is applied and what is pending.

## 2. Server (Lightsail)

1. Create an instance: Linux/Unix, **OS only > Ubuntu 24.04 LTS**, the 1 GB
   RAM plan or larger.
2. **Networking**: create a static IP and attach it to the instance, then
   in the IPv4 firewall allow **HTTPS (443)** next to the default SSH (22)
   and HTTP (80) rules.
3. Domain: point an `A` record at the static IP. Without a domain, use
   `<ip-with-dashes>.sslip.io` (e.g. `3-14-15-92.sslip.io`), which resolves
   to that IP and gets a real certificate.
4. Connect (browser SSH in the Lightsail console, or
   `ssh -i <key>.pem ubuntu@<ip>`) and install Docker and some swap as a memory
   safety net:

   ```bash
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker ubuntu   # then log out and back in

   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```

5. Get the code. For a private repo, add a read-only deploy key: run
   `ssh-keygen -t ed25519` on the server and add `~/.ssh/id_ed25519.pub`
   in GitHub > repo Settings > Deploy keys.

   ```bash
   git clone git@github.com:josearpaiaq/farm-management.git
   cd farm-management/deploy
   cp .env.example .env && nano .env   # DOMAIN, DATABASE_URL, AUTH_SECRET…
   ```

6. Let the server download the private image: create a GitHub token
   (Settings > Developer settings > Personal access tokens > Tokens
   (classic)) with only the `read:packages` scope, then log in once:

   ```bash
   docker login ghcr.io -u <github-user>   # paste the token as password
   docker compose pull && docker compose up -d
   ```

7. Open `https://<DOMAIN>`. Caddy issues the certificate on the first
   request, which can take a few seconds.

## Automatic deploys

One-time setup; after it, merging to `main` is the whole deploy.

1. On your machine, create a key used only for deploys:

   ```bash
   ssh-keygen -t ed25519 -N '' -C github-deploy -f ~/.ssh/farm_deploy
   ```

2. On the server, allow that key to run `deploy.sh` and nothing else.
   Append this line to `~/.ssh/authorized_keys`, with the content of
   `~/.ssh/farm_deploy.pub` at the end:

   ```
   command="/home/ubuntu/apps/farm-management/deploy/deploy.sh",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 AAAA... github-deploy
   ```

3. In GitHub, go to repo Settings > Environments, create `production`,
   optionally limit it to the `main` branch, and add these secrets:

   | Secret | Value |
   | --- | --- |
   | `DATABASE_URL` | Neon **direct** connection string (for migrations) |
   | `SSH_HOST` | the server's static IP |
   | `SSH_USER` | `ubuntu` |
   | `SSH_PRIVATE_KEY` | content of `~/.ssh/farm_deploy` |
   | `SSH_KNOWN_HOSTS` | output of `ssh-keyscan -t ed25519 <static-ip>` |

## Day to day

Deploys need nothing. On the server, in `farm-management/deploy`:

| Task | Command |
| --- | --- |
| Deploy by hand (e.g. CI is down) | `./deploy.sh latest` |
| Roll back | `./deploy.sh sha-<commit>` (see the package's tags on GitHub; mind any migration that ran since) |
| Security updates (Caddy, OS) | `docker compose pull caddy && docker compose up -d`, then `sudo apt update && sudo apt upgrade -y` |
| App logs | `docker compose logs -f app` |
| Restart | `docker compose restart app` |
| Stop everything | `docker compose down` |

To verify a user's email by hand, run the script from your machine
against Neon:

```bash
cd api && DATABASE_URL='<neon-url>' pnpm verify-user <email>
```

## Try the production setup locally

```bash
docker build -t farm-management .
```

Or run the full stack with `DOMAIN=localhost` in `deploy/.env` and
`DATABASE_URL` pointing at `host.docker.internal` (Caddy then serves a
local certificate that browsers warn about).
