class Var { constructor(o){ Object.assign(this, o); } }
Object.assign(Gen.prototype, {
  pushScope(){ this.sc.push(new Map()); },
  popScope(){ this.sc.pop(); },
  lookup(name){ for(let i = this.sc.length - 1; i >= 0; i--){ const v = this.sc[i].get(name); if(v) return v; } return null; },
  declVar(name, t, o){
    const js = o && o.js || jsName(name);
    const v = new Var(Object.assign({name, t, js, ref: false, box: false}, o)); this.sc[this.sc.length - 1].set(name, v); return v;
  },
  varLv(v){
    if(v.global) return v.box ? {mode:'idx', o: v.js, k:'0'} : {mode:'var', name: v.js};
    if(v.ref) return {mode:'pv', o: v.js};
    if(v.box) return {mode:'idx', o: v.js, k:'0'};
    return {mode:'var', name: v.js};
  },
  needsDtor(t){
    switch(t.k){
      case 'cls': return this.clsDtor(t.c);
      case 'std': return t.n === 'unique_ptr' || t.n === 'shared_ptr';
      case 'arr': return this.needsDtor(t.of);
    }
    return false;
  },
  clsDtor(ci){
    if(ci.nd !== undefined) return ci.nd;
    ci.nd = false;
    ci.nd = !!ci.dtor || ci.bases.some(b => this.clsDtor(b.c)) || ci.fields.some(f => this.needsDtor(f.t));
    return ci.nd;
  },
  dtorCode(t, c){   // statement code destroying value c of type t
    switch(t.k){
      case 'cls': { const ci = t.c; if(!this.clsDtor(ci)) return ''; return this.isVirtDtor(ci) ? `${c}.$D()` : `${ci.js}$D(${c})`; }
      case 'std': return t.n === 'unique_ptr' ? `$ufree(${c}, ${t.a[0].k === 'cls' && this.clsDtor(t.a[0].c) ? this.dtorFn(t.a[0]) : 'null'})` : `$sfree(${c}, ${t.a[0].k === 'cls' && this.clsDtor(t.a[0].c) ? this.dtorFn(t.a[0]) : 'null'})`;
      case 'arr': { const d = this.dtorCode(t.of, '$e'); return d ? `for(const $e of ${c}) ${d};` : ''; }
    }
    return '';
  },
  dtorFn(t){ return `(x=>${this.dtorCode(t, 'x')})`; },
  isVirtDtor(ci){ if(ci.dtor && ci.dtor.virt) return true; return ci.bases.some(b => this.isVirtDtor(b.c)); },
  // ---------- functions ----------
  genFn(f){
    if(f.done) return; f.done = true;
    if(f.implicit) return this.genImplicit(f);
    if(f.deleted) return;
    if(!f.ast || !f.ast.body){ if(f.pure) return; if(f.isCtor && f.ast && f.ast.dflt){ f.implicit = true; f.done = false; return this.genFn(f); }
      this.funcOut.push(`function ${f.js}(){ $undef(${JSON.stringify((f.cls ? f.cls.name + '::' : '') + f.name)}); }`); return; }
    const saveFn = this.fn, saveSc = this.sc, saveCls = this.curClass;
    let boxed = new Set(), code;
    for(let pass = 0; pass < 3; pass++){
      this.fn = {f, cls: f.cls, ret: f.ret, env: f.env || {}, temps: new Set(), tn: 0, boxed, needBox: new Set(), name: f.name, line: f.line};
      this.sc = [new Map()]; this.curClass = f.cls; this.line = f.line || this.line;
      const ps = [];
      if(f.cls && !f.stat) ps.push('$this');
      const pre = [];
      f.params.forEach((p, i) => {
        const nm = p.name || '$p' + i; const t = p.t;
        const isRef = t.k === 'ref' && isPrim(t.to) && !t.c && !t.rv;
        const v = this.declVar(p.name || '$p' + i, t.k === 'ref' ? t.to : t, {ref: isRef, param: true, js: jsName(nm)});
        const key = f.ast.params && f.ast.params[i] || p; 
        if(!isRef && isPrim(unref(t)) && boxed.has(key)){ v.box = true; pre.push(`${v.js} = [${v.js}];`); }
        v.key = key; v.isParamObj = true;
        ps.push(jsName(nm));
        if(t.k !== 'ref' && this.needsDtor(t)) v.cleanup = true;
      });
      this.fn.paramVars = [...this.sc[0].values()];
      let body;
      if(f.isCtor) body = this.ctorBody(f);
      else if(f.isDtor) body = this.dtorBody(f);
      else body = this.blockBody(f.ast.body.body, true);
      if(this.fn.needBox.size && pass < 2){ for(const k of this.fn.needBox) boxed.add(k); continue; }
      const temps = this.fn.temps.size ? `let ${[...this.fn.temps].join(',')};` : '';
      code = `function ${f.js}(${ps.join(', ')}){ ${pre.join(' ')} ${temps}\n${body}\n}`;
      if(f.ret.k === 'auto'){ f.ret = this.fn.inferred || TY.void; }
      break;
    }
    this.funcOut.push(code);
    if(f.virt && !f.stat) this.protoOut.push(`${f.cls.js}.prototype[${JSON.stringify(f.key)}] = function(${f.params.map((p, i) => '$a' + i).join(',')}){ return ${f.js}(this${f.params.map((p, i) => ', $a' + i).join('')}); };`);
    this.fn = saveFn; this.sc = saveSc; this.curClass = saveCls;
  },
  ensureRet(f){ if(f.ret.k === 'auto' && !f.done) this.genFn(f); if(f.ret.k === 'auto') this.err(`use of '${f.name}' before deduction of 'auto'`); },
  // statements with RAII cleanup: remainder of the block goes inside try/finally
  blockBody(list, isFn){
    this.pushScope();
    if(isFn && this.fn.paramVars) for(const v of this.fn.paramVars) if(v.cleanup) this.sc[this.sc.length - 1].set('$cl$' + v.name, v);
    const code = this.stmts(list, 0, isFn);
    this.popScope();
    return code;
  },
  stmts(list, i, isFn){
    let out = '';
    const top = this.sc[this.sc.length - 1];
    // parameter cleanups wrap the whole function body
    if(isFn && i === 0){
      const cl = [...top.entries()].filter(([k, v]) => k.startsWith('$cl$')).map(([k, v]) => v);
      if(cl.length){ top.forEach((v, k) => { if(k.startsWith('$cl$')) top.delete(k); });
        const inner = this.stmts(list, 0, false); return `try {\n${inner}\n} finally {\n${cl.reverse().map(v => `if(${v.js} !== null) ${this.dtorCode(v.t, v.js)};`).join('\n')}\n}`; }
    }
    for(; i < list.length; i++){
      const s = list[i];
      const before = new Set(top.values());
      out += this.stmt(s) + '\n';
      const added = [...top.values()].filter(v => !before.has(v) && v.cleanup);
      if(added.length){
        const rest = this.stmts(list, i + 1, false);
        const fin = added.reverse().map(v => { const c = v.ref ? v.js + '.v' : v.js; return `if(${this.varRead(v)} !== null) ${this.dtorCode(v.t, this.varRead(v))};`; }).join('\n');
        return out + `try {\n${rest}\n} finally {\n${fin}\n}`;
      }
    }
    return out;
  },
  varRead(v){ const lv = this.varLv(v); return this.lvGet(lv); },
  block(n){ return `{\n${this.blockBody(n.body)}\n}`; },
  body(n){ if(n.s === 'block') return this.block(n); this.pushScope(); const c = this.stmts([n], 0); this.popScope(); return `{\n${c}\n}`; },
  tick(){ return this.o.ticks ? '$tick();' : ''; },
  stmt(n){
    this.line = n.line || this.line;
    switch(n.s){
      case 'empty': return ';';
      case 'block': return this.block(n);
      case 'expr': return this.exprStmt(n.x) + ';';
      case 'decl': return this.declStmt(n);
      case 'alias': this.aliases.set(n.name, {type:n.type, env: this.fn && this.fn.env}); return '';
      case 'localdef': { const items = [].concat(n.d); this.declare(items, false); return ''; }
      case 'if': {
        let pre = '', post = '';
        this.pushScope();
        if(n.init){ pre = this.stmt(n.init) + '\n'; }
        const c = this.cond(n.c);
        const code = `if(${c}) ${this.body(n.a)}` + (n.b ? ` else ${this.body(n.b)}` : '');
        this.popScope();
        return n.init ? `{\n${pre}${code}\n}` : code;
      }
      case 'while': return `while(${this.cond(n.c)}) {${this.tick()}\n${this.bodyInner(n.body)}\n}`;
      case 'do': return `do {${this.tick()}\n${this.bodyInner(n.body)}\n} while(${this.cond(n.c)});`;
      case 'for': return this.forStmt(n);
      case 'rfor': return this.rforStmt(n);
      case 'return': return this.retStmt(n);
      case 'break': return 'break;';
      case 'continue': return 'continue;';
      case 'switch': return this.switchStmt(n);
      case 'try': return this.tryStmt(n);
    }
    this.err('unsupported statement', n);
  },
  bodyInner(n){ this.pushScope(); const c = n.s === 'block' ? this.blockBody(n.body) : this.stmts([n], 0); this.popScope(); return c; },
  exprStmt(x){
    this.discard = true;
    const r = this.ex(x); this.discard = false;
    // discarded temporary object with a destructor
    if(r.rv && r.t.k === 'cls' && this.clsDtor(r.t.c) && (x.e === 'ctor' || x.e === 'call')) return this.dtorCode(r.t, r.c);
    return r.c;
  },
  forStmt(n){
    this.pushScope();
    let init = '', pre = '';
    if(n.init){
      if(n.init.s === 'decl' && n.init.decls.length && n.init.decls.every(d => d.name && d.init && d.init.kind === 'copy' || !d.init)){
        const sv = this.declStmt(n.init); // "let x = ...;"
        if(/^let [^;]*;$/.test(sv.trim()) && !sv.includes('\n')) init = sv.trim().slice(0, -1); else pre = sv;
      } else pre = n.init.s === 'decl' ? this.declStmt(n.init) : this.exprStmt(n.init.x) + ';';
    }
    const c = n.c ? this.cond(n.c) : '';
    const step = n.step ? this.exprStmt(n.step) : '';
    const body = this.bodyInner(n.body);
    this.popScope();
    const loop = `for(${init}; ${c}; ${step}) {${this.tick()}\n${body}\n}`;
    return pre ? `{\n${pre}\n${loop}\n}` : loop;
  },
  rforStmt(n){
    this.pushScope();
    const r = this.ex(n.range); let rt = unref(r.t);
    const id = this.uid++, A = `$a${id}`, I = `$i${id}`;
    let head, elemT, elemCode, elemLv = null, post = '';
    if(rt.k === 'str'){ head = `const ${A} = ${r.c};`; elemT = TY.char; elemCode = `${A}.charCodeAt(${I})`; }
    else if(rt.k === 'arr'){ head = `const ${A} = ${r.c};`; elemT = rt.of; elemCode = `${A}[${I}]`; elemLv = {mode:'idx', o:A, k:I}; }
    else if(rt.k === 'std' && ['vector','set','array','queue'].includes(rt.n) && rt.n !== 'queue'){ head = `const ${A} = ${r.c}.a;`; elemT = rt.a[0]; elemCode = `${A}[${I}]`; elemLv = {mode:'idx', o:A, k:I}; }
    else if(rt.k === 'std' && rt.n === 'map'){ head = `const ${A} = ${r.c}.a;`; elemT = {k:'std', n:'pair', a:rt.a}; elemCode = `${A}[${I}]`; }
    else if(rt.k === 'init'){ head = `const ${A} = [${rt.items.map(x => x.c).join(',')}];`; elemT = rt.items.length ? rt.items[0].t : TY.int; elemCode = `${A}[${I}]`; }
    else this.err(`range-based 'for' needs a container, not '${tname(rt)}'`, n);
    let decl = '';
    const dt = n.type.k === 'auto' ? {k:'auto'} : this.rt(n.type);
    let declared = dt; if(declared.k === 'auto') declared = elemT; const byRef = dt.k === 'ref' || (n.type.k === 'ref');
    if(n.bind){
      // structured binding over pair
      const names = n.bind; const pt = unref(elemT);
      const f = pt.k === 'std' && pt.n === 'pair' ? [pt.a[0], pt.a[1]] : null; if(!f) this.err('structured binding needs a pair', n);
      const tp = `$p${id}`; decl = `const ${tp} = ${elemCode};`;
      ['first','second'].forEach((fld, i) => { const v = this.declVar(names[i], f[i], {}); decl += `let ${v.js} = ${tp}.${fld};`; });
    } else {
      const bt = unref(dt.k === 'auto' ? elemT : dt);
      const isRefT = n.type.k === 'ref' || (dt.k === 'ref');
      const tt = bt.k === 'auto' ? elemT : bt;
      if(isRefT && rt.k === 'str' && !dt.c && r.lv){ const v = this.declVar(n.name, tt, {}); decl = `let ${v.js} = ${elemCode};`; post = this.lvSet(r.lv, `$setc(${this.lvGet(r.lv)}, ${I}, ${v.js})`) + ';'; }
      else if(isRefT && isPrim(tt) && elemLv && !dt.c){ const v = this.declVar(n.name, tt, {ref:true}); decl = `const ${v.js} = new $P(${A},${I});`; }
      else if(isRefT || !needCopy(tt)){ const v = this.declVar(n.name, tt, {}); decl = `let ${v.js} = ${isPrim(tt) && !isPrim(elemT) ? elemCode : this.convert({c:elemCode, t:elemT, lv:true}, tt, n)};`; }
      else { const v = this.declVar(n.name, tt, {}); decl = `let ${v.js} = ${this.copyCode(this.convert({c:elemCode, t:elemT, lv:true}, tt, n), tt)};`; }
    }
    const body = this.bodyInner(n.body); this.popScope();
    return `{ ${head}\nfor(let ${I} = 0; ${I} < ${A}.length; ${I}++){${this.tick()}\n${decl}\n${post ? `try {\n${body}\n} finally { ${post} }` : body}\n} }`;
  },
  switchStmt(n){
    const c = this.ex(n.c); let cc = c.c; if(c.t.k === 'n' && c.t.n === 'bool') cc = `(${cc}?1:0)`;
    let out = `switch(${cc}){\n`;
    for(const cs of n.cases){
      out += cs.v ? `case ${this.constInt(cs.v, this.fn.env)}: ` : 'default: ';
      this.pushScope(); out += `{\n${this.stmts(cs.body, 0)}\n}\n`; this.popScope();
    }
    return out + '}';
  },
  tryStmt(n){
    const body = this.block(n.body);
    let out = `try ${body}`;
    if(n.catches.length){
      const ev = '$e' + (this.uid++);
      out += ` catch(${ev}){ if(!(${ev} instanceof $Ex)) throw ${ev};\n`;
      let first = true, hasAll = false;
      for(const c of n.catches){
        this.pushScope();
        const saveC = this.fn.catchVar; this.fn.catchVar = ev;
        let cond, decl = '';
        if(!c.type){ cond = 'true'; hasAll = true; }
        else {
          const t = this.rt(c.type); const ct = unref(t);
          if(ct.k === 'cls') cond = `$isa(${ev}.x, ${JSON.stringify(ct.c.name)})`;
          else if(ct.k === 'str') cond = `${ev}.t === 'str'`;
          else if(ct.k === 'n') cond = `${ev}.t === ${JSON.stringify(ct.n === 'double' || ct.n === 'float' ? 'double' : ct.n === 'bool' ? 'bool' : ct.n === 'char' ? 'char' : 'int')}`;
          else cond = `${ev}.t === 'ptr'`;
          if(c.name){ const v = this.declVar(c.name, ct, {}); decl = `let ${v.js} = ${ev}.x;`; }
        }
        out += `${first ? '' : ' else '}if(${cond}) {\n${decl}\n${this.stmts(c.body.body, 0)}\n}`;
        first = false; this.fn.catchVar = saveC; this.popScope();
      }
      if(!hasAll) out += ` else throw ${ev};`;
      out += '\n}';
    }
    return out;
  },
  retStmt(n){
    const R = this.fn.ret;
    if(!n.x){ return this.fn.f && this.fn.f.isCtor ? 'return $this;' : 'return;'; }
    if(R.k === 'void' && !this.fn.lamAuto) { const r = this.ex(n.x); return r.c + '; return;'; }
    const r = n.x.e === 'initlist' ? this.ex(n.x) : this.ex(n.x);
    if(R.k === 'auto'){
      const t = r.t.k === 'ref' ? r.t.to : r.t;
      this.fn.inferred = this.fn.inferred || (t.k === 'null' ? TY.void : (t.k === 'init' ? {k:'std', n:'vector', a:[t.items[0] ? t.items[0].t : TY.int]} : t));
      this.fn.ret = this.fn.inferred; if(this.fn.f && this.fn.f.ret.k === 'auto') this.fn.f.ret = this.fn.inferred;
      return `return ${this.convert(r, this.fn.inferred, n)};`;
    }
    if(R.k === 'ref'){
      const tgt = R.to;
      if(isPrim(tgt)){ if(!r.lv) return `return ${this.convert(r, tgt, n)};`; return `return ${this.refOf(r.lv, n)};`; }
      return `return ${this.convert(r, tgt, n)};`;
    }
    // returning a local object: moved out (no copy, no destructor)
    if(n.x.e === 'id'){ const v = this.lookup(n.x.name); if(v && !v.global && !v.ref && !v.param && needCopy(R) && sameT(v.t, R)){ if(v.cleanup){ const rr = this.varRead(v); return `{ const $r = ${rr}; ${this.lvSet(this.varLv(v), 'null')}; return $r; }`; } return `return ${v.js};`; } }
    const code = this.convert(r, R, n);
    return `return ${needCopy(R) && !r.rv ? this.copyCode(code, R) : code};`;
  },
  // ---------- declarations ----------
  declStmt(n){
    let out = '';
    for(const d of n.decls) out += this.oneDecl(d, n) + '\n';
    return out.trim();
  },
  oneDecl(d, n){
    this.line = d.line || this.line;
    if(d.bind){
      const r = this.ex(d.init.e); const pt = unref(r.t);
      const tmp = '$b' + (this.uid++);
      let out = `const ${tmp} = ${r.c};`;
      if(pt.k === 'std' && pt.n === 'pair'){ d.bind.forEach((nm, i) => { const v = this.declVar(nm, pt.a[i], {}); out += `let ${v.js} = ${tmp}.${i ? 'second' : 'first'};`; }); }
      else if(pt.k === 'cls'){ const fs = this.allFields(pt.c); d.bind.forEach((nm, i) => { const v = this.declVar(nm, fs[i].t, {}); out += `let ${v.js} = ${tmp}.${fs[i].name};`; }); }
      else this.err('cannot decompose this type in a structured binding', d);
      return out;
    }
    let t = this.rt(d.type);
    const isStatic = n && n.stat;
    // reference variables
    if(t.k === 'ref'){
      if(!d.init || d.init.kind !== 'copy') this.err(`'${d.name}' declared as reference but not initialized`, d);
      const r = this.ex(d.init.e); const tgt = t.to.k === 'auto' ? unref(r.t) : t.to;
      if(isPrim(tgt) && !t.c){
        if(!r.lv) this.err(`cannot bind non-const lvalue reference of type '${tname(tgt)}&' to an rvalue`, d);
        const v = this.declVar(d.name, tgt, {ref: true}); return `const ${v.js} = ${this.refOf(r.lv, d)};`;
      }
      const v = this.declVar(d.name, tgt, {});
      return `const ${v.js} = ${isPrim(tgt) ? this.convert(r, tgt, d) : this.convert(r, tgt, d)};`;
    }
    if(t.k === 'auto'){
      if(!d.init) this.err(`declaration of 'auto ${d.name}' has no initializer`, d);
      let src;
      if(d.init.kind === 'copy') src = this.ex(d.init.e); else if(d.init.kind === 'ctor' && d.init.args.length === 1) src = this.ex(d.init.args[0]); else if(d.init.kind === 'brace' && d.init.items.length === 1) src = this.ex(d.init.items[0]); else this.err('unable to deduce type from initializer', d);
      t = unref(src.t); if(t.k === 'init') t = {k:'std', n:'vector', a:[t.items[0] ? t.items[0].t : TY.int]};
      const v = this.declVar(d.name, t, {});
      const code = this.convert(src, t, d);
      if(this.needsDtor(t)) v.cleanup = true;
      return `let ${v.js} = ${needCopy(t) && !src.rv ? this.copyCode(code, t) : code};`;
    }
    if(t.k === 'arr' && t.n === null){ if(d.init && d.init.items) t = {k:'arr', of:t.of, n:d.init.items.length}; else if(d.init && d.init.kind === 'copy' && d.init.e.e === 'initlist') t = {k:'arr', of:t.of, n:d.init.e.items.length}; else this.err(`storage size of '${d.name}' isn't known`, d); }
    if(t.k === 'str' && t.chararr && d.init && d.init.kind === 'copy' && d.init.e.e === 'initlist') t = TY.str;
    if(t.k === 'cls' && t.c.abstract) this.err(`cannot declare variable '${d.name}' to be of abstract type '${t.c.name}'`, d);
    const nm = d.name;
    let preV = null; if(t.k === 'fn' && !isStatic) preV = this.declVar(nm, t, {});
    const init = this.initCode(t, d.init, d);
    if(isStatic){ // function-local static: lives in a global slot
      const gjs = '$s' + (this.uid++) + '_' + nm; const v = this.declVar(nm, t, {js: gjs, global: true, box: isPrim(t)});
      this.statics = this.statics || []; this.statics.push(`let ${gjs} = ${isPrim(t) ? '[' + init + ']' : init};`);
      return '';
    }
    const v = preV || this.declVar(nm, t, {});
    if(this.fn && this.fn.boxed.has(d)){ v.box = true; v.key = d; }
    v.key = d;
    if(this.needsDtor(t)) v.cleanup = true;
    return `let ${v.js} = ${v.box ? '[' + init + ']' : init};`;
  },
  allFields(ci){ const out = []; for(const b of ci.bases) out.push(...this.allFields(b.c).filter(f => !out.some(o => o.name === f.name))); out.push(...ci.fields); return out; },
});
const needCopy = t => !isPrim(t) && t.k !== 'void';
