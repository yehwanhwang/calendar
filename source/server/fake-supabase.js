// Supabase Storage 흉내(테스트·개발 서버용): server/seoul.js 가 쓰는 요청만, 답 모양은 실제 storage API 와 같게.
export function fakeSupabase({ url = 'https://seoulseoulseoulseoul.supabase.co', key = 'sb_secret_test' } = {}) {
  const files = new Map(); // '커플/파일' → 바이트
  const state = { url, key, files, bucket: null, down: false, calls: [] };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const bad = (status, error) => json({ statusCode: String(status), error, message: error }, status === 404 ? 400 : status);
  state.fetch = async (address, init = {}) => {
    const u = new URL(address);
    const method = init.method ?? 'GET';
    const path = decodeURIComponent(u.pathname.replace(/^\/storage\/v1\//, ''));
    state.calls.push(`${method} ${path}`);
    if (state.down) return bad(540, 'Project paused');
    const headers = new Headers(init.headers);
    // 올리기 주소로 온 것은 표만 본다
    const put = /^object\/upload\/sign\/([^/]+)\/(.+)$/.exec(path);
    if (put && method === 'PUT') {
      if (u.searchParams.get('token') !== `t-${put[2]}`) return bad(400, 'InvalidJWT');
      if (!state.bucket.allowed_mime_types.includes(headers.get('Content-Type'))) return bad(415, 'invalid_mime_type');
      const bytes = new Uint8Array(await new Response(init.body).arrayBuffer());
      if (bytes.length > state.bucket.file_size_limit) return bad(413, 'Payload too large');
      if (files.has(put[2])) return bad(409, 'Duplicate');
      files.set(put[2], bytes);
      return json({ Key: `${put[1]}/${put[2]}` });
    }
    if (headers.get('apikey') !== key || headers.get('Authorization') !== `Bearer ${key}`) return bad(401, 'Unauthorized');
    const body = init.body ? JSON.parse(init.body) : null;
    if (method === 'POST' && path === 'bucket') {
      if (state.bucket) return bad(409, 'Duplicate');
      state.bucket = body;
      return json({ name: body.name });
    }
    if (!state.bucket) return bad(404, 'Bucket not found');
    if (put && method === 'POST') return json({ url: `/object/upload/sign/${put[1]}/${put[2]}?token=t-${put[2]}` });
    if (method === 'POST' && path.startsWith('object/list/')) {
      const prefix = body.prefix ? `${body.prefix}/` : '';
      const names = new Map();
      for (const k of files.keys()) {
        if (!k.startsWith(prefix)) continue;
        const [name, ...more] = k.slice(prefix.length).split('/');
        names.set(name, { name, id: more.length ? null : k });
      }
      return json([...names.values()].slice(0, body.limit));
    }
    if (method === 'DELETE') {
      for (const k of body.prefixes) files.delete(k);
      return json([]);
    }
    const got = files.get(path.replace(/^object\/[^/]+\//, ''));
    return method === 'GET' && got ? new Response(got, { headers: { 'Content-Type': 'image/jpeg' } }) : bad(404, 'not_found');
  };
  return state;
}
