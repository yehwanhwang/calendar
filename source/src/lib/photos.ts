// 사진 일기 사진: 올리기 전에 이 기기에서 줄이고, 받아 온 사진은 이 기기에 넣어 둔다.
//   큰 것  긴 변 2560px, JPEG 품질 0.9 (한 장 1~2MB) — 눌러서 크게 볼 때
//   작은 것 긴 변 1080px, JPEG 품질 0.82 (한 장 150~300KB) — 피드에서

export const FULL_EDGE = 2560;
export const THUMB_EDGE = 1080;

export interface PreparedPhoto {
  full: Blob;
  thumb: Blob;
  w: number;
  h: number;
  /** 사진을 찍은 날 (EXIF), 모르면 null */
  takenOn: string | null;
  /** 고르는 동안 미리 보는 주소 */
  preview: string;
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      // 폰 사진의 회전 정보(EXIF)를 반영해서 연다
      return await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    } catch {
      /* 아래 방법으로 */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 일정 대화 사진의 (큰 것, 작은 것) 줄이는 비율. 앱 domain/PhotoSize.kt 와 같다.
 * 보통 사진은 일기와 같이 긴 변 2560·1080px. 긴 캡처(긴 변이 짧은 변의 2배 넘게)는 글씨가 읽히게
 * 짧은 변 1440px·긴 변 6144px, 작은 것은 720px·2400px 까지.
 */
export function chatScales(w: number, h: number): [number, number] {
  const long = Math.max(w, h, 1);
  const short = Math.max(Math.min(w, h), 1);
  if (long / short > 2) return [Math.min(1, 6144 / long, 1440 / short), Math.min(1, 2400 / long, 720 / short)];
  return [Math.min(1, FULL_EDGE / long), Math.min(1, THUMB_EDGE / long)];
}

function toJpeg(src: CanvasImageSource, w: number, h: number, edge: number, quality: number, fixedScale?: number): Promise<{ blob: Blob; w: number; h: number }> {
  const scale = fixedScale ?? Math.min(1, edge / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#fff'; // 투명한 PNG 는 흰 바탕으로
  ctx.fillRect(0, 0, cw, ch);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, cw, ch);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve({ blob: b, w: cw, h: ch }) : reject(new Error('toBlob'))), 'image/jpeg', quality),
  );
}

/** 고른 사진 한 장을 올릴 모양(큰 것·작은 것)으로 만든다. chat 이면 일정 대화용 크기(긴 캡처를 읽히게) */
export async function preparePhoto(file: File, opts: { chat?: boolean } = {}): Promise<PreparedPhoto> {
  const [img, takenOn] = await Promise.all([decode(file), exifDate(file).catch(() => null)]);
  const w = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const h = 'naturalHeight' in img ? img.naturalHeight : img.height;
  const [fs, ts] = opts.chat ? chatScales(w, h) : [undefined, undefined];
  const full = await toJpeg(img, w, h, FULL_EDGE, 0.9, fs);
  const thumb = await toJpeg(img, w, h, THUMB_EDGE, 0.82, ts);
  if ('close' in img) img.close();
  return { full: full.blob, thumb: thumb.blob, w: full.w, h: full.h, takenOn, preview: URL.createObjectURL(thumb.blob) };
}

/** 프로필 사진: 가운데 정사각형으로 잘라 640·200px(앱의 자르기 화면과 같은 크기) */
export async function squarePhoto(file: File): Promise<{ full: Blob; thumb: Blob; preview: string }> {
  const img = await decode(file);
  const w = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const h = 'naturalHeight' in img ? img.naturalHeight : img.height;
  const side = Math.min(w, h);
  const cut = (size: number) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    c.getContext('2d')!.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
    return new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('사진을 바꾸지 못했어요.'))), 'image/jpeg', 0.9));
  };
  const [full, thumb] = await Promise.all([cut(640), cut(200)]);
  if ('close' in img) img.close();
  return { full, thumb, preview: URL.createObjectURL(thumb) };
}

/** JPEG 의 EXIF 에서 찍은 날(DateTimeOriginal)을 읽는다 */
export async function exifDate(file: Blob): Promise<string | null> {
  const buf = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
  if (buf.byteLength < 4 || buf.getUint16(0) !== 0xffd8) return null;
  let off = 2;
  while (off + 4 < buf.byteLength) {
    const marker = buf.getUint16(off);
    const len = buf.getUint16(off + 2);
    if (marker === 0xffe1 && buf.getUint32(off + 4) === 0x45786966) return readTiffDate(buf, off + 10);
    if ((marker & 0xff00) !== 0xff00) return null;
    off += 2 + len;
  }
  return null;
}

function readTiffDate(v: DataView, tiff: number): string | null {
  const le = v.getUint16(tiff) === 0x4949;
  const u16 = (o: number) => v.getUint16(o, le);
  const u32 = (o: number) => v.getUint32(o, le);
  const ascii = (o: number, n: number) => {
    let s = '';
    for (let i = 0; i < n && o + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(o + i));
    return s;
  };
  const find = (ifd: number, tag: number): number | null => {
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (u16(e) === tag) return e;
    }
    return null;
  };
  const ifd0 = tiff + u32(tiff + 4);
  const exifPtr = find(ifd0, 0x8769);
  const dateFrom = (entry: number | null) => {
    if (entry == null) return null;
    const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(ascii(tiff + u32(entry + 8), 19));
    return m && m[1] !== '0000' ? `${m[1]}-${m[2]}-${m[3]}` : null;
  };
  if (exifPtr != null) {
    const sub = tiff + u32(exifPtr + 8);
    const d = dateFrom(find(sub, 0x9003));
    if (d) return d;
  }
  return dateFrom(find(ifd0, 0x0132));
}

export function blobToBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

export function base64ToBlob(b64: string, type = 'image/jpeg'): Blob {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return new Blob([out], { type });
}

// ---- 이 기기에 넣어 두기 (Cache Storage, 못 쓰면 이번 방문 동안만) ----
const CACHE = 'couple-photos-v1';
const urls = new Map<string, Promise<string>>();
const keyUrl = (id: string) => `${location.origin}/__photo/${id}`;

async function fromDisk(id: string): Promise<Blob | null> {
  try {
    const c = await caches.open(CACHE);
    const r = await c.match(keyUrl(id));
    return r ? await r.blob() : null;
  } catch {
    return null;
  }
}

async function toDisk(id: string, b: Blob) {
  try {
    const c = await caches.open(CACHE);
    await c.put(keyUrl(id), new Response(b, { headers: { 'Content-Type': b.type || 'image/jpeg' } }));
  } catch {
    /* 저장 공간이 없으면 넘어간다 */
  }
}

/** 로그아웃하면 이 기기에 받아 둔 사진도 지운다 */
export function forgetPhotos() {
  urls.forEach((p) => void p.then((u) => URL.revokeObjectURL(u)).catch(() => {}));
  urls.clear();
  try {
    void caches.delete(CACHE).catch(() => {});
  } catch {
    /* 무시 */
  }
}

/** 방금 올린 사진은 다시 받지 않게 바로 넣어 둔다 */
export function rememberPhoto(id: string, b: Blob) {
  urls.set(id, Promise.resolve(URL.createObjectURL(b)));
  void toDisk(id, b);
}

/** 한꺼번에 받는 사진 수. 한 장씩 따로 받아 먼저 온 것부터 보인다(예전에는 여섯 장을 한 답에 담아 다 와야 보였다) */
const LANES = 6;

/** 사진 주소를 돌려준다. 이 기기에 없으면 fetchOne 으로 받아 온다. */
export function photoLoader(fetchOne: (id: string) => Promise<Blob>) {
  const queue: Array<() => void> = [];
  let running = 0;
  const lane = async (id: string) => {
    if (running >= LANES) await new Promise<void>((go) => queue.push(go));
    running++;
    try {
      return await fetchOne(id);
    } finally {
      running--;
      queue.shift()?.();
    }
  };

  return (id: string): Promise<string> => {
    const hit = urls.get(id);
    if (hit) return hit;
    const p = (async () => {
      let b = await fromDisk(id);
      if (!b) {
        b = await lane(id);
        void toDisk(id, b);
      }
      return URL.createObjectURL(b);
    })();
    urls.set(id, p);
    p.catch(() => urls.delete(id)); // 실패하면 다음에 다시
    return p;
  };
}
