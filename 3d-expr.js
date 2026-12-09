const E = (c, t, o) => Object.assign({c, t}, o || {});
const simple = c => /^[\w$.]+$/.test(c);
const ptrIsP = t => t.it || isPrim(t.to);
Object.assign(Gen.prototype, {
  // ---------- lvalues ----------
  lvGet(lv){ switch(lv.mode){ case 'var': return lv.name; case 'prop': return `${lv.o}.${lv.name}`; case 'idx': return `${lv.o}[${lv.k}]`; case 'pv': return `${lv.o}.v`; case 'schar': return `${lv.s}.charCodeAt(${lv.k})`; } },
  lvSet(lv, v){
    if(lv.mode === 'schar') return `(${this.lvSet(lv.base, `$setc(${lv.s}, ${lv.k}, ${v})`)}, ${v})`;
    return `${this.lvGet(lv)} = ${v}`;
  },
  withStab(lv, f){
    const pre = []; const l2 = Object.assign({}, lv);
    if(lv.mode === 'schar'){ if(lv.base.o && !simple(lv.base.o)){ const t = this.tmp(); pre.push(`${t} = ${lv.base.o}`); l2.base = Object.assign({}, lv.base, {o:t}); l2.s = this.lvGet(l2.base); } if(!simple(lv.k)){ const t = this.tmp(); pre.push(`${t} = ${lv.k}`); l2.k = t; } }
    else {
      if(lv.o !== undefined && !simple(lv.o)){ const t = this.tmp(); pre.push(`${t} = ${lv.o}`); l2.o = t; }
      if(lv.mode === 'idx' && !simple(lv.k)){ const t = this.tmp(); pre.push(`${t} = ${lv.k}`); l2.k = t; }
    }
    const body = f(l2);
    return pre.length ? `(${pre.join(', ')}, ${body})` : body;
  },
  refOf(lv, node){
    switch(lv.mode){
      case 'var': { const v = lv.v; if(v && v.key && this.fn && !this.fn.boxed.has(v.key)) this.fn.needBox.add(v.key); else if(v && !v.key && !v.global) return `new $P([${lv.name}], 0)`; return `new $P([${lv.name}], 0)`; }
      case 'prop': return `new $P(${lv.o}, ${JSON.stringify(lv.name)})`;
      case 'idx': return `new $P(${lv.o}, ${lv.k})`;
      case 'pv': return lv.o;
      case 'schar': this.err('cannot take a reference to a string character', node);
    }
  },
  mkEx(c, t, lv, v){ return {c, t, lv, v}; },
  // read of an expression whose value may need its lvalue code
  varEx(v){
    const lv = this.varLv(v); if(lv.mode === 'var') lv.v = v;
    return {c: this.lvGet(lv), t: v.t, lv, v};
  },
  // ---------- main expression dispatcher ----------
  ex(n){
    if(n.line) this.line = n.line;
    switch(n.e){
      case 'num': { const c = String(n.v); if(n.f) return E(c, n.fl ? TY.float : TY.double, {rv:true}); const big = n.v > 2147483647; return E(c, n.u ? (big || n.l ? TY.ulong : TY.uint) : (n.l || big ? TY.long : TY.int), {rv:true}); }
      case 'str': return E(JSON.stringify(n.v), TY.str, {rv:true, lit:n.v});
      case 'chr': return E(String(n.v), TY.char, {rv:true});
      case 'bool': return E(String(n.v), TY.bool, {rv:true});
      case 'null': return E('null', TY.null, {rv:true});
      case 'this': if(!this.fn || !this.fn.cls || this.fn.f && this.fn.f.stat) this.err("invalid use of 'this' in non-member function", n); return E('$this', {k:'ptr', to:{k:'cls', c:this.fn.cls}}, {rv:true});
      case 'paren': { const r = this.ex(n.x); return Object.assign({}, r, {c: r.lv || r.rv === undefined ? `(${r.c})` : `(${r.c})`}); }
      case 'id': return this.idEx(n);
      case 'un': return this.unEx(n);
      case 'bin': return this.binEx(n);
      case 'asg': return this.asgEx(n);
      case 'cond': return this.condEx(n);
      case 'comma': { const a = this.ex(n.l), b = this.ex(n.r); return E(`(${a.c}, ${b.c})`, b.t, {rv: b.rv}); }
      case 'call': return this.callEx(n);
      case 'mem': return this.memEx(n);
      case 'idx': return this.idxEx(n);
      case 'cast': return this.castEx(n);
      case 'new': return this.newEx(n);
      case 'del': return this.delEx(n);
      case 'sizeof': return E(String(n.type ? this.sizeOf(this.rt(n.type)) : this.sizeOf(this.ex(n.x).t)), TY.size, {rv:true});
      case 'lam': return this.lamEx(n);
      case 'initlist': { const items = n.items.map(i => this.ex(i)); return E(null, {k:'init', items, node:n}, {rv:true}); }
      case 'ctor': return this.ctorEx(n);
      case 'throw': return this.throwEx(n);
    }
    this.err('unsupported expression', n);
  },
  sizeOf(t){
    switch(t.k){
      case 'n': return {bool:1, char:1, uchar:1, short:2, ushort:2, int:4, uint:4, float:4, double:8}[t.n] || 8;
      case 'ptr': case 'fn': return 8; case 'str': return 32; case 'ref': return this.sizeOf(t.to);
      case 'arr': return (t.n || 0) * this.sizeOf(t.of);
      case 'cls': { let s = 0, al = 1; for(const f of this.allFields(t.c)){ const z = this.sizeOf(f.t), a = Math.min(8, f.t.k === 'arr' ? this.sizeOf(f.t.of) : z || 1); s = Math.ceil(s / a) * a + z; al = Math.max(al, a); } if(this.hasVirtual(t.c)) s += 8; return Math.max(1, Math.ceil(s / al) * al); }
      case 'std': return {vector:24, map:48, set:48, pair:16, unique_ptr:8, shared_ptr:16}[t.n] || 32;
    }
    return 8;
  },
  hasVirtual(ci){ for(const [n, ms] of ci.methods) if(ms.some(m => m.virt)) return true; return ci.bases.some(b => this.hasVirtual(b.c)); },
  // ---------- identifiers ----------
  findField(ci, name){
    for(const f of ci.fields) if(f.name === name) return {f, ci};
    for(const b of ci.bases){ const r = this.findField(b.c, name); if(r) return r; }
    return null;
  },
  findStatic(ci, name){
    if(ci.statics.has(name)) return ci.statics.get(name);
    for(const b of ci.bases){ const r = this.findStatic(b.c, name); if(r) return r; }
    return null;
  },
  findMethods(ci, name){
    if(ci.methods.has(name)) return ci.methods.get(name);
    for(const b of ci.bases){ const r = this.findMethods(b.c, name); if(r) return r; }
    return null;
  },
  globalEx(g){
    if(g.autoNeeded && g.t.k === 'auto'){ this.err(`'${g.name}' used before its type was deduced`); }
    const box = isPrim(g.t);
    const lv = box ? {mode:'idx', o:g.js, k:'0'} : {mode:'var', name:g.js};
    return {c: this.lvGet(lv), t: g.t, lv, g};
  },
  idEx(n){
    const name = n.name;
    const v = this.lookup(name); if(v) return this.varEx(v);
    if(this.fn && this.fn.cls){
      const ci = this.fn.cls; const ff = this.findField(ci, name);
      if(ff && !(this.fn.f && this.fn.f.stat)){ const lv = {mode:'prop', o:'$this', name}; return {c: `$this.${name}`, t: ff.f.t, lv}; }
      const st = this.findStatic(ci, name); if(st) return this.globalEx(st);
    }
    if(this.globals.has(name)) return this.globalEx(this.globals.get(name));
    if(this.econst.has(name)){ const ed = this.enumOf(name); return E(String(this.econst.get(name)), ed, {rv:true, cv:this.econst.get(name)}); }
    if(name.includes('::')){
      const i = name.lastIndexOf('::'), cn = name.slice(0, i), mn = name.slice(i + 2);
      const ci = this.classes.get(cn);
      if(ci){ this.fillClass(ci); const st = this.findStatic(ci, mn); if(st) return this.globalEx(st); if(this.econst.has(ci.name + '::' + mn)) return E(String(this.econst.get(ci.name + '::' + mn)), this.enumType(mn), {rv:true}); }
      if(name === 'string::npos') return E('$NPOS', TY.size, {rv:true});
    }
    const bi = this.builtinId(name, n); if(bi) return bi;
    // function name used as a value
    const fl = this.funcs.get(name);
    if(fl){ const f = fl[0]; return E(f.js, {k:'fn', ret:f.ret, params:f.params.map(p => p.t), f}, {rv:true}); }
    if(this.ftmpl.has(name) && n.targs){ const f = this.instFuncExplicit(name, n.targs.map(x => this.targ(x, this.fn.env)), n); return E(f.js, {k:'fn', ret:f.ret, params:f.params.map(p => p.t), f}, {rv:true}); }
    this.err(`'${name}' was not declared in this scope`, n);
  },
  enumOf(name){
    for(const [k, d] of this.enums) if(d.items.some(it => (d.scoped ? d.name + '::' + it.name : it.name) === name || (d.qname && d.qname + '::' + it.name === name))) return {k:'n', n:'int', e:d.name};
    return TY.int;
  },
  // ---------- implicit conversion ----------
  convertible(from, to){ return this.score(from, to) < 100; },
  score(from, to){   // 0 exact .. 100 impossible
    to = unref(to); let f = from.t;
    if(f.k === 'ref') f = f.to;
    if(to.k === 'auto') return 0;
    if(f.k === 'init'){
      if(to.k === 'cls') return 3; if(to.k === 'std') return 1; if(to.k === 'arr') return 1; if(isPrim(to)) return f.items.length === 1 ? 2 : 100; return 100;
    }
    if(f.k === 'n' && to.k === 'n'){ if(f.n === to.n && (f.e || '') === (to.e || '')) return 0; if(f.n === to.n) return 0; if(isFlt(to) && !isFlt(f)) return 3; if(!isFlt(to) && isFlt(f)) return 4; if(RANK[to.n] >= RANK[f.n]) return 1; return 2; }
    if(f.k === 'str' && to.k === 'str') return 0;
    if(f.k === 'null' && (to.k === 'ptr' || to.k === 'fn')) return 1;
    if(f.k === 'null' && to.k === 'std' && (to.n === 'unique_ptr' || to.n === 'shared_ptr')) return 1;
    if(f.k === 'ptr' && to.k === 'ptr'){ if(sameT(f.to, to.to)) return 0; if(to.to.k === 'void') return 1; if(f.to.k === 'cls' && to.to.k === 'cls' && this.isBase(to.to.c, f.to.c)) return 1; return 100; }
    if(f.k === 'ptr' && to.k === 'n' && to.n === 'bool') return 2;
    if(f.k === 'arr' && to.k === 'ptr') return sameT(f.of, to.to) ? 1 : 100;
    if(f.k === 'arr' && to.k === 'arr') return 0;
    if(f.k === 'cls' && to.k === 'cls'){
      if(f.c === to.c){ return 0; }
      if(this.isBase(to.c, f.c)) return 1;
      return this.convCtor(to.c, f) ? 4 : 100;
    }
    if(f.k === 'cls' && to.k === 'n'){ return this.convOp(f.c, to) ? 4 : 100; }
    if(to.k === 'cls' && f.k !== 'cls') return this.convCtor(to.c, {t:f}) ? 4 : 100;
    if(f.k === 'std' && to.k === 'std'){ if(f.n !== to.n) return (f.n === 'unique_ptr' || f.n === 'shared_ptr') && to.n === f.n ? 0 : 100; if(f.a.length !== to.a.length) return 100; return f.a.every((x, i) => sameT(x, to.a[i]) || (unref(x).k === 'cls' && unref(to.a[i]).k === 'cls' && this.isBase(to.a[i].c, x.c))) ? 0 : 100; }
    if(f.k === 'fn' && to.k === 'fn') return 0;
    if(f.k === 'manip' && to.k === 'manip') return 0;
    if(f.k === 'cls' && to.k === 'std' && to.n === 'ostream') return 100;
    if(f.k === 'void') return 100;
    return 100;
  },
  isBase(b, d){ if(b === d) return true; return d.bases.some(x => this.isBase(b, x.c)); },
  convCtor(ci, a){
    return ci.ctors.some(c => !c.explicit && c.params.length >= 1 && c.params.slice(1).every(p => p.def) && !c.isCopy() && this.score({t: a.t}, c.params[0].t) < 4);
  },
  convOp(ci, to){ const ms = this.findMethods(ci, 'operator conv'); return ms && ms.find(m => m.conv && (m.conv.k === to.k)); },
  convert(a, to, node){
    to = unref(to); let from = a.t; if(from.k === 'ref') from = from.to;
    if(to.k === 'auto') return a.c;
    if(from.k === 'init') return this.fromInit(a, to, node);
    if(to.k === 'n'){
      if(from.k === 'n') return convN(a.c, from.n, to.n);
      if(from.k === 'ptr' && to.n === 'bool') return `(${a.c}!==null)`;
      if(from.k === 'null' && to.n === 'bool') return 'false';
      if(from.k === 'cls'){ const m = this.convOp(from.c, to); if(m) return this.callMethodCode(m, a.c, []); }
      if(from.k === 'std' && (from.n === 'unique_ptr' || from.n === 'shared_ptr') && to.n === 'bool') return `(${a.c}.p!==null)`;
      if(from.k === 'std' && (from.n === 'ostream' || from.n === 'istream' || from.n === 'istringstream' || from.n === 'stringstream') && to.n === 'bool') return `${a.c}.ok()`;
      this.err(`cannot convert '${tname(from)}' to '${tname(to)}'`, node);
    }
    if(to.k === 'str'){ if(from.k === 'str') return a.c; if(from.k === 'null') return '""'; this.err(`cannot convert '${tname(from)}' to 'std::string'`, node); }
    if(to.k === 'ptr' || to.k === 'fn'){
      if(from.k === 'null') return 'null';
      if(from.k === 'arr') return isPrim(from.of) ? `new $P(${a.c}, 0)` : a.c;
      if(from.k === 'ptr' || from.k === 'fn') return a.c;
      if(from.k === 'n' && a.cv === 0) return 'null';
      if(from.k === 'str' && to.k === 'ptr') return a.c;
      this.err(`invalid conversion from '${tname(from)}' to '${tname(to)}'`, node);
    }
    if(to.k === 'cls'){
      if(from.k === 'cls'){
        if(from.c === to.c || this.isBase(to.c, from.c)) return a.c;
        const ctor = this.convCtor(to.c, a); if(ctor) return this.ctorCall(to.c, [a], node);
        const m = this.convOpCls(from.c, to); if(m) return this.callMethodCode(m, a.c, []);
        this.err(`cannot convert '${tname(from)}' to '${tname(to)}'`, node);
      }
      return this.ctorCall(to.c, [a], node);
    }
    if(to.k === 'std'){
      if(from.k === 'std' && from.n === to.n) return a.c;
      if(from.k === 'null') return `new ${to.n === 'unique_ptr' ? '$U' : '$Sh'}(null${to.n === 'shared_ptr' ? ', {n:1}' : ''})`;
      this.err(`conversion from '${tname(from)}' to non-scalar type '${tname(to)}' requested`, node);
    }
    if(to.k === 'arr') return a.c;
    if(to.k === 'void') return a.c;
    return a.c;
  },
  convOpCls(ci, to){ const ms = this.findMethods(ci, 'operator conv'); return ms && ms.find(m => m.conv && m.conv.k === 'cls' && m.conv.c === to.c); },
  copyCode(c, t){
    t = unref(t);
    switch(t.k){
      case 'cls': return this.ctorCall(t.c, [{c, t, lv:true}], null);
      case 'std': {
        if(t.n === 'unique_ptr') return `$umove(${c})`;
        if(t.n === 'shared_ptr') return `$shcopy(${c})`;
        if(t.n === 'pair') return `${c}.cl(${this.cpFn(t.a[0]) || 'null'}, ${this.cpFn(t.a[1]) || 'null'})`;
        if(t.n === 'map') return `${c}.cl(${this.cpFn(t.a[1]) || 'null'})`;
        if(t.n === 'ostream' || t.n === 'istream') return c;
        return `${c}.cl(${this.cpFn(t.a[0]) || 'null'})`;
      }
      case 'arr': { const f = this.cpFn(t.of); return `$ac(${c}${f ? ', ' + f : ''})`; }
    }
    return c;
  },
  cpFn(t){ t = unref(t); if(isPrim(t)) return null; return `(x=>${this.copyCode('x', t)})`; },
  cmpCode(t){
    t = unref(t);
    if(t.k === 'cls'){ const m = this.findOpFree('<', t); return `(a,b)=>${this.opCallCode('<', [{c:'a', t}, {c:'b', t}]) } ? -1 : ${this.opCallCode('<', [{c:'b', t}, {c:'a', t}])} ? 1 : 0`; }
    return null;
  },
  // ---------- initialisation ----------
  fromInit(a, to, node){
    const items = a.t.items;
    if(to.k === 'cls') return this.braceCls(to.c, items, node);
    if(to.k === 'std'){
      const e = to.a[0];
      if(['vector','set','stack','queue','priority_queue','array'].includes(to.n)){
        const cs = items.map(i => i.t.k === 'init' ? this.fromInit(i, e, node) : this.convertCopy(i, e, node));
        if(to.n === 'vector') return `$vec([${cs.join(', ')}])`;
        if(to.n === 'array') return `$vec([${cs.join(', ')}])`;
        if(to.n === 'set') return `$setOf([${cs.join(', ')}], ${this.cmpCode(e) || 'null'})`;
        return `$vec([${cs.join(', ')}])`;
      }
      if(to.n === 'map'){
        const cs = items.map(i => { if(i.t.k !== 'init' || i.t.items.length !== 2) this.err('map initializer must be a list of {key, value} pairs', node); return `new $Pair(${this.convertCopy(i.t.items[0], to.a[0], node)}, ${this.convertCopy(i.t.items[1], to.a[1], node)})`; });
        return `$mapOf([${cs.join(', ')}], ${this.cmpCode(to.a[0]) || 'null'})`;
      }
      if(to.n === 'pair'){ if(items.length !== 2) this.err('pair needs two values', node); return `new $Pair(${this.convertCopy(items[0], to.a[0], node)}, ${this.convertCopy(items[1], to.a[1], node)})`; }
    }
    if(to.k === 'arr'){ const cs = items.map(i => i.t.k === 'init' ? this.fromInit(i, to.of, node) : this.convertCopy(i, to.of, node)); const n = to.n || cs.length; while(cs.length < n) cs.push(this.defVal(to.of)); return `[${cs.join(', ')}]`; }
    if(isPrim(to)){ if(items.length === 0) return this.defVal(to); return this.convert(items[0], to, node); }
    this.err(`cannot initialize '${tname(to)}' from a brace list`, node);
  },
  convertCopy(a, t, node){ const c = this.convert(a, t, node); return needCopy(unref(t)) && !a.rv && a.t.k !== 'init' ? this.copyCode(c, t) : c; },
  braceCls(ci, items, node){
    const hasUser = ci.ctors.some(c => !c.implicit);
    if(!hasUser && !ci.bases.length && !this.hasVirtual(ci)){   // aggregate
      const fs = ci.fields; const parts = [];
      const o = `new ${ci.js}()`;
      const vals = fs.map((f, i) => i < items.length ? (items[i].t.k === 'init' ? this.fromInit(items[i], f.t, node) : this.convertCopy(items[i], f.t, node)) : this.defVal(f.t));
      return `$agg(${o}, [${fs.map(f => JSON.stringify(f.name)).join(',')}], [${vals.join(', ')}])`;
    }
    return this.ctorCall(ci, items, node);
  },
  defVal(t){
    t = unref(t);
    switch(t.k){
      case 'n': return t.n === 'bool' ? 'false' : '0';
      case 'str': return '""'; case 'ptr': case 'fn': case 'null': return 'null';
      case 'cls': return this.ctorCall(t.c, [], null);
      case 'arr': return `$arr(${t.n}, () => ${this.defVal(t.of)})`;
      case 'std': switch(t.n){
        case 'vector': case 'queue': case 'stack': return `new $Vec()`;
        case 'array': return `$arr(${t.len}, () => ${this.defVal(t.a[0])})`;
        case 'set': return `new $Set(${this.cmpCode(t.a[0]) || 'null'})`;
        case 'map': return `new $Map(${this.cmpCode(t.a[0]) || 'null'})`;
        case 'priority_queue': return `new $PQ(${t.min ? 'true' : 'false'}, ${this.cmpCode(t.a[0]) || 'null'})`;
        case 'pair': return `new $Pair(${this.defVal(t.a[0])}, ${this.defVal(t.a[1])})`;
        case 'cmpobj': return t.gt ? '((a, b) => $cmp(a, b) > 0)' : '((a, b) => $cmp(a, b) < 0)';
        case 'unique_ptr': return 'new $U(null)'; case 'shared_ptr': return 'new $Sh(null, {n:1})';
        case 'ostream': return 'new $Os()'; case 'istringstream': return 'new $Is("")'; case 'stringstream': return 'new $Ss()';
      }
    }
    return 'null';
  },
  initCode(t, init, node){
    if(!init){
      if(t.k === 'cls' && !t.c.ctors.some(c => c.isDefaultLike())) this.err(`no matching function for call to '${t.c.name}::${t.c.name}()'`, node);
      return this.defVal(t);
    }
    if(t.k === 'n' || t.k === 'ptr' || t.k === 'fn' || t.k === 'str'){
      let a;
      if(init.kind === 'copy') a = this.ex(init.e);
      else if(init.kind === 'ctor'){ if(init.args.length === 0) return this.defVal(t); if(init.args.length === 1) a = this.ex(init.args[0]); else if(t.k === 'str') return this.strCtor(init.args.map(x => this.ex(x)), node); else this.err('too many initializers', node); }
      else { if(init.items.length === 0) return this.defVal(t); a = this.ex(init.items[0]); if(init.items.length > 1 && t.k !== 'str') this.err('too many initializers', node); if(init.items.length > 1) return this.strCtor(init.items.map(x => this.ex(x)), node); }
      if(t.k === 'str' && t.chararr && a.t.k === 'init') return this.defVal(t);
      if(t.k === 'n' && a.t.k === 'init') return this.fromInit(a, t, node);
      return this.convert(a, t, node);
    }
    if(t.k === 'cls'){
      if(init.kind === 'copy'){ const a = this.ex(init.e); if(a.t.k === 'init') return this.fromInit(a, t, node); const ut = unref(a.t); if(ut.k === 'cls' && (ut.c === t.c || this.isBase(t.c, ut.c)) && a.rv) return a.c; return ut.k === 'cls' && ut.c === t.c ? this.copyCode(a.c, t) : this.convertDirect(a, t, node); }
      if(init.kind === 'ctor') return this.ctorCall(t.c, init.args.map(x => this.ex(x)), node);
      return this.braceCls(t.c, init.items.map(x => this.ex(x)), node);
    }
    if(t.k === 'arr'){
      if(init.kind === 'copy' || init.kind === 'brace'){
        const e = init.kind === 'copy' ? this.ex(init.e) : E(null, {k:'init', items: init.items.map(x => this.ex(x))});
        if(e.t.k === 'init'){ const cs = e.t.items.map(i => i.t.k === 'init' ? this.fromInit(i, t.of, node) : this.convertCopy(i, t.of, node)); const n = t.n === null ? cs.length : t.n; while(cs.length < n) cs.push(this.defVal(t.of)); return `[${cs.join(', ')}]`; }
        return e.c;
      }
      return this.defVal(t);
    }
    if(t.k === 'std') return this.stdInit(t, init, node);
    return this.defVal(t);
  },
  convertDirect(a, t, node){ return this.convertCopy(a, t, node); },
  // ---------- calls ----------
  pickOverload(cands, args, node, what){
    let best = null, bs = Infinity, amb = false;
    for(const f of cands){
      const ps = f.params; const min = ps.filter(p => !p.def).length;
      if(args.length < min || args.length > ps.length) continue;
      let s = 0;
      for(let i = 0; i < args.length; i++){
        const pt = ps[i].t; let sc = this.score(args[i], pt);
        if(sc >= 100){ s = Infinity; break; }
        if(pt.k === 'ref' && pt.rv){ if(!args[i].rv) { s = Infinity; break; } } else if(pt.k === 'ref' && pt.c && args[i].rv && args[i].t.k === 'cls') sc += 0.5;
        else if(pt.k === 'ref' && !pt.c && !pt.rv && isPrim(pt.to) && !args[i].lv){ s = Infinity; break; }
        s += sc;
      }
      if(s < bs){ bs = s; best = f; amb = false; } else if(s === bs && s !== Infinity) amb = true;
    }
    if(!best){
      const an = args.map(a => a.t.k === 'init' ? '{...}' : tname(unref(a.t))).join(', ');
      this.err(`no matching function for call to '${what}(${an})'`, node);
    }
    return best;
  },
  prepArgs(f, args, node){
    const out = [];
    f.params.forEach((p, i) => {
      if(i < args.length){ out.push(this.convertArg(p.t, args[i], node)); return; }
      if(!p.def) this.err(`too few arguments to function '${f.name}'`, node);
      const sv = this.fn; // default args are compiled in the caller's context
      out.push(this.convertArg(p.t, this.ex(p.def), node));
    });
    return out;
  },
  convertArg(pt, a, node){
    if(pt.k === 'ref'){
      const tgt = pt.to;
      if(isPrim(tgt) && !pt.c && !pt.rv){ if(a.lv) return this.refOf(a.lv, node); return `new $P([${this.convert(a, tgt, node)}], 0)`; }
      if(isPrim(tgt)) return this.convert(a, tgt, node);
      if(a.t.k === 'init') return this.fromInit(a, tgt, node);
      const at = unref(a.t);
      if(tgt.k === 'cls' && !(at.k === 'cls' && (at.c === tgt.c || this.isBase(tgt.c, at.c)))) return this.convert(a, tgt, node);
      return this.convert(a, tgt, node);
    }
    return this.convertCopy(a, pt, node);
  },
  callMethodCode(m, objCode, argCodes){
    if(m.stat) return `${m.js}(${argCodes.join(', ')})`;
    if(m.virt && !m.noVirt) return `${objCode}[${JSON.stringify(m.key)}](${argCodes.join(', ')})`;
    return `${m.js}(${[objCode].concat(argCodes).join(', ')})`;
  },
  retEx(f, c, node){
    this.ensureRet(f); const r = f.ret;
    if(r.k === 'ref'){ const t = r.to; if(isPrim(t)){ const lv = {mode:'pv', o:c}; return {c: `${c}.v`, t, lv}; } return {c, t, lv:true}; }
    return {c, t: r, rv:true};
  },
  userCall(f, objCode, argEx, node, noVirt){
    const codes = this.prepArgs(f, argEx, node);
    if(noVirt) f = Object.assign(Object.create(Object.getPrototypeOf(f)), f, {noVirt:true});
    return this.retEx(f, this.callMethodCode(f, objCode, codes), node);
  },
  ctorCall(ci, args, node){
    this.fillClass(ci);
    if(ci.abstract && node) this.err(`invalid new-expression of abstract class type '${ci.name}'`, node);
    const f = this.pickOverload(ci.ctors.filter(c => !c.deleted), args, node, ci.name);
    const codes = this.prepArgs(f, args, node);
    return `${f.js}(new ${ci.js}()${codes.map(c => ', ' + c).join('')})`;
  },
  ctorEx(n){
    if(n.type.k === 'dep' && n.type.base && n.type.base.name === 'numeric_limits'){
      const t = this.rt({k:'name', name: n.type.base.args[0].name, args: n.type.base.args[0].args});
      const m = n.type.mem; let c;
      const w = {int:[-2147483648, 2147483647], uint:[0, 4294967295], char:[-128, 127], uchar:[0,255], short:[-32768,32767], ushort:[0,65535], long:[-9223372036854775808, 9223372036854775807], ulong:[0, 18446744073709551615], size:[0, 18446744073709551615]};
      if(isFlt(t)){ const dbl = t.n === 'double'; c = {max: dbl ? 'Number.MAX_VALUE' : '3.4028234663852886e+38', min: dbl ? '2.2250738585072014e-308' : '1.1754943508222875e-38', lowest: dbl ? '(-Number.MAX_VALUE)' : '(-3.4028234663852886e+38)', epsilon: dbl ? 'Number.EPSILON' : '1.1920928955078125e-7', infinity: 'Infinity', quiet_NaN: 'NaN'}[m]; }
      else c = String({max: w[t.n][1], min: w[t.n][0], lowest: w[t.n][0]}[m]);
      if(c === undefined) this.err(`'numeric_limits::${m}' is not supported`, n);
      return E(c, t, {rv:true});
    }
    const t = this.rt(n.type);
    const code = this.initCode(t, n.brace ? {kind:'brace', items:n.args} : {kind:'ctor', args:n.args}, n);
    if(t.k === 'n' && n.args.length === 1){ const a = this.ex(n.args[0]); return E(this.castCode(a, t, n), t, {rv:true}); }
    return E(code, t, {rv:true});
  },
});
