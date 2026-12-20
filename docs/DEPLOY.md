# Deploy the personal workspace

## Vercel

Import the fork. The app uses the project's production domain for metadata by default. To use a custom canonical address, set `NEXT_PUBLIC_SITE_URL` to the full public URL before building.

## Docker Compose

Run `docker compose -f deploy/docker-compose.yml up -d --build` from the repository root. The default serves HTTP on port 80. The app can read optional runtime settings from the repository's `.env.local`.

For public hosting, point your domain to the server and set both Compose variables before building. Caddy handles HTTPS for the configured domain.

```sh
SITE_ADDRESS=chess.example.org NEXT_PUBLIC_SITE_URL=https://chess.example.org \
  docker compose -f deploy/docker-compose.yml up -d --build
```

## Sharing

Short review links need your own Upstash Redis instance. Set `KV_REST_API_URL` and `KV_REST_API_TOKEN` on the deployed app. Links use the origin that serves the share request. Shared reviews expire after a year. The installed app's mobile share target works independently of Redis.

The fork sends no analytics and registers no scheduled jobs. Review sharing is its only Redis consumer.

See [.env.example](../.env.example) for optional Lichess and recognition settings. Check the deployment at `/api/health`.
