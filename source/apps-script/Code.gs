// 부부 캘린더 서버 — 이 파일을 Apps Script 편집기의 Code.gs 에 통째로 붙여 넣는다.
// 직접 고치지 말고 server/ 를 고친 뒤 npm run build:gas 로 다시 만든다.
"use strict";
var CoupleCal = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod2) => __copyProps(__defProp({}, "__esModule", { value: true }), mod2);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // server/gas-entry.js
  var gas_entry_exports = {};
  __export(gas_entry_exports, {
    check: () => check,
    doGet: () => doGet,
    doPost: () => doPost,
    migrateMissing: () => migrateMissing,
    migrateToCloudflare: () => migrateToCloudflare,
    onOpen: () => onOpen,
    setup: () => setup
  });

  // node_modules/@noble/hashes/_u64.js
  var fromNumH = (n) => n / 2 ** 32 | 0;
  var fromNumL = (n) => n >>> 0;
  function setU64FromNum(view, byteOffset, n, isLE2) {
    const h = fromNumH(n);
    const l = fromNumL(n);
    view.setUint32(byteOffset, isLE2 ? l : h, isLE2);
    view.setUint32(byteOffset + 4, isLE2 ? h : l, isLE2);
  }

  // node_modules/@noble/hashes/utils.js
  function isBytes(a) {
    return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
  }
  var atitle = (title) => title ? `"${title}" ` : "";
  function anumber(n, title = "") {
    if (typeof n !== "number")
      throw new TypeError(atitle(title) + "expected number, got " + typeof n);
    if (!Number.isSafeInteger(n) || n < 0)
      throw new RangeError(atitle(title) + "expected integer >= 0, got " + n);
    return n;
  }
  function _checkOutputLength(length, title = "outputLen") {
    anumber(length, title);
    if (length >= 2 ** 29)
      throw new RangeError(atitle(title) + "expected fewer than 2^29 bytes");
    return length;
  }
  function abool(value, title = "") {
    if (typeof value !== "boolean")
      throw new TypeError(atitle(title) + "expected boolean, got type=" + typeof value);
    return value;
  }
  function abytes(value, length, title = "") {
    if (isBytes(value) && (length === void 0 || value.length === length))
      return value;
    if (length !== void 0)
      anumber(length, "length");
    const bytes = isBytes(value);
    const ofLen = length !== void 0 ? ` of length ${length}` : "";
    const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
    const message = atitle(title) + "expected Uint8Array" + ofLen + ", got " + got;
    if (!bytes)
      throw new TypeError(message);
    throw new RangeError(message);
  }
  function ahash(h) {
    if (typeof h !== "function" || typeof h.create !== "function")
      throw new TypeError("expected hash wrapped by utils.createHasher");
    if (Object.prototype.hasOwnProperty.call(h, "tupleMode") && h.tupleMode)
      throw new TypeError("expected a byte-stream hash");
    anumber(h.outputLen);
    anumber(h.blockLen);
    if (h.outputLen < 1 || h.blockLen < 1)
      throw new Error("hash blockLen / outputLen must be >= 1");
  }
  function aexists(instance, checkFinished = true) {
    if (checkFinished !== true && checkFinished !== false)
      throw new TypeError('"checkFinished" expected boolean, got type=' + typeof checkFinished);
    if (instance.destroyed)
      throw new Error("hash was destroyed");
    if (checkFinished && instance.finished)
      throw new Error("digest() was already called");
  }
  function aoutput(out, instance) {
    abytes(out, void 0, "output");
    const min = instance.outputLen;
    if (!(out.length >= min)) {
      throw new RangeError('"output" expected length >= ' + min);
    }
  }
  function clean(...arrays) {
    for (let i = 0; i < arrays.length; i++) {
      arrays[i].fill(0);
    }
  }
  function createView(arr) {
    return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
  }
  var hasHexBuiltin = /* @__PURE__ */ (() => (
    // @ts-ignore
    typeof Uint8Array.from([]).toHex === "function" && typeof Uint8Array.fromHex === "function"
  ))();
  var hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
  function bytesToHex(bytes) {
    abytes(bytes);
    if (hasHexBuiltin)
      return bytes.toHex();
    const batch = [];
    let hex2 = "";
    for (const byte of bytes) {
      batch.push(hexes[byte]);
      if (batch.length === 4096) {
        hex2 += batch.join("");
        batch.length = 0;
      }
    }
    return hex2 + batch.join("");
  }
  function asciiToBase16(ch) {
    return ch >= 48 && ch <= 57 ? ch - 48 : ch >= 65 && ch <= 70 ? ch - (65 - 10) : ch >= 97 && ch <= 102 ? ch - (97 - 10) : void 0;
  }
  function hexToBytes(hex2) {
    if (typeof hex2 !== "string")
      throw new TypeError("hex string expected, got " + typeof hex2);
    if (hasHexBuiltin) {
      try {
        return Uint8Array.fromHex(hex2);
      } catch (error) {
        if (error instanceof SyntaxError)
          throw new RangeError(error.message);
        throw error;
      }
    }
    const hl = hex2.length;
    const al = hl / 2;
    if (hl % 2)
      throw new RangeError("hex string expected, got unpadded hex of length " + hl);
    const array = new Uint8Array(al);
    for (let ai = 0, hi = 0; ai < al; ai++, hi += 2) {
      const n1 = asciiToBase16(hex2.charCodeAt(hi));
      const n2 = asciiToBase16(hex2.charCodeAt(hi + 1));
      if (n1 === void 0 || n2 === void 0) {
        const char = hex2[hi] + hex2[hi + 1];
        throw new RangeError('hex string expected, got non-hex character "' + char + '" at index ' + hi);
      }
      array[ai] = n1 * 16 + n2;
    }
    return array;
  }
  function concatBytes(...arrays) {
    let sum = 0;
    for (let i = 0; i < arrays.length; i++) {
      const a = arrays[i];
      abytes(a);
      sum += a.length;
    }
    const res = new Uint8Array(sum);
    for (let i = 0, pad = 0; i < arrays.length; i++) {
      const a = arrays[i];
      res.set(a, pad);
      pad += a.length;
    }
    return res;
  }
  function _hashOnce(hash, message) {
    try {
      _checkOutputLength(hash.outputLen);
      return hash.update(message).digest();
    } catch (error) {
      hash.destroy();
      throw error;
    }
  }
  function _digestOutput(hash) {
    let out;
    try {
      out = new Uint8Array(_checkOutputLength(hash.outputLen));
      hash.digestInto(out);
      return out;
    } catch (error) {
      if (out)
        clean(out);
      hash.destroy();
      throw error;
    }
  }
  function _wrapShortHash(stateful, maxLen, direct, onlyDefaultOpts = false) {
    const U8_PROTOTYPE = Uint8Array.prototype;
    const GET_PROTOTYPE = Object.getPrototypeOf;
    const IS_VIEW = ArrayBuffer.isView;
    const HAS_OWN = Object.prototype.hasOwnProperty;
    const GET_TAG = Object.getOwnPropertyDescriptor(GET_PROTOTYPE(U8_PROTOTYPE), Symbol.toStringTag).get;
    const oneShot = (msg, opts) => (
      // These intrinsic checks cannot invoke input-controlled code: Proxies fail isView before
      // getPrototypeOf, while subclasses, Buffer, cross-realm views, and forged metadata stay on the
      // stateful path. Passing all checks guarantees a plain Uint8Array, so abytes(msg) is skipped.
      onlyDefaultOpts && opts !== void 0 || !IS_VIEW(msg) || GET_PROTOTYPE(msg) !== U8_PROTOTYPE || GET_TAG.call(msg) !== "Uint8Array" || HAS_OWN.call(msg, "length") || HAS_OWN.call(msg, "buffer") || HAS_OWN.call(msg, "byteOffset") || HAS_OWN.call(msg, "byteLength") || msg.length > maxLen ? stateful(msg, opts) : direct(msg, msg.length)
    );
    return Object.freeze(Object.assign(oneShot, stateful));
  }
  function _initHasher(hashC, hashCons, info) {
    const tmp = hashCons(void 0);
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.canXOF = tmp.canXOF;
    hashC.create = (opts) => hashCons(opts);
    if (info)
      Object.assign(hashC, info);
    return Object.freeze(hashC);
  }
  function _createHasher(hashCons, info) {
    const hashC = (msg, opts) => {
      const h = hashCons(opts);
      try {
        return h.update(msg).digest();
      } catch (error) {
        h.destroy();
        throw error;
      }
    };
    return _initHasher(hashC, hashCons, info);
  }
  function randomBytes(bytesLength = 32) {
    anumber(bytesLength, "bytesLength");
    const cr = typeof globalThis === "object" ? globalThis.crypto : null;
    if (typeof cr?.getRandomValues !== "function")
      throw new Error("crypto.getRandomValues must be defined");
    if (bytesLength > 65536)
      throw new RangeError(`"bytesLength" expected <= 65536, got ${bytesLength}`);
    return cr.getRandomValues(new Uint8Array(bytesLength));
  }
  var oidNist = (suffix) => ({
    // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
    // Larger suffix values would need base-128 OID encoding and a different length byte.
    oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, suffix])
  });

  // node_modules/@noble/hashes/_md.js
  var HashMD = class {
    constructor(blockLen, outputLen, padOffset, isLE2) {
      __publicField(this, "blockLen");
      __publicField(this, "outputLen");
      __publicField(this, "canXOF", false);
      __publicField(this, "padOffset");
      __publicField(this, "isLE");
      // For partial updates less than block size
      __publicField(this, "buffer");
      __publicField(this, "view");
      __publicField(this, "finished", false);
      __publicField(this, "length", 0);
      __publicField(this, "pos", 0);
      __publicField(this, "destroyed", false);
      anumber(blockLen, "blockLen");
      anumber(outputLen, "outputLen");
      anumber(padOffset, "padOffset");
      abool(isLE2, "isLE");
      this.blockLen = blockLen;
      this.outputLen = outputLen;
      this.padOffset = padOffset;
      this.isLE = isLE2;
      this.buffer = new Uint8Array(blockLen);
      this.view = createView(this.buffer);
    }
    update(data) {
      aexists(this);
      abytes(data);
      const { view, buffer, blockLen } = this;
      const len = data.length;
      let processed = false;
      for (let pos = 0; pos < len; ) {
        const take = Math.min(blockLen - this.pos, len - pos);
        if (take === blockLen) {
          if (len - pos < 2 * blockLen && data.byteLength - pos >= blockLen) {
            buffer.set(len === blockLen ? data : data.subarray(pos, pos + blockLen));
            this.process(view, 0);
            buffer.fill(0);
            pos += blockLen;
            processed = true;
            continue;
          }
          const dataView = createView(data);
          for (; blockLen <= len - pos; pos += blockLen)
            this.process(dataView, pos);
          processed = true;
          continue;
        }
        buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
        this.pos += take;
        pos += take;
        if (this.pos === blockLen) {
          this.process(view, 0);
          this.pos = 0;
          processed = true;
        }
      }
      this.length += data.length;
      if (processed)
        this.roundClean();
      return this;
    }
    digestInto(out) {
      aexists(this);
      aoutput(out, this);
      this.finished = true;
      const { buffer, view, blockLen, isLE: isLE2 } = this;
      let { pos } = this;
      buffer[pos++] = 128;
      buffer.fill(0, pos);
      if (this.padOffset > blockLen - pos) {
        this.process(view, 0);
        buffer.fill(0);
      }
      setU64FromNum(view, blockLen - 8, this.length * 8, isLE2);
      this.process(view, 0);
      this.roundClean();
      const len = this.outputLen;
      const outLen = len / 4;
      const state = this.get();
      if (len % 4 || outLen > state.length)
        throw new Error("invalid outputLen");
      for (let i = 0, p = 0; i < outLen; i++, p += 4) {
        const w = state[i];
        if (isLE2) {
          out[p] = w;
          out[p + 1] = w >>> 8;
          out[p + 2] = w >>> 16;
          out[p + 3] = w >>> 24;
        } else {
          out[p] = w >>> 24;
          out[p + 1] = w >>> 16;
          out[p + 2] = w >>> 8;
          out[p + 3] = w;
        }
      }
    }
    digest() {
      const { buffer, outputLen } = this;
      this.digestInto(buffer);
      const res = buffer.slice(0, outputLen);
      this.destroy();
      return res;
    }
    _cloneIntoMeta(to) {
      const { buffer, length, finished, destroyed, pos } = this;
      to.destroyed = destroyed;
      to.finished = finished;
      to.length = length;
      to.pos = pos;
      if (pos)
        to.buffer.set(buffer);
      return to;
    }
    clone() {
      return this._cloneInto();
    }
  };
  function _primeRoots(out, fn, check2) {
    let h = 0;
    for (let p = 2, i = 0; i < out.length; p++) {
      let d = 2;
      while (p % d)
        d++;
      if (d === p) {
        const w = fn(p) % 1 * 2 ** 32 | 0;
        out[i++] = w;
        h = (h << 5) - h + w | 0;
      }
    }
    if (h !== check2)
      throw new Error("invalid SHA2 constants");
    return out;
  }
  var SHA256_IV = /* @__PURE__ */ _primeRoots(
    /* @__PURE__ */ new Uint32Array(8),
    Math.sqrt,
    -1516613119
  );

  // node_modules/@noble/hashes/sha2.js
  var SHA256_K = /* @__PURE__ */ _primeRoots(
    /* @__PURE__ */ new Int32Array(64),
    Math.cbrt,
    -366505483
  );
  var SHA256_W = /* @__PURE__ */ new Int32Array(/* @__PURE__ */ new ArrayBuffer(64));
  var sha256OneShotBusy = false;
  function setBig32(out, pos, word) {
    out[pos] = word >>> 24;
    out[pos + 1] = word >>> 16;
    out[pos + 2] = word >>> 8;
    out[pos + 3] = word;
  }
  var SHA256_S = /* @__PURE__ */ new Int32Array(8);
  function sha256Compress(S, W) {
    let A = S[0], B = S[1], C = S[2], D = S[3], E = S[4], F = S[5], G = S[6], H = S[7];
    let T1 = 0, T2 = 0;
    for (let i = 0; i < 64; i += 2) {
      const j = i & 15;
      let w0 = W[j];
      if (i >= 16) {
        const W15 = W[j + 1 & 15], W2 = W[j + 14 & 15];
        w0 = (w0 + ((W15 >>> 7 | W15 << 25) ^ (W15 >>> 18 | W15 << 14) ^ W15 >>> 3) | 0) + (W[j + 9 & 15] + ((W2 >>> 17 | W2 << 15) ^ (W2 >>> 19 | W2 << 13) ^ W2 >>> 10) | 0) | 0;
        W[j] = w0;
      }
      T1 = ((H + SHA256_K[i] | 0) + w0 | 0) + (G ^ E & (F ^ G)) | 0;
      T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
      T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
      H = G;
      G = F;
      F = E;
      E = D + T1 | 0;
      D = C;
      C = B;
      B = A;
      A = T1 + T2 | 0;
      const j1 = i + 1 & 15;
      let w1 = W[j1];
      if (i >= 16) {
        const W15 = W[j1 + 1 & 15], W2 = W[j1 + 14 & 15];
        w1 = (w1 + ((W15 >>> 7 | W15 << 25) ^ (W15 >>> 18 | W15 << 14) ^ W15 >>> 3) | 0) + (W[j1 + 9 & 15] + ((W2 >>> 17 | W2 << 15) ^ (W2 >>> 19 | W2 << 13) ^ W2 >>> 10) | 0) | 0;
        W[j1] = w1;
      }
      T1 = ((H + SHA256_K[i + 1] | 0) + w1 | 0) + (G ^ E & (F ^ G)) | 0;
      T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
      T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
      H = G;
      G = F;
      F = E;
      E = D + T1 | 0;
      D = C;
      C = B;
      B = A;
      A = T1 + T2 | 0;
    }
    S[0] = A + S[0] | 0;
    S[1] = B + S[1] | 0;
    S[2] = C + S[2] | 0;
    S[3] = D + S[3] | 0;
    S[4] = E + S[4] | 0;
    S[5] = F + S[5] | 0;
    S[6] = G + S[6] | 0;
    S[7] = H + S[7] | 0;
  }
  function sha256OneShotCore(input, len, IV, outputLen, W, S) {
    S.set(IV);
    for (let start = 0; ; start += 64) {
      const blockLen = Math.min(64, Math.max(0, len - start));
      let pos = 0;
      for (; pos + 4 <= blockLen; pos += 4) {
        const offset = start + pos;
        W[pos >>> 2] = input[offset] << 24 | input[offset + 1] << 16 | input[offset + 2] << 8 | input[offset + 3];
      }
      for (let i = pos >>> 2; i < 16; i++)
        W[i] = 0;
      let word = 0;
      let shift = 24;
      for (; pos < blockLen; pos++, shift -= 8)
        word |= input[start + pos] << shift;
      if (len >= start && blockLen < 64)
        W[pos >>> 2] = word | 128 << shift;
      const last = len - start < 56;
      if (last)
        W[15] = len * 8;
      sha256Compress(S, W);
      if (last)
        break;
    }
    const out = new Uint8Array(outputLen);
    for (let pos = 0; pos < outputLen; pos += 4)
      setBig32(out, pos, S[pos >>> 2]);
    return out;
  }
  function sha256HashOneShot(input, len, IV, outputLen) {
    const shared = !sha256OneShotBusy;
    const W = shared ? SHA256_W : new Int32Array(16);
    const S = shared ? SHA256_S : new Int32Array(8);
    if (shared)
      sha256OneShotBusy = true;
    try {
      return sha256OneShotCore(input, len, IV, outputLen, W, S);
    } finally {
      for (let i = 0; i < 16; i++)
        W[i] = 0;
      for (let i = 0; i < 8; i++)
        S[i] = 0;
      if (shared)
        sha256OneShotBusy = false;
    }
  }
  function sha256Wrap(stateful, IV) {
    const outputLen = stateful.outputLen;
    return _wrapShortHash(stateful, 119, (input, len) => sha256HashOneShot(input, len, IV, outputLen));
  }
  var SHA2_32B = class extends HashMD {
    constructor(outputLen, IV) {
      super(64, outputLen, 8, false);
      // Chaining value in one Int32Array(8), updated in place by the shared sha256Compress().
      __publicField(this, "S");
      const S = new Int32Array(8);
      S.set(IV);
      this.S = S;
    }
    get() {
      return this.S;
    }
    _cloneInto(to) {
      (to || (to = new this.constructor())).S.set(this.S);
      return this._cloneIntoMeta(to);
    }
    process(view, offset) {
      for (let i = 0; i < 16; i++, offset += 4)
        SHA256_W[i] = view.getInt32(offset, false);
      sha256Compress(this.S, SHA256_W);
    }
    roundClean() {
      for (let i = 0; i < 16; i++)
        SHA256_W[i] = 0;
    }
    destroy() {
      this.destroyed = true;
      this.buffer.fill(0);
      for (let i = 0; i < 8; i++)
        this.S[i] = 0;
    }
  };
  var _SHA256 = class extends SHA2_32B {
    constructor() {
      super(32, SHA256_IV);
    }
  };
  var sha256 = /* @__PURE__ */ sha256Wrap(
    /* @__PURE__ */ _createHasher(() => new _SHA256(), /* @__PURE__ */ oidNist(1)),
    SHA256_IV
  );

  // server/util.js
  function utf8(s) {
    const out = [];
    for (let i = 0; i < s.length; i++) {
      let c = s.charCodeAt(i);
      if (c >= 55296 && c <= 56319 && i + 1 < s.length) {
        const d = s.charCodeAt(i + 1);
        if (d >= 56320 && d <= 57343) {
          c = 65536 + (c - 55296 << 10) + (d - 56320);
          i++;
        }
      }
      if (c < 128) out.push(c);
      else if (c < 2048) out.push(192 | c >> 6, 128 | c & 63);
      else if (c < 65536) out.push(224 | c >> 12, 128 | c >> 6 & 63, 128 | c & 63);
      else out.push(240 | c >> 18, 128 | c >> 12 & 63, 128 | c >> 6 & 63, 128 | c & 63);
    }
    return Uint8Array.from(out);
  }
  var ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  function b64url(bytes) {
    let s = "";
    let i = 0;
    for (; i + 2 < bytes.length; i += 3) {
      const n = bytes[i] << 16 | bytes[i + 1] << 8 | bytes[i + 2];
      s += ABC[n >> 18] + ABC[n >> 12 & 63] + ABC[n >> 6 & 63] + ABC[n & 63];
    }
    if (i < bytes.length) {
      const n = bytes[i] << 16 | (bytes[i + 1] ?? 0) << 8;
      s += ABC[n >> 18] + ABC[n >> 12 & 63];
      if (i + 1 < bytes.length) s += ABC[n >> 6 & 63];
    }
    return s;
  }
  function fromB64url(s) {
    const clean3 = String(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const out = [];
    let buf = 0;
    let bits = 0;
    for (const ch of clean3) {
      const v = ABC.indexOf(ch);
      if (v < 0) throw new Error("bad_base64");
      buf = buf << 6 | v;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push(buf >> bits & 255);
      }
    }
    return Uint8Array.from(out);
  }
  var hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  var sha256hex = (s) => hex(sha256(utf8(s)));
  function concat(...parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }

  // node_modules/@noble/curves/utils.js
  function aarray(item, title, inner = () => {
  }) {
    if (!Array.isArray(item))
      throw new TypeError(`"${title}" expected array, got type=${typeof item}`);
    for (let i = 0; i < item.length; i++)
      inner(item[i], `${title}[${i}]`);
    return item;
  }
  var abytes2 = (value, length, title) => abytes(value, length, title);
  var anumber2 = anumber;
  function astring(value, title = "") {
    if (typeof value !== "string") {
      const prefix = title && `"${title}" `;
      throw new TypeError(prefix + "expected string, got type=" + typeof value);
    }
    return value;
  }
  function aobject(value, title = "object") {
    if (value === null || typeof value !== "object" || Array.isArray(value) || ArrayBuffer.isView(value) || Object.prototype.toString.call(value) !== "[object Object]")
      throw new TypeError(title === "object" ? "expected valid options object" : `"${title}" expected object, got type=${typeof value}`);
    return value;
  }
  var hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function _getOwnOption(options, key) {
    const o = options;
    if (hasOwn(o, key))
      return options[key];
    if (!(key in o))
      return void 0;
    for (let p = Object.getPrototypeOf(o); p !== null; p = Object.getPrototypeOf(p)) {
      if (!hasOwn(p, key))
        continue;
      if (p === Object.prototype)
        return void 0;
      throw new TypeError(`param "${String(key)}" is invalid: expected own property`);
    }
    return void 0;
  }
  function afunction(value, title) {
    if (typeof value !== "function")
      throw new TypeError(`"${title}" is invalid: expected function, got ${typeof value}`);
    return value;
  }
  var bytesToHex2 = bytesToHex;
  var concatBytes2 = (...arrays) => concatBytes(...arrays);
  var hexToBytes2 = (hex2) => hexToBytes(hex2);
  var isBytes2 = isBytes;
  var randomBytes2 = (bytesLength) => randomBytes(bytesLength);
  var _0n = /* @__PURE__ */ BigInt(0);
  var _1n = /* @__PURE__ */ BigInt(1);
  var atitle2 = (title) => title ? `"${title}" ` : "";
  function abool2(value, title = "") {
    if (typeof value !== "boolean")
      throw new TypeError(atitle2(title) + "expected boolean, got type=" + typeof value);
    return value;
  }
  function abignumber(n) {
    if (typeof n === "bigint") {
      if (!isPosBig(n))
        throw new RangeError("positive bigint expected, got " + n);
    } else
      anumber2(n);
    return n;
  }
  function asafenumber(value, title = "") {
    if (typeof value !== "number") {
      const prefix = title && `"${title}" `;
      throw new TypeError(prefix + "expected number, got type=" + typeof value);
    }
    if (!Number.isSafeInteger(value)) {
      const prefix = title && `"${title}" `;
      throw new RangeError(prefix + "expected safe integer, got " + value);
    }
  }
  function numberToHexUnpadded(num) {
    const hex2 = abignumber(num).toString(16);
    return hex2.length & 1 ? "0" + hex2 : hex2;
  }
  function hexToNumber(hex2) {
    if (typeof hex2 !== "string")
      throw new TypeError("hex string expected, got " + typeof hex2);
    return hex2 === "" ? _0n : BigInt("0x" + hex2);
  }
  function bytesToNumberBE(bytes) {
    return hexToNumber(bytesToHex(bytes));
  }
  function bytesToNumberLE(bytes) {
    return hexToNumber(bytesToHex(copyBytes(abytes(bytes)).reverse()));
  }
  function numberToBytesBE(n, len) {
    anumber(len);
    if (len === 0)
      throw new Error("zero output length is invalid");
    n = abignumber(n);
    const expectedLen = len * 2;
    const hex2 = n.toString(16);
    if (hex2.length > expectedLen)
      throw new RangeError("number is too large");
    return hexToBytes(hex2.padStart(expectedLen, "0"));
  }
  function numberToBytesLE(n, len) {
    return numberToBytesBE(n, len).reverse();
  }
  function copyBytes(bytes) {
    return Uint8Array.from(abytes2(bytes));
  }
  function isPosBig(n) {
    return typeof n === "bigint" && _0n <= n;
  }
  function inRange(n, min, max) {
    return isPosBig(n) && isPosBig(min) && isPosBig(max) && min <= n && n < max;
  }
  function aInRange(title, n, min, max) {
    if (!inRange(n, min, max))
      throw new RangeError("expected valid " + title + ": " + min + " <= n < " + max + ", got " + n);
  }
  function bitLen(n) {
    if (n < _0n)
      throw new Error("expected non-negative bigint, got " + n);
    return n === _0n ? 0 : n.toString(2).length;
  }
  var bitMask = (n) => {
    anumber2(n, "n");
    return (_1n << BigInt(n)) - _1n;
  };
  function createHmacDrbg(hashLen, qByteLen, hmacFn) {
    anumber(hashLen, "hashLen");
    anumber(qByteLen, "qByteLen");
    if (typeof hmacFn !== "function")
      throw new TypeError("hmacFn must be a function");
    const u8n = (len) => new Uint8Array(len);
    const NULL = Uint8Array.of();
    const byte0 = Uint8Array.of(0);
    const byte1 = Uint8Array.of(1);
    const _maxDrbgIters = 1e3;
    let v = u8n(hashLen);
    let k = u8n(hashLen);
    let i = 0;
    const reset = () => {
      v.fill(1);
      k.fill(0);
      i = 0;
    };
    const h = (...msgs) => hmacFn(k, concatBytes2(v, ...msgs));
    const reseed = (seed = NULL) => {
      k = h(byte0, seed);
      v = h();
      if (seed.length === 0)
        return;
      k = h(byte1, seed);
      v = h();
    };
    const gen = () => {
      if (i++ >= _maxDrbgIters)
        throw new Error("drbg: tried max amount of iterations");
      let len = 0;
      const out = [];
      while (len < qByteLen) {
        v = h();
        const sl = v.slice();
        out.push(sl);
        len += v.length;
      }
      return concatBytes2(...out);
    };
    const genUntil = (seed, pred) => {
      reset();
      reseed(seed);
      let res = void 0;
      while ((res = pred(gen())) === void 0)
        reseed();
      reset();
      return res;
    };
    return genUntil;
  }
  function validateObject(object, fields = {}, optFields = {}, title = "object") {
    aobject(object, title);
    aobject(fields, "fields");
    aobject(optFields, "optFields");
    function checkField(fieldName, expectedType, isOpt) {
      const label = title === "object" ? `param "${String(fieldName)}"` : `"${title}.${String(fieldName)}"`;
      let val;
      if (!isOpt && expectedType === "function") {
        val = object[fieldName];
      } else {
        try {
          val = _getOwnOption(object, fieldName);
        } catch {
          throw new TypeError(`${label} is invalid: expected own property`);
        }
      }
      if (isOpt && val === void 0)
        return;
      const current = typeof val;
      if (current !== expectedType || val === null)
        throw new TypeError(`${label} is invalid: expected ${expectedType}, got ${current}`);
    }
    const iter = (f, isOpt) => Object.entries(f).forEach(([k, v]) => checkField(k, v, isOpt));
    iter(fields, false);
    iter(optFields, true);
  }

  // node_modules/@noble/curves/abstract/modular.js
  var _0n2 = /* @__PURE__ */ BigInt(0);
  var _1n2 = /* @__PURE__ */ BigInt(1);
  var _2n = /* @__PURE__ */ BigInt(2);
  var _3n = /* @__PURE__ */ BigInt(3);
  var _4n = /* @__PURE__ */ BigInt(4);
  var _5n = /* @__PURE__ */ BigInt(5);
  var _7n = /* @__PURE__ */ BigInt(7);
  var _8n = /* @__PURE__ */ BigInt(8);
  var _9n = /* @__PURE__ */ BigInt(9);
  var _15n = /* @__PURE__ */ BigInt(15);
  var _16n = /* @__PURE__ */ BigInt(16);
  var POW_WINDOWED_MIN = /* @__PURE__ */ BigInt("0x10000000000000000");
  function mod(a, b) {
    if (b <= _0n2)
      throw new Error("mod: expected positive modulus, got " + b);
    const result = a % b;
    return result >= _0n2 ? result : b + result;
  }
  function pow(num, power, modulo) {
    if (modulo <= _1n2)
      throw new Error("pow: expected modulus > 1, got " + modulo);
    if (typeof power !== "bigint")
      throw new TypeError("invalid exponent: expected bigint, got " + typeof power);
    if (power < _0n2)
      throw new Error("invalid exponent, negatives unsupported");
    if (power === _0n2)
      return _1n2;
    if (power === _1n2)
      return num;
    let d = num % modulo;
    if (d < _0n2)
      d += modulo;
    if (power < POW_WINDOWED_MIN) {
      let p2 = _1n2;
      while (power > _0n2) {
        if (power & _1n2)
          p2 = p2 * d % modulo;
        d = d * d % modulo;
        power >>= _1n2;
      }
      return p2;
    }
    const digits = [];
    while (power > _0n2) {
      digits.push(Number(power & _15n));
      power >>= _4n;
    }
    const table = new Array(16);
    table[0] = _1n2;
    table[1] = d;
    for (let i = 2; i < 16; i++)
      table[i] = table[i - 1] * d % modulo;
    let p = table[digits[digits.length - 1]];
    for (let w = digits.length - 2; w >= 0; w--) {
      p = p * p % modulo;
      p = p * p % modulo;
      p = p * p % modulo;
      p = p * p % modulo;
      const digit = digits[w];
      if (digit !== 0)
        p = p * table[digit] % modulo;
    }
    return p;
  }
  function invert(number, modulo) {
    if (number === _0n2)
      throw new Error("invert: expected non-zero number");
    if (modulo <= _1n2)
      throw new Error("invert: expected modulus > 1, got " + modulo);
    let a = mod(number, modulo);
    let b = modulo;
    let x = _0n2, u = _1n2;
    while (a !== _0n2) {
      const q = b / a;
      const r = b - a * q;
      const m = x - u * q;
      b = a, a = r, x = u, u = m;
    }
    const gcd = b;
    if (gcd !== _1n2)
      throw new Error("invert: does not exist");
    return mod(x, modulo);
  }
  function invertCt(a, prime) {
    if (prime <= _1n2)
      throw new Error("invertCt: expected prime modulus > 1, got " + prime);
    const an = mod(a, prime);
    if (an === _0n2)
      throw new Error("invertCt: expected non-zero number");
    const inverse = pow(an, prime - _2n, prime);
    if (mod(an * inverse, prime) !== _1n2)
      throw new Error("invertCt: does not exist");
    return inverse;
  }
  function assertIsSquare(Fp, root, n) {
    const F = Fp;
    if (!F.eql(F.sqr(root), n))
      throw new Error("Cannot find square root");
  }
  function aoddModulus(order, fnName) {
    if ((order & _1n2) === _0n2)
      throw new Error(fnName + ": expected odd modulus, got " + order);
  }
  function sqrt3mod4(Fp, n) {
    const F = Fp;
    const p1div4 = (F.ORDER + _1n2) / _4n;
    const root = F.pow(n, p1div4);
    assertIsSquare(F, root, n);
    return root;
  }
  function sqrt5mod8(Fp, n) {
    const F = Fp;
    const p5div8 = (F.ORDER - _5n) / _8n;
    const n2 = F.mul(n, _2n);
    const v = F.pow(n2, p5div8);
    const nv = F.mul(n, v);
    const i = F.mul(F.mul(nv, _2n), v);
    const root = F.mul(nv, F.sub(i, F.ONE));
    assertIsSquare(F, root, n);
    return root;
  }
  function sqrt9mod16(P) {
    const Fp_ = Field(P);
    const tn = tonelliShanks(P);
    const c1 = tn(Fp_, Fp_.neg(Fp_.ONE));
    const c2 = tn(Fp_, c1);
    const c3 = tn(Fp_, Fp_.neg(c1));
    const c4 = (P + _7n) / _16n;
    return ((Fp, n) => {
      const F = Fp;
      let tv1 = F.pow(n, c4);
      let tv2 = F.mul(tv1, c1);
      const tv3 = F.mul(tv1, c2);
      const tv4 = F.mul(tv1, c3);
      const e1 = F.eql(F.sqr(tv2), n);
      const e2 = F.eql(F.sqr(tv3), n);
      tv1 = F.cmov(tv1, tv2, e1);
      tv2 = F.cmov(tv4, tv3, e2);
      const e3 = F.eql(F.sqr(tv2), n);
      const root = F.cmov(tv1, tv2, e3);
      assertIsSquare(F, root, n);
      return root;
    });
  }
  function tonelliShanks(P) {
    if (P < _3n)
      throw new Error("sqrt is not defined for small field");
    aoddModulus(P, "tonelliShanks");
    let Q = P - _1n2;
    let S = 0;
    while (Q % _2n === _0n2) {
      Q /= _2n;
      S++;
    }
    let Z = _2n;
    const _Fp = Field(P);
    while (FpLegendre(_Fp, Z) === 1) {
      if (Z++ > 1e3)
        throw new Error("Cannot find square root: probably non-prime P");
    }
    if (S === 1)
      return sqrt3mod4;
    let cc = _Fp.pow(Z, Q);
    const Q1div2 = (Q + _1n2) / _2n;
    return function tonelliSlow(Fp, n) {
      const F = Fp;
      if (F.is0(n))
        return n;
      if (FpLegendre(F, n) !== 1)
        throw new Error("Cannot find square root");
      let M = S;
      let c = F.mul(F.ONE, cc);
      let t = F.pow(n, Q);
      let R = F.pow(n, Q1div2);
      while (!F.eql(t, F.ONE)) {
        if (F.is0(t))
          throw new Error("Cannot find square root: probably non-prime P");
        let i = 1;
        let t_tmp = F.sqr(t);
        while (!F.eql(t_tmp, F.ONE)) {
          i++;
          t_tmp = F.sqr(t_tmp);
          if (i === M)
            throw new Error("Cannot find square root");
        }
        const exponent = _1n2 << BigInt(M - i - 1);
        const b = F.pow(c, exponent);
        M = i;
        c = F.sqr(b);
        t = F.mul(t, c);
        R = F.mul(R, b);
      }
      return R;
    };
  }
  function FpSqrt(P) {
    aoddModulus(P, "Fp.sqrt");
    if (P % _4n === _3n)
      return sqrt3mod4;
    if (P % _8n === _5n)
      return sqrt5mod8;
    if (P % _16n === _9n)
      return sqrt9mod16(P);
    return tonelliShanks(P);
  }
  var FIELD_FIELDS = [
    "create",
    "isValid",
    "is0",
    "neg",
    "inv",
    "sqrt",
    "sqr",
    "eql",
    "add",
    "sub",
    "mul",
    "pow",
    "div",
    "addN",
    "subN",
    "mulN",
    "sqrN"
  ];
  function validateField(field) {
    aobject(field, "field");
    if (typeof field.ORDER !== "bigint")
      throw new TypeError('param "ORDER" is invalid: expected bigint, got ' + typeof field.ORDER);
    asafenumber(field.BYTES, "BYTES");
    asafenumber(field.BITS, "BITS");
    for (const name of FIELD_FIELDS)
      afunction(field[name], "field." + name);
    if (field.BYTES < 1 || field.BITS < 1)
      throw new Error("invalid field: expected BYTES/BITS > 0");
    if (field.ORDER <= _1n2)
      throw new Error("invalid field: expected ORDER > 1, got " + field.ORDER);
    return field;
  }
  function FpInvertBatch(Fp, nums, passZero = false) {
    validateField(Fp);
    aarray(nums, "nums");
    abool2(passZero, "passZero");
    const F = Fp;
    const inverted = new Array(nums.length).fill(passZero ? F.ZERO : void 0);
    const multipliedAcc = nums.reduce((acc, num, i) => {
      if (F.is0(num))
        return acc;
      inverted[i] = acc;
      return F.mul(acc, num);
    }, F.ONE);
    const invertedAcc = F.inv(multipliedAcc);
    nums.reduceRight((acc, num, i) => {
      if (F.is0(num))
        return acc;
      inverted[i] = F.mul(acc, inverted[i]);
      return F.mul(acc, num);
    }, invertedAcc);
    return inverted;
  }
  function FpLegendre(Fp, n) {
    validateField(Fp);
    const F = Fp;
    aoddModulus(F.ORDER, "FpLegendre");
    const p1mod2 = (F.ORDER - _1n2) / _2n;
    const powered = F.pow(n, p1mod2);
    const yes = F.eql(powered, F.ONE);
    const zero = F.eql(powered, F.ZERO);
    const no = F.eql(powered, F.neg(F.ONE));
    if (!yes && !zero && !no)
      throw new Error("invalid Legendre symbol result");
    return yes ? 1 : zero ? 0 : -1;
  }
  function nLength(n, nBitLength) {
    if (nBitLength !== void 0)
      anumber2(nBitLength);
    if (n <= _0n2)
      throw new Error("invalid n length: expected positive n, got " + n);
    if (nBitLength !== void 0 && nBitLength < 1)
      throw new Error("invalid n length: expected positive bit length, got " + nBitLength);
    const bits = bitLen(n);
    if (nBitLength !== void 0 && nBitLength < bits)
      throw new Error(`invalid n length: expected nBitLength (${nBitLength}) >= bitLen(n) (${bits})`);
    const _nBitLength = nBitLength !== void 0 ? nBitLength : bits;
    const nByteLength = Math.ceil(_nBitLength / 8);
    return { nBitLength: _nBitLength, nByteLength };
  }
  var FIELD_SQRT = /* @__PURE__ */ new WeakMap();
  var _Field = class {
    constructor(ORDER, opts = {}) {
      __publicField(this, "ORDER");
      __publicField(this, "BITS");
      __publicField(this, "BYTES");
      __publicField(this, "isLE");
      __publicField(this, "ZERO", _0n2);
      __publicField(this, "ONE", _1n2);
      __publicField(this, "_lengths");
      __publicField(this, "_mod");
      if (ORDER <= _1n2)
        throw new Error("invalid field: expected ORDER > 1, got " + ORDER);
      let _nbitLength = void 0;
      this.isLE = false;
      validateObject(opts, {}, {
        BITS: "number",
        sqrt: "function",
        isLE: "boolean",
        allowedLengths: "object",
        modFromBytes: "boolean"
      });
      const BITS = _getOwnOption(opts, "BITS");
      const sqrt = _getOwnOption(opts, "sqrt");
      const isLE2 = _getOwnOption(opts, "isLE");
      const allowedLengths = _getOwnOption(opts, "allowedLengths");
      const modFromBytes = _getOwnOption(opts, "modFromBytes");
      if (typeof BITS === "number")
        _nbitLength = BITS;
      if (typeof sqrt === "function")
        Object.defineProperty(this, "sqrt", { value: sqrt, enumerable: true });
      if (typeof isLE2 === "boolean")
        this.isLE = isLE2;
      if (allowedLengths)
        this._lengths = Object.freeze(allowedLengths.slice());
      if (typeof modFromBytes === "boolean")
        this._mod = modFromBytes;
      const { nBitLength, nByteLength } = nLength(ORDER, _nbitLength);
      if (nByteLength > 2048)
        throw new Error("invalid field: expected ORDER of <= 2048 bytes");
      this.ORDER = ORDER;
      this.BITS = nBitLength;
      this.BYTES = nByteLength;
      Object.freeze(this);
    }
    create(num) {
      return mod(num, this.ORDER);
    }
    isValid(num) {
      if (typeof num !== "bigint")
        throw new TypeError("invalid field element: expected bigint, got " + typeof num);
      return _0n2 <= num && num < this.ORDER;
    }
    is0(num) {
      return num === _0n2;
    }
    // is valid and invertible
    isValidNot0(num) {
      return !this.is0(num) && this.isValid(num);
    }
    isOdd(num) {
      return (num & _1n2) === _1n2;
    }
    neg(num) {
      return mod(-num, this.ORDER);
    }
    eql(lhs, rhs) {
      return lhs === rhs;
    }
    sqr(num) {
      return mod(num * num, this.ORDER);
    }
    add(lhs, rhs) {
      return mod(lhs + rhs, this.ORDER);
    }
    sub(lhs, rhs) {
      return mod(lhs - rhs, this.ORDER);
    }
    mul(lhs, rhs) {
      return mod(lhs * rhs, this.ORDER);
    }
    pow(num, power) {
      return pow(num, power, this.ORDER);
    }
    div(lhs, rhs) {
      return mod(lhs * invert(rhs, this.ORDER), this.ORDER);
    }
    // Same as above, but doesn't normalize
    sqrN(num) {
      return num * num;
    }
    addN(lhs, rhs) {
      return lhs + rhs;
    }
    subN(lhs, rhs) {
      return lhs - rhs;
    }
    mulN(lhs, rhs) {
      return lhs * rhs;
    }
    inv(num) {
      return invert(num, this.ORDER);
    }
    sqrt(num) {
      let sqrt = FIELD_SQRT.get(this);
      if (!sqrt)
        FIELD_SQRT.set(this, sqrt = FpSqrt(this.ORDER));
      return sqrt(this, num);
    }
    toBytes(num) {
      return this.isLE ? numberToBytesLE(num, this.BYTES) : numberToBytesBE(num, this.BYTES);
    }
    fromBytes(bytes, skipValidation = false) {
      abytes2(bytes);
      abool2(skipValidation, "skipValidation");
      const { _lengths: allowedLengths, BYTES, isLE: isLE2, ORDER, _mod: modFromBytes } = this;
      if (allowedLengths) {
        if (bytes.length < 1 || !allowedLengths.includes(bytes.length) || bytes.length > BYTES) {
          throw new Error("Field.fromBytes: expected " + allowedLengths + " bytes, got " + bytes.length);
        }
        const padded = new Uint8Array(BYTES);
        padded.set(bytes, isLE2 ? 0 : padded.length - bytes.length);
        bytes = padded;
      }
      if (bytes.length !== BYTES)
        throw new Error("Field.fromBytes: expected " + BYTES + " bytes, got " + bytes.length);
      let scalar = isLE2 ? bytesToNumberLE(bytes) : bytesToNumberBE(bytes);
      if (modFromBytes)
        scalar = mod(scalar, ORDER);
      if (!skipValidation) {
        if (!this.isValid(scalar))
          throw new Error("invalid field element: outside of range 0..ORDER");
      }
      return scalar;
    }
    // TODO: we don't need it here, move out to separate fn
    invertBatch(lst) {
      return FpInvertBatch(this, lst, true);
    }
    // We can't move this out because Fp6, Fp12 implement it
    // and it's unclear what to return in there.
    cmov(a, b, condition) {
      abool2(condition, "condition");
      return condition ? b : a;
    }
  };
  function Field(ORDER, opts = {}) {
    Object.freeze(_Field.prototype);
    return new _Field(ORDER, opts);
  }
  function getFieldBytesLength(fieldOrder) {
    if (typeof fieldOrder !== "bigint")
      throw new Error("field order must be bigint");
    if (fieldOrder <= _1n2)
      throw new Error("field order must be greater than 1");
    const bitLength = bitLen(fieldOrder - _1n2);
    return Math.ceil(bitLength / 8);
  }
  function getMinHashLength(fieldOrder) {
    const length = getFieldBytesLength(fieldOrder);
    return length + Math.ceil(length / 2);
  }
  function mapHashToField(key, fieldOrder, isLE2 = false) {
    abytes2(key);
    abool2(isLE2, "isLE");
    const len = key.length;
    const fieldLen = getFieldBytesLength(fieldOrder);
    const minLen = Math.max(getMinHashLength(fieldOrder), 16);
    if (len < minLen || len > 1024)
      throw new Error("expected " + minLen + "-1024 bytes of input, got " + len);
    const num = isLE2 ? bytesToNumberLE(key) : bytesToNumberBE(key);
    const reduced = mod(num, fieldOrder - _1n2) + _1n2;
    return isLE2 ? numberToBytesLE(reduced, fieldLen) : numberToBytesBE(reduced, fieldLen);
  }

  // node_modules/@noble/curves/abstract/curve.js
  var _0n3 = /* @__PURE__ */ BigInt(0);
  var _1n3 = /* @__PURE__ */ BigInt(1);
  var _4n2 = /* @__PURE__ */ BigInt(4);
  var BLIND_BYTES = 16;
  var BLIND_BITS = 128;
  var FW_WINDOW = 5;
  var TABLE_BYTES_MAX = /* @__PURE__ */ (() => 2 ** 31)();
  function validatePointCons(Point) {
    const pc = Point;
    if (typeof pc !== "function")
      throw new TypeError('"Point" expected constructor, got type=' + typeof Point);
    afunction(pc.fromAffine, "Point.fromAffine");
    afunction(pc.fromBytes, "Point.fromBytes");
    afunction(pc.fromHex, "Point.fromHex");
    aobject(pc.BASE, "Point.BASE");
    aobject(pc.ZERO, "Point.ZERO");
    validateField(pc.Fp);
    validateField(pc.Fn);
  }
  function normalizeZ(c, points) {
    validatePointCons(c);
    validateMSMPoints(points, c);
    const invertedZs = FpInvertBatch(c.Fp, points.map((p) => p.Z));
    return points.map((p, i) => c.fromAffine(p.toAffine(invertedZs[i])));
  }
  function validateW(W, bits, min = 1) {
    anumber2(W, "windowSize");
    if (W < min || W > bits)
      throw new RangeError("invalid window size, expected [" + min + ".." + bits + "], got W=" + W);
  }
  function validateTableBytes(numPoints, fpBytes) {
    const bytes = numPoints * (4 * fpBytes + 128);
    if (bytes > TABLE_BYTES_MAX)
      throw new RangeError("invalid window size: table would need ~" + Math.ceil(bytes / 2 ** 20) + " MiB, max " + TABLE_BYTES_MAX / 2 ** 20 + " MiB");
  }
  function probeRandomBytes(randomBytes3, length) {
    if (randomBytes3 === void 0)
      return void 0;
    afunction(randomBytes3, "randomBytes");
    try {
      const probe = randomBytes3(length);
      if (!isBytes2(probe) || probe.length !== length)
        return void 0;
    } catch {
      return void 0;
    }
    return randomBytes3;
  }
  function validateMSMPoints(points, c) {
    aarray(points, "points");
    points.forEach((p, i) => {
      if (!(p instanceof c))
        throw new Error("invalid point at index " + i);
    });
  }
  function validateMSMScalars(scalars, field, maxScalar) {
    if (!Array.isArray(scalars))
      throw new Error("array of scalars expected");
    scalars.forEach((s, i) => {
      const ok = maxScalar === void 0 ? field.isValid(s) : isPosBig(s) && s < maxScalar;
      if (!ok)
        throw new Error("invalid scalar at index " + i);
    });
  }
  var pointWindowSizes = /* @__PURE__ */ new WeakMap();
  function getWindowSize(P) {
    return pointWindowSizes.get(P) || 1;
  }
  function oddMultiples(p, size) {
    const dbl = p.double();
    const t = [p];
    for (let j = 1; j < size; j++)
      t.push(t[j - 1].add(dbl));
    return t;
  }
  function wnafDigits(n, W) {
    const size = 2 ** W;
    const half = size / 2;
    const mask = BigInt(size - 1);
    const d = [];
    while (n > _0n3) {
      let w = 0;
      if (n & _1n3) {
        w = Number(n & mask);
        if (w >= half)
          w -= size;
        n -= BigInt(w);
      }
      d.push(w);
      n >>= _1n3;
    }
    return d;
  }
  function signedWindowDigits(n, W, windows) {
    const size = 2 ** W;
    const half = size / 2;
    const mask = BigInt(size - 1);
    const shiftBy = BigInt(W);
    const d = [];
    for (let w = 0; w < windows; w++) {
      let v = Number(n & mask);
      n >>= shiftBy;
      if (v > half) {
        v -= size;
        n += _1n3;
      }
      d.push(v);
    }
    if (n !== _0n3)
      throw new Error("invalid wnaf");
    return d;
  }
  function wnafWalk(zero, tables, digits) {
    let max = 0;
    for (const d of digits)
      max = Math.max(max, d.length);
    let acc = zero;
    for (let bit = max - 1; bit >= 0; bit--) {
      if (bit !== max - 1)
        acc = acc.double();
      for (let i = 0; i < digits.length; i++) {
        const w = digits[i][bit];
        if (w) {
          const item = tables[i][Math.abs(w) - 1 >> 1];
          acc = acc.add(w < 0 ? item.negate() : item);
        }
      }
    }
    return acc;
  }
  var ScalarMultiplier = class {
    // Parametrized with a given Point class (not individual point)
    constructor(Point, randomBytes3) {
      __publicField(this, "Point");
      __publicField(this, "BASE");
      __publicField(this, "ZERO");
      __publicField(this, "randomBytes");
      __publicField(this, "wnafPrecomputes", /* @__PURE__ */ new WeakMap());
      __publicField(this, "baseCanBeBlinded");
      __publicField(this, "bits");
      validatePointCons(Point);
      this.randomBytes = probeRandomBytes(randomBytes3, BLIND_BYTES);
      this.Point = Point;
      this.BASE = Point.BASE;
      this.ZERO = Point.ZERO;
      this.bits = Point.Fn.BITS;
    }
    /**
     * Creates a signed fixed-window wNAF precomputation table: for every window w, the
     * multiples `[1..2^(W−1)]⋅2^(w⋅W)⋅P`, flattened. All doublings are baked into the table,
     * so cached multiplication is additions-only. `windows = ceil(bits/W) + 1`: the extra
     * window absorbs the final carry of signed-digit recoding.
     * For a 256-bit curve and W=6, the table is 44⋅32 = 1408 points.
     * @param point - Point instance
     * @param W - window size
     * @param bits - scalar bitlength the table must cover
     */
    buildWnafTable(point, W, bits) {
      const windows = Math.ceil(bits / W) + 1;
      const half = 2 ** (W - 1);
      const comp = [];
      let base = point;
      for (let w = 0; w < windows; w++) {
        let acc = base;
        for (let i = 0; i < half; i++) {
          comp.push(acc);
          acc = acc.add(base);
        }
        base = comp[comp.length - 1].double();
      }
      return { W, bits, windows, comp };
    }
    /**
     * Implements ec multiplication using precomputed signed fixed-window wNAF tables.
     * Constant-time: fixed window count with one table addition per window — zero digits feed
     * the fake accumulator — and no doublings; the lookup scans the whole window slice.
     * Scalar bounds are validated by the public entry points ({@link ScalarMultiplier.mulCT},
     * {@link ScalarMultiplier.mulCTBlinded}, {@link ScalarMultiplier.mulUnsafe});
     * signedWindowDigits throws if `n` exceeds the table.
     * @returns real and fake (for const-time) points
     */
    wnafCachedCT(precomputes, n) {
      const { W, windows, comp } = precomputes;
      const half = 2 ** (W - 1);
      const digits = signedWindowDigits(n, W, windows);
      let p = this.ZERO;
      let f = this.BASE;
      for (let w = 0; w < windows; w++) {
        const digit = digits[w];
        const start = w * half;
        const idx = Math.abs(digit) - 1;
        let sel = comp[start];
        for (let i = 1; i < half; i++)
          sel = i === idx ? comp[start + i] : sel;
        const neg = sel.negate();
        if (digit === 0)
          f = f.add(comp[start]);
        else
          p = p.add(digit < 0 ? neg : sel);
      }
      return { p, f };
    }
    // Cache key is point identity plus (W, bits); at most two entries exist per point (public-width
    // `Fn.BITS` and blinded `Fn.BITS + BLIND_BITS`). Callers must not reuse the same point with
    // incompatible `transform(...)` layouts and expect a separate cache entry.
    getWnafPrecomputes(W, point, bits, transform) {
      let entries = this.wnafPrecomputes.get(point);
      let comp = entries?.find((entry) => entry.W === W && entry.bits === bits);
      if (!comp) {
        comp = this.buildWnafTable(point, W, bits);
        if (typeof transform === "function")
          comp = { ...comp, comp: transform(comp.comp) };
        if (!entries) {
          entries = [];
          this.wnafPrecomputes.set(point, entries);
        }
        entries.push(comp);
      }
      return comp;
    }
    assertPoint(point) {
      if (!(point instanceof this.Point))
        throw new TypeError('"point" expected Point instance, got type=' + typeof point);
    }
    // Shared prologue of the constant-time entry points. Rejects scalar 0: in key/signature-style
    // callers a zero scalar means broken upstream plumbing, and concrete Points already reject it.
    // Uses inRange instead of Fn.isValidNot0: validateField() only certifies the arithmetic subset.
    validateMulInput(point, scalar) {
      this.assertPoint(point);
      if (!inRange(scalar, _1n3, this.Point.Fn.ORDER))
        throw new Error("invalid scalar");
    }
    // Constant-time dispatch shared by mulCT / mulCTBlinded. Un-precomputed points (W===1, e.g.
    // ECDH peer keys) skip building a throwaway cached table in favor of a small fixed-window
    // multiply. `n` must be < 2^bits.
    runCT(point, n, bits, transform) {
      const W = getWindowSize(point);
      if (W === 1)
        return this.fixedWindowCT(point, n, bits);
      return this.wnafCachedCT(this.getWnafPrecomputes(W, point, bits, transform), n);
    }
    mulCT(point, scalar, transform) {
      this.validateMulInput(point, scalar);
      return this.runCT(point, scalar, this.bits, transform);
    }
    mulCTBlinded(point, scalar, transform) {
      this.validateMulInput(point, scalar);
      if (this.randomBytes === void 0)
        throw new Error("randomBytes is required for scalar blinding");
      const bits = this.Point.Fn.BITS + BLIND_BITS;
      const blind = this.randomBytes(BLIND_BYTES);
      if (!isBytes2(blind) || blind.length !== BLIND_BYTES)
        throw new Error("randomBytes returned invalid byte array");
      blind[0] = blind[0] & 63 | 128;
      const n = scalar + bytesToNumberBE(blind) * this.Point.Fn.ORDER;
      return this.runCT(point, n, bits, transform);
    }
    /**
     * Constant-time multiplication `n*point` for an un-precomputed point, via a small fixed window.
     * A cached wNAF table only pays off when reused; a flat 2^FW_WINDOW table (`size-1` adds) is
     * far cheaper to build for a single use. The point-operation sequence is independent of `n`:
     * build the table, then per window exactly FW_WINDOW doublings, a data-oblivious scan over
     * every table entry, and one addition (adds the identity when the window digit is 0 — never
     * skipped).
     *
     * `n` must be `< 2^bits`. Assumes complete addition (adding the identity costs the same as any
     * add), which holds for the Weierstrass/Edwards point types used here. The table is left in
     * projective form (no normalizeZ): normalizing this small a table costs more than the
     * mixed-add savings it would buy for a single multiply.
     * @returns real point `p`; `f` duplicates it only to match {@link wnafCachedCT}'s return shape
     * (this path needs no fake accumulator — its op-count is already scalar-independent).
     */
    fixedWindowCT(point, n, bits) {
      const W = FW_WINDOW;
      const size = 1 << W;
      const mask = bitMask(W);
      const table = new Array(size);
      table[0] = this.ZERO;
      for (let i = 1; i < size; i++)
        table[i] = table[i - 1].add(point);
      const windows = Math.ceil(bits / W);
      let acc = this.ZERO;
      for (let window = windows - 1; window >= 0; window--) {
        if (window !== windows - 1)
          for (let d = 0; d < W; d++)
            acc = acc.double();
        const digit = Number(n >> BigInt(window * W) & mask);
        let sel = table[0];
        for (let i = 1; i < size; i++)
          sel = i === digit ? table[i] : sel;
        acc = acc.add(sel);
      }
      return { p: acc, f: acc };
    }
    shouldBlind(point, cofactor) {
      if (this.randomBytes === void 0)
        return false;
      if (cofactor === _1n3)
        return true;
      if (point !== this.BASE)
        return false;
      if (this.baseCanBeBlinded === void 0)
        this.baseCanBeBlinded = this.mulUnsafe(this.BASE, this.Point.Fn.ORDER).is0();
      return this.baseCanBeBlinded;
    }
    mulSecret(point, scalar, cofactor, transform) {
      return this.shouldBlind(point, cofactor) ? this.mulCTBlinded(point, scalar, transform) : this.mulCT(point, scalar, transform);
    }
    mulUnsafe(point, scalar, transform) {
      this.assertPoint(point);
      if (!isPosBig(scalar))
        throw new Error("invalid scalar");
      const W = getWindowSize(point);
      if (W === 1 || scalar >= this.Point.Fn.ORDER)
        return mulAddUnsafe(this.Point, [point], [scalar], true);
      const precomputes = this.getWnafPrecomputes(W, point, this.bits, transform);
      return this.wnafCachedCT(precomputes, scalar).p;
    }
    // Remembers the window size used for precomputed wNAF multiplication of the given point
    // and drops any previously built tables. Usually only the base point is precomputed.
    // W=1 resets the point to the un-precomputed (table-less) paths.
    // W is additionally capped so tables stay under ~2 GiB ({@link TABLE_BYTES_MAX}).
    setWindowSize(point, W) {
      this.assertPoint(point);
      validateW(W, this.bits);
      const windows = Math.ceil((this.bits + BLIND_BITS) / W) + 1;
      validateTableBytes(windows * 2 ** (W - 1), this.Point.Fp.BYTES);
      pointWindowSizes.set(point, W);
      this.wnafPrecomputes.delete(point);
    }
    // True when a window size is set: tables themselves are built lazily on first multiply.
    hasWindowSize(point) {
      return getWindowSize(point) !== 1;
    }
  };
  function mulAddUnsafe(c, points, scalars, allowOversized = false) {
    validatePointCons(c);
    validateMSMPoints(points, c);
    abool2(allowOversized, "allowOversized");
    validateMSMScalars(scalars, c.Fn, allowOversized ? c.Fn.ORDER ** _4n2 : void 0);
    if (points.length !== scalars.length)
      throw new Error("arrays of points and scalars must have equal length");
    const tables = points.map((p) => oddMultiples(p, 4));
    const digits = scalars.map((n) => wnafDigits(n, 4));
    return wnafWalk(c.ZERO, tables, digits);
  }
  function createField(order, field, isLE2) {
    if (field) {
      if (field.ORDER !== order)
        throw new Error("Field.ORDER must match order: Fp == p, Fn == n");
      validateField(field);
      return field;
    } else {
      return Field(order, { isLE: isLE2 });
    }
  }
  function createCurveFields(type, CURVE, curveOpts = {}, FpFnLE) {
    if (type !== "weierstrass" && type !== "edwards")
      throw new Error('expected curve type "weierstrass" or "edwards"');
    if (FpFnLE === void 0)
      FpFnLE = type === "edwards";
    if (!CURVE || typeof CURVE !== "object")
      throw new Error(`expected valid ${type} CURVE object`);
    validateObject(curveOpts);
    const _b = type === "weierstrass" ? "b" : "d";
    const own = {};
    for (const p of ["p", "n", "h", "Gx", "Gy", "a", _b]) {
      const val = _getOwnOption(CURVE, p);
      if (val !== void 0)
        own[p] = val;
    }
    for (const p of ["p", "n", "h"]) {
      const val = own[p];
      if (!(isPosBig(val) && val !== _0n3))
        throw new Error(`CURVE.${p} must be positive bigint`);
    }
    const Fp = createField(own.p, _getOwnOption(curveOpts, "Fp"), FpFnLE);
    const Fn = createField(own.n, _getOwnOption(curveOpts, "Fn"), FpFnLE);
    for (const p of ["Gx", "Gy", "a", _b]) {
      if (!Fp.isValid(own[p]))
        throw new Error(`CURVE.${p} must be valid field element of CURVE.Fp`);
    }
    CURVE = Object.freeze({ ...CURVE, ...own });
    return { CURVE, Fp, Fn };
  }
  function createKeygen(randomSecretKey, getPublicKey) {
    return function keygen(seed) {
      const secretKey2 = randomSecretKey(seed);
      return { secretKey: secretKey2, publicKey: getPublicKey(secretKey2) };
    };
  }

  // node_modules/@noble/hashes/hmac.js
  var _HMAC = class {
    constructor(hash, key) {
      __publicField(this, "oHash");
      __publicField(this, "iHash");
      __publicField(this, "blockLen");
      __publicField(this, "outputLen");
      __publicField(this, "canXOF", false);
      __publicField(this, "finished", false);
      __publicField(this, "destroyed", false);
      ahash(hash);
      abytes(key, void 0, "key");
      this.iHash = hash.create();
      if (typeof this.iHash.update !== "function")
        throw new Error("expected Hash instance");
      this.blockLen = this.iHash.blockLen;
      this.outputLen = this.iHash.outputLen;
      const blockLen = this.blockLen;
      const pad = new Uint8Array(blockLen);
      let hashedKey;
      let oHash;
      try {
        if (key.length > blockLen) {
          const keyHash = hash.create();
          try {
            hashedKey = new Uint8Array(_checkOutputLength(keyHash.outputLen));
            keyHash.update(key).digestInto(hashedKey);
          } finally {
            keyHash.destroy();
          }
        }
        pad.set(hashedKey ?? key);
        for (let i = 0; i < pad.length; i++)
          pad[i] ^= 54;
        this.iHash.update(pad);
        this.oHash = oHash = hash.create();
        for (let i = 0; i < pad.length; i++)
          pad[i] ^= 54 ^ 92;
        oHash.update(pad);
      } catch (error) {
        this.iHash.destroy();
        oHash?.destroy();
        throw error;
      } finally {
        clean(pad);
        if (hashedKey)
          clean(hashedKey);
      }
    }
    update(buf) {
      aexists(this);
      this.iHash.update(buf);
      return this;
    }
    digestInto(out) {
      aexists(this);
      aoutput(out, this);
      this.finished = true;
      const buf = out.subarray(0, this.outputLen);
      this.iHash.digestInto(buf);
      this.oHash.update(buf);
      this.oHash.digestInto(buf);
      this.destroy();
    }
    digest() {
      aexists(this);
      return _digestOutput(this);
    }
    _cloneInto(to) {
      const existing = to;
      to || (to = Object.create(Object.getPrototypeOf(this), {}));
      const { oHash, iHash, finished, destroyed, blockLen, outputLen, canXOF } = this;
      to = to;
      to.finished = finished;
      to.destroyed = destroyed;
      to.blockLen = blockLen;
      to.outputLen = outputLen;
      to.canXOF = canXOF;
      to.oHash = oHash._cloneInto(existing?.oHash);
      to.iHash = iHash._cloneInto(existing?.iHash);
      return to;
    }
    clone() {
      return this._cloneInto();
    }
    destroy() {
      this.destroyed = true;
      this.oHash.destroy();
      this.iHash.destroy();
    }
  };
  var hmac = /* @__PURE__ */ (() => {
    const hmac_ = ((hash, key, message) => _hashOnce(new _HMAC(hash, key), message));
    hmac_.create = (hash, key) => new _HMAC(hash, key);
    return hmac_;
  })();

  // node_modules/@noble/curves/abstract/der.js
  var _0n4 = /* @__PURE__ */ BigInt(0);
  var DERErr = class extends Error {
    constructor(m = "") {
      super(m);
    }
  };
  var _DER = {
    // asn.1 DER encoding utils
    Err: DERErr,
    // Basic building block is TLV (Tag-Length-Value)
    _tlv: {
      encode: (tag, data) => {
        const { Err: E } = _DER;
        asafenumber(tag, "tag");
        if (tag < 0 || tag > 255)
          throw new E("tlv.encode: wrong tag");
        astring(data, "data");
        if (data.length & 1)
          throw new E("tlv.encode: unpadded data");
        const dataLen = data.length / 2;
        const len = numberToHexUnpadded(dataLen);
        if (len.length / 2 & 128)
          throw new E("tlv.encode: long form length too big");
        const lenLen = dataLen > 127 ? numberToHexUnpadded(len.length / 2 | 128) : "";
        const t = numberToHexUnpadded(tag);
        return t + lenLen + len + data;
      },
      // v - value, l - left bytes (unparsed)
      decode(tag, data) {
        const { Err: E } = _DER;
        data = abytes2(data, void 0, "DER data");
        let pos = 0;
        if (tag < 0 || tag > 255)
          throw new E("tlv.decode: wrong tag");
        if (data.length < 2 || data[pos++] !== tag)
          throw new E("tlv.decode: wrong tlv");
        const first = data[pos++];
        const isLong = !!(first & 128);
        let length = 0;
        if (!isLong)
          length = first;
        else {
          const lenLen = first & 127;
          if (!lenLen)
            throw new E("tlv.decode(long): indefinite length not supported");
          if (lenLen > 4)
            throw new E("tlv.decode(long): byte length is too big");
          const lengthBytes = data.subarray(pos, pos + lenLen);
          if (lengthBytes.length !== lenLen)
            throw new E("tlv.decode: length bytes not complete");
          if (lengthBytes[0] === 0)
            throw new E("tlv.decode(long): zero leftmost byte");
          for (const b of lengthBytes)
            length = length << 8 | b;
          pos += lenLen;
          if (length < 128)
            throw new E("tlv.decode(long): not minimal encoding");
        }
        const v = data.subarray(pos, pos + length);
        if (v.length !== length)
          throw new E("tlv.decode: wrong value length");
        return { v, l: data.subarray(pos + length) };
      }
    },
    // https://crypto.stackexchange.com/a/57734 Leftmost bit of first byte is 'negative' flag,
    // since we always use positive integers here. It must always be empty:
    // - add zero byte if exists
    // - if next byte doesn't have a flag, leading zero is not allowed (minimal encoding)
    _int: {
      encode(num) {
        const { Err: E } = _DER;
        abignumber(num);
        if (num < _0n4)
          throw new E("integer: negative integers are not allowed");
        let hex2 = numberToHexUnpadded(num);
        if (Number.parseInt(hex2[0], 16) & 8)
          hex2 = "00" + hex2;
        if (hex2.length & 1)
          throw new E("unexpected DER parsing assertion: unpadded hex");
        return hex2;
      },
      decode(data) {
        const { Err: E } = _DER;
        if (data.length < 1)
          throw new E("invalid signature integer: empty");
        if (data[0] & 128)
          throw new E("invalid signature integer: negative");
        if (data.length > 1 && data[0] === 0 && !(data[1] & 128))
          throw new E("invalid signature integer: unnecessary leading zero");
        return bytesToNumberBE(data);
      }
    },
    toSig(bytes, maxScalarBytes) {
      const { Err: E, _int: int2, _tlv: tlv } = _DER;
      if (maxScalarBytes !== void 0) {
        anumber2(maxScalarBytes, "maxScalarBytes");
        if (maxScalarBytes < 1)
          throw new E("invalid signature: maxScalarBytes must be positive");
      }
      const data = abytes2(bytes, void 0, "signature");
      const { v: seqBytes, l: seqLeftBytes } = tlv.decode(48, data);
      if (seqLeftBytes.length)
        throw new E("invalid signature: left bytes after parsing");
      const { v: rBytes, l: rLeftBytes } = tlv.decode(2, seqBytes);
      const { v: sBytes, l: sLeftBytes } = tlv.decode(2, rLeftBytes);
      if (sLeftBytes.length)
        throw new E("invalid signature: left bytes after parsing");
      if (maxScalarBytes !== void 0 && (rBytes.length > maxScalarBytes || sBytes.length > maxScalarBytes))
        throw new E("invalid signature: integer too large");
      return { r: int2.decode(rBytes), s: int2.decode(sBytes) };
    },
    hexFromSig(sig) {
      const { _tlv: tlv, _int: int2 } = _DER;
      validateObject(sig, { r: "bigint", s: "bigint" }, {}, "sig");
      const rs = tlv.encode(2, int2.encode(sig.r));
      const ss = tlv.encode(2, int2.encode(sig.s));
      const seq = rs + ss;
      return tlv.encode(48, seq);
    }
  };
  var DER = /* @__PURE__ */ (() => {
    Object.freeze(_DER._tlv);
    Object.freeze(_DER._int);
    return Object.freeze(_DER);
  })();

  // node_modules/@noble/curves/abstract/weierstrass.js
  var divNearest = (num, den) => (num + (num >= 0 ? den : -den) / _2n2) / den;
  function _splitEndoScalar(k, basis, n) {
    aInRange("scalar", k, _0n5, n);
    const [[a1, b1], [a2, b2]] = basis;
    const c1 = divNearest(b2 * k, n);
    const c2 = divNearest(-b1 * k, n);
    let k1 = k - c1 * a1 - c2 * a2;
    let k2 = -c1 * b1 - c2 * b2;
    const k1neg = k1 < _0n5;
    const k2neg = k2 < _0n5;
    if (k1neg)
      k1 = -k1;
    if (k2neg)
      k2 = -k2;
    const MAX_NUM = bitMask(Math.ceil(bitLen(n) / 2)) + _1n4;
    if (k1 < _0n5 || k1 >= MAX_NUM || k2 < _0n5 || k2 >= MAX_NUM) {
      throw new Error("splitScalar (endomorphism): failed for k");
    }
    return { k1neg, k1, k2neg, k2 };
  }
  function validateSigFormat(format) {
    if (typeof format !== "string")
      throw new TypeError("Signature format must be a string, got type=" + typeof format);
    if (!["compact", "recovered", "der"].includes(format))
      throw new RangeError('Signature format must be "compact", "recovered", or "der"');
    return format;
  }
  function validateSigOpts(opts, def) {
    validateObject(opts);
    const optsn = {};
    for (let optName of Object.keys(def)) {
      const value = _getOwnOption(opts, optName);
      optsn[optName] = value === void 0 ? def[optName] : value;
    }
    abool2(optsn.lowS, "lowS");
    abool2(optsn.prehash, "prehash");
    if (optsn.format !== void 0)
      validateSigFormat(optsn.format);
    return optsn;
  }
  var _0n5 = /* @__PURE__ */ BigInt(0);
  var _1n4 = /* @__PURE__ */ BigInt(1);
  var _2n2 = /* @__PURE__ */ BigInt(2);
  var _3n2 = /* @__PURE__ */ BigInt(3);
  var _4n3 = /* @__PURE__ */ BigInt(4);
  function weierstrass(params, extraOpts = {}) {
    const validated = createCurveFields("weierstrass", params, extraOpts);
    const Fp = validated.Fp;
    const Fn = validated.Fn;
    let CURVE = validated.CURVE;
    const { h: cofactor, n: CURVE_ORDER } = CURVE;
    validateObject(extraOpts, {}, {
      allowInfinityPoint: "boolean",
      clearCofactor: "function",
      isTorsionFree: "function",
      fromBytes: "function",
      toBytes: "function",
      endo: "object",
      randomBytes: "function"
    });
    const endoOpts = _getOwnOption(extraOpts, "endo");
    const allowInfinityPoint = _getOwnOption(extraOpts, "allowInfinityPoint");
    const clearCofactor = _getOwnOption(extraOpts, "clearCofactor");
    const isTorsionFree = _getOwnOption(extraOpts, "isTorsionFree");
    const fromBytes = _getOwnOption(extraOpts, "fromBytes");
    const toBytes = _getOwnOption(extraOpts, "toBytes");
    const randomBytes3 = _getOwnOption(extraOpts, "randomBytes") ?? randomBytes2;
    let endo;
    if (endoOpts) {
      const beta = _getOwnOption(endoOpts, "beta");
      const basises = _getOwnOption(endoOpts, "basises");
      if (!Fp.is0(CURVE.a) || typeof beta !== "bigint" || !Array.isArray(basises)) {
        throw new Error('invalid endo: expected "beta": bigint and "basises": array');
      }
      endo = { beta, basises: basises.map((basis) => [...basis]) };
    }
    const lengths = getWLengths(Fp, Fn);
    function assertCompressionIsSupported() {
      if (!Fp.isOdd)
        throw new Error("compression is not supported: Field does not have .isOdd()");
    }
    function pointToBytes(_c, point, isCompressed) {
      if (point.is0()) {
        if (!allowInfinityPoint)
          throw new RangeError("bad point: ZERO");
        return Uint8Array.of(0);
      }
      const { x, y } = point.toAffine();
      const bx = Fp.toBytes(x);
      abool2(isCompressed, "isCompressed");
      if (isCompressed) {
        assertCompressionIsSupported();
        const hasEvenY = !Fp.isOdd(y);
        return concatBytes2(pprefix(hasEvenY), bx);
      } else {
        return concatBytes2(Uint8Array.of(4), bx, Fp.toBytes(y));
      }
    }
    function pointFromBytes(bytes) {
      abytes2(bytes, void 0, "Point");
      const { publicKey: comp, publicKeyUncompressed: uncomp } = lengths;
      const length = bytes.length;
      const head = bytes[0];
      const tail = bytes.subarray(1);
      if (allowInfinityPoint && length === 1 && head === 0)
        return { x: Fp.ZERO, y: Fp.ZERO };
      if (length === comp && (head === 2 || head === 3)) {
        const x = Fp.fromBytes(tail);
        if (!Fp.isValid(x))
          throw new RangeError("bad point: is not on curve, wrong x");
        const y2 = weierstrassEquation(x);
        let y;
        try {
          y = Fp.sqrt(y2);
        } catch (sqrtError) {
          const err = sqrtError instanceof Error ? ": " + sqrtError.message : "";
          throw new RangeError("bad point: is not on curve, sqrt error" + err);
        }
        if (Fp.is0(y))
          throw new RangeError("bad point: y=0");
        assertCompressionIsSupported();
        const evenY = Fp.isOdd(y);
        const evenH = (head & 1) === 1;
        if (evenH !== evenY)
          y = Fp.neg(y);
        return { x, y };
      } else if (length === uncomp && head === 4) {
        const L = Fp.BYTES;
        const x = Fp.fromBytes(tail.subarray(0, L));
        const y = Fp.fromBytes(tail.subarray(L, L * 2));
        if (!isValidXY(x, y))
          throw new RangeError("bad point: is not on curve");
        if (Fp.is0(y))
          throw new RangeError("bad point: y=0");
        return { x, y };
      } else {
        throw new RangeError(`bad point: got length ${length}, expected compressed=${comp} or uncompressed=${uncomp}`);
      }
    }
    const encodePoint = toBytes === void 0 ? pointToBytes : toBytes;
    const decodePoint = fromBytes === void 0 ? pointFromBytes : fromBytes;
    const b3 = Fp.mul(CURVE.b, _3n2);
    const mulA = Fp.is0(CURVE.a) ? (_) => Fp.ZERO : (x) => Fp.mul(CURVE.a, x);
    const isAm3 = Fp.eql(CURVE.a, Fp.neg(Fp.mul(Fp.ONE, _3n2)));
    const B = CURVE.b;
    function weierstrassEquation(x) {
      const x2 = Fp.sqr(x);
      const x3 = Fp.mul(x2, x);
      return Fp.add(Fp.add(x3, Fp.mul(x, CURVE.a)), CURVE.b);
    }
    function isValidXY(x, y) {
      const left = Fp.sqr(y);
      const right = weierstrassEquation(x);
      return Fp.eql(left, right);
    }
    if (!isValidXY(CURVE.Gx, CURVE.Gy))
      throw new Error("bad curve params: generator point");
    const _4a3 = Fp.mul(Fp.pow(CURVE.a, _3n2), _4n3);
    const _27b2 = Fp.mul(Fp.sqr(CURVE.b), BigInt(27));
    if (Fp.is0(Fp.add(_4a3, _27b2)))
      throw new Error("bad curve params: a or b");
    function acoord(title, n, banZero = false) {
      if (!Fp.isValid(n) || banZero && Fp.is0(n))
        throw new RangeError(`bad point coordinate ${title}`);
      return typeof n === "object" && n !== null ? Fp.create(n) : n;
    }
    function aprjpoint(other) {
      if (!(other instanceof Point))
        throw new Error("Weierstrass Point expected");
    }
    function splitEndoScalarN(k) {
      if (!endo || !endo.basises)
        throw new Error("no endo");
      return _splitEndoScalar(k, endo.basises, Fn.ORDER);
    }
    function pushWnafPair(points, scalars, p, k) {
      if (!Fn.isValid(k))
        throw new RangeError("invalid scalar: out of range");
      if (endo) {
        const { k1neg, k1, k2neg, k2 } = splitEndoScalarN(k);
        const psi = new Point(Fp.mul(p.X, endo.beta), p.Y, p.Z);
        points.push(k1neg ? p.negate() : p, k2neg ? psi.negate() : psi);
        scalars.push(k1, k2);
      } else {
        points.push(p);
        scalars.push(k);
      }
    }
    const validityCache = /* @__PURE__ */ new WeakSet();
    const _Point = class _Point {
      /** Does NOT validate if the point is valid. Use `.assertValidity()`. */
      constructor(X, Y, Z) {
        __publicField(this, "X");
        __publicField(this, "Y");
        __publicField(this, "Z");
        this.X = acoord("x", X);
        this.Y = acoord("y", Y, true);
        this.Z = acoord("z", Z);
        Object.freeze(this);
      }
      static CURVE() {
        return CURVE;
      }
      /** Does NOT validate if the point is valid. Use `.assertValidity()`. */
      static fromAffine(p) {
        const { x, y } = p || {};
        if (!p || !Fp.isValid(x) || !Fp.isValid(y))
          throw new Error("invalid affine point");
        if (p instanceof _Point)
          throw new Error("projective point not allowed");
        if (Fp.is0(x) && Fp.is0(y))
          return _Point.ZERO;
        return new _Point(x, y, Fp.ONE);
      }
      static fromBytes(bytes) {
        const P = _Point.fromAffine(decodePoint(abytes2(bytes, void 0, "point")));
        P.assertValidity();
        return P;
      }
      static fromHex(hex2) {
        return _Point.fromBytes(hexToBytes2(hex2));
      }
      get x() {
        return this.toAffine().x;
      }
      get y() {
        return this.toAffine().y;
      }
      /**
       * @param isLazy - true will defer table computation until the first multiplication
       */
      precompute(windowSize = 6, isLazy = true) {
        abool2(isLazy, "isLazy");
        wnaf.setWindowSize(this, windowSize);
        if (!isLazy)
          this.multiply(_3n2);
        return this;
      }
      // TODO: return `this`
      /** A point on curve is valid if it conforms to equation. */
      assertValidity() {
        const p = this;
        if (p.is0()) {
          if (allowInfinityPoint && Fp.is0(p.X) && Fp.is0(p.Z))
            return;
          throw new RangeError("bad point: ZERO");
        }
        if (validityCache.has(p))
          return;
        const { X, Y, Z } = p;
        const Z2 = Fp.sqr(Z);
        const left = Fp.mul(Fp.sqr(Y), Z);
        const X3 = Fp.mul(Fp.sqr(X), X);
        const right = Fp.add(Fp.add(X3, mulA(Fp.mul(X, Z2))), Fp.mul(CURVE.b, Fp.mul(Z2, Z)));
        if (!Fp.eql(left, right))
          throw new RangeError("bad point: equation left != right");
        if (!p.isTorsionFree())
          throw new RangeError("bad point: not in prime-order subgroup");
        validityCache.add(p);
      }
      hasEvenY() {
        const { y } = this.toAffine();
        if (!Fp.isOdd)
          throw new Error("Field doesn't support isOdd");
        return !Fp.isOdd(y);
      }
      /** Compare one point to another. */
      equals(other) {
        aprjpoint(other);
        const { X: X1, Y: Y1, Z: Z1 } = this;
        const { X: X2, Y: Y2, Z: Z2 } = other;
        const U1 = Fp.eql(Fp.mul(X1, Z2), Fp.mul(X2, Z1));
        const U2 = Fp.eql(Fp.mul(Y1, Z2), Fp.mul(Y2, Z1));
        return U1 && U2;
      }
      /** Flips point to one corresponding to (x, -y) in Affine coordinates. */
      negate() {
        return new _Point(this.X, Fp.neg(this.Y), this.Z);
      }
      // Renes-Costello-Batina exception-free doubling formula.
      // There is 30% faster Jacobian formula, but it is not complete.
      // https://eprint.iacr.org/2015/1060, algorithm 3
      // Cost: 8M + 3S + 3*a + 2*b3 + 15add.
      double() {
        const { X: X1, Y: Y1, Z: Z1 } = this;
        if (isAm3) {
          let t02 = Fp.sqr(X1), t12 = Fp.sqr(Y1), t22 = Fp.sqr(Z1);
          let t32 = Fp.mul(X1, Y1);
          t32 = Fp.addN(t32, t32);
          let Z32 = Fp.mul(X1, Z1);
          Z32 = Fp.addN(Z32, Z32);
          let Y32 = Fp.mul(B, t22);
          Y32 = Fp.subN(Y32, Z32);
          let X32 = Fp.addN(Y32, Y32);
          Y32 = Fp.addN(X32, Y32);
          X32 = Fp.subN(t12, Y32);
          Y32 = Fp.addN(t12, Y32);
          Y32 = Fp.mul(X32, Y32);
          X32 = Fp.mul(X32, t32);
          t32 = Fp.addN(t22, t22);
          t22 = Fp.addN(t22, t32);
          Z32 = Fp.mul(B, Z32);
          Z32 = Fp.subN(Z32, t22);
          Z32 = Fp.subN(Z32, t02);
          t32 = Fp.addN(Z32, Z32);
          Z32 = Fp.addN(Z32, t32);
          t32 = Fp.addN(t02, t02);
          t02 = Fp.addN(t32, t02);
          t02 = Fp.subN(t02, t22);
          t02 = Fp.mul(t02, Z32);
          Y32 = Fp.add(Y32, t02);
          t02 = Fp.mul(Y1, Z1);
          t02 = Fp.addN(t02, t02);
          Z32 = Fp.mul(t02, Z32);
          X32 = Fp.sub(X32, Z32);
          Z32 = Fp.mul(t02, t12);
          Z32 = Fp.add(Z32, Z32);
          Z32 = Fp.add(Z32, Z32);
          return new _Point(X32, Y32, Z32);
        }
        let X3 = Fp.ZERO, Y3 = Fp.ZERO, Z3 = Fp.ZERO;
        let t0 = Fp.mul(X1, X1);
        let t1 = Fp.mul(Y1, Y1);
        let t2 = Fp.mul(Z1, Z1);
        let t3 = Fp.mul(X1, Y1);
        t3 = Fp.add(t3, t3);
        Z3 = Fp.mul(X1, Z1);
        Z3 = Fp.add(Z3, Z3);
        X3 = mulA(Z3);
        Y3 = Fp.mul(b3, t2);
        Y3 = Fp.add(X3, Y3);
        X3 = Fp.sub(t1, Y3);
        Y3 = Fp.add(t1, Y3);
        Y3 = Fp.mul(X3, Y3);
        X3 = Fp.mul(t3, X3);
        Z3 = Fp.mul(b3, Z3);
        t2 = mulA(t2);
        t3 = Fp.sub(t0, t2);
        t3 = mulA(t3);
        t3 = Fp.add(t3, Z3);
        Z3 = Fp.add(t0, t0);
        t0 = Fp.add(Z3, t0);
        t0 = Fp.add(t0, t2);
        t0 = Fp.mul(t0, t3);
        Y3 = Fp.add(Y3, t0);
        t2 = Fp.mul(Y1, Z1);
        t2 = Fp.add(t2, t2);
        t0 = Fp.mul(t2, t3);
        X3 = Fp.sub(X3, t0);
        Z3 = Fp.mul(t2, t1);
        Z3 = Fp.add(Z3, Z3);
        Z3 = Fp.add(Z3, Z3);
        return new _Point(X3, Y3, Z3);
      }
      // Renes-Costello-Batina exception-free addition formula.
      // There is 30% faster Jacobian formula, but it is not complete.
      // https://eprint.iacr.org/2015/1060, algorithm 1
      // Cost: 12M + 0S + 3*a + 3*b3 + 23add.
      add(other) {
        aprjpoint(other);
        const { X: X1, Y: Y1, Z: Z1 } = this;
        const { X: X2, Y: Y2, Z: Z2 } = other;
        if (isAm3) {
          let t02 = Fp.mul(X1, X2), t12 = Fp.mul(Y1, Y2), t22 = Fp.mul(Z1, Z2);
          let t32 = Fp.addN(X1, Y1);
          let t42 = Fp.addN(X2, Y2);
          t32 = Fp.mul(t32, t42);
          t42 = Fp.addN(t02, t12);
          t32 = Fp.subN(t32, t42);
          t42 = Fp.addN(Y1, Z1);
          let X32 = Fp.addN(Y2, Z2);
          t42 = Fp.mul(t42, X32);
          X32 = Fp.addN(t12, t22);
          t42 = Fp.subN(t42, X32);
          X32 = Fp.addN(X1, Z1);
          let Y32 = Fp.addN(X2, Z2);
          X32 = Fp.mul(X32, Y32);
          Y32 = Fp.addN(t02, t22);
          Y32 = Fp.subN(X32, Y32);
          let Z32 = Fp.mul(B, t22);
          X32 = Fp.subN(Y32, Z32);
          Z32 = Fp.addN(X32, X32);
          X32 = Fp.addN(X32, Z32);
          Z32 = Fp.subN(t12, X32);
          X32 = Fp.addN(t12, X32);
          Y32 = Fp.mul(B, Y32);
          t12 = Fp.addN(t22, t22);
          t22 = Fp.addN(t12, t22);
          Y32 = Fp.subN(Y32, t22);
          Y32 = Fp.subN(Y32, t02);
          t12 = Fp.addN(Y32, Y32);
          Y32 = Fp.addN(t12, Y32);
          t12 = Fp.addN(t02, t02);
          t02 = Fp.addN(t12, t02);
          t02 = Fp.subN(t02, t22);
          t12 = Fp.mul(t42, Y32);
          t22 = Fp.mul(t02, Y32);
          Y32 = Fp.mul(X32, Z32);
          Y32 = Fp.add(Y32, t22);
          X32 = Fp.mul(t32, X32);
          X32 = Fp.sub(X32, t12);
          Z32 = Fp.mul(t42, Z32);
          t12 = Fp.mul(t32, t02);
          Z32 = Fp.add(Z32, t12);
          return new _Point(X32, Y32, Z32);
        }
        let X3 = Fp.ZERO, Y3 = Fp.ZERO, Z3 = Fp.ZERO;
        let t0 = Fp.mul(X1, X2);
        let t1 = Fp.mul(Y1, Y2);
        let t2 = Fp.mul(Z1, Z2);
        let t3 = Fp.add(X1, Y1);
        let t4 = Fp.add(X2, Y2);
        t3 = Fp.mul(t3, t4);
        t4 = Fp.add(t0, t1);
        t3 = Fp.sub(t3, t4);
        t4 = Fp.add(X1, Z1);
        let t5 = Fp.add(X2, Z2);
        t4 = Fp.mul(t4, t5);
        t5 = Fp.add(t0, t2);
        t4 = Fp.sub(t4, t5);
        t5 = Fp.add(Y1, Z1);
        X3 = Fp.add(Y2, Z2);
        t5 = Fp.mul(t5, X3);
        X3 = Fp.add(t1, t2);
        t5 = Fp.sub(t5, X3);
        Z3 = mulA(t4);
        X3 = Fp.mul(b3, t2);
        Z3 = Fp.add(X3, Z3);
        X3 = Fp.sub(t1, Z3);
        Z3 = Fp.add(t1, Z3);
        Y3 = Fp.mul(X3, Z3);
        t1 = Fp.add(t0, t0);
        t1 = Fp.add(t1, t0);
        t2 = mulA(t2);
        t4 = Fp.mul(b3, t4);
        t1 = Fp.add(t1, t2);
        t2 = Fp.sub(t0, t2);
        t2 = mulA(t2);
        t4 = Fp.add(t4, t2);
        t0 = Fp.mul(t1, t4);
        Y3 = Fp.add(Y3, t0);
        t0 = Fp.mul(t5, t4);
        X3 = Fp.mul(t3, X3);
        X3 = Fp.sub(X3, t0);
        t0 = Fp.mul(t3, t1);
        Z3 = Fp.mul(t5, Z3);
        Z3 = Fp.add(Z3, t0);
        return new _Point(X3, Y3, Z3);
      }
      subtract(other) {
        aprjpoint(other);
        return this.add(other.negate());
      }
      is0() {
        return this.equals(_Point.ZERO);
      }
      /**
       * Constant time multiplication.
       * Uses precomputed tables (signed fixed-window wNAF) when available.
       * Uses scalar blinding and avoids endomorphism splitting in the secret-scalar path.
       * @param scalar - by which the point would be multiplied
       * @returns New point
       */
      multiply(scalar) {
        if (!Fn.isValidNot0(scalar))
          throw new RangeError("invalid scalar: out of range");
        const { p, f } = wnaf.mulSecret(this, scalar, cofactor, normalize);
        return normalize([p, f])[0];
      }
      /**
       * Non-constant-time multiplication. Uses width-4 wNAF with GLV endomorphism splitting
       * when available (two half-width scalars sharing one halved doubling chain).
       * It's faster, but should only be used when you don't care about
       * an exposed secret key e.g. sig verification, which works over *public* keys.
       */
      multiplyUnsafe(scalar) {
        const p = this;
        const sc = scalar;
        if (!Fn.isValid(sc))
          throw new RangeError("invalid scalar: out of range");
        if (sc === _0n5 || p.is0())
          return _Point.ZERO;
        if (sc === _1n4)
          return p;
        if (wnaf.hasWindowSize(this))
          return wnaf.mulUnsafe(p, sc, normalize);
        const points = [];
        const scalars = [];
        pushWnafPair(points, scalars, p, sc);
        return mulAddUnsafe(_Point, points, scalars);
      }
      /**
       * Non-constant-time double-scalar multiplication `a⋅this + b⋅other` (Strauss–Shamir).
       * Both walks share one doubling chain via {@link mulAddUnsafe}, and GLV endomorphism
       * (when available) halves the chain again by splitting each scalar into two half-width
       * parts. Used by ECDSA verification and public-key recovery for `R = u1⋅G + u2⋅P`.
       * Only for public scalars.
       */
      mulAddUnsafe(a, other, b) {
        aprjpoint(other);
        const points = [];
        const scalars = [];
        pushWnafPair(points, scalars, this, a);
        pushWnafPair(points, scalars, other, b);
        return mulAddUnsafe(_Point, points, scalars);
      }
      /**
       * Converts Projective point to affine (x, y) coordinates.
       * (X, Y, Z) ∋ (x=X/Z, y=Y/Z).
       * @param invertedZ - Z^-1 (inverted zero) - optional, precomputation is useful for invertBatch
       */
      toAffine(invertedZ) {
        const p = this;
        let iz = invertedZ;
        if (iz != null && !Fp.isValid(iz))
          throw new RangeError('"invertedZ" expected valid field element');
        const { X, Y, Z } = p;
        if (Fp.eql(Z, Fp.ONE))
          return { x: X, y: Y };
        const is0 = p.is0();
        if (iz == null)
          iz = is0 ? Fp.ONE : Fp.inv(Z);
        const x = Fp.mul(X, iz);
        const y = Fp.mul(Y, iz);
        const zz = Fp.mul(Z, iz);
        if (is0)
          return { x: Fp.ZERO, y: Fp.ZERO };
        if (!Fp.eql(zz, Fp.ONE))
          throw new Error("invZ was invalid");
        return { x, y };
      }
      /**
       * Checks whether Point is free of torsion elements (is in prime subgroup).
       * Always torsion-free for cofactor=1 curves.
       */
      isTorsionFree() {
        if (cofactor === _1n4)
          return true;
        if (isTorsionFree)
          return isTorsionFree(_Point, this);
        return wnaf.mulUnsafe(this, CURVE_ORDER).is0();
      }
      clearCofactor() {
        if (cofactor === _1n4)
          return this;
        if (clearCofactor)
          return clearCofactor(_Point, this);
        return cofactor < Fn.ORDER ? this.multiplyUnsafe(cofactor) : wnaf.mulUnsafe(this, cofactor, normalize);
      }
      isSmallOrder() {
        if (cofactor === _1n4)
          return this.is0();
        return this.clearCofactor().is0();
      }
      toBytes(isCompressed = true) {
        abool2(isCompressed, "isCompressed");
        this.assertValidity();
        return encodePoint(_Point, this, isCompressed);
      }
      toHex(isCompressed = true) {
        return bytesToHex2(this.toBytes(isCompressed));
      }
      toString() {
        return `<Point ${this.is0() ? "ZERO" : this.toHex()}>`;
      }
    };
    __publicField(_Point, "BASE", new _Point(CURVE.Gx, CURVE.Gy, Fp.ONE));
    __publicField(_Point, "ZERO", new _Point(Fp.ZERO, Fp.ONE, Fp.ZERO));
    __publicField(_Point, "Fp", Fp);
    __publicField(_Point, "Fn", Fn);
    let Point = _Point;
    const normalize = (points) => normalizeZ(Point, points);
    const wnaf = new ScalarMultiplier(Point, randomBytes3);
    if (wnaf.bits >= 6)
      Point.BASE.precompute(6);
    Object.freeze(Point.prototype);
    Object.freeze(Point);
    return Point;
  }
  function pprefix(hasEvenY) {
    return Uint8Array.of(hasEvenY ? 2 : 3);
  }
  function getWLengths(Fp, Fn) {
    return {
      secretKey: Fn.BYTES,
      publicKey: 1 + Fp.BYTES,
      publicKeyUncompressed: 1 + 2 * Fp.BYTES,
      publicKeyHasPrefix: true,
      // Raw compact `(r || s)` signature width; DER and recovered signatures use
      // different lengths outside this helper.
      signature: 2 * Fn.BYTES
    };
  }
  function ecdh(Point, ecdhOpts = {}) {
    validatePointCons(Point);
    validateObject(ecdhOpts, {}, { randomBytes: "function" });
    const { Fn } = Point;
    const randomBytes_ = _getOwnOption(ecdhOpts, "randomBytes") ?? randomBytes2;
    const lengths = Object.assign(getWLengths(Point.Fp, Fn), {
      seed: Math.max(getMinHashLength(Fn.ORDER), 16)
    });
    function isValidSecretKey(secretKey2) {
      try {
        const num = Fn.fromBytes(secretKey2);
        return Fn.isValidNot0(num);
      } catch (error) {
        return false;
      }
    }
    function isValidPublicKey(publicKey, isCompressed) {
      const { publicKey: comp, publicKeyUncompressed } = lengths;
      if (isCompressed !== void 0)
        abool2(isCompressed, "isCompressed");
      try {
        const l = publicKey.length;
        if (isCompressed === true && l !== comp)
          return false;
        if (isCompressed === false && l !== publicKeyUncompressed)
          return false;
        return !Point.fromBytes(publicKey).is0();
      } catch (error) {
        return false;
      }
    }
    function randomSecretKey(seed) {
      seed = seed === void 0 ? randomBytes_(lengths.seed) : seed;
      return mapHashToField(abytes2(seed, lengths.seed, "seed"), Fn.ORDER);
    }
    function getPublicKey(secretKey2, isCompressed = true) {
      return Point.BASE.multiply(Fn.fromBytes(secretKey2)).toBytes(isCompressed);
    }
    function isProbPub(item) {
      const { secretKey: secretKey2, publicKey, publicKeyUncompressed } = lengths;
      const allowedLengths = Fn._lengths;
      if (!isBytes2(item))
        return void 0;
      const l = abytes2(item, void 0, "key").length;
      const isPub = l === publicKey || l === publicKeyUncompressed;
      const isSec = l === secretKey2 || !!allowedLengths?.includes(l);
      if (isPub && isSec)
        return void 0;
      return isPub;
    }
    function getSharedSecret(secretKeyA, publicKeyB, isCompressed = true) {
      if (isProbPub(secretKeyA) === true)
        throw new Error("first arg must be private key");
      if (isProbPub(publicKeyB) === false)
        throw new Error("second arg must be public key");
      const s = Fn.fromBytes(secretKeyA);
      const b = Point.fromBytes(publicKeyB);
      if (b.is0())
        throw new Error("invalid public key: point at infinity");
      return b.multiply(s).toBytes(isCompressed);
    }
    const utils = {
      isValidSecretKey,
      isValidPublicKey,
      randomSecretKey
    };
    const keygen = createKeygen(randomSecretKey, getPublicKey);
    Object.freeze(utils);
    Object.freeze(lengths);
    return Object.freeze({ getPublicKey, getSharedSecret, keygen, Point, utils, lengths });
  }
  function ecdsa(Point, hash, ecdsaOpts = {}) {
    validatePointCons(Point);
    const hash_ = hash;
    ahash(hash_);
    validateObject(ecdsaOpts, {}, {
      hmac: "function",
      lowS: "boolean",
      randomBytes: "function",
      bits2int: "function",
      bits2int_modN: "function"
    });
    const opts = /* @__PURE__ */ Object.create(null);
    for (const k of ["hmac", "lowS", "randomBytes", "bits2int", "bits2int_modN"]) {
      const v = _getOwnOption(ecdsaOpts, k);
      if (v !== void 0)
        opts[k] = v;
    }
    const randomBytes3 = opts.randomBytes === void 0 ? randomBytes2 : opts.randomBytes;
    const hmac2 = opts.hmac === void 0 ? (key, msg) => hmac(hash_, key, msg) : opts.hmac;
    const { Fp, Fn } = Point;
    const { ORDER: CURVE_ORDER, BITS: fnBits } = Fn;
    const blindLength = getMinHashLength(CURVE_ORDER);
    const csprng = probeRandomBytes(randomBytes3, blindLength);
    const { keygen, getPublicKey, getSharedSecret, utils, lengths } = ecdh(Point, opts);
    const defaultSigOpts = {
      prehash: true,
      lowS: typeof opts.lowS === "boolean" ? opts.lowS : true,
      format: "compact",
      extraEntropy: false
    };
    const hasLargeRecoveryLifts = CURVE_ORDER * _2n2 + _1n4 < Fp.ORDER;
    function isBiggerThanHalfOrder(number) {
      const HALF = CURVE_ORDER >> _1n4;
      return number > HALF;
    }
    function validateRS(title, num) {
      if (!Fn.isValidNot0(num))
        throw new Error(`invalid signature ${title}: out of range 1..Point.Fn.ORDER`);
      return num;
    }
    function assertFieldSignIsSupported() {
      if (!Fp.isOdd)
        throw new Error("Field doesn't support isOdd");
    }
    function getRecoveryBit(x, y, r) {
      assertFieldSignIsSupported();
      return (x === r ? 0 : 2) | Number(Fp.isOdd(y));
    }
    function assertRecoverableCurve() {
      if (hasLargeRecoveryLifts)
        throw new Error('"recovered" sig type is not supported for cofactor >2 curves');
    }
    function validateSigLength(bytes, format) {
      validateSigFormat(format);
      const size = lengths.signature;
      const sizer = format === "compact" ? size : format === "recovered" ? size + 1 : void 0;
      return abytes2(bytes, sizer);
    }
    class Signature {
      constructor(r, s, recovery) {
        __publicField(this, "r");
        __publicField(this, "s");
        __publicField(this, "recovery");
        this.r = validateRS("r", r);
        this.s = validateRS("s", s);
        if (recovery != null) {
          assertRecoverableCurve();
          if (![0, 1, 2, 3].includes(recovery))
            throw new Error("invalid recovery id");
          this.recovery = recovery;
        }
        Object.freeze(this);
      }
      static fromBytes(bytes, format = defaultSigOpts.format) {
        validateSigLength(bytes, format);
        let recid;
        if (format === "der") {
          if (bytes.length > 2 * Fn.BYTES + 16)
            throw new DER.Err("invalid signature: DER signature too long");
          const { r: r2, s: s2 } = DER.toSig(abytes2(bytes), Fn.BYTES + 1);
          return new Signature(r2, s2);
        }
        if (format === "recovered") {
          recid = bytes[0];
          format = "compact";
          bytes = bytes.subarray(1);
        }
        const L = lengths.signature / 2;
        const r = bytes.subarray(0, L);
        const s = bytes.subarray(L, L * 2);
        return new Signature(Fn.fromBytes(r), Fn.fromBytes(s), recid);
      }
      static fromHex(hex2, format) {
        return this.fromBytes(hexToBytes2(hex2), format);
      }
      assertRecovery() {
        const { recovery } = this;
        if (recovery == null)
          throw new Error("invalid recovery id: must be present");
        return recovery;
      }
      addRecoveryBit(recovery) {
        return new Signature(this.r, this.s, recovery);
      }
      // Unlike the top-level helper below, this method expects a digest that has
      // already been hashed to the curve's message representative.
      recoverPublicKey(messageHash) {
        const { r, s } = this;
        const recovery = this.assertRecovery();
        const radj = recovery === 2 || recovery === 3 ? r + CURVE_ORDER : r;
        if (!Fp.isValid(radj))
          throw new Error("invalid recovery id: sig.r+curve.n != R.x");
        const x = Fp.toBytes(radj);
        const R = Point.fromBytes(concatBytes2(pprefix((recovery & 1) === 0), x));
        const ir = Fn.inv(radj);
        const h = bits2int_modN(abytes2(messageHash, void 0, "msgHash"));
        const u1 = Fn.create(-h * ir);
        const u2 = Fn.create(s * ir);
        const Q = Point.BASE.mulAddUnsafe(u1, R, u2);
        if (Q.is0())
          throw new Error("invalid recovery: point at infinify");
        Q.assertValidity();
        return Q;
      }
      // Signatures should be low-s, to prevent malleability.
      hasHighS() {
        return isBiggerThanHalfOrder(this.s);
      }
      toBytes(format = defaultSigOpts.format) {
        validateSigFormat(format);
        if (format === "der")
          return hexToBytes2(DER.hexFromSig(this));
        const { r, s } = this;
        const rb = Fn.toBytes(r);
        const sb = Fn.toBytes(s);
        if (format === "recovered") {
          assertRecoverableCurve();
          return concatBytes2(Uint8Array.of(this.assertRecovery()), rb, sb);
        }
        return concatBytes2(rb, sb);
      }
      toHex(format) {
        return bytesToHex2(this.toBytes(format));
      }
    }
    Object.freeze(Signature.prototype);
    Object.freeze(Signature);
    const bits2int = opts.bits2int === void 0 ? function bits2int_def(bytes) {
      if (bytes.length > 8192)
        throw new Error("input is too large");
      const num = bytesToNumberBE(bytes);
      const delta = bytes.length * 8 - fnBits;
      return delta > 0 ? num >> BigInt(delta) : num;
    } : opts.bits2int;
    const bits2int_modN = opts.bits2int_modN === void 0 ? function bits2int_modN_def(bytes) {
      return Fn.create(bits2int(bytes));
    } : opts.bits2int_modN;
    const ORDER_MASK = bitMask(fnBits);
    function int2octets(num) {
      aInRange("num < 2^" + fnBits, num, _0n5, ORDER_MASK);
      return Fn.toBytes(num);
    }
    function validateMsgAndHash(message, prehash) {
      abytes2(message, void 0, "message");
      return prehash ? abytes2(hash_(message), void 0, "prehashed message") : message;
    }
    function prepSig(message, secretKey2, opts2) {
      const { lowS, prehash, extraEntropy, format } = validateSigOpts(opts2, defaultSigOpts);
      message = validateMsgAndHash(message, prehash);
      const h1int = bits2int_modN(message);
      const d = Fn.fromBytes(secretKey2);
      if (!Fn.isValidNot0(d))
        throw new Error("invalid private key");
      const seedArgs = [int2octets(d), int2octets(h1int)];
      if (extraEntropy !== false) {
        const e = extraEntropy === true ? randomBytes3(lengths.secretKey) : extraEntropy;
        seedArgs.push(abytes2(e, void 0, "extraEntropy"));
      }
      const seed = concatBytes2(...seedArgs);
      const m = h1int;
      function k2sig(kBytes) {
        const k = bits2int(kBytes);
        if (!Fn.isValidNot0(k))
          return;
        const q = Point.BASE.multiply(k).toAffine();
        const r = Fn.create(q.x);
        if (r === _0n5)
          return;
        let s;
        if (csprng !== void 0) {
          const b = bytesToNumberBE(mapHashToField(csprng(blindLength), CURVE_ORDER));
          const ibk = Fn.inv(Fn.mul(b, k));
          const bm = Fn.mul(b, m);
          const bd = Fn.mul(b, d);
          s = Fn.create(ibk * Fn.create(bm + bd * r));
        } else {
          const ik = invertCt(k, CURVE_ORDER);
          s = Fn.create(ik * Fn.create(m + r * d));
        }
        if (s === _0n5)
          return;
        let recovery = getRecoveryBit(q.x, q.y, r);
        let normS = s;
        if (lowS && isBiggerThanHalfOrder(s)) {
          normS = Fn.neg(s);
          recovery ^= 1;
        }
        return new Signature(r, normS, hasLargeRecoveryLifts ? void 0 : recovery);
      }
      return { seed, k2sig, format };
    }
    function sign(message, secretKey2, opts2 = {}) {
      const { seed, k2sig, format } = prepSig(message, secretKey2, opts2);
      const drbg = createHmacDrbg(hash_.outputLen, Fn.BYTES, hmac2);
      const sig = drbg(seed, k2sig);
      return sig.toBytes(format);
    }
    let publicKeyLengths;
    function getPublicKeyLengths() {
      if (publicKeyLengths !== void 0)
        return publicKeyLengths;
      const res = [];
      const encodings = [
        [Point.BASE, true],
        [Point.BASE, false],
        [Point.ZERO, true]
      ];
      for (const [p, isCompressed] of encodings) {
        try {
          const len = p.toBytes(isCompressed).length;
          if (!res.includes(len))
            res.push(len);
        } catch {
        }
      }
      return publicKeyLengths = res;
    }
    function verify(signature, message, publicKey, opts2 = {}) {
      const { lowS, prehash, format } = validateSigOpts(opts2, defaultSigOpts);
      publicKey = abytes2(publicKey, void 0, "publicKey");
      const pubLens = getPublicKeyLengths();
      if (!pubLens.includes(publicKey.length))
        throw new RangeError(`"publicKey" expected Uint8Array of length ${pubLens.join(" or ")}, got length=${publicKey.length}`);
      message = validateMsgAndHash(message, prehash);
      if (!isBytes2(signature)) {
        const end = signature instanceof Signature ? ", use sig.toBytes()" : "";
        throw new TypeError("verify expects Uint8Array signature" + end);
      }
      validateSigLength(signature, format);
      try {
        const sig = Signature.fromBytes(signature, format);
        const P = Point.fromBytes(publicKey);
        if (P.is0())
          return false;
        if (lowS && sig.hasHighS())
          return false;
        const { r, s } = sig;
        const h = bits2int_modN(message);
        const is = Fn.inv(s);
        const u1 = Fn.create(h * is);
        const u2 = Fn.create(r * is);
        const R = Point.BASE.mulAddUnsafe(u1, P, u2);
        if (R.is0())
          return false;
        const q = R.toAffine();
        const v = Fn.create(q.x);
        if (v !== r)
          return false;
        if (format === "recovered" && sig.recovery !== getRecoveryBit(q.x, q.y, r))
          return false;
        return true;
      } catch (e) {
        return false;
      }
    }
    function recoverPublicKey(signature, message, opts2 = {}) {
      const { prehash } = validateSigOpts(opts2, defaultSigOpts);
      message = validateMsgAndHash(message, prehash);
      return Signature.fromBytes(signature, "recovered").recoverPublicKey(message).toBytes();
    }
    return Object.freeze({
      keygen,
      getPublicKey,
      getSharedSecret,
      utils,
      lengths,
      Point,
      sign,
      verify,
      recoverPublicKey,
      Signature,
      hash: hash_
    });
  }

  // node_modules/@noble/curves/nist.js
  var p256_CURVE = /* @__PURE__ */ (() => ({
    p: BigInt("0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff"),
    n: BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551"),
    h: BigInt(1),
    a: BigInt("0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc"),
    b: BigInt("0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b"),
    Gx: BigInt("0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296"),
    Gy: BigInt("0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5")
  }))();
  var p256_Point = /* @__PURE__ */ weierstrass(p256_CURVE);
  var p256 = /* @__PURE__ */ ecdsa(p256_Point, sha256);

  // node_modules/@noble/ciphers/utils.js
  function isBytes3(a) {
    return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
  }
  var atitle3 = (title) => title ? `"${title}" ` : "";
  function abool3(value, title = "") {
    if (typeof value !== "boolean")
      throw new TypeError(atitle3(title) + "expected boolean, got type=" + typeof value);
    return value;
  }
  function anumber3(n, title = "") {
    if (typeof n !== "number")
      throw new TypeError(atitle3(title) + "expected number, got " + typeof n);
    if (!Number.isSafeInteger(n) || n < 0)
      throw new RangeError(atitle3(title) + "expected integer >= 0, got " + n);
    return n;
  }
  function abytes3(value, length, title = "") {
    if (isBytes3(value) && (length === void 0 || value.length === length))
      return value;
    if (length !== void 0)
      anumber3(length, "length");
    const bytes = isBytes3(value);
    const ofLen = length !== void 0 ? ` of length ${length}` : "";
    const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
    const message = atitle3(title) + "expected Uint8Array" + ofLen + ", got " + got;
    if (!bytes)
      throw new TypeError(message);
    throw new RangeError(message);
  }
  function aexists2(instance, checkFinished = true) {
    if (instance.destroyed)
      throw new Error("hash was destroyed");
    if (checkFinished && instance.finished)
      throw new Error("digest() was already called");
  }
  function aoutput2(out, instance) {
    abytes3(out, void 0, "output");
    const min = instance.outputLen;
    if (!(out.length >= min)) {
      throw new RangeError('"output" expected length >= ' + min);
    }
  }
  function aoutput32(out, instance) {
    aoutput2(out, instance);
    if (!isAligned32(out))
      throw new Error("invalid output, must be aligned");
  }
  function u8(arr) {
    return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  }
  function u32(arr) {
    return new Uint32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
  }
  function clean2(...arrays) {
    for (let i = 0; i < arrays.length; i++) {
      arrays[i].fill(0);
    }
  }
  function createView2(arr) {
    return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
  }
  var isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([287454020]).buffer)[0] === 68)();
  function byteSwap(word) {
    return word << 24 & 4278190080 | word << 8 & 16711680 | word >>> 8 & 65280 | word >>> 24 & 255;
  }
  var swap8IfBE = isLE ? (n) => n : (n) => byteSwap(n) >>> 0;
  function byteSwap32(arr) {
    for (let i = 0; i < arr.length; i++) {
      arr[i] = byteSwap(arr[i]);
    }
    return arr;
  }
  var swap32IfBE = isLE ? (u) => u : byteSwap32;
  function equalBytes(a, b) {
    a = abytes3(a);
    b = abytes3(b);
    if (a.length !== b.length)
      return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++)
      diff |= a[i] ^ b[i];
    return diff === 0;
  }
  function wrapMacConstructor(keyLen, macCons, fromMsg) {
    const mac = macCons;
    const getArgs = fromMsg || (() => []);
    const macC = (msg, key) => mac(key, ...getArgs(msg)).update(msg).digest();
    const tmp = mac(new Uint8Array(keyLen), ...getArgs(new Uint8Array(0)));
    macC.outputLen = tmp.outputLen;
    macC.blockLen = tmp.blockLen;
    macC.create = (key, ...args) => mac(key, ...args);
    return macC;
  }
  var wrapCipher = /* @__NO_SIDE_EFFECTS__ */ (params, constructor) => {
    function wrappedCipher(key, ...args) {
      abytes3(key, void 0, "key");
      if (params.nonceLength !== void 0) {
        const nonce = args[0];
        abytes3(nonce, params.varSizeNonce ? void 0 : params.nonceLength, "nonce");
      }
      const tagl = params.tagLength;
      const aadStart = params.nonceLength !== void 0 ? 1 : 0;
      if (!params.withAAD) {
        for (let i = aadStart; i < args.length; i++)
          if (isBytes3(args[i]))
            throw new Error("AAD not supported");
      }
      if (params.withAAD && args[aadStart] !== void 0)
        abytes3(args[aadStart], void 0, "AAD");
      const cipher = constructor(key, ...args);
      const checkOutput = (fnLength, output) => {
        if (output !== void 0) {
          if (fnLength !== 2)
            throw new Error("cipher output not supported");
          abytes3(output, void 0, "output");
        }
      };
      let called = false;
      const wrCipher = {
        encrypt(data, output) {
          if (called)
            throw new Error("cannot encrypt() twice with same key + nonce");
          called = true;
          abytes3(data, void 0, "data");
          checkOutput(cipher.encrypt.length, output);
          return cipher.encrypt(data, output);
        },
        decrypt(data, output) {
          abytes3(data, void 0, "data");
          if (tagl && data.length < tagl)
            throw new Error('"ciphertext" expected length >= tagLength=' + tagl);
          checkOutput(cipher.decrypt.length, output);
          return cipher.decrypt(data, output);
        }
      };
      return wrCipher;
    }
    Object.assign(wrappedCipher, params);
    return wrappedCipher;
  };
  function getOutput(expectedLength, out, onlyAligned = true) {
    if (out === void 0)
      return new Uint8Array(expectedLength);
    abytes3(out, expectedLength, "output");
    if (onlyAligned && !isAligned32(out))
      throw new Error("invalid output, must be aligned");
    return out;
  }
  function u64Lengths(dataLength, aadLength, isLE2) {
    anumber3(dataLength);
    anumber3(aadLength);
    abool3(isLE2);
    const num = new Uint8Array(16);
    const view = createView2(num);
    view.setBigUint64(0, BigInt(aadLength), isLE2);
    view.setBigUint64(8, BigInt(dataLength), isLE2);
    return num;
  }
  function isAligned32(bytes) {
    return bytes.byteOffset % 4 === 0;
  }
  function copyBytes2(bytes) {
    return Uint8Array.from(abytes3(bytes));
  }

  // node_modules/@noble/ciphers/_polyval.js
  var BLOCK_SIZE = 16;
  var ZEROS16 = /* @__PURE__ */ new Uint8Array(16);
  var ZEROS32 = /* @__PURE__ */ u32(ZEROS16);
  var POLY = 225;
  var mul2 = (s0, s1, s2, s3) => {
    const hiBit = s3 & 1;
    return {
      s3: s2 << 31 | s3 >>> 1,
      s2: s1 << 31 | s2 >>> 1,
      s1: s0 << 31 | s1 >>> 1,
      // NIST SP 800-38D §6.3 applies `V >> 1` and XORs R on carry. In this
      // 4x32-bit split, R = 0xe1 || 0^120 lives in the top byte of s0.
      s0: s0 >>> 1 ^ POLY << 24 & -(hiBit & 1)
      // reduce % poly
    };
  };
  var swapLE = (n) => (n >>> 0 & 255) << 24 | (n >>> 8 & 255) << 16 | (n >>> 16 & 255) << 8 | n >>> 24 & 255 | 0;
  var estimateWindow = (bytes) => {
    if (bytes > 64 * 1024)
      return 8;
    if (bytes > 1024)
      return 4;
    return 2;
  };
  var GHASH = class {
    // We select bits per window adaptively based on expectedLength
    constructor(key, expectedLength) {
      __publicField(this, "blockLen", BLOCK_SIZE);
      __publicField(this, "outputLen", BLOCK_SIZE);
      __publicField(this, "s0", 0);
      __publicField(this, "s1", 0);
      __publicField(this, "s2", 0);
      __publicField(this, "s3", 0);
      __publicField(this, "finished", false);
      __publicField(this, "destroyed", false);
      __publicField(this, "t");
      __publicField(this, "W");
      __publicField(this, "windowSize");
      abytes3(key, 16, "key");
      key = copyBytes2(key);
      const kView = createView2(key);
      let k0 = kView.getUint32(0, false);
      let k1 = kView.getUint32(4, false);
      let k2 = kView.getUint32(8, false);
      let k3 = kView.getUint32(12, false);
      const doubles = [];
      for (let i = 0; i < 128; i++) {
        doubles.push({ s0: swapLE(k0), s1: swapLE(k1), s2: swapLE(k2), s3: swapLE(k3) });
        ({ s0: k0, s1: k1, s2: k2, s3: k3 } = mul2(k0, k1, k2, k3));
      }
      const W = estimateWindow(expectedLength || 1024);
      if (![1, 2, 4, 8].includes(W))
        throw new Error("ghash: invalid window size, expected 2, 4 or 8");
      this.W = W;
      const bits = 128;
      const windows = bits / W;
      const windowSize = this.windowSize = 2 ** W;
      const items = [];
      for (let w = 0; w < windows; w++) {
        for (let byte = 0; byte < windowSize; byte++) {
          let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
          for (let j = 0; j < W; j++) {
            const bit = byte >>> W - j - 1 & 1;
            if (!bit)
              continue;
            const { s0: d0, s1: d1, s2: d2, s3: d3 } = doubles[W * w + j];
            s0 ^= d0, s1 ^= d1, s2 ^= d2, s3 ^= d3;
          }
          items.push({ s0, s1, s2, s3 });
        }
      }
      this.t = items;
    }
    _updateBlock(s0, s1, s2, s3) {
      s0 ^= this.s0, s1 ^= this.s1, s2 ^= this.s2, s3 ^= this.s3;
      const { W, t, windowSize } = this;
      let o0 = 0, o1 = 0, o2 = 0, o3 = 0;
      const mask = (1 << W) - 1;
      let w = 0;
      for (const num of [s0, s1, s2, s3]) {
        for (let bytePos = 0; bytePos < 4; bytePos++) {
          const byte = num >>> 8 * bytePos & 255;
          for (let bitPos = 8 / W - 1; bitPos >= 0; bitPos--) {
            const bit = byte >>> W * bitPos & mask;
            const { s0: e0, s1: e1, s2: e2, s3: e3 } = t[w * windowSize + bit];
            o0 ^= e0, o1 ^= e1, o2 ^= e2, o3 ^= e3;
            w += 1;
          }
        }
      }
      this.s0 = o0;
      this.s1 = o1;
      this.s2 = o2;
      this.s3 = o3;
    }
    update(data) {
      aexists2(this);
      abytes3(data);
      data = copyBytes2(data);
      const b32 = u32(data);
      const blocks = Math.floor(data.length / BLOCK_SIZE);
      const left = data.length % BLOCK_SIZE;
      for (let i = 0; i < blocks; i++) {
        this._updateBlock(swap8IfBE(b32[i * 4 + 0]), swap8IfBE(b32[i * 4 + 1]), swap8IfBE(b32[i * 4 + 2]), swap8IfBE(b32[i * 4 + 3]));
      }
      if (left) {
        ZEROS16.set(data.subarray(blocks * BLOCK_SIZE));
        this._updateBlock(swap8IfBE(ZEROS32[0]), swap8IfBE(ZEROS32[1]), swap8IfBE(ZEROS32[2]), swap8IfBE(ZEROS32[3]));
        clean2(ZEROS32);
      }
      return this;
    }
    destroy() {
      this.destroyed = true;
      const { t } = this;
      for (const elm of t) {
        elm.s0 = 0, elm.s1 = 0, elm.s2 = 0, elm.s3 = 0;
      }
    }
    digestInto(out) {
      aexists2(this);
      aoutput32(out, this);
      this.finished = true;
      const { s0, s1, s2, s3 } = this;
      const o32 = u32(out);
      o32[0] = s0;
      o32[1] = s1;
      o32[2] = s2;
      o32[3] = s3;
      if (!isLE)
        swap32IfBE(o32.subarray(0, BLOCK_SIZE / 4));
    }
    digest() {
      const res = new Uint8Array(BLOCK_SIZE);
      this.digestInto(res);
      this.destroy();
      return res;
    }
  };
  var ghash = /* @__PURE__ */ wrapMacConstructor(16, (key, expectedLength) => new GHASH(key, expectedLength), (msg) => [msg.length]);

  // node_modules/@noble/ciphers/aes.js
  var BLOCK_SIZE2 = 16;
  var BLOCK_SIZE32 = 4;
  var EMPTY_BLOCK = /* @__PURE__ */ new Uint8Array(BLOCK_SIZE2);
  var POLY2 = 283;
  function validateKeyLength(key) {
    if (![16, 24, 32].includes(key.length))
      throw new Error('"aes key" expected Uint8Array of length 16/24/32, got length=' + key.length);
  }
  function mul22(n) {
    return n << 1 ^ POLY2 & -(n >> 7);
  }
  function mul(a, b) {
    let res = 0;
    for (; b > 0; b >>= 1) {
      res ^= a & -(b & 1);
      a = mul22(a);
    }
    return res;
  }
  var sbox = /* @__PURE__ */ (() => {
    const t = new Uint8Array(256);
    for (let i = 0, x = 1; i < 256; i++, x ^= mul22(x))
      t[i] = x;
    const box = new Uint8Array(256);
    box[0] = 99;
    for (let i = 0; i < 255; i++) {
      let x = t[255 - i];
      x |= x << 8;
      box[t[i]] = (x ^ x >> 4 ^ x >> 5 ^ x >> 6 ^ x >> 7 ^ 99) & 255;
    }
    clean2(t);
    return box;
  })();
  var rotr32_8 = (n) => n << 24 | n >>> 8;
  var rotl32_8 = (n) => n << 8 | n >>> 24;
  function genTtable(sbox2, fn) {
    if (sbox2.length !== 256)
      throw new Error("wrong sbox length");
    const T0 = new Uint32Array(256).map((_, j) => fn(sbox2[j]));
    const T1 = T0.map(rotl32_8);
    const T2 = T1.map(rotl32_8);
    const T3 = T2.map(rotl32_8);
    const T01 = new Uint32Array(256 * 256);
    const T23 = new Uint32Array(256 * 256);
    const sbox22 = new Uint16Array(256 * 256);
    for (let i = 0; i < 256; i++) {
      for (let j = 0; j < 256; j++) {
        const idx = i * 256 + j;
        T01[idx] = T0[i] ^ T1[j];
        T23[idx] = T2[i] ^ T3[j];
        sbox22[idx] = sbox2[i] << 8 | sbox2[j];
      }
    }
    return { sbox: sbox2, sbox2: sbox22, T0, T1, T2, T3, T01, T23 };
  }
  var tableEncoding = /* @__PURE__ */ genTtable(sbox, (s) => mul(s, 3) << 24 | s << 16 | s << 8 | mul(s, 2));
  var xPowers = /* @__PURE__ */ (() => {
    const p = new Uint8Array(16);
    for (let i = 0, x = 1; i < 16; i++, x = mul22(x))
      p[i] = x;
    return p;
  })();
  function expandKeyLE(key) {
    abytes3(key);
    const len = key.length;
    validateKeyLength(key);
    const { sbox2 } = tableEncoding;
    const toClean = [];
    if (!isLE || !isAligned32(key))
      toClean.push(key = copyBytes2(key));
    const k32 = swap32IfBE(u32(key));
    const Nk = k32.length;
    const subByte = (n) => applySbox(sbox2, n, n, n, n);
    const xk = new Uint32Array(len + 28);
    xk.set(k32);
    for (let i = Nk; i < xk.length; i++) {
      let t = xk[i - 1];
      if (i % Nk === 0)
        t = subByte(rotr32_8(t)) ^ xPowers[i / Nk - 1];
      else if (Nk > 6 && i % Nk === 4)
        t = subByte(t);
      xk[i] = xk[i - Nk] ^ t;
    }
    clean2(...toClean);
    return xk;
  }
  function apply0123(T01, T23, s0, s1, s2, s3) {
    return T01[s0 << 8 & 65280 | s1 >>> 8 & 255] ^ T23[s2 >>> 8 & 65280 | s3 >>> 24 & 255];
  }
  function applySbox(sbox2, s0, s1, s2, s3) {
    return sbox2[s0 & 255 | s1 & 65280] | sbox2[s2 >>> 16 & 255 | s3 >>> 16 & 65280] << 16;
  }
  function encrypt(xk, s0, s1, s2, s3) {
    const { sbox2, T01, T23 } = tableEncoding;
    let k = 0;
    s0 ^= xk[k++], s1 ^= xk[k++], s2 ^= xk[k++], s3 ^= xk[k++];
    const rounds = xk.length / 4 - 2;
    for (let i = 0; i < rounds; i++) {
      const t02 = xk[k++] ^ apply0123(T01, T23, s0, s1, s2, s3);
      const t12 = xk[k++] ^ apply0123(T01, T23, s1, s2, s3, s0);
      const t22 = xk[k++] ^ apply0123(T01, T23, s2, s3, s0, s1);
      const t32 = xk[k++] ^ apply0123(T01, T23, s3, s0, s1, s2);
      s0 = t02, s1 = t12, s2 = t22, s3 = t32;
    }
    const t0 = xk[k++] ^ applySbox(sbox2, s0, s1, s2, s3);
    const t1 = xk[k++] ^ applySbox(sbox2, s1, s2, s3, s0);
    const t2 = xk[k++] ^ applySbox(sbox2, s2, s3, s0, s1);
    const t3 = xk[k++] ^ applySbox(sbox2, s3, s0, s1, s2);
    return { s0: t0, s1: t1, s2: t2, s3: t3 };
  }
  function ctr32(xk, isLE2, nonce, src, dst) {
    abytes3(nonce, BLOCK_SIZE2, "nonce");
    abytes3(src);
    dst = getOutput(src.length, dst);
    const ctr = nonce;
    const c32 = u32(ctr);
    const view = createView2(ctr);
    const src32 = u32(src);
    const dst32 = u32(dst);
    const ctrPos = isLE2 ? 0 : 12;
    const srcLen = src.length;
    let ctrNum = view.getUint32(ctrPos, isLE2);
    for (let i = 0; i + 4 <= src32.length; i += 4) {
      const { s0, s1, s2, s3 } = encrypt(xk, swap8IfBE(c32[0]), swap8IfBE(c32[1]), swap8IfBE(c32[2]), swap8IfBE(c32[3]));
      dst32[i + 0] = src32[i + 0] ^ swap8IfBE(s0);
      dst32[i + 1] = src32[i + 1] ^ swap8IfBE(s1);
      dst32[i + 2] = src32[i + 2] ^ swap8IfBE(s2);
      dst32[i + 3] = src32[i + 3] ^ swap8IfBE(s3);
      ctrNum = ctrNum + 1 >>> 0;
      view.setUint32(ctrPos, ctrNum, isLE2);
    }
    const start = BLOCK_SIZE2 * Math.floor(src32.length / BLOCK_SIZE32);
    if (start < srcLen) {
      const { s0, s1, s2, s3 } = encrypt(xk, swap8IfBE(c32[0]), swap8IfBE(c32[1]), swap8IfBE(c32[2]), swap8IfBE(c32[3]));
      const b32 = new Uint32Array([s0, s1, s2, s3]);
      swap32IfBE(b32);
      const buf = u8(b32);
      for (let i = start, pos = 0; i < srcLen; i++, pos++)
        dst[i] = src[i] ^ buf[pos];
      clean2(b32);
    }
    return dst;
  }
  function computeTag(fn, isLE2, key, data, AAD) {
    const aadLength = AAD ? AAD.length : 0;
    const h = fn.create(key, data.length + aadLength);
    if (AAD)
      h.update(AAD);
    const num = u64Lengths(8 * data.length, 8 * aadLength, isLE2);
    h.update(data);
    h.update(num);
    const res = h.digest();
    clean2(num);
    return res;
  }
  var gcm = /* @__PURE__ */ wrapCipher({ blockSize: 16, nonceLength: 12, tagLength: 16, withAAD: true, varSizeNonce: true }, function aesgcm(key, nonce, AAD) {
    if (nonce.length < 8)
      throw new Error("aes/gcm: invalid nonce length");
    const tagLength = 16;
    function _computeTag(authKey, tagMask, data) {
      const tag = computeTag(ghash, false, authKey, data, AAD);
      for (let i = 0; i < tagMask.length; i++)
        tag[i] ^= tagMask[i];
      return tag;
    }
    function deriveKeys() {
      const xk = expandKeyLE(key);
      const authKey = EMPTY_BLOCK.slice();
      const counter = EMPTY_BLOCK.slice();
      ctr32(xk, false, counter, counter, authKey);
      if (nonce.length === 12) {
        counter.set(nonce);
      } else {
        const nonceLen = EMPTY_BLOCK.slice();
        const view = createView2(nonceLen);
        view.setBigUint64(8, BigInt(nonce.length * 8), false);
        const g = ghash.create(authKey).update(nonce).update(nonceLen);
        g.digestInto(counter);
        g.destroy();
      }
      const tagMask = ctr32(xk, false, counter, EMPTY_BLOCK);
      return { xk, authKey, counter, tagMask };
    }
    return {
      encrypt(plaintext) {
        const { xk, authKey, counter, tagMask } = deriveKeys();
        const out = new Uint8Array(plaintext.length + tagLength);
        const toClean = [xk, authKey, counter, tagMask];
        if (!isAligned32(plaintext))
          toClean.push(plaintext = copyBytes2(plaintext));
        ctr32(xk, false, counter, plaintext, out.subarray(0, plaintext.length));
        const tag = _computeTag(authKey, tagMask, out.subarray(0, out.length - tagLength));
        toClean.push(tag);
        out.set(tag, plaintext.length);
        clean2(...toClean);
        return out;
      },
      decrypt(ciphertext) {
        const { xk, authKey, counter, tagMask } = deriveKeys();
        const toClean = [xk, authKey, tagMask, counter];
        if (!isAligned32(ciphertext))
          toClean.push(ciphertext = copyBytes2(ciphertext));
        const data = ciphertext.subarray(0, -tagLength);
        const passedTag = ciphertext.subarray(-tagLength);
        const tag = _computeTag(authKey, tagMask, data);
        toClean.push(tag);
        if (!equalBytes(tag, passedTag)) {
          clean2(...toClean);
          throw new Error("aes-gcm: invalid tag");
        }
        const out = ctr32(xk, false, counter, data);
        clean2(...toClean);
        return out;
      }
    };
  });

  // server/webpush.js
  var hm = (key, data) => hmac(sha256, key, data);
  function secretKey(random2) {
    for (let i = 0; i < 10; i++) {
      const k = random2(32);
      if (p256.utils.isValidSecretKey(k)) return k;
    }
    throw new Error("no_key");
  }
  function encrypt2(sub, payloadBytes, random2, fixed = {}) {
    const uaPublic = fromB64url(sub.keys.p256dh);
    const auth = fromB64url(sub.keys.auth);
    const salt = fixed.salt ?? random2(16);
    const asPrivate = fixed.asPrivate ?? secretKey(random2);
    const asPublic = p256.getPublicKey(asPrivate, false);
    const shared = p256.getSharedSecret(asPrivate, uaPublic, true).slice(1);
    const prkKey = hm(auth, shared);
    const ikm = hm(prkKey, concat(utf8("WebPush: info"), Uint8Array.of(0), uaPublic, asPublic, Uint8Array.of(1)));
    const prk = hm(salt, ikm);
    const cek = hm(prk, concat(utf8("Content-Encoding: aes128gcm"), Uint8Array.of(0, 1))).slice(0, 16);
    const nonce = hm(prk, concat(utf8("Content-Encoding: nonce"), Uint8Array.of(0, 1))).slice(0, 12);
    const cipher = gcm(cek, nonce).encrypt(concat(payloadBytes, Uint8Array.of(2)));
    const header = concat(salt, Uint8Array.of(0, 0, 16, 0), Uint8Array.of(65), asPublic);
    return concat(header, cipher);
  }
  function vapidHeader(endpoint, vapid, nowSec) {
    const aud = /^(https?:\/\/[^/]+)/.exec(endpoint)[1];
    const head = b64url(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
    const claims = b64url(utf8(JSON.stringify({ aud, exp: nowSec + 12 * 3600, sub: vapid.subject })));
    const sig = p256.sign(utf8(`${head}.${claims}`), fromB64url(vapid.privateKey), { prehash: true, lowS: true, extraEntropy: false });
    return `vapid t=${head}.${claims}.${b64url(sig)}, k=${vapid.publicKey}`;
  }
  function pushRequest(sub, message, vapid, random2, nowSec) {
    const body = encrypt2(sub, utf8(JSON.stringify(message)), random2);
    return {
      url: sub.endpoint,
      method: "post",
      headers: {
        Authorization: vapidHeader(sub.endpoint, vapid, nowSec),
        TTL: "86400",
        Urgency: "normal",
        "Content-Encoding": "aes128gcm"
      },
      contentType: "application/octet-stream",
      payload: body
    };
  }
  function vapidPairOk(vapid) {
    try {
      return b64url(p256.getPublicKey(fromB64url(vapid.privateKey), false)) === vapid.publicKey;
    } catch {
      return false;
    }
  }

  // server/core.js
  var AppError = class extends Error {
    constructor(code) {
      super(code);
      this.code = code;
    }
  };
  var fail = (code) => {
    throw new AppError(code);
  };
  var DAY = 864e5;
  var DEFAULT_KAKAO_APP_ID = "1683142";
  var SESSION_DAYS = 365;
  var COLLAPSE_MS = 10 * 6e4;
  var REPEATS = ["none", "daily", "weekly", "monthly", "yearly", "lunar_yearly"];
  var COLORS = ["red", "orange", "yellow", "green", "mint", "teal", "blue", "indigo", "purple", "pink", "brown", "gray"];
  var WHO = ["both", "husband", "wife"];
  var EMOJI = ["❤️", "👍", "😂", "😮", "😢"];
  var TABLES = ["members", "sessions", "categories", "events", "comments", "memos", "activity", "pushsubs", "diary"];
  var SYNCED = ["members", "categories", "events", "comments", "memos", "activity", "diary"];
  var PHOTO_MAX_B64 = 12 * 1024 * 1024;
  var PHOTOS_PER_POST = 20;
  var fileId = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{10,100}$/.test(v) ? v : fail("bad_input:photo");
  var DEFAULT_CATEGORIES = [
    { name: "함께", color: "purple", owner: "both", kind: "event", notify: true, sort: 0 },
    { name: "남편", color: "blue", owner: "husband", kind: "event", notify: true, sort: 1 },
    { name: "아내", color: "pink", owner: "wife", kind: "event", notify: true, sort: 2 },
    { name: "할 일", color: "orange", owner: "wife", kind: "todo", notify: false, sort: 3 }
  ];
  var isStr = (v, max) => typeof v === "string" && v.length <= max;
  var id = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{6,64}$/.test(v) ? v : fail("bad_input:id");
  var text = (v, max, name, allowEmpty = true) => {
    if (!isStr(v, max)) fail(`bad_input:${name}`);
    const t = v.trim();
    if (!allowEmpty && !t) fail(`bad_input:${name}`);
    return t;
  };
  var date = (v, name) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fail(`bad_input:${name}`);
  var time = (v, name) => v == null || v === "" ? null : typeof v === "string" && /^\d{2}:\d{2}$/.test(v) ? v : fail(`bad_input:${name}`);
  var optId = (v) => v == null || v === "" ? null : id(v);
  var int = (v, lo, hi, name) => Number.isInteger(v) && v >= lo && v <= hi ? v : fail(`bad_input:${name}`);
  function cleanChecklist(list) {
    if (!Array.isArray(list) || list.length > 200) fail("bad_input:checklist");
    return list.map((c) => ({
      id: id(c?.id),
      text: text(c.text, 200, "checklist"),
      done: c.done === true,
      doneBy: c.done === true && typeof c.doneBy === "string" ? c.doneBy.slice(0, 64) : null
    }));
  }
  function cleanEvent(e) {
    if (!e || typeof e !== "object") fail("bad_input:event");
    const out = {
      id: id(e.id),
      title: text(e.title, 200, "title", false),
      categoryId: optId(e.categoryId),
      startDate: date(e.startDate, "startDate"),
      endDate: date(e.endDate, "endDate"),
      startTime: time(e.startTime, "startTime"),
      endTime: time(e.endTime, "endTime"),
      repeat: REPEATS.includes(e.repeat) ? e.repeat : fail("bad_input:repeat"),
      repeatDays: Array.isArray(e.repeatDays) ? [...new Set(e.repeatDays.map((d) => int(d, 0, 6, "repeatDays")))].sort() : [],
      lunarMonth: e.lunarMonth == null ? null : int(e.lunarMonth, 1, 12, "lunarMonth"),
      lunarDay: e.lunarDay == null ? null : int(e.lunarDay, 1, 30, "lunarDay"),
      lunarLeap: e.lunarLeap === true,
      isAnniversary: e.isAnniversary === true,
      memo: text(e.memo ?? "", 5e3, "memo"),
      checklist: cleanChecklist(e.checklist ?? []),
      sourceUid: e.sourceUid == null ? null : text(e.sourceUid, 300, "sourceUid")
    };
    if (out.endDate < out.startDate) fail("bad_input:endDate");
    if (out.repeat !== "weekly") out.repeatDays = [];
    if (out.repeat !== "lunar_yearly") {
      out.lunarMonth = null;
      out.lunarDay = null;
      out.lunarLeap = false;
    }
    return out;
  }
  function cleanPhotos(list) {
    if (!Array.isArray(list) || list.length > PHOTOS_PER_POST) fail("bad_input:photos");
    return list.map((x) => ({
      f: fileId(x?.f),
      t: fileId(x?.t),
      w: int(x.w, 1, 2e4, "photos"),
      h: int(x.h, 1, 2e4, "photos")
    }));
  }
  function createApp(env2) {
    const { store } = env2;
    const nowIso = () => new Date(env2.now()).toISOString();
    const live = (t) => store.rows(t).filter((r) => !r.deleted);
    const data = (t, rid) => {
      const r = store.get(t, rid);
      return r && !r.deleted ? r.data : null;
    };
    const newKey = (n = 16) => b64url(env2.random(n));
    const pushes = [];
    function auth(token) {
      if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) fail("not_authenticated");
      const s = data("sessions", sha256hex(token).slice(0, 40));
      if (!s || Date.parse(s.expiresAt) < env2.now()) fail("not_authenticated");
      return s;
    }
    function memberOf(userId) {
      return data("members", userId);
    }
    function requireMember(token) {
      const s = auth(token);
      const m = memberOf(s.userId);
      if (!m) fail("not_member");
      return m;
    }
    const partnerOf = (m) => live("members").map((r) => r.data).find((x) => x.userId !== m.userId) ?? null;
    function kakaoLogin(p) {
      const key = env2.prop("KAKAO_REST_KEY");
      if (!key) fail("server_not_ready");
      const code = text(p.code, 1e3, "code", false);
      const redirect = text(p.redirect_uri, 500, "redirect_uri", false);
      const site = env2.prop("SITE_URL");
      if (site && site !== redirect) fail("bad_input:redirect_uri");
      const form = { grant_type: "authorization_code", client_id: key, redirect_uri: redirect, code };
      const secret = env2.prop("KAKAO_CLIENT_SECRET");
      if (secret) form.client_secret = secret;
      const tok = env2.fetch({ url: "https://kauth.kakao.com/oauth/token", method: "post", payload: form, muteHttpExceptions: true });
      let access = null;
      try {
        access = JSON.parse(tok.text).access_token;
      } catch {
      }
      if (tok.code !== 200 || !access) {
        env2.log(`카카오 로그인 실패 ${tok.code} ${(/"error_code"\s*:\s*"([^"]+)"/.exec(tok.text) || [])[1] || ""}`);
        fail("login_failed");
      }
      const me = env2.fetch({ url: "https://kapi.kakao.com/v2/user/me", method: "get", headers: { Authorization: `Bearer ${access}` }, muteHttpExceptions: true });
      let user;
      try {
        user = JSON.parse(me.text);
      } catch {
        fail("login_failed");
      }
      if (me.code !== 200 || !user?.id) fail("login_failed");
      return startSession(user);
    }
    function startSession(user) {
      const nickname = String(user.kakao_account?.profile?.nickname ?? user.properties?.nickname ?? "").slice(0, 20);
      const userId = `k${user.id}`;
      const token = newKey(32);
      env2.lock(() => {
        store.put("sessions", sha256hex(token).slice(0, 40), { userId, name: nickname, expiresAt: new Date(env2.now() + SESSION_DAYS * DAY).toISOString() }, nickname);
        store.flush();
      });
      return { token, expires_at: new Date(env2.now() + SESSION_DAYS * DAY).toISOString(), user: { id: userId, name: nickname } };
    }
    function kakaoTokenLogin(p) {
      const access = text(p.accessToken, 400, "accessToken", false);
      const auth2 = { Authorization: `Bearer ${access}` };
      const info = env2.fetch({ url: "https://kapi.kakao.com/v1/user/access_token_info", method: "get", headers: auth2, muteHttpExceptions: true });
      let appId = null;
      try {
        appId = String(JSON.parse(info.text).app_id);
      } catch {
      }
      const want = env2.prop("KAKAO_APP_ID") || DEFAULT_KAKAO_APP_ID;
      if (info.code !== 200 || appId !== want) {
        env2.log(`앱 로그인 실패 ${info.code} app_id=${appId}`);
        fail("login_failed");
      }
      const me = env2.fetch({ url: "https://kapi.kakao.com/v2/user/me", method: "get", headers: auth2, muteHttpExceptions: true });
      let user;
      try {
        user = JSON.parse(me.text);
      } catch {
        fail("login_failed");
      }
      if (me.code !== 200 || !user?.id) fail("login_failed");
      return startSession(user);
    }
    function notifies(e) {
      const c = e.categoryId ? data("categories", e.categoryId) : null;
      return !c || c.notify !== false;
    }
    function log(actor, entry) {
      const now = env2.now();
      if (entry.kind === "event_updated" || entry.kind === "checklist" || entry.kind === "memo_updated") {
        const target = entry.eventId ?? entry.memoId;
        const hit = live("activity").map((r) => r.data).find((a) => a.actorId === actor.userId && a.kind === entry.kind && (a.eventId ?? a.memoId) === target && now - Date.parse(a.createdAt) < COLLAPSE_MS);
        if (hit) {
          store.put("activity", hit.id, { ...hit, ...entry, createdAt: nowIso() }, `${entry.kind} ${entry.title}`);
          return;
        }
      }
      const aid = newKey(12);
      store.put(
        "activity",
        aid,
        { id: aid, actorId: actor.userId, eventId: null, memoId: null, diaryId: null, detail: "", eventDate: null, ...entry, createdAt: nowIso() },
        `${entry.kind} ${entry.title}`
      );
    }
    const nim = (n) => n.endsWith("님") ? n : `${n}님`;
    function queuePush(actor, message) {
      const partner = partnerOf(actor);
      if (partner) pushes.push({ to: partner.userId, message });
    }
    function vapid() {
      const v = { publicKey: env2.prop("VAPID_PUBLIC_KEY"), privateKey: env2.prop("VAPID_PRIVATE_KEY"), subject: env2.prop("VAPID_SUBJECT") || env2.prop("SITE_URL") || "https://github.com" };
      return v.publicKey && v.privateKey ? v : null;
    }
    function fcmRequest(fcm, sub, m) {
      const data2 = { url: m.url || "./#/" };
      if (m.tag) data2.tag = m.tag;
      return {
        url: `https://fcm.googleapis.com/v1/projects/${fcm.projectId}/messages:send`,
        method: "post",
        headers: { Authorization: `Bearer ${fcm.accessToken}` },
        contentType: "application/json",
        payload: JSON.stringify({
          message: {
            token: sub.token,
            notification: { title: m.title, body: m.body },
            data: data2,
            android: { priority: "high", notification: { channel_id: "updates", icon: "ic_stat_calendar", color: "#111214", ...m.tag ? { tag: m.tag } : {} } }
          }
        }),
        muteHttpExceptions: true
      };
    }
    function sendPushes() {
      if (pushes.length === 0) return 0;
      let sent = 0;
      try {
        const subs = live("pushsubs").map((r) => r.data);
        const v = vapid();
        let fcm;
        const reqs = [];
        const owners = [];
        for (const p of pushes) {
          for (const s of subs.filter((x) => x.userId === p.to)) {
            if (s.kind === "fcm") {
              if (fcm === void 0) fcm = env2.fcmAccess ? env2.fcmAccess() : null;
              if (!fcm) continue;
              reqs.push(fcmRequest(fcm, s, p.message));
            } else {
              if (!v) continue;
              reqs.push({ ...pushRequest(s, p.message, v, env2.random, Math.floor(env2.now() / 1e3)), muteHttpExceptions: true });
            }
            owners.push(s);
          }
        }
        if (reqs.length === 0) return 0;
        const res = env2.fetchAll(reqs);
        const gone = [];
        res.forEach((r, i) => {
          if (r.code === 404 || r.code === 410) gone.push(owners[i]);
          else if (r.code >= 200 && r.code < 300) sent++;
          else env2.log(`푸시 실패 ${r.code} ${String(r.text || "").slice(0, 200)}`);
        });
        if (gone.length) {
          env2.lock(() => {
            for (const s of gone) store.remove("pushsubs", s.id);
            store.flush();
          });
        }
      } catch (e) {
        env2.log(`푸시 오류 ${e && e.message}`);
      }
      pushes.length = 0;
      return sent;
    }
    const fmtDay = (d) => {
      const [y, m, dd] = d.split("-").map(Number);
      const w = "일월화수목금토"[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
      return `${m}월 ${dd}일 (${w})`;
    };
    function write(token, fn) {
      let out;
      env2.lock(() => {
        const me = requireMember(token);
        out = fn(me);
        store.flush();
      });
      sendPushes();
      return out;
    }
    const eventLog = (e, kind, detail = "") => ({ kind, eventId: e.id, memoId: null, title: e.title, detail, eventDate: e.startDate });
    const strip = (e) => JSON.stringify({ ...e, checklist: null, categoryId: null, updatedAt: null, updatedBy: null, createdAt: null, createdBy: null });
    const fns = {
      login: (p) => kakaoLogin(p),
      loginKakaoToken: (p) => kakaoTokenLogin(p),
      logout: (p, token) => {
        const s = auth(token);
        env2.lock(() => {
          store.remove("sessions", sha256hex(token).slice(0, 40));
          store.flush();
        });
        return { userId: s.userId };
      },
      me: (p, token) => {
        const s = auth(token);
        const v = vapid();
        return {
          user: { id: s.userId, name: s.name },
          member: memberOf(s.userId),
          taken: live("members").map((r) => r.data.role),
          vapidPublicKey: v ? v.publicKey : null
        };
      },
      join: (p, token) => {
        const s = auth(token);
        let out;
        env2.lock(() => {
          const existing = memberOf(s.userId);
          if (existing) {
            out = existing;
            return;
          }
          const members = live("members").map((r) => r.data);
          if (members.length >= 2) fail("couple_full");
          const role = p.role === "husband" || p.role === "wife" ? p.role : fail("bad_input:role");
          if (members.some((m) => m.role === role)) fail("role_taken");
          const name = text(p.name ?? "", 20, "name") || s.name || (role === "husband" ? "남편" : "아내");
          out = { userId: s.userId, role, name, prefs: {} };
          store.put("members", s.userId, out, `${role} ${name}`);
          if (live("categories").length === 0) {
            for (const c of DEFAULT_CATEGORIES) {
              const cid = newKey(12);
              store.put("categories", cid, { id: cid, ...c }, c.name);
            }
          }
          store.flush();
        });
        return out;
      },
      sync: (p, token) => {
        requireMember(token);
        const since = Number.isInteger(p.since) && p.since > 0 ? p.since : 0;
        const rev = store.rev();
        const changes = {};
        const deleted = {};
        for (const t of SYNCED) {
          changes[t] = [];
          deleted[t] = [];
          for (const r of store.rows(t)) {
            if (r.rev <= since) continue;
            if (r.deleted) {
              if (since > 0) deleted[t].push(r.id);
            } else changes[t].push(r.data);
          }
        }
        return { rev, changes, deleted };
      },
      saveEvent: (p, token) => write(token, (me) => {
        const e = cleanEvent(p.event);
        const prev = data("events", e.id);
        const now = nowIso();
        const saved = { ...e, sourceUid: prev ? prev.sourceUid : e.sourceUid, createdBy: prev ? prev.createdBy : me.userId, createdAt: prev ? prev.createdAt : now, updatedBy: me.userId, updatedAt: now };
        store.put("events", e.id, saved, `${e.startDate} ${e.title}`);
        if (notifies(saved)) {
          if (!prev) {
            log(me, eventLog(saved, "event_created"));
            queuePush(me, { title: `${nim(me.name)}이 일정을 추가했어요`, body: `${saved.title} · ${fmtDay(saved.startDate)}`, url: `./#/event/${saved.id}?d=${saved.startDate}`, tag: `event-${saved.id}` });
          } else if (strip(prev) !== strip(saved)) {
            log(me, eventLog(saved, "event_updated"));
            queuePush(me, { title: `${nim(me.name)}이 일정을 바꿨어요`, body: `${saved.title} · ${fmtDay(saved.startDate)}`, url: `./#/event/${saved.id}?d=${saved.startDate}`, tag: `event-${saved.id}` });
          } else if (JSON.stringify(prev.checklist) !== JSON.stringify(saved.checklist)) {
            log(me, eventLog(saved, "checklist", `${saved.checklist.filter((c) => c.done).length}/${saved.checklist.length} 완료`));
          }
        }
        return saved;
      }),
      deleteEvent: (p, token) => write(token, (me) => {
        const e = data("events", id(p.id));
        if (!e) return { id: p.id };
        store.remove("events", e.id);
        for (const c of live("comments")) if (c.data.eventId === e.id) store.remove("comments", c.id);
        if (notifies(e)) {
          log(me, eventLog(e, "event_deleted"));
          queuePush(me, { title: `${nim(me.name)}이 일정을 지웠어요`, body: `${e.title} · ${fmtDay(e.startDate)}`, url: "./#/" });
        }
        return { id: e.id };
      }),
      addComment: (p, token) => write(token, (me) => {
        const e = data("events", id(p.eventId)) ?? fail("not_found");
        const cid = id(p.id);
        if (data("comments", cid)) return data("comments", cid);
        const c = { id: cid, eventId: e.id, authorId: me.userId, authorName: null, body: text(p.body, 2e3, "body", false), createdAt: nowIso(), reactions: [] };
        store.put("comments", cid, c, `${e.title}: ${c.body.slice(0, 40)}`);
        log(me, eventLog(e, "comment", c.body.slice(0, 120)));
        queuePush(me, { title: `${me.name} · ${e.title}`, body: c.body.slice(0, 200), url: `./#/event/${e.id}`, tag: `comments-${e.id}` });
        return c;
      }),
      deleteComment: (p, token) => write(token, (me) => {
        const c = data("comments", id(p.id));
        if (!c) return { id: p.id };
        if (c.authorId && c.authorId !== me.userId) fail("forbidden");
        store.remove("comments", c.id);
        return { id: c.id };
      }),
      toggleReaction: (p, token) => write(token, (me) => {
        const c = data("comments", id(p.commentId)) ?? fail("not_found");
        const emoji = EMOJI.includes(p.emoji) ? p.emoji : fail("bad_input:emoji");
        const has = c.reactions.some((r) => r.userId === me.userId && r.emoji === emoji);
        const next = { ...c, reactions: has ? c.reactions.filter((r) => !(r.userId === me.userId && r.emoji === emoji)) : [...c.reactions, { userId: me.userId, emoji }] };
        store.put("comments", c.id, next, `${c.body.slice(0, 40)}`);
        const e = data("events", c.eventId);
        if (!has && e) log(me, eventLog(e, "reaction", `${emoji} ${c.body.slice(0, 60)}`));
        return next;
      }),
      saveMemo: (p, token) => write(token, (me) => {
        const m = p.memo || fail("bad_input:memo");
        const mid = id(m.id);
        const prev = data("memos", mid);
        const now = nowIso();
        const saved = { id: mid, title: text(m.title, 200, "title"), body: text(m.body ?? "", 2e4, "body"), createdBy: prev ? prev.createdBy : me.userId, createdAt: prev ? prev.createdAt : now, updatedAt: now };
        if (prev && prev.title === saved.title && prev.body === saved.body) return prev;
        store.put("memos", mid, saved, saved.title);
        log(me, { kind: prev ? "memo_updated" : "memo_created", memoId: mid, eventId: null, title: saved.title, detail: "", eventDate: null });
        return saved;
      }),
      deleteMemo: (p, token) => write(token, (me) => {
        const m = data("memos", id(p.id));
        if (!m) return { id: p.id };
        store.remove("memos", m.id);
        log(me, { kind: "memo_deleted", memoId: m.id, eventId: null, title: m.title, detail: "", eventDate: null });
        return { id: m.id };
      }),
      saveCategory: (p, token) => write(token, () => {
        const c = p.category || fail("bad_input:category");
        const cid = id(c.id);
        const kind = c.kind === "todo" ? "todo" : "event";
        if (kind === "todo" && live("categories").some((r) => r.data.kind === "todo" && r.id !== cid)) fail("todo_exists");
        const saved = {
          id: cid,
          name: text(c.name, 20, "name", false),
          color: COLORS.includes(c.color) ? c.color : fail("bad_input:color"),
          owner: WHO.includes(c.owner) ? c.owner : fail("bad_input:owner"),
          kind,
          notify: c.notify !== false,
          sort: Number.isInteger(c.sort) ? c.sort : 99
        };
        store.put("categories", cid, saved, saved.name);
        return saved;
      }),
      deleteCategory: (p, token) => write(token, () => {
        const c = data("categories", id(p.id)) ?? fail("not_found");
        const to = data("categories", id(p.moveTo));
        if (!to || to.id === c.id) fail("bad_input:moveTo");
        for (const r of live("events")) {
          if (r.data.categoryId === c.id) store.put("events", r.id, { ...r.data, categoryId: to.id }, `${r.data.startDate} ${r.data.title}`);
        }
        store.remove("categories", c.id);
        return { id: c.id };
      }),
      savePrefs: (p, token) => write(token, (me) => {
        const prefs = {};
        if (Array.isArray(p.prefs?.hidden)) prefs.hidden = p.prefs.hidden.filter((x) => typeof x === "string").slice(0, 50).map((x) => x.slice(0, 64));
        if (typeof p.prefs?.seenAt === "string" && !Number.isNaN(Date.parse(p.prefs.seenAt))) prefs.seenAt = p.prefs.seenAt;
        const saved = { ...me, prefs };
        store.put("members", me.userId, saved, `${me.role} ${me.name}`);
        return saved;
      }),
      /** 프로필 사진: uploadPhoto 로 올린 {f, t} 를 내 정보에 붙인다. null 이면 뺀다. 바뀐 옛 사진은 드라이브 휴지통으로. */
      saveAvatar: (p, token) => {
        let gone = [];
        const out = write(token, (me) => {
          const a = p.avatar ? { f: fileId(p.avatar.f), t: fileId(p.avatar.t) } : null;
          const prev = me.avatar;
          const saved = { ...me };
          if (a) saved.avatar = a;
          else delete saved.avatar;
          if (prev && prev.f !== a?.f) gone = [prev.f, prev.t];
          store.put("members", me.userId, saved, `${me.role} ${me.name}`);
          return saved;
        });
        if (gone.length && env2.photos) env2.photos.trash(gone);
        return out;
      },
      savePush: (p, token) => write(token, (me) => {
        const s = p.subscription;
        if (s && isStr(s.fcmToken, 4096) && s.fcmToken.length > 20) {
          const sid2 = sha256hex(`fcm:${s.fcmToken}`).slice(0, 40);
          store.put("pushsubs", sid2, { id: sid2, userId: me.userId, kind: "fcm", token: s.fcmToken }, `${me.name} 앱`);
          return { ok: true };
        }
        if (!s || !isStr(s.endpoint, 1e3) || !/^https:\/\//.test(s.endpoint) || !isStr(s.keys?.p256dh, 200) || !isStr(s.keys?.auth, 100)) fail("bad_input:subscription");
        const sid = sha256hex(s.endpoint).slice(0, 40);
        store.put("pushsubs", sid, { id: sid, userId: me.userId, endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, me.name);
        return { ok: true };
      }),
      // -- 사진 일기 --
      /** 사진 한 장을 큰 것(f)·작은 것(t) 두 벌로 드라이브에 올린다. 글을 저장하기 전에 먼저 올린다. */
      uploadPhoto: (p, token) => {
        const me = requireMember(token);
        if (!env2.photos) fail("photos_not_ready");
        const ok = (b) => typeof b === "string" && b.length > 100 && b.length <= PHOTO_MAX_B64 && /^\/9j\//.test(b) && /^[A-Za-z0-9+/=]+$/.test(b);
        if (!ok(p.full) || !ok(p.thumb)) fail("bad_input:photo");
        const day = typeof p.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : nowIso().slice(0, 10);
        const stem = `${day}_${me.role}_${newKey(6)}`;
        return { f: env2.photos.save(p.full, `${stem}.jpg`), t: env2.photos.save(p.thumb, `${stem}_s.jpg`) };
      },
      /** 사진을 꺼내 base64 로 돌려준다. 일기에 붙은 사진만. */
      photos: (p, token) => {
        requireMember(token);
        if (!env2.photos) fail("photos_not_ready");
        const ids = Array.isArray(p.ids) ? p.ids.slice(0, 12).map(fileId) : fail("bad_input:ids");
        const known = /* @__PURE__ */ new Set();
        for (const r of live("diary")) for (const x of r.data.photos) known.add(x.f).add(x.t);
        for (const r of live("members")) if (r.data.avatar) known.add(r.data.avatar.f).add(r.data.avatar.t);
        const want = ids.filter((x) => known.has(x));
        return want.length ? env2.photos.read(want) : {};
      },
      saveDiary: (p, token) => {
        const gone = [];
        const out = write(token, (me) => {
          const d = p.post || fail("bad_input:post");
          const did = id(d.id);
          const prev = data("diary", did);
          if (prev && prev.createdBy !== me.userId) fail("forbidden");
          const photos = cleanPhotos(d.photos ?? []);
          const body = text(d.body ?? "", 5e3, "body");
          if (photos.length === 0 && !body) fail("bad_input:empty");
          const now = nowIso();
          const saved = {
            id: did,
            date: date(d.date, "date"),
            body,
            photos,
            likes: prev ? prev.likes : [],
            comments: prev ? prev.comments : [],
            createdBy: prev ? prev.createdBy : me.userId,
            createdAt: prev ? prev.createdAt : now,
            updatedAt: now
          };
          if (prev) {
            const keep = new Set(photos.flatMap((x) => [x.f, x.t]));
            for (const x of prev.photos) for (const f of [x.f, x.t]) if (!keep.has(f)) gone.push(f);
          }
          store.put("diary", did, saved, `${saved.date} ${body.slice(0, 40)} (사진 ${photos.length})`);
          if (!prev) {
            log(me, { kind: "diary_created", diaryId: did, title: body.split("\n")[0].slice(0, 60) || `사진 ${photos.length}장`, eventDate: saved.date });
            queuePush(me, { title: `${nim(me.name)}이 사진 일기를 올렸어요`, body: `${fmtDay(saved.date)}${body ? ` · ${body.slice(0, 80)}` : ` · 사진 ${photos.length}장`}`, url: `./#/diary?open=${did}`, tag: `diary-${did}` });
          }
          return saved;
        });
        if (gone.length && env2.photos) env2.photos.trash(gone);
        return out;
      },
      deleteDiary: (p, token) => {
        let files = [];
        const out = write(token, (me) => {
          const d = data("diary", id(p.id));
          if (!d) return { id: p.id };
          if (d.createdBy !== me.userId) fail("forbidden");
          files = d.photos.flatMap((x) => [x.f, x.t]);
          store.remove("diary", d.id);
          return { id: d.id };
        });
        if (files.length && env2.photos) env2.photos.trash(files);
        return out;
      },
      likeDiary: (p, token) => write(token, (me) => {
        const d = data("diary", id(p.id)) ?? fail("not_found");
        const has = d.likes.includes(me.userId);
        const next = { ...d, likes: has ? d.likes.filter((u) => u !== me.userId) : [...d.likes, me.userId] };
        store.put("diary", d.id, next, `${d.date} ${d.body.slice(0, 40)} (사진 ${d.photos.length})`);
        if (!has && d.createdBy !== me.userId) {
          log(me, { kind: "diary_like", diaryId: d.id, title: d.body.split("\n")[0].slice(0, 60) || `사진 ${d.photos.length}장`, eventDate: d.date });
          queuePush(me, { title: `${nim(me.name)}이 일기에 하트를 남겼어요`, body: `${fmtDay(d.date)}${d.body ? ` · ${d.body.slice(0, 60)}` : ""}`, url: `./#/diary?open=${d.id}`, tag: `diary-${d.id}` });
        }
        return next;
      }),
      commentDiary: (p, token) => write(token, (me) => {
        const d = data("diary", id(p.id)) ?? fail("not_found");
        const cid = id(p.commentId);
        if (d.comments.some((c2) => c2.id === cid)) return d;
        if (d.comments.length >= 300) fail("bad_input:too_many");
        const c = { id: cid, authorId: me.userId, body: text(p.body, 1e3, "body", false), createdAt: nowIso() };
        const next = { ...d, comments: [...d.comments, c] };
        store.put("diary", d.id, next, `${d.date} ${d.body.slice(0, 40)} (사진 ${d.photos.length})`);
        log(me, { kind: "diary_comment", diaryId: d.id, title: d.body.split("\n")[0].slice(0, 60) || `사진 ${d.photos.length}장`, detail: c.body.slice(0, 120), eventDate: d.date });
        queuePush(me, { title: `${me.name} · 사진 일기`, body: c.body.slice(0, 200), url: `./#/diary?open=${d.id}`, tag: `diary-${d.id}` });
        return next;
      }),
      deleteDiaryComment: (p, token) => write(token, (me) => {
        const d = data("diary", id(p.id)) ?? fail("not_found");
        const c = d.comments.find((x) => x.id === p.commentId);
        if (!c) return d;
        if (c.authorId !== me.userId) fail("forbidden");
        const next = { ...d, comments: d.comments.filter((x) => x.id !== c.id) };
        store.put("diary", d.id, next, `${d.date} ${d.body.slice(0, 40)} (사진 ${d.photos.length})`);
        return next;
      }),
      importBundle: (p, token) => write(token, (me) => {
        const events = Array.isArray(p.events) ? p.events : fail("bad_input:events");
        const comments = Array.isArray(p.comments) ? p.comments : [];
        if (events.length > 500 || comments.length > 3e3) fail("bad_input:too_many");
        const known = new Set(live("events").map((r) => r.data.sourceUid).filter(Boolean));
        const added = /* @__PURE__ */ new Set();
        let skipped = 0;
        const now = nowIso();
        for (const raw of events) {
          const e = cleanEvent(raw);
          if (e.sourceUid && known.has(e.sourceUid)) {
            skipped++;
            continue;
          }
          if (data("events", e.id)) {
            skipped++;
            continue;
          }
          store.put("events", e.id, { ...e, createdBy: me.userId, createdAt: now, updatedBy: me.userId, updatedAt: now }, `${e.startDate} ${e.title}`);
          if (e.sourceUid) known.add(e.sourceUid);
          added.add(e.id);
        }
        let nComments = 0;
        for (const c of comments) {
          if (!added.has(c?.eventId)) continue;
          const cid = id(c.id);
          store.put(
            "comments",
            cid,
            { id: cid, eventId: c.eventId, authorId: null, authorName: text(c.authorName ?? "", 40, "authorName") || null, body: text(c.body, 2e3, "body", false), createdAt: Number.isNaN(Date.parse(c.createdAt)) ? now : c.createdAt, reactions: [] },
            c.body.slice(0, 40)
          );
          nComments++;
        }
        return { events: added.size, comments: nComments, skipped };
      })
    };
    function handle(body) {
      try {
        const fn = fns[body?.fn];
        if (!fn) fail("unknown_function");
        return { ok: true, data: fn(body.p || {}, body.token) };
      } catch (e) {
        if (e instanceof AppError) return { ok: false, error: e.code };
        env2.log(`오류 ${body?.fn}: ${e && e.stack}`);
        return { ok: false, error: "server_error" };
      }
    }
    return { handle, sendPushes };
  }
  function makeVapidKeys(random2) {
    for (let i = 0; i < 10; i++) {
      const d = random2(32);
      if (p256.utils.isValidSecretKey(d)) return { privateKey: b64url(d), publicKey: b64url(p256.getPublicKey(d, false)) };
    }
    throw new Error("no_key");
  }

  // server/fcm.js
  var CACHE_KEY = "fcm_access_token";
  function fcmAccessToken({ serviceAccount, cache, now, sign, fetch, log }) {
    if (!serviceAccount) return null;
    let sa;
    try {
      sa = JSON.parse(serviceAccount);
    } catch {
      log("FCM_SERVICE_ACCOUNT 가 JSON 이 아니에요");
      return null;
    }
    if (!sa.client_email || !sa.private_key || !sa.project_id) return null;
    const cached = cache && cache.get(CACHE_KEY);
    if (cached) return { accessToken: cached, projectId: sa.project_id };
    const iat = Math.floor(now / 1e3);
    const head = b64url(utf8(JSON.stringify({ alg: "RS256", typ: "JWT" })));
    const claims = b64url(
      utf8(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 }))
    );
    const jwt = `${head}.${claims}.${b64url(sign(`${head}.${claims}`, sa.private_key))}`;
    const r = fetch({
      url: "https://oauth2.googleapis.com/token",
      method: "post",
      payload: { grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }
    });
    let token = null;
    try {
      token = JSON.parse(r.text).access_token;
    } catch {
    }
    if (r.code !== 200 || !token) {
      log(`FCM 토큰 실패 ${r.code} ${String(r.text).slice(0, 200)}`);
      return null;
    }
    if (cache) cache.put(CACHE_KEY, token, 50 * 60);
    return { accessToken: token, projectId: sa.project_id };
  }

  // server/gas-entry.js
  var HEADER = ["id", "rev", "지움", "요약", "data"];
  var props = () => PropertiesService.getScriptProperties();
  function makeTab(ss, name) {
    const sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, 5).setValues([HEADER]).setFontWeight("bold");
    sh.setFrozenRows(1);
    sh.getRange("A:E").setNumberFormat("@");
    sh.setColumnWidth(4, 260);
    sh.setColumnWidth(5, 420);
    return sh;
  }
  var DRIVE = "https://www.googleapis.com/drive/v3/files";
  var driveAuth = () => ({ Authorization: `Bearer ${ScriptApp.getOAuthToken()}` });
  function photoFolder() {
    const p = props();
    const saved = p.getProperty("PHOTO_FOLDER");
    if (saved) return saved;
    const r = UrlFetchApp.fetch(`${DRIVE}?fields=id`, {
      method: "post",
      contentType: "application/json",
      headers: driveAuth(),
      payload: JSON.stringify({ name: "부부 캘린더 사진", mimeType: "application/vnd.google-apps.folder" }),
      muteHttpExceptions: true
    });
    if (r.getResponseCode() !== 200) throw new Error(`드라이브 폴더를 만들지 못했어요 ${r.getResponseCode()} ${r.getContentText().slice(0, 200)}`);
    const id2 = JSON.parse(r.getContentText()).id;
    p.setProperty("PHOTO_FOLDER", id2);
    return id2;
  }
  var drivePhotos = {
    save(b64, name) {
      const boundary = `cal${Utilities.getUuid().replace(/-/g, "")}`;
      const head = `--${boundary}\r
Content-Type: application/json; charset=UTF-8\r
\r
${JSON.stringify({ name, parents: [photoFolder()] })}\r
--${boundary}\r
Content-Type: image/jpeg\r
\r
`;
      const body = Utilities.newBlob(head).getBytes().concat(Utilities.base64Decode(b64), Utilities.newBlob(`\r
--${boundary}--`).getBytes());
      const r = UrlFetchApp.fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
        method: "post",
        contentType: `multipart/related; boundary=${boundary}`,
        headers: driveAuth(),
        payload: body,
        muteHttpExceptions: true
      });
      if (r.getResponseCode() !== 200) throw new Error(`사진을 올리지 못했어요 ${r.getResponseCode()} ${r.getContentText().slice(0, 200)}`);
      return JSON.parse(r.getContentText()).id;
    },
    read(ids) {
      const h = driveAuth();
      const res = UrlFetchApp.fetchAll(ids.map((id2) => ({ url: `${DRIVE}/${id2}?alt=media`, headers: h, muteHttpExceptions: true })));
      const out = {};
      res.forEach((r, i) => {
        if (r.getResponseCode() === 200) out[ids[i]] = Utilities.base64Encode(r.getContent());
      });
      return out;
    },
    trash(ids) {
      const h = driveAuth();
      try {
        UrlFetchApp.fetchAll(
          ids.map((id2) => ({ url: `${DRIVE}/${id2}`, method: "patch", contentType: "application/json", headers: h, payload: JSON.stringify({ trashed: true }), muteHttpExceptions: true }))
        );
      } catch (e) {
        console.log(`사진 휴지통 실패 ${e && e.message}`);
      }
    }
  };
  function sheetStore(ss) {
    const cache = {};
    let writeRev = null;
    const p = props();
    const rev = () => Number(p.getProperty("REV") || 0);
    function load(name) {
      if (cache[name]) return cache[name];
      const sh = ss.getSheetByName(name) || makeTab(ss, name);
      const last = sh.getLastRow();
      const values = last > 1 ? sh.getRange(2, 1, last - 1, 5).getValues() : [];
      const map = /* @__PURE__ */ new Map();
      const rowOf = /* @__PURE__ */ new Map();
      values.forEach((v, i) => {
        const id2 = String(v[0] || "");
        if (!id2) return;
        const deleted = v[2] === 1 || v[2] === "1" || v[2] === true;
        map.set(id2, { id: id2, rev: Number(v[1]) || 0, deleted, data: deleted || !v[4] ? null : JSON.parse(String(v[4])) });
        rowOf.set(id2, i + 2);
      });
      cache[name] = { sh, map, rowOf, updates: /* @__PURE__ */ new Map(), appends: [], firstAppend: last + 1, nextRow: last + 1 };
      return cache[name];
    }
    function write(name, id2, deleted, data, summary) {
      const c = load(name);
      if (writeRev == null) writeRev = rev() + 1;
      c.map.set(id2, { id: id2, rev: writeRev, deleted, data });
      const vals = [id2, writeRev, deleted ? 1 : "", String(summary || "").slice(0, 100), deleted ? "" : JSON.stringify(data)];
      if (c.rowOf.has(id2)) {
        const row = c.rowOf.get(id2);
        if (row >= c.firstAppend) c.appends[row - c.firstAppend] = vals;
        else c.updates.set(row, vals);
      } else {
        c.rowOf.set(id2, c.nextRow++);
        c.appends.push(vals);
      }
    }
    const copy = (r) => r ? { ...r, data: r.data == null ? null : JSON.parse(JSON.stringify(r.data)) } : null;
    return {
      rows: (name) => [...load(name).map.values()].map(copy),
      get: (name, id2) => copy(load(name).map.get(id2)),
      put: (name, id2, data, summary) => write(name, id2, false, data, summary),
      remove: (name, id2) => {
        if (load(name).map.has(id2)) write(name, id2, true, null, "");
      },
      rev,
      flush() {
        if (writeRev == null) return;
        for (const c of Object.values(cache)) {
          if (c.appends.length) {
            const r = c.sh.getRange(c.firstAppend, 1, c.appends.length, 5);
            r.setNumberFormat("@");
            r.setValues(c.appends);
            c.firstAppend += c.appends.length;
            c.appends = [];
          }
          for (const [row, vals] of c.updates) c.sh.getRange(row, 1, 1, 5).setValues([vals]);
          c.updates.clear();
        }
        SpreadsheetApp.flush();
        p.setProperty("REV", String(writeRev));
        writeRev = null;
      }
    };
  }
  function random(n) {
    const out = new Uint8Array(n);
    let i = 0;
    while (i < n) {
      const d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random());
      for (const b of d) if (i < n) out[i++] = b & 255;
    }
    return out;
  }
  var toJavaBytes = (u82) => Array.from(u82, (b) => b > 127 ? b - 256 : b);
  function gasRequest(req) {
    const o = { method: req.method || "get", muteHttpExceptions: true };
    if (req.headers) o.headers = req.headers;
    if (req.contentType) o.contentType = req.contentType;
    if (req.payload !== void 0) o.payload = req.payload instanceof Uint8Array ? toJavaBytes(req.payload) : req.payload;
    return o;
  }
  function env() {
    const p = props();
    return {
      store: sheetStore(SpreadsheetApp.getActiveSpreadsheet()),
      lock(fn) {
        const lock = LockService.getScriptLock();
        lock.waitLock(3e4);
        try {
          return fn();
        } finally {
          lock.releaseLock();
        }
      },
      now: () => Date.now(),
      random,
      prop: (k) => p.getProperty(k),
      fetch(req) {
        const r = UrlFetchApp.fetch(req.url, gasRequest(req));
        return { code: r.getResponseCode(), text: r.getContentText() };
      },
      fetchAll(reqs) {
        return UrlFetchApp.fetchAll(reqs.map((r) => ({ url: r.url, ...gasRequest(r) }))).map((r) => ({ code: r.getResponseCode(), text: r.getContentText() }));
      },
      fcmAccess() {
        return fcmAccessToken({
          serviceAccount: p.getProperty("FCM_SERVICE_ACCOUNT"),
          cache: CacheService.getScriptCache(),
          now: Date.now(),
          sign: (input, pem) => Uint8Array.from(Utilities.computeRsaSha256Signature(input, pem), (b) => b & 255),
          fetch: (req) => {
            const r = UrlFetchApp.fetch(req.url, gasRequest(req));
            return { code: r.getResponseCode(), text: r.getContentText() };
          },
          log: (m) => console.log(m)
        });
      },
      photos: drivePhotos,
      log: (m) => console.log(m)
    };
  }
  var json = (obj) => ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  var READ_ONLY_OK = ["login", "loginKakaoToken", "logout", "me", "sync", "photos"];
  function doPost(e) {
    let body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch {
      return json({ ok: false, error: "bad_request" });
    }
    if (props().getProperty("MOVED_TO") && !READ_ONLY_OK.includes(body && body.fn)) return json({ ok: false, error: "server_moved" });
    return json(createApp(env()).handle(body));
  }
  function moveRequest(path, body) {
    const p = props();
    const base = String(p.getProperty("NEW_SERVER_URL") || "").replace(/\/+$/, "");
    const key = p.getProperty("MIGRATE_KEY");
    if (!/^https:\/\//.test(base) || !key) throw new Error("스크립트 속성 NEW_SERVER_URL, MIGRATE_KEY 를 먼저 넣어 주세요.");
    const r = UrlFetchApp.fetch(base + path, {
      method: "post",
      contentType: "text/plain;charset=utf-8",
      headers: { "X-Migrate-Key": key },
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });
    let out = null;
    try {
      out = JSON.parse(r.getContentText());
    } catch {
    }
    if (r.getResponseCode() !== 200 || !out || !out.ok) throw new Error(`새 서버 ${path} 실패 ${r.getResponseCode()} ${r.getContentText().slice(0, 200)}`);
    return out.data;
  }
  function migrateToCloudflare() {
    const started = Date.now();
    const p = props();
    const store = sheetStore(SpreadsheetApp.getActiveSpreadsheet());
    const lines = [];
    if (!p.getProperty("MIGRATED_DATA")) {
      const lock = LockService.getScriptLock();
      lock.waitLock(3e4);
      try {
        p.setProperty("MOVED_TO", p.getProperty("NEW_SERVER_URL") || "cloudflare");
        const tables = {};
        for (const t of TABLES) {
          if (t === "sessions") continue;
          tables[t] = store.rows(t).filter((r) => !r.deleted && r.data).map((r) => ({ id: r.id, data: r.data }));
        }
        const sessions = store.rows("sessions").filter((r) => !r.deleted && r.data && Date.parse(r.data.expiresAt) > Date.now()).map((r) => ({ id: r.id, data: r.data }));
        const vapid = { publicKey: p.getProperty("VAPID_PUBLIC_KEY"), privateKey: p.getProperty("VAPID_PRIVATE_KEY") };
        const res = moveRequest("/admin/import", { rev: store.rev(), tables, sessions, vapid });
        p.setProperty("MIGRATED_DATA", res.coupleId);
        lines.push(`데이터를 옮겼어요: 일정 ${tables.events.length}개, 일기 ${tables.diary.length}개, 세션 ${sessions.length}개`);
      } catch (e) {
        p.deleteProperty("MOVED_TO");
        throw e;
      } finally {
        lock.releaseLock();
      }
    }
    movePhotos(store, started, lines, "migrateToCloudflare");
    console.log(lines.join("\n"));
    return lines.join("\n");
  }
  function movePhotos(store, started, lines, again) {
    const ids = [];
    for (const r of store.rows("diary")) if (!r.deleted && r.data) for (const x of r.data.photos || []) ids.push(x.f, x.t);
    for (const r of store.rows("members")) if (!r.deleted && r.data && r.data.avatar) ids.push(r.data.avatar.f, r.data.avatar.t);
    const todo = [];
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const have = new Set(moveRequest("/admin/photos/have", { ids: chunk }).have);
      for (const id2 of chunk) if (!have.has(id2)) todo.push(id2);
    }
    let moved = 0;
    while (todo.length && Date.now() - started < 4.5 * 6e4) {
      const batch = todo.splice(0, 4);
      const photos = drivePhotos.read(batch);
      moveRequest("/admin/photos", { photos });
      moved += Object.keys(photos).length;
    }
    lines.push(todo.length ? `사진 ${moved}장 옮김, ${todo.length}장 남음 → ${again} 를 한 번 더 실행해 주세요.` : `사진까지 다 옮겼어요(${ids.length}장). 끝!`);
  }
  function migrateMissing() {
    const started = Date.now();
    const p = props();
    if (!p.getProperty("MIGRATED_DATA")) throw new Error("먼저 migrateToCloudflare 를 실행해 주세요.");
    p.setProperty("MOVED_TO", p.getProperty("NEW_SERVER_URL") || "cloudflare");
    const store = sheetStore(SpreadsheetApp.getActiveSpreadsheet());
    const tables = {};
    for (const t of TABLES) {
      if (t === "sessions" || t === "pushsubs") continue;
      tables[t] = store.rows(t).filter((r) => !r.deleted && r.data).map((r) => ({ id: r.id, data: r.data, summary: missingLabel(t, r.data) }));
    }
    const res = moveRequest("/admin/import-missing", { rev: store.rev(), tables });
    const shown = res.added.filter((a) => a.table !== "activity");
    const lines = [shown.length ? `새 서버에 없던 것 ${shown.length}개를 넣었어요:` : "새 서버에 빠진 일정·일기가 없어요."];
    for (const a of shown) lines.push(`- ${a.summary}`);
    movePhotos(store, started, lines, "migrateMissing");
    console.log(lines.join("\n"));
    return lines.join("\n");
  }
  var TABLE_NAMES = { events: "일정", diary: "일기", comments: "댓글", memos: "메모", categories: "카테고리", members: "사람", activity: "알림" };
  function missingLabel(t, d) {
    const what = d.title || d.body || d.name || d.text || d.kind || "";
    return `${TABLE_NAMES[t] || t} ${d.startDate || d.date || ""} ${String(what).split("\n")[0].slice(0, 40)}`.replace(/\s+/g, " ").trim();
  }
  function doGet() {
    return ContentService.createTextOutput("부부 캘린더 서버가 동작 중이에요.");
  }
  function setup() {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    for (const name of TABLES) {
      if (!ss.getSheetByName(name)) makeTab(ss, name);
    }
    const p = props();
    if (!p.getProperty("REV")) p.setProperty("REV", "0");
    if (!p.getProperty("VAPID_PRIVATE_KEY")) {
      const k = makeVapidKeys(random);
      p.setProperties({ VAPID_PRIVATE_KEY: k.privateKey, VAPID_PUBLIC_KEY: k.publicKey });
    }
    photoFolder();
    for (const name of ["Sheet1", "시트1"]) {
      const sh = ss.getSheetByName(name);
      if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
    }
    return "준비 끝";
  }
  function onOpen() {
    SpreadsheetApp.getUi().createMenu("부부 캘린더").addItem("점검", "check").addItem("새 서버로 옮기기", "migrateToCloudflare").addItem("빠진 것 더 옮기기", "migrateMissing").addToUi();
  }
  function fcmOk(json2) {
    try {
      const a = JSON.parse(json2);
      return !!(a.project_id && a.client_email && /BEGIN PRIVATE KEY/.test(a.private_key));
    } catch {
      return false;
    }
  }
  function check() {
    const p = props();
    const mark = (ok) => ok ? "✓" : "✗";
    const v = { publicKey: p.getProperty("VAPID_PUBLIC_KEY"), privateKey: p.getProperty("VAPID_PRIVATE_KEY") };
    const lines = [
      `${mark(!!p.getProperty("KAKAO_REST_KEY"))} KAKAO_REST_KEY`,
      `${p.getProperty("KAKAO_CLIENT_SECRET") ? "✓" : "–"} KAKAO_CLIENT_SECRET (카카오에서 '사용 안 함'이면 비워 둬요)`,
      `${mark(/^https:\/\/.+\/$/.test(p.getProperty("SITE_URL") || ""))} SITE_URL (끝이 / 로 끝나는 웹페이지 주소)`,
      `${mark(v.publicKey && vapidPairOk(v))} 웹 알림 키 (setup 이 만들어요)`,
      `${fcmOk(p.getProperty("FCM_SERVICE_ACCOUNT")) ? "✓" : "–"} FCM_SERVICE_ACCOUNT (앱 알림: 파이어베이스 서비스 계정 JSON 통째로)`,
      `${mark(!!p.getProperty("PHOTO_FOLDER"))} 사진 일기 드라이브 폴더 (setup 이 만들어요)`,
      `${mark(TABLES.every((t) => SpreadsheetApp.getActiveSpreadsheet().getSheetByName(t)))} 시트 탭 ${TABLES.length}개`
    ];
    SpreadsheetApp.getUi().alert("부부 캘린더 점검", lines.join("\n"), SpreadsheetApp.getUi().ButtonSet.OK);
    return lines.join("\n");
  }
  return __toCommonJS(gas_entry_exports);
})();

function doPost(e) { return CoupleCal.doPost(e); }
function doGet(e) { return CoupleCal.doGet(e); }
function setup() { return CoupleCal.setup(); }
function onOpen() { return CoupleCal.onOpen(); }
function check() { return CoupleCal.check(); }
function migrateToCloudflare() { return CoupleCal.migrateToCloudflare(); }
function migrateMissing() { return CoupleCal.migrateMissing(); }
