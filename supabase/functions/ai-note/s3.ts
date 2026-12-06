// Tiny AWS Signature V4 helper (query-string signing) for Backblaze B2's S3-compatible API.
// Works in Deno (Supabase Edge Functions) and Node 20+. No dependencies.
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function hmac(key: string | ArrayBuffer, msg: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? enc.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(msg));
}
const esc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
export const encodePath = (p: string) => p.split('/').map(esc).join('/');

export async function presign(o: {
  method: string; host: string; path: string; keyId: string; secret: string; region: string;
  expires?: number; query?: Record<string, string>; now?: Date;
}): Promise<string> {
  const now = o.now || new Date();
  const amz = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = amz.slice(0, 8);
  const scope = `${date}/${o.region}/s3/aws4_request`;
  const q: Record<string, string> = {
    ...(o.query || {}),
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${o.keyId}/${scope}`,
    'X-Amz-Date': amz,
    'X-Amz-Expires': String(o.expires || 900),
    'X-Amz-SignedHeaders': 'host',
  };
  const cq = Object.keys(q).sort().map((k) => esc(k) + '=' + esc(q[k])).join('&');
  const canonical = [o.method, o.path, cq, `host:${o.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const sts = ['AWS4-HMAC-SHA256', amz, scope, await sha256(canonical)].join('\n');
  let k = await hmac('AWS4' + o.secret, date);
  k = await hmac(k, o.region);
  k = await hmac(k, 's3');
  k = await hmac(k, 'aws4_request');
  const sig = hex(await hmac(k, sts));
  return `https://${o.host}${o.path}?${cq}&X-Amz-Signature=${sig}`;
}
