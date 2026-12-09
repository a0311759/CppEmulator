class NeedInput {}
class Fault extends Error { constructor(m, code){ super(m); this.fault = true; this.code = code || 139; } }
class ExitSignal { constructor(code){ this.code = code; } }
class ExObj { constructor(x, t){ this.x = x; this.t = t; } }
function createRuntime(o){
  const stdinText = o.stdin || '', eofFlag = !!o.eof, timeoutMs = o.timeoutMs || 0;
  let deadline = Date.now() + timeoutMs, suppress = false;
  const chunks = []; let outTotal = 0, pend = [], lastFlush = 0, dropped = false;
  const MAX_OUT = o.maxOutput || 400 * 1024;
  const toBytes = s => /^[\x00-\x7f]*$/.test(s) ? s : unescape(encodeURIComponent(s));
  function write(stream, s){
    if(suppress || !s) return;
    s = toBytes(s); let over = false;
    if(outTotal + s.length > MAX_OUT){ s = s.slice(0, Math.max(0, MAX_OUT - outTotal)); over = true; }
    outTotal += s.length;
    if(!dropped){
      const last = chunks[chunks.length - 1];
      if(last && last.s === stream) last.t += s; else chunks.push({s: stream, t: s});
      if(o.onOutput && outTotal > 2e6){ dropped = true; chunks.length = 0; }
    }
    if(o.onOutput){
      const pl = pend[pend.length - 1];
      if(pl && pl.s === stream) pl.t += s; else pend.push({s: stream, t: s});
      const now = Date.now(); if(now - lastFlush > 50){ lastFlush = now; o.onOutput(pend); pend = []; }
    }
    if(over){ if(o.onOutput && pend.length){ o.onOutput(pend); pend = []; } throw new Fault('Output limit reached (400 KB). The program was stopped.', 1); }
  }
  const L = {};
  L.$P = class P { constructor(a, k){ this.a = a; this.k = k; } get v(){ return this.a[this.k]; } set v(x){ this.a[this.k] = x; } };
  const $P = L.$P;
  L.$Pair = class Pair { constructor(f, s){ this.first = f; this.second = s; } cl(f1, f2){ return new Pair(f1 ? f1(this.first) : this.first, f2 ? f2(this.second) : this.second); } };
  const Pair = L.$Pair;
  L.$Ex = ExObj;
  // ---- numbers ----
  L.$div = (a, b) => { if(b === 0) throw new Fault('Floating point exception (integer division by zero)', 136); return Math.trunc(a / b) | 0; };
  L.$mod = (a, b) => { if(b === 0) throw new Fault('Floating point exception (integer division by zero)', 136); return a % b; };
  L.$u64 = x => x < 0 ? x + 18446744073709551616 : x;
  L.$bit64 = (op, a, b) => { const x = BigInt(a), y = BigInt(b); return Number(op === '&' ? x & y : op === '|' ? x | y : x ^ y); };
  L.$shl64 = (a, b) => Number(BigInt.asIntN(64, BigInt(a) << BigInt(b))); L.$shr64 = (a, b) => Number(BigInt(a) >> BigInt(b));
  L.$round = x => x < 0 ? -Math.round(-x) : Math.round(x);
  L.$isinf = x => x === Infinity || x === -Infinity; L.$fmod = (a, b) => a % b;
  L.$gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while(b){ [a, b] = [b, a % b]; } return a; }; L.$lcm = (a, b) => a && b ? Math.abs(a / L.$gcd(a, b) * b) : 0;
  L.$NPOS = 18446744073709551615;
  // ---- formatting ----
  function fixed(x, p){
    if(!isFinite(x)) return x !== x ? 'nan' : x < 0 ? '-inf' : 'inf';
    if(Math.abs(x) >= 1e21){ const s = BigInt(x).toString(); return p > 0 ? s + '.' + '0'.repeat(p) : s; }
    p = Math.min(p, 100); let s = x.toFixed(p);
    if(p <= 70){ const ext = x.toFixed(p + 30), tail = ext.slice(ext.length - 30);
      if(/^50*$/.test(tail)){ let t = ext.slice(0, ext.length - 30); if(t.endsWith('.')) t = t.slice(0, -1); if(+t[t.length - 1] % 2 === 0) s = t; } }
    return s;
  }
  const expo = (x, p) => (x === 0 ? (0).toExponential(p) : x.toExponential(Math.min(p, 100))).replace(/e([+-])(\d)$/, 'e$10$2');
  function fmtFloat(x, c, prec, alt){
    if(!isFinite(x)){ const s = x !== x ? 'nan' : x < 0 ? '-inf' : 'inf'; return c === c.toUpperCase() ? s.toUpperCase() : s; }
    const lc = c.toLowerCase(); let body;
    if(lc === 'f'){ body = fixed(x, prec === null ? 6 : prec); if(alt && !body.includes('.')) body += '.'; }
    else if(lc === 'e') body = expo(x, prec === null ? 6 : prec);
    else { let P = prec === null ? 6 : prec === 0 ? 1 : prec; const X = x === 0 ? 0 : parseInt(expo(x, P - 1).split('e')[1], 10);
      if(P > X && X >= -4) body = fixed(x, P - 1 - X); else body = expo(x, P - 1);
      if(!alt){ if(body.includes('e')){ let [m, e] = body.split('e'); if(m.includes('.')) m = m.replace(/0+$/, '').replace(/\.$/, ''); body = m + 'e' + e; } else if(body.includes('.')) body = body.replace(/0+$/, '').replace(/\.$/, ''); } }
    return c === lc ? body : body.toUpperCase();
  }
  L.$dtos = x => fixed(x, 6);
  L.$printf = (fmt, ...args) => {
    let out = '', ai = 0;
    for(let i = 0; i < fmt.length; i++){
      const ch = fmt[i]; if(ch !== '%'){ out += ch; continue; }
      const m = /^%([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d+))?(hh|h|ll|l|z|j|t|L)?([diouxXeEfFgGcsp%])/.exec(fmt.slice(i));
      if(!m){ out += ch; continue; }
      i += m[0].length - 1; const fl = m[1] || ''; let w = m[2] === '*' ? args[ai++] : m[2] ? +m[2] : 0; let prec = m[3] === '*' ? args[ai++] : m[3] !== undefined ? +m[3] : null; const cv = m[5];
      let s, left = fl.includes('-');
      if(cv === '%'){ out += '%'; continue; }
      const a = args[ai++];
      if(cv === 'd' || cv === 'i'){ let v = Math.trunc(Number(a)); s = String(Math.abs(v)); if(prec !== null) s = s.padStart(prec, '0'); s = (v < 0 ? '-' : fl.includes('+') ? '+' : fl.includes(' ') ? ' ' : '') + s; }
      else if(cv === 'u'){ let v = Math.trunc(Number(a)); if(v < 0) v = m[4] === 'l' || m[4] === 'll' || m[4] === 'z' ? v + 18446744073709551616 : v >>> 0; s = String(v); }
      else if(cv === 'x' || cv === 'X' || cv === 'o'){ let v = Math.trunc(Number(a)); if(v < 0) v = v >>> 0; s = v.toString(cv === 'o' ? 8 : 16); if(cv === 'X') s = s.toUpperCase(); if(fl.includes('#') && v) s = (cv === 'o' ? '0' : cv === 'x' ? '0x' : '0X') + s; }
      else if('eEfFgG'.includes(cv)){ const v = Number(a); s = fmtFloat(Math.abs(v), cv, prec, fl.includes('#')); const neg = v < 0 || Object.is(v, -0); s = (neg ? '-' : fl.includes('+') ? '+' : fl.includes(' ') ? ' ' : '') + s; }
      else if(cv === 'c') s = String.fromCharCode(Number(a));
      else if(cv === 's'){ s = String(a); if(prec !== null) s = s.slice(0, prec); }
      else s = '0x' + (a ? '1000' : '0');
      if(w < 0){ left = true; w = -w; }
      if(s.length < w){ if(left) s = s.padEnd(w); else if(fl.includes('0') && cv !== 's' && cv !== 'c' && !(prec !== null && 'diouxX'.includes(cv))){ const sg = /^[-+ ]/.test(s) ? s[0] : ''; s = sg + s.slice(sg.length).padStart(w - sg.length, '0'); } else s = s.padStart(w); }
      out += s;
    }
    write(1, out); return out.length;
  };
  L.$puts = s => { write(1, s + '\n'); return 1; }; L.$putchar = c => { write(1, String.fromCharCode(c)); return c; };
  // ---- streams ----
  const ws = c => c === 32 || (c >= 9 && c <= 13);
  class IO {
    constructor(sink, text){ this.sink = sink || null; this.text = text || ''; this.pos = 0; this.stdin = false; this.eofb = false; this.failb = false;
      this.prec = 6; this.fix = false; this.sci = false; this.w = 0; this.fillch = ' '; this.left = false; this.bool_ = false; this.base = 10; this.showpt = false; this.upper = false; this.showp = false; this.skipws = true; }
    put(s){ if(this.sink) this.sink(s); else this.text += s; return this; }
    pad(s){ const w = this.w; this.w = 0; if(s.length >= w) return this.put(s); return this.put(this.left ? s + this.fillch.repeat(w - s.length) : this.fillch.repeat(w - s.length) + s); }
    s(x){ return this.pad(x); } c(x){ return this.pad(String.fromCharCode(x)); }
    b(x){ return this.pad(this.bool_ ? (x ? 'true' : 'false') : (x ? '1' : '0')); }
    n(x){ let s; if(this.base === 16){ s = (x < 0 ? x >>> 0 : x).toString(16); if(this.upper) s = s.toUpperCase(); } else if(this.base === 8) s = (x < 0 ? x >>> 0 : x).toString(8); else { s = String(x); if(this.showp && x >= 0) s = '+' + s; } return this.pad(s); }
    d(x, isF){
      let s;
      if(this.fix) s = fmtFloat(Math.abs(x), 'f', this.prec, this.showpt); else if(this.sci) s = fmtFloat(Math.abs(x), 'e', this.prec); else s = fmtFloat(Math.abs(x), 'g', this.prec, this.showpt);
      if(x < 0 || Object.is(x, -0)) s = '-' + s; else if(this.showp) s = '+' + s;
      if(x !== x) s = 'nan'; return this.pad(this.upper ? s.toUpperCase() : s);
    }
    p(x){ return this.pad(x === null ? '0' : typeof x === 'string' ? x : '0x' + (0x1000 + ((x.k || 0) * 4)).toString(16)); }
    p_(x){ return this.pad(x === null ? '0' : '0x5581a0c3e2a0'); }
    m(x){ x.f(this); return this; }
    str(){ return this.text; } setstr(s){ this.text = s; this.pos = 0; this.eofb = this.failb = false; }
    precision(n){ const o = this.prec; if(n !== undefined && n !== '') this.prec = n; return o; } width(n){ const o = this.w; if(n !== undefined && n !== '') this.w = n; return o; } fillc(c){ const o = this.fillch.charCodeAt(0); if(c !== undefined && c !== '') this.fillch = String.fromCharCode(c); return o; }
    // ---- input ----
    end(){ if(this.pos < this.text.length) return false; if(this.stdin && !eofFlag){ suppress = true; throw new NeedInput(); } return true; }
    ok(){ return !this.failb; } fail(){ return this.failb; } eof(){ return this.eofb; } clear(){ this.failb = false; this.eofb = false; }
    skipSpace(){ while(!this.end() && ws(this.text.charCodeAt(this.pos))) this.pos++; }
    rd(kind, set){
      if(this.failb) return this;
      if(kind !== 'c' || this.skipws) this.skipSpace();
      if(this.end()){ this.eofb = true; this.failb = true; return this; }
      const rest = this.text.slice(this.pos, this.pos + 400); let m;
      if(kind === 'c'){ set(this.text.charCodeAt(this.pos++)); return this; }
      if(kind === 's'){ m = /^\S+/.exec(rest); this.pos += m[0].length; set(m[0]); return this; }
      if(kind === 'i'){ m = /^[+-]?\d+/.exec(rest); if(!m){ this.failb = true; set(0); return this; } this.pos += m[0].length; set(Number(m[0])); return this; }
      if(kind === 'b'){ m = /^[01]/.exec(rest); if(!m){ this.failb = true; return this; } this.pos++; set(m[0] === '1'); return this; }
      m = /^[+-]?(?:\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|inf|nan)/i.exec(rest); if(!m){ this.failb = true; set(0); return this; } this.pos += m[0].length; set(parseFloat(m[0])); return this;
    }
    get(){ if(this.end()){ this.eofb = true; this.failb = true; return -1; } return this.text.charCodeAt(this.pos++); }
    getInto(set){ const c = this.get(); if(c >= 0) set(c); return this; }
    peek(){ if(this.end()){ this.eofb = true; return -1; } return this.text.charCodeAt(this.pos); }
    unget(){ if(this.pos > 0) this.pos--; return this; }
    ignore(n, d){ for(let i = 0; i < n; i++){ if(this.end()){ this.eofb = true; break; } const c = this.text.charCodeAt(this.pos++); if(d !== undefined && c === d) break; } return this; }
    getline(set, d){
      if(this.failb) return this; const dc = d === undefined ? 10 : d;
      if(this.pos >= this.text.length){ if(this.stdin && !eofFlag){ suppress = true; throw new NeedInput(); } this.eofb = true; this.failb = true; return this; }
      let i = this.pos; const t = this.text; while(i < t.length && t.charCodeAt(i) !== dc) i++;
      if(i >= t.length && this.stdin && !eofFlag){ suppress = true; throw new NeedInput(); }
      set(t.slice(this.pos, i)); this.pos = i < t.length ? i + 1 : i; if(i >= t.length) this.eofb = true; return this;
    }
  }
  L.$Os = class extends IO {}; L.$Is = class extends IO { constructor(t){ super(null, t); } }; L.$Ss = class extends IO { constructor(t){ super(null, t || ''); } };
  L.$cout = new IO(s => write(1, s)); L.$cerr = new IO(s => write(2, s)); L.$cin = new IO(null, stdinText); L.$cin.stdin = true;
  L.$endl = {f: s => s.put('\n')}; L.$ends = {f: s => s.put('\0')}; L.$flush = {f: s => {}};
  L.$manip = {fixed:{f:s=>{s.fix=true; s.sci=false;}}, scientific:{f:s=>{s.sci=true; s.fix=false;}}, left:{f:s=>{s.left=true;}}, right:{f:s=>{s.left=false;}}, internal:{f:s=>{}}, boolalpha:{f:s=>{s.bool_=true;}}, noboolalpha:{f:s=>{s.bool_=false;}}, showpoint:{f:s=>{s.showpt=true;}}, noshowpoint:{f:s=>{s.showpt=false;}}, hex:{f:s=>{s.base=16;}}, dec:{f:s=>{s.base=10;}}, oct:{f:s=>{s.base=8;}}, skipws:{f:s=>{s.skipws=true;}}, noskipws:{f:s=>{s.skipws=false;}}, uppercase:{f:s=>{s.upper=true;}}, showpos:{f:s=>{s.showp=true;}}, noshowpos:{f:s=>{s.showp=false;}}, ws:{f:s=>{s.skipSpace();}}};
  L.$manipW = n => ({f: s => { s.w = n; }}); L.$manipP = n => ({f: s => { s.prec = n; }}); L.$manipF = c => ({f: s => { s.fillch = String.fromCharCode(c); }});
  // ---- exceptions ----
  let exMap = {};
  L.$setEx = m => { exMap = m; };
  const mkEx = (name, msg) => new ExObj(exMap[name](msg), 'cls');
  L.$throw = (x, t) => { throw new ExObj(x, t); }; L.$rethrow = e => { throw e; };
  L.$isa = (x, n) => !!(x && x.constructor && x.constructor.$anc && x.constructor.$anc.has(n));
  L.$dyn = (p, n) => L.$isa(p, n) ? p : null;
  L.$dynref = (p, n) => { if(L.$isa(p, n)) return p; throw mkEx('bad_cast', 'std::bad_cast'); };
  L.$mixin = (C, bases) => { for(const B of bases){ for(const k of Object.getOwnPropertyNames(B.prototype)) if(k !== 'constructor' && !(k in C.prototype)) C.prototype[k] = B.prototype[k]; for(const a of B.$anc) C.$anc.add(a); } };
  L.$exit = n => { suppress = true; throw new ExitSignal(n); };
  L.$undef = n => { throw new Fault(`undefined reference to '${n}'`, 1); };
  L.$abort = () => { throw new Fault('Aborted (core dumped)', 134); };
  L.$assert = (c, where) => { if(!c) throw new Fault(`Assertion failed (${where})`, 134); };
  // ---- generic helpers ----
  const cmp = (a, b) => {
    if(a === b) return 0;
    if(typeof a === 'string' || typeof a === 'number' || typeof a === 'boolean') return a < b ? -1 : a > b ? 1 : 0;
    if(a instanceof Pair){ const c = cmp(a.first, b.first); return c || cmp(a.second, b.second); }
    if(a && a.a && Array.isArray(a.a)){ const n = Math.min(a.a.length, b.a.length); for(let i = 0; i < n; i++){ const c = cmp(a.a[i], b.a[i]); if(c) return c; } return a.a.length - b.a.length; }
    return 0;
  };
  L.$cmp = cmp;
  const eq = (a, b) => {
    if(a === b) return true; if(a === null || b === null || typeof a !== 'object') return false;
    if(a instanceof Pair) return eq(a.first, b.first) && eq(a.second, b.second);
    if(Array.isArray(a.a) && Array.isArray(b.a)) return a.a.length === b.a.length && a.a.every((x, i) => eq(x, b.a[i]));
    return false;
  };
  L.$eq = eq;
  L.$set = (d, s) => { if(d === s) return d; for(const k of Object.keys(d)) delete d[k]; Object.assign(d, s); return d; };
  L.$swapObj = (a, b) => { const t = Object.assign({}, a); for(const k of Object.keys(a)) delete a[k]; Object.assign(a, b); for(const k of Object.keys(b)) delete b[k]; Object.assign(b, t); };
  L.$swapStr = (p, q) => { const t = p.v; p.v = q.v; q.v = t; };
  L.$pa = (p, n) => new $P(p.a, p.k + n);
  L.$peq = (p, q) => p === q || (p !== null && q !== null && p.a === q.a && p.k === q.k);
  L.$ix = (p, i) => Array.isArray(p) ? p[i] : p;
  L.$arr = (n, mk) => { const r = new Array(n); for(let i = 0; i < n; i++) r[i] = mk(); return r; };
  L.$arrInit = (n, vals, mk) => { const r = new Array(n); for(let i = 0; i < n; i++) r[i] = i < vals.length ? vals[i] : mk(); return r; };
  L.$ac = (a, f) => f ? a.map(f) : a.slice();
  L.$agg = (o, names, vals) => { names.forEach((n, i) => { o[n] = vals[i]; }); return o; };
  L.$delArr = (a, f) => { if(Array.isArray(a)) for(let i = a.length - 1; i >= 0; i--) f(a[i]); };
  // ---- containers ----
  class Vec { constructor(a){ this.a = a || []; } cl(f){ return new Vec(f ? this.a.map(f) : this.a.slice()); } }
  L.$Vec = Vec; L.$vec = a => new Vec(a); L.$vecN = (n, mk) => new Vec(L.$arr(n, mk)); L.$vecRange = (b, e) => new Vec(b.a.slice(b.k, e.k));
  const noop = () => {};
  L.$beg = c => new $P(c.a, 0); L.$end = c => new $P(c.a, c.a.length);
  const oob = (i, n) => { throw mkEx('out_of_range', `vector::_M_range_check: __n (which is ${i}) >= this->size() (which is ${n})`); };
  L.$at = (v, i) => { if(i < 0 || i >= v.a.length) oob(i, v.a.length); return v.a[i]; }; L.$atP = (v, i) => { if(i < 0 || i >= v.a.length) oob(i, v.a.length); return new $P(v.a, i); };
  L.$bk = v => new $P(v.a, v.a.length - 1); L.$bkv = v => v.a[v.a.length - 1]; L.$fr = v => new $P(v.a, 0); L.$frv = v => v.a[0];
  L.$vpop = v => { v.a.pop(); }; L.$vpopf = v => { v.a.shift(); };
  L.$resize = (v, n, mk) => { if(n < v.a.length) v.a.length = n; else while(v.a.length < n) v.a.push(mk()); };
  L.$vassign = (v, n, mk) => { v.a = L.$arr(n, mk); };
  L.$vins = (v, it, x) => { v.a.splice(it.k, 0, x); return new $P(v.a, it.k); };
  L.$vinsN = (v, it, n, x) => { v.a.splice(it.k, 0, ...new Array(n).fill(x)); return new $P(v.a, it.k); };
  L.$vinsR = (v, it, b, e) => { v.a.splice(it.k, 0, ...b.a.slice(b.k, e.k)); return new $P(v.a, it.k); };
  L.$ver = (v, it) => { v.a.splice(it.k, 1); return new $P(v.a, it.k); }; L.$verr = (v, b, e) => { v.a.splice(b.k, e.k - b.k); return new $P(v.a, b.k); };
  L.$lremove = (v, x) => { v.a = v.a.filter(y => !eq(x, y)); }; L.$vuniq = v => { v.a = v.a.filter((x, i) => i === 0 || !eq(x, v.a[i - 1])); };
  class SetC { constructor(c){ this.a = []; this.cmp = c || cmp; }
    lb(x){ let lo = 0, hi = this.a.length; while(lo < hi){ const m = (lo + hi) >> 1; if(this.cmp(this.a[m], x) < 0) lo = m + 1; else hi = m; } return lo; }
    ub(x){ let lo = 0, hi = this.a.length; while(lo < hi){ const m = (lo + hi) >> 1; if(this.cmp(x, this.a[m]) < 0) hi = m; else lo = m + 1; } return lo; }
    ins(x){ const i = this.lb(x); if(i < this.a.length && this.cmp(this.a[i], x) === 0) return new Pair(new $P(this.a, i), false); this.a.splice(i, 0, x); return new Pair(new $P(this.a, i), true); }
    find(x){ const i = this.lb(x); return new $P(this.a, i < this.a.length && this.cmp(this.a[i], x) === 0 ? i : this.a.length); }
    count(x){ const i = this.lb(x); return i < this.a.length && this.cmp(this.a[i], x) === 0 ? 1 : 0; }
    erase(x){ const i = this.lb(x); if(i < this.a.length && this.cmp(this.a[i], x) === 0){ this.a.splice(i, 1); return 1; } return 0; }
    eraseIt(p){ this.a.splice(p.k, 1); return new $P(this.a, p.k); }
    cl(f){ const s = new SetC(this.cmp); s.a = f ? this.a.map(f) : this.a.slice(); return s; } }
  L.$Set = SetC; L.$setOf = (arr, c) => { const s = new SetC(c); for(const x of arr) s.ins(x); return s; };
  class MapC { constructor(c){ this.a = []; this.cmp = c || cmp; }
    lbi(k){ let lo = 0, hi = this.a.length; while(lo < hi){ const m = (lo + hi) >> 1; if(this.cmp(this.a[m].first, k) < 0) lo = m + 1; else hi = m; } return lo; }
    lb(k){ return new $P(this.a, this.lbi(k)); }
    ub(k){ let lo = 0, hi = this.a.length; while(lo < hi){ const m = (lo + hi) >> 1; if(this.cmp(k, this.a[m].first) < 0) hi = m; else lo = m + 1; } return new $P(this.a, lo); }
    at$(k, mk){ const i = this.lbi(k); if(i < this.a.length && this.cmp(this.a[i].first, k) === 0) return this.a[i]; const p = new Pair(k, mk()); this.a.splice(i, 0, p); return p; }
    ins(p){ const i = this.lbi(p.first); if(i < this.a.length && this.cmp(this.a[i].first, p.first) === 0) return new Pair(new $P(this.a, i), false); this.a.splice(i, 0, p); return new Pair(new $P(this.a, i), true); }
    assign(k, v){ const i = this.lbi(k); if(i < this.a.length && this.cmp(this.a[i].first, k) === 0) this.a[i].second = v; else this.a.splice(i, 0, new Pair(k, v)); }
    find(k){ const i = this.lbi(k); return new $P(this.a, i < this.a.length && this.cmp(this.a[i].first, k) === 0 ? i : this.a.length); }
    count(k){ const i = this.lbi(k); return i < this.a.length && this.cmp(this.a[i].first, k) === 0 ? 1 : 0; }
    erase(k){ const i = this.lbi(k); if(i < this.a.length && this.cmp(this.a[i].first, k) === 0){ this.a.splice(i, 1); return 1; } return 0; }
    eraseIt(p){ this.a.splice(p.k, 1); return new $P(this.a, p.k); }
    cl(vf){ const m = new MapC(this.cmp); m.a = this.a.map(p => new Pair(p.first, vf ? vf(p.second) : p.second)); return m; } }
  L.$Map = MapC; L.$mapOf = (arr, c) => { const m = new MapC(c); for(const p of arr) m.ins(p); return m; };
  L.$mat = (m, k) => { const i = m.lbi(k); if(i < m.a.length && m.cmp(m.a[i].first, k) === 0) return m.a[i]; throw mkEx('out_of_range', 'map::at'); };
  class PQ { constructor(min, c){ this.a = []; this.min = min; this.cmp = c || cmp; }
    before(x, y){ const c = this.cmp(x, y); return this.min ? c > 0 : c < 0; }   // true when x has lower priority than y
    push(x){ const a = this.a; a.push(x); let i = a.length - 1; while(i > 0){ const p = (i - 1) >> 1; if(this.before(a[p], a[i])){ [a[p], a[i]] = [a[i], a[p]]; i = p; } else break; } }
    pop(){ const a = this.a; const last = a.pop(); if(a.length){ a[0] = last; let i = 0; for(;;){ let l = 2 * i + 1, r = l + 1, m = i; if(l < a.length && this.before(a[m], a[l])) m = l; if(r < a.length && this.before(a[m], a[r])) m = r; if(m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } }
    top(){ return this.a[0]; } }
  L.$PQ = PQ;
  // ---- smart pointers ----
  L.$U = class U { constructor(p){ this.p = p; } }; L.$Sh = class Sh { constructor(p, c){ this.p = p; this.c = c; } };
  L.$umove = u => { const n = new L.$U(u.p); u.p = null; return n; };
  L.$shcopy = s => { if(s.p !== null) s.c.n++; return new L.$Sh(s.p, s.c); };
  L.$ufree = (u, d) => { if(u.p !== null){ if(d) d(u.p); u.p = null; } };
  L.$sfree = (s, d) => { if(s.p !== null){ if(--s.c.n === 0 && d) d(s.p); s.p = null; } };
  L.$urel = u => { const p = u.p; u.p = null; return p; };
  L.$ureset = (u, p, shared, d) => { if(u.p !== null){ if(shared){ if(--u.c.n === 0 && d) d(u.p); } else if(d) d(u.p); } u.p = p; if(shared) u.c = {n: 1}; };
  // ---- strings ----
  L.$scmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  L.$rep = (n, c) => String.fromCharCode(c).repeat(n);
  L.$setc = (s, i, c) => s.slice(0, i) + String.fromCharCode(c) + s.slice(i + 1);
  L.$substr = (s, p, n) => { if(p > s.length) throw mkEx('out_of_range', `basic_string::substr: __pos (which is ${p}) > this->size() (which is ${s.length})`); return n === undefined ? s.slice(p) : s.substr(p, n); };
  const NP = L.$NPOS;
  L.$sfind = (s, x, p) => { const i = s.indexOf(x, p); return i < 0 ? NP : i; };
  L.$srfind = (s, x, p) => { const i = p === undefined ? s.lastIndexOf(x) : s.lastIndexOf(x, p); return i < 0 ? NP : i; };
  L.$s_find_first_of = (s, set, p = 0) => { for(let i = p; i < s.length; i++) if(set.includes(s[i])) return i; return NP; };
  L.$s_find_first_not_of = (s, set, p = 0) => { for(let i = p; i < s.length; i++) if(!set.includes(s[i])) return i; return NP; };
  L.$s_find_last_of = (s, set, p) => { for(let i = p === undefined ? s.length - 1 : Math.min(p, s.length - 1); i >= 0; i--) if(set.includes(s[i])) return i; return NP; };
  L.$s_find_last_not_of = (s, set, p) => { for(let i = p === undefined ? s.length - 1 : Math.min(p, s.length - 1); i >= 0; i--) if(!set.includes(s[i])) return i; return NP; };
  L.$sat = (s, i) => { if(i < 0 || i >= s.length) throw mkEx('out_of_range', `basic_string::at: __n (which is ${i}) >= this->size() (which is ${s.length})`); return s.charCodeAt(i); };
  L.$sins = (s, p, x) => s.slice(0, p) + x + s.slice(p);
  L.$sera = (s, p, n) => n === undefined ? s.slice(0, p) : s.slice(0, p) + s.slice(p + n);
  L.$srep = (s, p, n, x) => s.slice(0, p) + x + s.slice(p + n);
  L.$sresize = (s, n, c) => n <= s.length ? s.slice(0, n) : s + String.fromCharCode(c === undefined ? 0 : c).repeat(n - s.length);
  const isd = c => c >= 48 && c <= 57, isa = c => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  L.$isdigit = c => isd(c) ? 1 : 0; L.$isalpha = c => isa(c) ? 1 : 0; L.$isalnum = c => isd(c) || isa(c) ? 1 : 0; L.$isspace = c => ws(c) ? 1 : 0;
  L.$isupper = c => c >= 65 && c <= 90 ? 1 : 0; L.$islower = c => c >= 97 && c <= 122 ? 1 : 0; L.$isxdigit = c => isd(c) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102) ? 1 : 0;
  L.$ispunct = c => c > 32 && c < 127 && !isd(c) && !isa(c) ? 1 : 0; L.$isprint = c => c >= 32 && c < 127 ? 1 : 0; L.$isgraph = c => c > 32 && c < 127 ? 1 : 0; L.$iscntrl = c => c < 32 || c === 127 ? 1 : 0;
  L.$toupper = c => c >= 97 && c <= 122 ? c - 32 : c; L.$tolower = c => c >= 65 && c <= 90 ? c + 32 : c;
  L.$stoi = (s, base) => { const m = (base === 16 ? /^\s*[+-]?(?:0[xX])?[0-9a-fA-F]+/ : /^\s*[+-]?\d+/).exec(s); if(!m) throw mkEx('invalid_argument', 'stoi'); const v = parseInt(m[0], base || 10); if(Math.abs(v) > 2147483647 && !base) { /* long ok */ } return v; };
  L.$stod = s => { const m = /^\s*[+-]?(?:\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)/.exec(s); if(!m) throw mkEx('invalid_argument', 'stod'); return parseFloat(m[0]); };
  L.$atoi = s => { const m = /^\s*[+-]?\d+/.exec(s); return m ? parseInt(m[0], 10) | 0 : 0; }; L.$atof = s => { const m = /^\s*[+-]?(?:\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)/.exec(s); return m ? parseFloat(m[0]) : 0; };
  // ---- algorithms ----
  const lessToCmp = f => f ? (x, y) => f(x, y) ? -1 : f(y, x) ? 1 : 0 : cmp;
  L.$sort = (b, e, f) => { const part = b.a.slice(b.k, e.k).sort(lessToCmp(f)); for(let i = 0; i < part.length; i++) b.a[b.k + i] = part[i]; };
  L.$reverse = (b, e) => { const p = b.a.slice(b.k, e.k).reverse(); for(let i = 0; i < p.length; i++) b.a[b.k + i] = p[i]; };
  L.$find = (b, e, x) => { for(let i = b.k; i < e.k; i++) if(eq(b.a[i], x)) return new $P(b.a, i); return new $P(b.a, e.k); };
  L.$findIf = (b, e, f) => { for(let i = b.k; i < e.k; i++) if(f(b.a[i])) return new $P(b.a, i); return new $P(b.a, e.k); };
  L.$count = (b, e, x) => { let n = 0; for(let i = b.k; i < e.k; i++) if(eq(b.a[i], x)) n++; return n; };
  L.$countIf = (b, e, f) => { let n = 0; for(let i = b.k; i < e.k; i++) if(f(b.a[i])) n++; return n; };
  L.$any_of = (b, e, f) => { for(let i = b.k; i < e.k; i++) if(f(b.a[i])) return true; return false; };
  L.$all_of = (b, e, f) => { for(let i = b.k; i < e.k; i++) if(!f(b.a[i])) return false; return true; };
  L.$none_of = (b, e, f) => !L.$any_of(b, e, f);
  L.$forEach = (b, e, f) => { for(let i = b.k; i < e.k; i++) f(b.a[i]); };
  L.$forEachRef = (b, e, f) => { for(let i = b.k; i < e.k; i++) f(new $P(b.a, i)); };
  L.$transform = (b, e, o, f) => { for(let i = b.k, j = o.k; i < e.k; i++, j++) o.a[j] = f(b.a[i]); return new $P(o.a, o.k + (e.k - b.k)); };
  L.$acc = (b, e, init, f) => { let r = init; for(let i = b.k; i < e.k; i++) r = f ? f(r, b.a[i]) : (typeof r === 'string' ? r + b.a[i] : r + b.a[i]); return r; };
  const mmE = (b, e, f, sign) => { if(b.k === e.k) return new $P(b.a, e.k); let best = b.k; const c = lessToCmp(f); for(let i = b.k + 1; i < e.k; i++) if(c(b.a[i], b.a[best]) * sign < 0) best = i; return new $P(b.a, best); };
  L.$min_element = (b, e, f) => mmE(b, e, f, 1);
  L.$max_element = (b, e, f) => { if(b.k === e.k) return new $P(b.a, e.k); let best = b.k; const c = lessToCmp(f); for(let i = b.k + 1; i < e.k; i++) if(c(b.a[best], b.a[i]) < 0) best = i; return new $P(b.a, best); };
  L.$fill = (b, e, x) => { for(let i = b.k; i < e.k; i++) b.a[i] = x; }; L.$iota = (b, e, x) => { for(let i = b.k; i < e.k; i++) b.a[i] = x++; };
  L.$bsearch = (b, e, x) => { const s = b.a.slice(b.k, e.k); let lo = 0, hi = s.length; while(lo < hi){ const m = (lo + hi) >> 1; if(cmp(s[m], x) < 0) lo = m + 1; else hi = m; } return lo < s.length && cmp(s[lo], x) === 0; };
  L.$lower_bound = (b, e, x) => { let lo = b.k, hi = e.k; while(lo < hi){ const m = (lo + hi) >> 1; if(cmp(b.a[m], x) < 0) lo = m + 1; else hi = m; } return new $P(b.a, lo); };
  L.$upper_bound = (b, e, x) => { let lo = b.k, hi = e.k; while(lo < hi){ const m = (lo + hi) >> 1; if(cmp(x, b.a[m]) < 0) hi = m; else lo = m + 1; } return new $P(b.a, lo); };
  L.$unique = (b, e) => { const out = []; for(let i = b.k; i < e.k; i++) if(!out.length || !eq(out[out.length - 1], b.a[i])) out.push(b.a[i]); for(let i = 0; i < out.length; i++) b.a[b.k + i] = out[i]; return new $P(b.a, b.k + out.length); };
  L.$remove = (b, e, x) => { const out = []; for(let i = b.k; i < e.k; i++) if(!eq(b.a[i], x)) out.push(b.a[i]); for(let i = 0; i < out.length; i++) b.a[b.k + i] = out[i]; return new $P(b.a, b.k + out.length); };
  L.$removeIf = (b, e, f) => { const out = []; for(let i = b.k; i < e.k; i++) if(!f(b.a[i])) out.push(b.a[i]); for(let i = 0; i < out.length; i++) b.a[b.k + i] = out[i]; return new $P(b.a, b.k + out.length); };
  L.$copy = (b, e, o) => { for(let i = b.k, j = o.k; i < e.k; i++, j++) o.a[j] = b.a[i]; return new $P(o.a, o.k + (e.k - b.k)); };
  const perm = (b, e, dir) => { const a = b.a; let i = e.k - 2; while(i >= b.k && dir * cmp(a[i], a[i + 1]) >= 0) i--; if(i < b.k){ const r = a.slice(b.k, e.k).reverse(); r.forEach((x, j) => a[b.k + j] = x); return false; } let j = e.k - 1; while(dir * cmp(a[i], a[j]) >= 0) j--; [a[i], a[j]] = [a[j], a[i]]; const r = a.slice(i + 1, e.k).reverse(); r.forEach((x, k) => a[i + 1 + k] = x); return true; };
  L.$nextPerm = (b, e) => perm(b, e, -1); L.$prevPerm = (b, e) => perm(b, e, 1);
  L.$maxAll = a => a.reduce((x, y) => cmp(x, y) < 0 ? y : x); L.$minAll = a => a.reduce((x, y) => cmp(y, x) < 0 ? y : x);
  // ---- misc ----
  let rr = [], rk = 0;
  function srand(seed){ seed |= 0; if(seed === 0) seed = 1; const r = new Array(34); r[0] = seed;
    for(let i = 1; i < 31; i++){ const hi = Math.trunc(r[i-1] / 127773), lo = r[i-1] % 127773; let w = 16807 * lo - 2836 * hi; if(w < 0) w += 2147483647; r[i] = w; }
    for(let i = 31; i < 34; i++) r[i] = r[i-31]; rr = new Array(34); const all = r.slice();
    for(let i = 34; i < 344; i++) all[i] = (all[i-31] + all[i-3]) >>> 0;
    for(let i = 0; i < 34; i++) rr[(310 + i) % 34] = all[310 + i]; rk = 344; }
  L.$srand = srand; srand(1); L.$rand = () => { const v = (rr[(rk - 31) % 34] + rr[(rk - 3) % 34]) >>> 0; rr[rk % 34] = v; rk++; return v >>> 1; };
  const t0 = Date.now(); L.$time = () => Math.floor(Date.now() / 1000); L.$clock = () => (Date.now() - t0) * 1000;
  let kk = 0; const chk = () => { if(timeoutMs && Date.now() > deadline) throw new Fault('Time limit exceeded (' + Math.round(timeoutMs / 1000) + ' seconds). The program was stopped.', 1); };
  L.$tick = () => { if(!(++kk & 1048575)) chk(); };
  return {lib: L, output: () => chunks, outLen: () => outTotal, dropped: () => dropped, flush: () => { if(o.onOutput && pend.length){ o.onOutput(pend); pend = []; } },
    describeEx: e => { let name = 'int', what = ''; const x = e.x;
      if(e.t === 'cls'){ const nm = x.constructor.$name || [...x.constructor.$anc][0]; name = /^(exception|bad_alloc|bad_cast|logic_error|runtime_error|invalid_argument|domain_error|length_error|out_of_range|range_error|overflow_error|underflow_error)$/.test(nm) ? 'std::' + nm : nm; try { if(x['what$']) what = x['what$'](); } catch(q){} }
      else if(e.t === 'str') name = 'char const*'; else if(e.t === 'double') name = 'double'; else if(e.t === 'char') name = 'char'; else if(e.t === 'bool') name = 'bool';
      return `terminate called after throwing an instance of '${name}'` + (what ? `\n  what():  ${what}` : ''); },
    restartClock: () => { deadline = Date.now() + timeoutMs; }};
}
