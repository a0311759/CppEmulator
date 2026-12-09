const PRELUDE = `
const int INT_MAX = 2147483647; const int INT_MIN = -2147483647 - 1; const unsigned int UINT_MAX = 4294967295u;
const long long LLONG_MAX = 9223372036854775807LL; const long long LLONG_MIN = -9223372036854775807LL - 1; const long LONG_MAX = 9223372036854775807L; const long LONG_MIN = -9223372036854775807L - 1;
const int SHRT_MAX = 32767; const int SHRT_MIN = -32768; const int CHAR_BIT = 8; const int CHAR_MAX = 127; const int CHAR_MIN = -128; const int UCHAR_MAX = 255;
const double M_PI = 3.14159265358979323846; const double M_E = 2.7182818284590452354; const double M_SQRT2 = 1.41421356237309504880; const double HUGE_VAL = 1e308 * 10; const double INFINITY = 1e308 * 10;
const int EXIT_SUCCESS = 0; const int EXIT_FAILURE = 1; const int RAND_MAX = 2147483647; const int EOF = -1; const long CLOCKS_PER_SEC = 1000000;
const double DBL_MAX = 1.7976931348623157e308; const double DBL_EPSILON = 2.220446049250313e-16; const double DBL_MIN = 2.2250738585072014e-308;
class exception { public: virtual ~exception() {} virtual const char* what() const { return "std::exception"; } };
class bad_alloc : public exception { public: const char* what() const { return "std::bad_alloc"; } };
class bad_cast : public exception { public: const char* what() const { return "std::bad_cast"; } };
class logic_error : public exception { string msg; public: logic_error(const string& m) : msg(m) {} const char* what() const { return msg.c_str(); } };
class runtime_error : public exception { string msg; public: runtime_error(const string& m) : msg(m) {} const char* what() const { return msg.c_str(); } };
class invalid_argument : public logic_error { public: invalid_argument(const string& m) : logic_error(m) {} };
class domain_error : public logic_error { public: domain_error(const string& m) : logic_error(m) {} };
class length_error : public logic_error { public: length_error(const string& m) : logic_error(m) {} };
class out_of_range : public logic_error { public: out_of_range(const string& m) : logic_error(m) {} };
class range_error : public runtime_error { public: range_error(const string& m) : runtime_error(m) {} };
class overflow_error : public runtime_error { public: overflow_error(const string& m) : runtime_error(m) {} };
class underflow_error : public runtime_error { public: underflow_error(const string& m) : runtime_error(m) {} };
`;
Object.assign(Gen.prototype, {
  pseudoFn(cls){ return {f:null, cls: cls || null, ret: TY.void, temps: new Set(), tn: 0, boxed: new Set(), needBox: new Set(), env: {}, line: 0}; },
  ctorArgsFor(ci, args, node){ const f = this.pickOverload(ci.ctors.filter(c => !c.deleted), args, node, ci.name); return `${f.js}($this${this.prepArgs(f, args, node).map(c => ', ' + c).join('')});`; },
  memberInits(ci, inits, node){
    const lines = [];
    for(const fld of ci.fields){
      const init = inits.find(i => i.name === fld.name);
      const spec = init ? {kind:'ctor', args: init.args} : fld.init;
      if(!spec && isPrim(fld.t)) continue;
      lines.push(`$this.${fld.name} = ${this.initCode(fld.t, spec, node)};`);
    }
    return lines;
  },
  ctorBody(f){
    const ci = f.cls, ast = f.ast, inits = (ast && ast.inits) || []; const lines = [];
    if(inits.length === 1 && (inits[0].name === ci.name || inits[0].name === ci.tmplName)){
      const args = inits[0].args.map(a => this.ex(a)); const t = this.pickOverload(ci.ctors.filter(c => c !== f), args, ast, ci.name);
      lines.push(`${t.js}($this${this.prepArgs(t, args, ast).map(c => ', ' + c).join('')});`);
    } else {
      for(const b of ci.bases){
        const init = inits.find(i => i.name === b.c.name || i.name === b.c.tmplName);
        const args = init ? init.args.map(a => this.ex(a)) : [];
        lines.push(this.ctorArgsFor(b.c, args, ast));
      }
      lines.push(...this.memberInits(ci, inits, ast));
    }
    const body = ast && ast.body ? this.blockBody(ast.body.body) : '';
    return lines.join('\n') + '\n' + body + '\nreturn $this;';
  },
  dtorTail(ci){
    const lines = [];
    for(const fld of ci.fields.slice().reverse()) if(this.needsDtor(fld.t)){ const d = this.dtorCode(fld.t, `$this.${fld.name}`); lines.push(`if($this.${fld.name} !== null) ${d};`); }
    for(const b of ci.bases.slice().reverse()) if(this.clsDtor(b.c)) lines.push(`${b.c.js}$D($this);`);
    return lines.join('\n');
  },
  dtorBody(f){
    const body = f.ast && f.ast.body ? this.blockBody(f.ast.body.body) : '';
    return body + '\n' + this.dtorTail(f.cls);
  },
  genImplicit(f){
    const ci = f.cls; const sv = this.fn, ss = this.sc, sc = this.curClass;
    this.fn = this.pseudoFn(ci); this.fn.env = ci.env; this.sc = [new Map()]; this.curClass = ci; this.fn.f = f;
    let code;
    if(f.isDtor) code = `function ${f.js}($this){\n${this.dtorTail(ci)}\n}`;
    else if(f.copy || f.isCopy()){
      const lines = this.allFields(ci).map(fl => `$this.${fl.name} = ${isPrim(fl.t) ? 'o.' + fl.name : this.copyCode('o.' + fl.name, fl.t)};`);
      code = `function ${f.js}($this, o){\n${lines.join('\n')}\nreturn $this;\n}`;
    } else {
      const lines = [];
      for(const b of ci.bases) lines.push(this.ctorArgsFor(b.c, [], f.ast));
      lines.push(...this.memberInits(ci, [], f.ast));
      code = `function ${f.js}($this){\n${lines.join('\n')}\nreturn $this;\n}`;
    }
    const temps = this.fn.temps.size ? `let ${[...this.fn.temps].join(',')};` : '';
    this.funcOut.push(code.replace('{\n', '{ ' + temps + '\n'));
    this.fn = sv; this.sc = ss; this.curClass = sc;
  },
  classJs(ci){
    const prim = ci.bases[0]; const lines = [];
    const fields = prim ? ci.fields : this.allFields(ci);
    for(const b of ci.bases.slice(1)) for(const f of this.allFields(b.c)) lines.push(`this.${f.name} = ${this.fieldDefault(f.t)};`);
    for(const f of ci.fields) lines.push(`this.${f.name} = ${this.fieldDefault(f.t)};`);
    const anc = new Set(); const walk = c => { anc.add(c.name); c.bases.forEach(b => walk(b.c)); }; walk(ci);
    let s = `class ${ci.js}${prim ? ' extends ' + prim.c.js : ''} { constructor(){ ${prim ? 'super(); ' : ''}${lines.join(' ')} } }\n${ci.js}.$anc = new Set(${JSON.stringify([...anc])});`;
    if(ci.bases.length > 1) s += `\n$mixin(${ci.js}, [${ci.bases.slice(1).map(b => b.c.js).join(', ')}]);`;
    if(this.clsDtor(ci)) s += `\n${ci.js}.prototype.$D = function(){ return ${ci.js}$D(this); };`;
    return s;
  },
  fieldDefault(t){ if(t.k === 'n') return t.n === 'bool' ? 'false' : '0'; if(t.k === 'str') return '""'; if(t.k === 'arr' && isPrim(t.of)) return this.defVal(t); return 'null'; },
  compileAll(userItems){
    this.setupBF();
    // classes: deterministic order, bases first
    this.fn = this.pseudoFn(null); this.sc = [new Map()];
    const user = userItems;
    // global variable initialisers (in order)
    const gl = this.globalList || [];
    const gcode = []; const gdt = [];
    const gtemps = new Set();
    for(const g of gl){
      this.fn = this.pseudoFn(g.cls || null); this.fn.f = null; this.sc = [new Map()]; this.line = g.line || 0;
      if(g.autoNeeded && g.t.k === 'auto'){ const e = this.ex(g.init.e); g.t = unref(e.t); }
      const init = this.initCode(g.t, g.init, g.ast);
      gcode.push(`let ${g.js} = ${isPrim(g.t) ? '[' + init + ']' : init};`);
      if(this.needsDtor(g.t)) gdt.push(this.dtorCode(g.t, g.js) + ';');
      for(const t of this.fn.temps) gtemps.add(t);
    }
    while(this.queue.length){ const f = this.queue.shift(); this.genFn(f); }
    for(const ci of this.classOrder.slice()){
      if(ci.ast.tp && !ci.env.$self) continue;
      if(this.clsDtor(ci) && !ci.dtor){ const f = new FuncInfo(ci.name, ci); f.isDtor = true; f.implicit = true; f.js = ci.js + '$D'; ci.dtor = f; this.genFn(f); }
      for(const c of ci.ctors) if(!c.done) this.genFn(c);
      while(this.queue.length){ const f = this.queue.shift(); this.genFn(f); }
    }
    const mains = this.funcs.get('main'); if(!mains) throw new CError("undefined reference to 'main'", 0);
    const main = mains[0];
    // emit classes bases first
    const emitted = new Set(), classCode = [];
    const emit = ci => { if(emitted.has(ci) || (ci.ast.tp && !ci.env.$self)) return; emitted.add(ci); ci.bases.forEach(b => emit(b.c)); classCode.push(this.classJs(ci)); };
    this.classOrder.forEach(emit);
    // exception registry
    const exn = ['bad_alloc','logic_error','runtime_error','invalid_argument','domain_error','length_error','out_of_range','range_error','overflow_error','underflow_error','bad_cast'];
    const reg = exn.map(nm => { const ci = this.classes.get(nm); const c = ci.ctors.find(x => x.params.length === 1 && x.params[0].t.k === 'ref' && x.params[0].t.to.k === 'str'); return `${nm}: m => ${c ? `${c.js}(new ${ci.js}(), m)` : `new ${ci.js}()`}`; });
    const temps = gtemps.size ? `let ${[...gtemps].join(',')};\n` : '';
    let js = `"use strict";\n${classCode.join('\n')}\n${this.funcOut.join('\n\n')}\n${this.protoOut.join('\n')}\n${temps}${(this.statics || []).join('\n')}\n${gcode.join('\n')}\n$setEx({${reg.join(', ')}});\n`;
    js += `let $ret = ${main.js}(${main.params.length ? '1, null' : ''});\n${gdt.reverse().join('\n')}\nreturn $ret;\n`;
    return js;
  },
});
function compile(src, opts){
  const sh = {types: new Set(STD_TYPES), tmpl: new Set(['make_unique', 'make_shared']), ns: new Set()};
  const pre = preprocess(PRELUDE);
  const pitems = new Parser(expandTokens(lex(pre.text), pre.macros, new Set()), sh).parseUnit();
  const up = preprocess(src);
  const items = new Parser(expandTokens(lex(up.text), up.macros, new Set()), sh).parseUnit();
  const g = new Gen(opts);
  g.declare(pitems, true); g.declare(items, false);
  const js = g.compileAll(items);
  return {js};
}
