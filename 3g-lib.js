const D = TY.double, I32 = TY.int;
Object.assign(Gen.prototype, {
  normIt(r){ const t = unref(r.t); if(t.k === 'arr') return {c: isPrim(t.of) ? `new $P(${r.c}, 0)` : r.c, t: {k:'ptr', to:t.of, it:true}, rv:true}; return r; },
  A(n, i, hint){ this.lamHint = hint || null; const r = this.normIt(this.ex(n.args[i])); this.lamHint = null; return r; },
  num(a, t, n){ return this.convert(a, t, n); },
  fnCode(a, n){
    const t = unref(a.t);
    if(t.k === 'fn' || (t.k === 'std' && t.n === 'cmpobj')) return a.c;
    if(t.k === 'cls'){ const ms = this.findMethods(t.c, 'operator()'); if(ms){ const m = ms[0]; const ps = m.params.map((p, i) => '$q' + i); return `((${ps.join(',')}) => ${this.callMethodCode(m, a.c, ps)})`; } }
    this.err('expected a callable argument', n);
  },
  iterElem(a, n){ const t = unref(a.t); if(t.k === 'ptr') return t.to; this.err('expected an iterator', n); },
  setupBF(){
    const BF = {}; this.BF = BF; const g = this;
    const m1 = (nm, js, rt) => { BF[nm] = function(n){ const a = this.args(n); if(a.length !== 1) this.err(`wrong number of arguments to '${nm}'`, n); return R(`${js}(${this.convert(a[0], D, n)})`, rt || D); }; };
    ['sqrt','sin','cos','tan','asin','acos','atan','sinh','cosh','tanh','exp','log','log10','log2','floor','ceil','trunc','cbrt','expm1','log1p'].forEach(f => m1(f, 'Math.' + f));
    m1('round', '$round'); m1('fabs', 'Math.abs'); m1('isnan', 'Number.isNaN', TY.bool); m1('isinf', '$isinf', TY.bool); m1('isfinite', 'Number.isFinite', TY.bool);
    ['sqrtf','sinf','cosf','floorf','ceilf','fabsf','powf'].forEach(f => { BF[f] = function(n){ const a = this.args(n); const js = {sqrtf:'sqrt',sinf:'sin',cosf:'cos',floorf:'floor',ceilf:'ceil',fabsf:'abs',powf:'pow'}[f]; return R(`Math.fround(Math.${js}(${a.map(x => this.convert(x, D, n)).join(', ')}))`, TY.float); }; });
    const m2 = (nm, js) => { BF[nm] = function(n){ const a = this.args(n); return R(`${js}(${this.convert(a[0], D, n)}, ${this.convert(a[1], D, n)})`, D); }; };
    m2('pow', 'Math.pow'); m2('atan2', 'Math.atan2'); m2('hypot', 'Math.hypot'); m2('fmod', '$fmod'); m2('fmin', 'Math.min'); m2('fmax', 'Math.max');
    BF.abs = BF.labs = BF.llabs = function(n){ const a = this.args(n); const t = unref(a[0].t); if(t.k !== 'n') this.err('bad argument to abs', n); if(isFlt(t)) return R(`Math.abs(${a[0].c})`, t); const pt = arith(t, TY.int); return R(pt.n === 'int' ? `(Math.abs(${convN(a[0].c, t.n, 'int')})|0)` : `Math.abs(${a[0].c})`, pt); };
    const mm = (nm, cmpop) => { BF[nm] = function(n){
      const a = this.args(n); if(a.length === 1 && a[0].t.k === 'init'){ const it = a[0].t.items; const t = unref(it[0].t); return R(`$${nm}All([${it.map(x => this.convert(x, t, n)).join(',')}])`, t); }
      if(a.length < 2) this.err(`wrong number of arguments to '${nm}'`, n);
      const x = a[0], y = a[1]; const xt = unref(x.t), yt = unref(y.t);
      if(a.length === 3){ const f = this.fnCode(a[2], n); return {c: `(${f}(${nm === 'max' ? y.c + ', ' + x.c : y.c + ', ' + x.c}) ? ${y.c} : ${x.c})`, t: xt, lv:true}; }
      if(xt.k === 'n' && yt.k === 'n'){ const t = xt.n === yt.n ? xt : arith(xt, yt); return R(`Math.${nm}(${convN(x.c, xt.n, t.n)}, ${convN(y.c, yt.n, t.n)})`, t); }
      if(xt.k === 'str' && yt.k === 'str') return R(`(${nm === 'max' ? `${y.c} > ${x.c}` : `${y.c} < ${x.c}`} ? ${y.c} : ${x.c})`, TY.str);
      if(xt.k === 'cls'){ const lt = nm === 'max' ? this.callOp('<', [x, y], n) : this.callOp('<', [y, x], n); if(!lt) this.err(`no match for 'operator<' (operand types are '${tname(xt)}' and '${tname(yt)}')`, n); return {c: `(${lt.c} ? ${y.c} : ${x.c})`, t: xt, lv:true}; }
      return R(`(${nm === 'max' ? `$cmp(${x.c}, ${y.c}) < 0` : `$cmp(${y.c}, ${x.c}) < 0`} ? ${y.c} : ${x.c})`, xt);
    }; };
    mm('max'); mm('min');
    BF.swap = function(n){
      const a = this.args(n); const t = unref(a[0].t);
      if(isPrim(t)){ if(!a[0].lv || !a[1].lv) this.err('swap needs two lvalues', n); const tm = this.tmp(); return R(this.withStab(a[0].lv, l1 => this.withStab(a[1].lv, l2 => `(${tm} = ${this.lvGet(l1)}, ${this.lvSet(l1, this.lvGet(l2))}, ${this.lvSet(l2, tm)}, undefined)`)), TY.void); }
      return R(`$swapObj(${a[0].c}, ${a[1].c})`, TY.void);
    };
    BF.to_string = function(n){ const a = this.args(n); const t = unref(a[0].t); if(t.k !== 'n') this.err('to_string needs a number', n); return R(isFlt(t) ? `$dtos(${a[0].c})` : t.n === 'bool' ? `(${a[0].c} ? "1" : "0")` : `String(${a[0].c})`, TY.str); };
    ['stoi','stol','stoll','stoul','stoull'].forEach(f => BF[f] = function(n){ const a = this.args(n); return R(`$stoi(${a[0].c}${a[2] ? ', ' + this.convert(a[2], I32, n) : ''})`, f === 'stoi' ? TY.int : f === 'stoul' || f === 'stoull' ? TY.ulong : TY.long); });
    ['stod','stof'].forEach(f => BF[f] = function(n){ const a = this.args(n); return R(`$stod(${a[0].c})`, f === 'stof' ? TY.float : D); });
    BF.atoi = function(n){ const a = this.args(n); return R(`$atoi(${a[0].c})`, TY.int); }; BF.atol = BF.atoll = function(n){ const a = this.args(n); return R(`$atoi(${a[0].c})`, TY.long); };
    BF.atof = function(n){ const a = this.args(n); return R(`$atof(${a[0].c})`, D); };
    BF.rand = function(n){ return R('$rand()', TY.int); }; BF.srand = function(n){ const a = this.args(n); return R(`$srand(${this.convert(a[0], TY.uint, n)})`, TY.void); };
    BF.time = function(n){ return R('$time()', TY.long); }; BF.clock = function(n){ return R('$clock()', TY.long); };
    BF.exit = function(n){ const a = this.args(n); return R(`$exit(${a[0] ? this.convert(a[0], I32, n) : 0})`, TY.void); };
    BF.abort = function(n){ return R('$abort()', TY.void); };
    BF.assert = function(n){ const c = this.cond(n.args[0]); return R(`$assert(${c}, ${JSON.stringify('line ' + (n.line || '?'))})`, TY.void); };
    BF.printf = function(n){ const a = this.args(n); return R(`$printf(${a.map((x, i) => i === 0 ? x.c : this.printfArg(x, n)).join(', ')})`, TY.int); };
    BF.puts = function(n){ const a = this.args(n); return R(`$puts(${a[0].c})`, TY.int); };
    BF.putchar = function(n){ const a = this.args(n); return R(`$putchar(${a[0].c})`, TY.int); };
    BF.getchar = function(n){ return R('$cin.get()', TY.int); };
    BF.sprintf = BF.snprintf = function(n){ this.err('sprintf/snprintf are not supported; use std::to_string or std::ostringstream', n); };
    BF.make_pair = function(n){ const a = this.args(n); const ts = a.map(x => { const t = unref(x.t); return t.k === 'arr' ? {k:'ptr', to:t.of} : t; }); return R(`new $Pair(${a.map((x, i) => this.convertCopy(x, ts[i], n)).join(', ')})`, {k:'std', n:'pair', a:ts}); };
    BF.move = BF.forward = function(n){ const a = this.args(n); return Object.assign({}, a[0], {rv:true, lv:undefined}); };
    BF.make_unique = BF.make_shared = function(n, f){
      const nm = f.name; const t = this.rt(f.targs[0] && f.targs[0].k ? f.targs[0] : {k:'name', name:'int'}, this.fn ? this.fn.env : {});
      const a = this.args(n);
      let obj; if(t.k === 'cls') obj = this.ctorCall(t.c, a, n); else obj = isPrim(t) ? `new $P([${a[0] ? this.convert(a[0], t, n) : this.defVal(t)}], 0)` : this.initCode(t, {kind:'ctor', args:n.args}, n);
      return R(nm === 'make_unique' ? `new $U(${obj})` : `new $Sh(${obj}, {n:1})`, {k:'std', n: nm === 'make_unique' ? 'unique_ptr' : 'shared_ptr', a:[t]});
    };
    const ct = (nm, js) => { BF[nm] = function(n){ const a = this.args(n); return R(`${js}(${this.convert(a[0], I32, n)})`, nm.startsWith('is') ? TY.bool : TY.int); }; };
    ['isalpha','isdigit','isalnum','isspace','isupper','islower','ispunct','isxdigit','isprint','isgraph','iscntrl'].forEach(f => { BF[f] = function(n){ const a = this.args(n); return R(`$${f}(${this.convert(a[0], I32, n)})`, TY.int); }; });
    BF.toupper = function(n){ const a = this.args(n); return R(`$toupper(${this.convert(a[0], I32, n)})`, TY.int); }; BF.tolower = function(n){ const a = this.args(n); return R(`$tolower(${this.convert(a[0], I32, n)})`, TY.int); };
    BF.strlen = function(n){ const a = this.args(n); return R(`${a[0].c}.length`, TY.size); };
    BF.strcmp = function(n){ const a = this.args(n); return R(`$scmp(${a[0].c}, ${a[1].c})`, TY.int); };
    BF.strncmp = function(n){ const a = this.args(n); return R(`$scmp(${a[0].c}.slice(0, ${a[2].c}), ${a[1].c}.slice(0, ${a[2].c}))`, TY.int); };
    BF.strcpy = function(n){ const a = this.args(n); if(!a[0].lv) this.err('strcpy needs a char array', n); return R(`(${this.lvSet(a[0].lv, a[1].c)})`, TY.str); };
    BF.strcat = function(n){ const a = this.args(n); return R(this.withStab(a[0].lv, l => `(${this.lvSet(l, this.lvGet(l) + ' + ' + a[1].c)})`), TY.str); };
    BF.setw = function(n){ const a = this.args(n); return R(`$manipW(${this.convert(a[0], I32, n)})`, TY.manip); };
    BF.setprecision = function(n){ const a = this.args(n); return R(`$manipP(${this.convert(a[0], I32, n)})`, TY.manip); };
    BF.setfill = function(n){ const a = this.args(n); return R(`$manipF(${this.convert(a[0], TY.char, n)})`, TY.manip); };
    BF.getline = function(n){
      const a = this.args(n); if(!a[1].lv) this.err('getline needs a string variable', n);
      const t = unref(a[0].t); if(!isIS(t)) this.err('getline needs an input stream', n);
      return {c: `${a[0].c}.getline($v => ${this.lvSet(a[1].lv, '$v')}${a[2] ? ', ' + this.convert(a[2], TY.char, n) : ''})`, t, rv:true};
    };
    BF.gcd = BF.__gcd = function(n){ const a = this.args(n); const t = arith(unref(a[0].t), unref(a[1].t)); return R(`$gcd(${a[0].c}, ${a[1].c})`, t); };
    BF.lcm = function(n){ const a = this.args(n); const t = arith(unref(a[0].t), unref(a[1].t)); return R(`$lcm(${a[0].c}, ${a[1].c})`, t); };
    // ----- algorithms over iterator ranges -----
    const rng = (nm, f) => { BF[nm] = function(n, fn){ return f.call(this, n, this.args(n).map(x => this.normIt(x))); }; };
    const lazy = (nm, f) => { BF[nm] = function(n){ return f.call(this, n); }; };
    const cmpArg = (a, n) => a ? this.fnCode(a, n) : 'null';
    lazy('sort', function(n){ const b = this.A(n, 0), e = this.A(n, 1); const E_ = this.iterElem(b, n); const c = n.args[2] ? this.fnCode(this.A(n, 2, [E_, E_]), n) : 'null'; return R(`$sort(${b.c}, ${e.c}, ${c})`, TY.void); });
    BF.stable_sort = BF.sort;
    rng('reverse', function(n, a){ return R(`$reverse(${a[0].c}, ${a[1].c})`, TY.void); });
    lazy('find', function(n){ const b = this.A(n, 0), e = this.A(n, 1), x = this.A(n, 2); const E_ = this.iterElem(b, n); return R(`$find(${b.c}, ${e.c}, ${this.convert(x, E_, n)})`, b.t); });
    lazy('find_if', function(n){ const b = this.A(n, 0), e = this.A(n, 1); const E_ = this.iterElem(b, n); const f = this.fnCode(this.A(n, 2, [E_]), n); return R(`$findIf(${b.c}, ${e.c}, ${f})`, b.t); });
    lazy('count', function(n){ const b = this.A(n, 0), e = this.A(n, 1), x = this.A(n, 2); const E_ = this.iterElem(b, n); return R(`$count(${b.c}, ${e.c}, ${this.convert(x, E_, n)})`, TY.long); });
    lazy('count_if', function(n){ const b = this.A(n, 0), e = this.A(n, 1); const E_ = this.iterElem(b, n); const f = this.fnCode(this.A(n, 2, [E_]), n); return R(`$countIf(${b.c}, ${e.c}, ${f})`, TY.long); });
    ['any_of','all_of','none_of'].forEach(nm => lazy(nm, function(n){ const b = this.A(n, 0), e = this.A(n, 1); const E_ = this.iterElem(b, n); const f = this.fnCode(this.A(n, 2, [E_]), n); return R(`$${nm}(${b.c}, ${e.c}, ${f})`, TY.bool); }));
    lazy('for_each', function(n){ const b = this.A(n, 0), e = this.A(n, 1); const E_ = this.iterElem(b, n); const fe = this.A(n, 2, [E_]); const f = this.fnCode(fe, n); const ft = unref(fe.t); const byRef = ft.k === 'fn' && ft.params[0] && ft.params[0].k === 'ref' && isPrim(ft.params[0].to) && !ft.params[0].c; return R(`$${byRef ? 'forEachRef' : 'forEach'}(${b.c}, ${e.c}, ${f})`, TY.void); });
    lazy('transform', function(n){ const b = this.A(n, 0), e = this.A(n, 1), o = this.A(n, 2); const E_ = this.iterElem(b, n); const f = this.fnCode(this.A(n, 3, [E_]), n); return R(`$transform(${b.c}, ${e.c}, ${o.c}, ${f})`, o.t); });
    lazy('accumulate', function(n){ const b = this.A(n, 0), e = this.A(n, 1), i = this.A(n, 2); const E_ = this.iterElem(b, n); const t = unref(i.t); const f = n.args[3] ? this.fnCode(this.A(n, 3, [t, E_]), n) : 'null';
      const init = this.convert(i, t, n); const cv = isFlt(t) ? '' : ''; return R(`$acc(${b.c}, ${e.c}, ${init}, ${f})`, t); });
    ['min_element','max_element'].forEach(nm => lazy(nm, function(n){ const b = this.A(n, 0), e = this.A(n, 1); const E_ = this.iterElem(b, n); const c = n.args[2] ? this.fnCode(this.A(n, 2, [E_, E_]), n) : 'null'; return R(`$${nm}(${b.c}, ${e.c}, ${c})`, b.t); }));
    lazy('fill', function(n){ const b = this.A(n, 0), e = this.A(n, 1), x = this.A(n, 2); const E_ = this.iterElem(b, n); return R(`$fill(${b.c}, ${e.c}, ${this.convert(x, E_, n)})`, TY.void); });
    lazy('iota', function(n){ const b = this.A(n, 0), e = this.A(n, 1), x = this.A(n, 2); const E_ = this.iterElem(b, n); return R(`$iota(${b.c}, ${e.c}, ${this.convert(x, E_, n)})`, TY.void); });
    lazy('binary_search', function(n){ const b = this.A(n, 0), e = this.A(n, 1), x = this.A(n, 2); const E_ = this.iterElem(b, n); return R(`$bsearch(${b.c}, ${e.c}, ${this.convert(x, E_, n)})`, TY.bool); });
    ['lower_bound','upper_bound'].forEach(nm => lazy(nm, function(n){ const b = this.A(n, 0), e = this.A(n, 1), x = this.A(n, 2); const E_ = this.iterElem(b, n); return R(`$${nm}(${b.c}, ${e.c}, ${this.convert(x, E_, n)})`, b.t); }));
    rng('unique', function(n, a){ return R(`$unique(${a[0].c}, ${a[1].c})`, a[0].t); });
    lazy('remove', function(n){ const b = this.A(n, 0), e = this.A(n, 1), x = this.A(n, 2); const E_ = this.iterElem(b, n); return R(`$remove(${b.c}, ${e.c}, ${this.convert(x, E_, n)})`, b.t); });
    lazy('remove_if', function(n){ const b = this.A(n, 0), e = this.A(n, 1); const E_ = this.iterElem(b, n); const f = this.fnCode(this.A(n, 2, [E_]), n); return R(`$removeIf(${b.c}, ${e.c}, ${f})`, b.t); });
    rng('copy', function(n, a){ return R(`$copy(${a[0].c}, ${a[1].c}, ${a[2].c})`, a[2].t); });
    rng('next_permutation', function(n, a){ return R(`$nextPerm(${a[0].c}, ${a[1].c})`, TY.bool); });
    rng('prev_permutation', function(n, a){ return R(`$prevPerm(${a[0].c}, ${a[1].c})`, TY.bool); });
    rng('distance', function(n, a){ return R(`(${a[1].c}.k - ${a[0].c}.k)`, TY.long); });
    rng('next', function(n, a){ return R(`$pa(${a[0].c}, ${a[1] ? this.paren(a[1].c) : 1})`, a[0].t); });
    rng('prev', function(n, a){ return R(`$pa(${a[0].c}, -${a[1] ? this.paren(a[1].c) : 1})`, a[0].t); });
    rng('advance', function(n, a){ return R(this.lvSet(a[0].lv, `$pa(${a[0].c}, ${a[1].c})`), TY.void); });
    rng('begin', function(n, a){ const t = unref(a[0].t); return R(`$beg(${a[0].c})`, ITT(t.k === 'std' ? (t.n === 'map' ? {k:'std', n:'pair', a:t.a} : t.a[0]) : t.of)); });
    rng('end', function(n, a){ const t = unref(a[0].t); return R(`$end(${a[0].c})`, ITT(t.k === 'std' ? (t.n === 'map' ? {k:'std', n:'pair', a:t.a} : t.a[0]) : t.of)); });
    rng('size', function(n, a){ const t = unref(a[0].t); return R(t.k === 'arr' ? String(t.n) : t.k === 'str' ? `${a[0].c}.length` : `${a[0].c}.a.length`, TY.size); });
    BF.this_thread = null; delete BF.this_thread;
  },
  printfArg(x, n){
    const t = unref(x.t);
    if(t.k === 'n' && t.n === 'bool') return `(${x.c} ? 1 : 0)`;
    if(t.k === 'str' || t.k === 'n' || t.k === 'ptr' || t.k === 'null') return x.c;
    this.err(`cannot pass '${tname(t)}' through printf's '...'`, n);
  },
});
