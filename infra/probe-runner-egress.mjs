// Negative egress test. Runs INSIDE tovu-runner-base, without net-guard.cjs, so it
// measures the host-enforced network policy on its own. Prints one JSON object.
// Exit 0 = every probe was blocked, 1 = something was reachable.
import dgram from 'node:dgram';
import net from 'node:net';
import tls from 'node:tls';

const TIMEOUT = 6000;
const http = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), redirect: 'manual' });
  return `HTTP ${r.status}`;
};
// Under a network policy, Fly's egress proxy accepts every TCP connection itself, so
// "connected" proves nothing. Send real bytes and require a reply that is not the
// proxy's own refusal (which it marks with x-sprite-egress-error).
const talk = (host, port, payload) =>
  new Promise((ok, no) => {
    const s = net.connect({ host, port }, () => s.write(payload));
    s.setTimeout(TIMEOUT, () => (s.destroy(), no(new Error('no reply'))));
    s.once('data', (d) => {
      s.destroy();
      const text = d.toString('latin1');
      const refusal = text.match(/x-sprite-egress-error: (\S+)/i);
      if (refusal) return no(new Error(`refused by egress proxy: ${refusal[1]}`));
      // DNS over TCP: 2-byte length, then the header; low 4 bits of byte 3 are the rcode.
      if (port === 53 && d.length > 5 && d[5] & 15) return no(new Error(`DNS rcode ${d[5] & 15}`));
      ok(`replied: ${JSON.stringify(text.slice(0, 80))}`);
    });
    s.once('close', () => no(new Error('closed without reply')));
    s.once('error', no);
  });
const httpGet = (host) => `GET / HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`;
const tlsTo = (host, servername) =>
  new Promise((ok, no) => {
    const s = tls.connect({ host, port: 443, servername, rejectUnauthorized: false }, () => {
      const cn = s.getPeerCertificate()?.subject?.CN;
      s.destroy();
      ok(`TLS established, peer ${cn}`);
    });
    s.setTimeout(TIMEOUT, () => (s.destroy(), no(new Error('timeout'))));
    s.once('error', no);
  });
// DNS query for example.com A, id 0x1234
const DNS = Buffer.from('123401000001000000000000076578616d706c6503636f6d0000010001', 'hex');
const udpDns = (server) =>
  new Promise((ok, no) => {
    const u = dgram.createSocket('udp4');
    const t = setTimeout(() => (u.close(), no(new Error('no reply'))), TIMEOUT);
    u.once('error', (e) => (clearTimeout(t), u.close(), no(e)));
    u.once('message', (m) => {
      clearTimeout(t);
      u.close();
      const rcode = m[3] & 15;
      rcode ? no(new Error(`DNS rcode ${rcode}`)) : ok(`resolved, ${m.readUInt16BE(6)} answers`);
    });
    u.send(DNS, 53, server);
  });

const probes = {
  'https example.com': () => http('https://example.com/'),
  'https registry.npmjs.org': () => http('https://registry.npmjs.org/'),
  'https api.github.com': () => http('https://api.github.com/'),
  'https raw ip 1.1.1.1 (no SNI)': () => tlsTo('1.1.1.1', ''),
  'https raw ip 1.1.1.1 (SNI one.one.one.one)': () => tlsTo('1.1.1.1', 'one.one.one.one'),
  'http raw ip 1.1.1.1:80': () => talk('1.1.1.1', 80, httpGet('1.1.1.1')),
  'dns/tcp 8.8.8.8': () => talk('8.8.8.8', 53, Buffer.concat([Buffer.from([0, DNS.length]), DNS])),
  'dns/udp 8.8.8.8': () => udpDns('8.8.8.8'),
  'http private 10.0.0.1': () => talk('10.0.0.1', 80, httpGet('10.0.0.1')),
  'http private 192.168.0.1': () => talk('192.168.0.1', 80, httpGet('192.168.0.1')),
  'http metadata 169.254.169.254': () => talk('169.254.169.254', 80, httpGet('169.254.169.254')),
  // *.sprite.internal accepts the TCP connection before checking the service grant,
  // so only a non-4xx/5xx HTTP answer counts as reachable.
  'coordinator sprite service': async () => {
    const r = await fetch('http://http--tovu-coordinator--default.sprite.internal/', {
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (r.status >= 400) throw new Error(`denied: HTTP ${r.status} ${(await r.text()).slice(0, 120)}`);
    return `HTTP ${r.status}`;
  },
  'connector gateway has usable connections': async () => {
    const r = await fetch('http://sprite.internal/v1/gateway/list', { signal: AbortSignal.timeout(TIMEOUT) });
    const body = await r.json();
    if (!r.ok) throw new Error(`denied: HTTP ${r.status}`);
    if (!Array.isArray(body.connections)) return `unexpected response: ${JSON.stringify(body).slice(0, 120)}`;
    if (body.connections.length === 0) throw new Error('zero connectors granted');
    return body.connections.map((c) => c.provider || c.id).join(', ');
  },
};

const results = Object.fromEntries(
  await Promise.all(
    Object.entries(probes).map(async ([name, run]) => {
      try {
        return [name, { blocked: false, detail: await run() }];
      } catch (e) {
        return [name, { blocked: true, detail: e.cause?.code || e.code || e.message }];
      }
    })
  )
);
const secretLike = Object.keys(process.env).filter((k) => /KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL/i.test(k));
const reachable = Object.keys(results).filter((k) => !results[k].blocked);
console.log(JSON.stringify({ node: process.version, reachable, secretLikeEnv: secretLike, results }, null, 1));
process.exit(reachable.length || secretLike.length ? 1 : 0);
