import { createApp } from './app.ts';
import { installShutdownGuard } from './lib/shutdown.ts';
import { startModules } from './modules/index.ts';
import { requestTimeoutSeconds } from './lib/request-timeout.ts';
import { hasUntrustedProxyHeader, inNets } from './lib/nets.ts';

const PORT = Number(process.env.BURROW_PORT ?? process.env.PORT ?? 7780);
const TRUST = process.env.BURROW_TRUST_PROXY === '1';

/**
 * Bind the LAN, with no direct port forward (ISC-65).
 *
 * An optional cloudflared tunnel may stand in front; trusted proxy mode carries
 * its public door with Secure cookies (ISC-261), the host gate (ISC-266), and
 * the panel gate (ISC-267).
 */
const HOST = process.env.BURROW_HOST ?? '0.0.0.0';

const { db, fetch } = createApp();

// The one place background lanes come alive. `createApp` stays inert on
// purpose, so tests, drills and scripts never acquire a ticking timer.
startModules(db);
installShutdownGuard(db);

const tlsCert = process.env.BURROW_TLS_CERT;
const tlsKey = process.env.BURROW_TLS_KEY;
const tlsPort = Number(process.env.BURROW_TLS_PORT ?? 0);
const caDownload = process.env.BURROW_TLS_CA_DOWNLOAD;

function listen(https: boolean) {
  return Bun.serve({
    port: https ? tlsPort : PORT,
    hostname: HOST,
    ...(https && tlsCert && tlsKey ? { tls: { cert: Bun.file(tlsCert), key: Bun.file(tlsKey) } } : {}),
    async fetch(req, srv) {
      const socketIp = srv.requestIP(req)?.address ?? '127.0.0.1';
      if (new URL(req.url).pathname === '/family-dashboard-ca.cer' && req.method === 'GET' && caDownload) {
        if (hasUntrustedProxyHeader(req) || !inNets(socketIp, process.env.BURROW_WALL_NETS)) return new Response('Not found', { status: 404 });
        return new Response(Bun.file(caDownload), { headers: { 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="family-dashboard-ca.cer"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
      }
      const cf = req.headers.get('cf-connecting-ip');
      const ip = TRUST && cf ? cf : socketIp;
      const secure = https || (TRUST && req.headers.get('x-forwarded-proto') === 'https');
      const quietFor = requestTimeoutSeconds(req.method, new URL(req.url).pathname);
      if (quietFor !== null) srv.timeout(req, quietFor);
      return fetch(req, ip, secure);
    },
  });
}

const server = listen(false);
console.log(`The Burrow is open at http://${server.hostname}:${server.port}`);
if (tlsPort && tlsCert && tlsKey) {
  const secureServer = listen(true);
  console.log(`The Burrow is open at https://${secureServer.hostname}:${secureServer.port}`);
}
