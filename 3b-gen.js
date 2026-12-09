
class ClassInfo { constructor(name, ast, env){ this.name = name; this.ast = ast; this.env = env || {}; this.js = 'C_' + safeId(name.replace(/[<>, ]/g, '_')); this.bases = []; this.fields = []; this.methods = new Map(); this.ctors = []; this.dtor = null; this.filled = false; this.statics = new Map(); } }
const SELF = Symbol('self');
class Gen {
  constructor(opts){
    this.o = opts || {}; this.classes = new Map(); this.ctmpl = new Map(); this.funcs = new Map(); this.ftmpl = new Map(); this.globals = new Map();
    this.aliases = new Map(); this.enums = new Map(); this.econst = new Map(); this.classOrder = []; this.funcOut = []; this.queue = []; this.inits = []; this.protoOut = [];
    this.uid = 0; this.sc = []; this.fn = null; this.line = 0; this.dtorGlobals = []; this.instKeys = new Map(); this.anonN = 0;
  }
  err(m, n){ throw new CError(m, (n && n.line) || this.line); }
  tmp(){ const t = '$t' + (this.fn ? this.fn.tn++ : this.uid++); if(this.fn) this.fn.temps.add(t); return t; }
  // ---------- type resolution ----------
  rt(a, env){
    env = env || (this.fn && this.fn.env) || {};
    switch(a.k){
      case 'auto': return {k:'auto'};
      case 'decltype': { const sv = this.fn && this.fn.code; const r = this.ex(a.e); return unref(r.t); }
      case 'ptr': { const to = this.rt(a.to, env); if(to.k === 'n' && to.n === 'char') return TY.str; return {k:'ptr', to}; }
      case 'ref': { const to = this.rt(a.to, env); return {k:'ref', to, c: !!(a.to.c || (a.to.k === 'name' && a.to.c)), rv: !!a.rv}; }
      case 'arr': { const of = this.rt(a.of, env); if(of.k === 'n' && of.n === 'char') return Object.assign({}, TY.str, {chararr: true}); const n = a.n ? this.constInt(a.n, env) : null; return {k:'arr', of, n}; }
      case 'fn': return {k:'fn', ret: this.rt(a.ret, env), params: a.params.map(p => this.rt(p, env))};
      case 'dep': { const b = this.rt(a.base, env); return this.depType(b, a.mem); }
      case 'name': return this.nameType(a, env);
    }
    this.err('bad type');
  }
  depType(b, mem){
    if(mem === 'size_type') return TY.size;
    if(b.k === 'std'){
      if(mem === 'iterator' || mem === 'const_iterator' || mem === 'reverse_iterator') return {k:'ptr', to: b.n === 'map' || b.n === 'multimap' || b.n === 'unordered_map' ? {k:'std', n:'pair', a:b.a} : b.a[0]};
      if(mem === 'value_type') return b.n === 'map' || b.n === 'unordered_map' ? {k:'std', n:'pair', a:b.a} : b.a[0];
    }
    if(b.k === 'str'){ if(mem === 'iterator' || mem === 'const_iterator') return {k:'ptr', to:TY.char}; if(mem === 'value_type') return TY.char; }
    if(b.k === 'cls'){ const n = b.c.name + '::' + mem; if(this.classes.has(n)) return {k:'cls', c:this.classes.get(n)}; if(this.enums.has(n)) return this.enumType(n); }
    this.err(`'${tname(b)}::${mem}' is not a type`);
  }
  enumType(n){ return {k:'n', n:'int', e:n}; }
  nameType(a, env){
    const nm = a.name;
    if(env[nm] !== undefined){ const v = env[nm]; if(v === SELF) return {k:'cls', c: env.$self}; return v; }
    if(this.fn && this.fn.env && nm in this.fn.env && env !== this.fn.env){ const v = this.fn.env[nm]; if(v.k) return v; }
    if(TY[nm] && TY[nm].k !== 'null' && nm !== 'str') return TY[nm];
    if(nm === 'string') return TY.str;
    if(ALIAS[nm]) return TY[ALIAS[nm]];
    const al = this.aliases.get(nm); if(al) return this.rt(al.type, al.env || {});
    if(this.classes.has(nm) && !this.ctmpl.has(nm)){ const c = this.classes.get(nm); this.fillClass(c); return {k:'cls', c}; }
    if(this.ctmpl.has(nm)) return {k:'cls', c: this.instantiate(nm, a.args ? a.args.map(x => this.targ(x, env)) : [], a)};
    if(this.enums.has(nm)) return this.enumType(nm);
    if(this.curClass && this.classes.has(this.curClass.name + '::' + nm)) return this.nameType({name: this.curClass.name + '::' + nm, args: null}, env);
    if(env.$self && env.$self.name === nm) return {k:'cls', c: env.$self};
    const args = a.args ? a.args.map(x => this.targ(x, env)) : [];
    const T = x => { if(!x) this.err(`wrong number of template arguments for '${nm}'`, a); return x; };
    switch(nm){
      case 'vector': case 'list': case 'deque': case 'set': case 'multiset': case 'unordered_set': case 'stack': case 'queue': case 'initializer_list': case 'unique_ptr': case 'shared_ptr': case 'weak_ptr':
        return {k:'std', n: nm === 'multiset' || nm === 'unordered_set' ? 'set' : nm === 'list' || nm === 'deque' ? 'vector' : nm === 'initializer_list' ? 'vector' : nm === 'weak_ptr' ? 'shared_ptr' : nm, a:[T(args[0])], keep: nm};
      case 'priority_queue': return {k:'std', n:'priority_queue', a:[T(args[0])], min: !!(a.args[2] && a.args[2].k === 'name' && a.args[2].name === 'greater')};
      case 'array': return {k:'std', n:'array', a:[T(args[0])], len: args[1] && args[1].k === 'val' ? args[1].v : 0};
      case 'map': case 'multimap': case 'unordered_map': return {k:'std', n:'map', a:[T(args[0]), T(args[1])]};
      case 'pair': return {k:'std', n:'pair', a:[T(args[0]), T(args[1])]};
      case 'function': return args[0];
      case 'ostream': case 'ostringstream': case 'ofstream': return {k:'std', n:'ostream', a:[]};
      case 'istream': case 'ifstream': return {k:'std', n:'istream', a:[]};
      case 'istringstream': return {k:'std', n:'istringstream', a:[]};
      case 'stringstream': return {k:'std', n:'stringstream', a:[]};
      case 'less': case 'greater': return {k:'std', n:'cmpobj', a:[T(args[0] || TY.int)], gt: nm === 'greater'};
      case 'nullptr_t': return TY.null;
    }
    this.err(`'${nm}' does not name a type`, a);
  }
  targ(x, env){ if(x.k === 'val'){ return {val: this.constInt(x.e, env)}; } const t = this.rt(x, env); return t; }
  constInt(e, env){
    if(e.e === 'num') return e.v;
    if(e.e === 'id' && env && env[e.name] && env[e.name].val !== undefined) return env[e.name].val;
    if(e.e === 'id' && this.econst.has(e.name)) return this.econst.get(e.name);
    if(e.e === 'id' && this.globals.has(e.name)){ const g = this.globals.get(e.name); if(g.cv !== undefined) return g.cv; }
    if(e.e === 'paren') return this.constInt(e.x, env);
    if(e.e === 'un' && e.op === '-') return -this.constInt(e.x, env);
    if(e.e === 'bin'){ const a = this.constInt(e.l, env), b = this.constInt(e.r, env);
      switch(e.op){ case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return Math.trunc(a / b); case '%': return a % b; case '<<': return a << b; } }
    if(e.e === 'chr') return e.v;
    if(e.e === 'sizeof') return 4;
    // fall back: evaluate generically
    const r = this.ex(e); try { return Function('return ' + r.c)(); } catch(x){ this.err('array bound is not an integer constant', e); }
  }
  // ---------- class templates ----------
  instantiate(name, args, node){
    const ct = this.ctmpl.get(name), tp = ct.ast.tp;
    const env = {}; let ai = 0;
    for(const p of tp){
      let v = args[ai++];
      if(v === undefined){ if(p.def){ v = p.type ? this.rt(p.def, env) : {val: this.constInt(p.def, env)}; } else this.err(`wrong number of template arguments (${args.length}) for '${name}'`, node); }
      env[p.name] = v;
    }
    const key = name + '<' + tp.map(p => { const v = env[p.name]; return v.val !== undefined ? v.val : tname(v); }).join(',') + '>';
    if(this.classes.has(key)) return this.classes.get(key);
    const ci = new ClassInfo(key, ct.ast, env); ci.tmplName = name; env.$self = ci; ci.js = 'C_' + safeId(key.replace(/[^A-Za-z0-9_]/g, '_')) + '_' + (this.uid++);
    this.classes.set(key, ci); this.classOrder.push(ci); this.fillClass(ci);
    return ci;
  }
  // ---------- declaration pass ----------
  declare(items, isLib){
    const classes = [];
    for(const d of items){
      switch(d.k){
        case 'class':
          if(d.tp){ this.ctmpl.set(d.name, {ast: d}); this.classes.set(d.name, new ClassInfo(d.name, d)); }
          else { const ci = new ClassInfo(d.name, d); ci.lib = isLib; this.classes.set(d.name, ci); this.classOrder.push(ci); classes.push(ci); }
          this.declNested(d, classes, isLib);
          break;
        case 'fwd': break;
        case 'enum': this.declEnum(d); break;
        case 'alias': this.aliases.set(d.name, d); break;
      }
    }
    for(const ci of classes) this.fillClass(ci);
    for(const d of items){
      if(d.k === 'func') this.declFunc(d);
      else if(d.k === 'var') this.declGlobal(d);
    }
  }
  declNested(d, classes, isLib){
    for(const n of d.nested || []){
      if(n.k === 'class'){ const nm = d.name + '::' + n.name; const ci = new ClassInfo(nm, n); ci.lib = isLib; this.classes.set(nm, ci); if(!this.classes.has(n.name)) this.classes.set(n.name, ci); this.classOrder.push(ci); classes.push(ci); }
      else if(n.k === 'enum'){ n.qname = d.name + '::' + n.name; this.declEnum(n, d.name); }
    }
  }
  declEnum(d, outer){
    const nm = d.name; this.enums.set(nm, d); if(outer) this.enums.set(outer + '::' + nm, d);
    let v = 0;
    for(const it of d.items){ if(it.v) v = this.constInt(it.v, {}); const key = d.scoped ? nm + '::' + it.name : it.name; this.econst.set(key, v); if(!d.scoped && outer) this.econst.set(outer + '::' + it.name, v); if(d.scoped) this.econst.set(nm + '::' + it.name, v); v++; }
    d.done = true;
  }
  fillClass(ci){
    if(ci.filled) return; ci.filled = true;
    const d = ci.ast; const env = ci.env; const prevC = this.curClass; this.curClass = ci;
    const sv = this.fn; this.fn = null;
    for(const b of d.bases){ const bt = this.rt(b.type, env); if(bt.k !== 'cls') this.err(`base type '${tname(bt)}' is not a class`, d); this.fillClass(bt.c); ci.bases.push({c: bt.c, virt: b.virt}); }
    for(const n of d.nested || []){ if(n.k === 'enum' && !n.done) this.declEnum(n, ci.name); }
    for(const m of d.members){
      if(m.k === 'var'){
        const t = this.rt(m.type, env);
        if(m.stat){ const g = {name: m.name, t, js: ci.js + '$' + m.name, cls: ci, init: m.init, ast: m, stat: true}; ci.statics.set(m.name, g); this.globals.set(ci.name + '::' + m.name, g); this.globalList = this.globalList || []; this.globalList.push(g);
          if(m.init && m.constexpr && m.init.kind === 'copy' && m.init.e.e === 'num') g.cv = m.init.e.v; }
        else ci.fields.push({name: m.name, t, init: m.init, ast: m});
      } else if(m.k === 'func') this.declMethod(ci, m, env);
    }
    const hasCtor = ci.ctors.some(c => !c.implicit);
    if(!ci.ctors.some(c => c.isDefaultLike())){ if(!hasCtor) this.addImplicitCtor(ci, []); }
    if(!ci.ctors.some(c => c.isCopy())) this.addImplicitCtor(ci, [{name:'o', t:{k:'ref', to:{k:'cls', c:ci}, c:true}}], true);
    // abstract?
    ci.abstract = this.pureLeft(ci).length > 0;
    this.curClass = prevC; this.fn = sv;
  }
  pureLeft(ci){
    const all = new Map();
    const walk = c => { for(const b of c.bases) walk(b.c); for(const [n, ms] of c.methods) for(const m of ms) if(m.virt && !m.stat) all.set(m.key, m); };
    walk(ci); return [...all.values()].filter(m => m.pure);
  }
  addImplicitCtor(ci, params, copy){
    const f = new FuncInfo(ci.name, ci); f.isCtor = true; f.implicit = true; f.params = params.map(p => Object.assign({def: null}, p)); f.ret = TY.void; f.key = 'c$' + f.params.map(p => tkey(p.t)).join('_'); f.js = ci.js + '$' + safeId(f.key); f.copy = copy; f.done = false;
    ci.ctors.push(f); this.queue.push(f); return f;
  }
  mkParams(ps, env){ return ps.filter(p => !p.variadic).map(p => ({name: p.name, t: this.rt(p.type, env), def: p.def})); }
  declMethod(ci, m, env){
    env = env || ci.env;
    if(m.tp && !ci.tmplMember){ /* member template: instantiate on demand */ ci.mtmpl = ci.mtmpl || []; ci.mtmpl.push(m); return; }
    const f = new FuncInfo(m.name, ci); f.ast = m; f.env = env; f.isCtor = m.isCtor; f.isDtor = m.isDtor; f.stat = m.stat; f.pure = m.pure; f.line = m.line;
    f.params = this.mkParams(m.params, env);
    f.ret = m.ret ? this.rt(m.ret, env) : (m.isCtor || m.isDtor ? TY.void : TY.void);
    if(m.name === 'operator conv') f.conv = f.ret;
    if(m.deleted) f.deleted = true;
    f.explicit = m.explicit;
    const pk = f.params.map(p => tkey(p.t)).join('_');
    if(m.isCtor){ f.key = 'c$' + pk; f.js = ci.js + '$' + safeId(f.key); if(m.dflt){ f.implicit = true; if(!f.params.length) f.params = []; } ci.ctors = ci.ctors.filter(c => !(c.key === f.key && c.implicit)); ci.ctors.push(f); }
    else if(m.isDtor){ f.key = 'D'; f.js = ci.js + '$D'; ci.dtor = f; f.virt = !!m.virt; }
    else {
      f.key = (m.name === 'operator conv' ? 'conv$' + tkey(f.ret) : safeId(m.name.replace(/^operator(.*)$/, (_, o) => OPNAME[o] ? 'op_' + OPNAME[o] : m.name))) + '$' + pk; f.js = ci.js + '$' + f.key;
      f.virt = !!m.virt || this.inheritsVirtual(ci, f.key);
      if(!ci.methods.has(m.name)) ci.methods.set(m.name, []);
      const list = ci.methods.get(m.name); const ex = list.findIndex(x => x.key === f.key); if(ex >= 0) list.splice(ex, 1);
      list.push(f);
    }
    if(m.body) this.queue.push(f); else f.needsBody = true;
    return f;
  }
  inheritsVirtual(ci, key){
    for(const b of ci.bases){ for(const [n, ms] of b.c.methods) for(const m of ms) if(m.key === key && m.virt) return true; if(this.inheritsVirtual(b.c, key)) return true; }
    return false;
  }
  declFunc(d){
    if(d.qual){   // out-of-class member definition
      const ci = this.classes.get(d.qual); if(!ci) this.err(`'${d.qual}' has not been declared`, d); this.fillClass(ci);
      const env = ci.env; const pk = this.mkParams(d.params, env).map(p => tkey(p.t)).join('_');
      let f;
      if(d.isCtor) f = ci.ctors.find(c => c.key === 'c$' + pk);
      else if(d.isDtor) f = ci.dtor;
      else f = (ci.methods.get(d.name) || []).find(m => m.key.endsWith('$' + pk));
      if(!f){ if(d.isDtor || d.isCtor || true) this.err(`no declaration matches '${d.qual}::${d.name}'`, d); }
      f.ast = Object.assign({}, f.ast || {}, {body: d.body, inits: d.inits, params: d.params.map((p, i) => Object.assign({}, p, {name: p.name}))}); f.env = env; f.needsBody = false; f.implicit = false; f.line = d.line;
      f.params.forEach((p, i) => { if(d.params[i] && d.params[i].name) p.name = d.params[i].name; if(d.params[i] && d.params[i].def && !p.def) p.def = d.params[i].def; });
      this.queue.push(f); return;
    }
    if(d.tp){ const ft = {ast: d, name: d.name, inst: new Map()}; if(!this.ftmpl.has(d.name)) this.ftmpl.set(d.name, []); this.ftmpl.get(d.name).push(ft); return; }
    const f = new FuncInfo(d.name, null); f.ast = d; f.env = {}; f.params = this.mkParams(d.params, {}); f.ret = this.rt(d.ret, {}); f.line = d.line;
    const pk = f.params.map(p => tkey(p.t)).join('_');
    f.key = safeId(d.name.replace(/^operator(.*)$/, (_, o) => OPNAME[o] ? 'op_' + OPNAME[o] : d.name)) + '$' + pk; f.js = 'f_' + f.key;
    if(!this.funcs.has(d.name)) this.funcs.set(d.name, []);
    const list = this.funcs.get(d.name); const ex = list.find(x => x.key === f.key);
    if(ex){ if(d.body){ if(ex.ast.body) this.err(`redefinition of '${d.name}'`, d); ex.ast = d; ex.params.forEach((p, i) => { if(d.params[i].name) p.name = d.params[i].name; }); this.queue.push(ex); } else f.params.forEach((p, i) => { if(p.def && !ex.params[i].def) ex.params[i].def = p.def; }); return; }
    list.push(f); if(d.body) this.queue.push(f); else f.needsBody = true;
  }
  declGlobal(d){
    if(d.qual){   // static member definition
      const g = this.globals.get(d.qual + '::' + d.name); if(!g) this.err(`'${d.name}' is not a static data member of '${d.qual}'`, d);
      g.init = d.init; g.ast = d; return;
    }
    const t = this.rt(d.type, {}); const g = {name: d.name, t, js: 'g_' + safeId(d.name), init: d.init, ast: d, line: d.line};
    if(d.isConst && isNum(t) && d.init && d.init.kind === 'copy' && d.init.e.e === 'num') g.cv = d.init.e.v;
    if(t.k === 'auto'){ g.autoNeeded = true; }
    this.globals.set(d.name, g); (this.globalList = this.globalList || []).push(g);
  }
}
class FuncInfo {
  constructor(name, cls){ this.name = name; this.cls = cls; this.params = []; this.ret = TY.void; this.done = false; this.virt = false; this.stat = false; }
  isDefaultLike(){ return this.isCtor && (this.params.length === 0 || this.params.every(p => p.def)); }
  isCopy(){ return this.isCtor && this.params.length >= 1 && this.params[0].t.k === 'ref' && !this.params[0].t.rv && this.params[0].t.to.k === 'cls' && this.params[0].t.to.c === this.cls && this.params.slice(1).every(p => p.def); }
}
