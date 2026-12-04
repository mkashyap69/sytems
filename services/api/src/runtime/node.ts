import type { IncomingMessage, ServerResponse } from 'node:http';

const MAX_BODY = 2 * 1024 * 1024;

/** Adapt a Node request to a fetch Request, run the handler, and write the Response back. */
export async function handleNode(
  handler: (req: Request) => Promise<Response>,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const host = req.headers.host ?? 'localhost';
    const url = new URL(req.url ?? '/', `http://${host}`);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) for (const x of v) headers.append(k, x);
      else headers.set(k, v);
    }
    const method = req.method ?? 'GET';
    let body: Buffer | undefined;
    if (method !== 'GET' && method !== 'HEAD') {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const c of req) {
        size += (c as Buffer).length;
        if (size > MAX_BODY) {
          res.writeHead(413, { 'content-type': 'application/json' }).end('{"error":"request too large"}');
          return;
        }
        chunks.push(c as Buffer);
      }
      body = Buffer.concat(chunks);
    }
    const response = await handler(new Request(url, { method, headers, ...(body && body.length ? { body: new Uint8Array(body) } : {}) }));
    const out: Record<string, string | string[]> = {};
    response.headers.forEach((v, k) => {
      out[k] = v;
    });
    const cookies = response.headers.getSetCookie?.();
    if (cookies?.length) out['set-cookie'] = cookies;
    res.writeHead(response.status, out);
    res.end(method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    console.error('node adapter failed', e instanceof Error ? e.message : e);
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
    res.end('{"error":"server_error"}');
  }
}
