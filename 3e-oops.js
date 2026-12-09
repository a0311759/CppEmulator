const isOS = t => t.k === 'std' && (t.n === 'ostream' || t.n === 'stringstream');
const isIS = t => t.k === 'std' && (t.n === 'istream' || t.n === 'istringstream' || t.n === 'stringstream');
Object.assign(Gen.prototype, {
  cond(n){ const r = typeof n.e === 'string' ? this.ex(n) : n; return this.toBool(r, n); },
  toBool(r, node){
    const t = unref(r.t);
    if(t.k === 'n') return t.n === 'bool' ? r.c : `(${r.c}!==0)`;
    if(t.k === 'ptr' || t.k === 'null' || t.k === 'fn') return t.k === 'null' ? 'false' : `(${r.c}!==null)`;
    if(t.k === 'cls'){ const m = this.convOp(t.c, TY.bool); if(m) return this.callMethodCode(m, r.c, []); this.err(`could not convert '${tname(t)}' to 'bool'`, node); }
    if(t.k === 'std' && (t.n === 'unique_ptr' || t.n === 'shared_ptr')) return `(${r.c}.p!==null)`;
    if(isIS(t) || isOS(t)) return `${r.c}.ok()`;
    if(t.k === 'arr') return 'true';
    this.err(`could not convert '${tname(t)}' to 'bool'`, node);
  },
  arithCode(op, a, b, n){
    const un = n === 'uint', i32 = n === 'int', big = n === 'long' || n === 'ulong' || n === 'size';
    switch(op){
      case '+': case '-': if(n === 'double') return `(${a} ${op} ${b})`; if(n === 'float') return `Math.fround(${a} ${op} ${b})`; return big ? `(${a} ${op} ${b})` : wrapN(`${a} ${op} ${b}`, n);
      case '*': if(n === 'double') return `(${a} * ${b})`; if(n === 'float') return `Math.fround(${a} * ${b})`; if(big) return `(${a} * ${b})`; return un ? `(Math.imul(${a}, ${b})>>>0)` : `Math.imul(${a}, ${b})`;
      case '/': if(n === 'double') return `(${a} / ${b})`; if(n === 'float') return `Math.fround(${a} / ${b})`; return `$div(${a}, ${b})`;
      case '%': if(n === 'double' || n === 'float') this.err("invalid operands of types to binary 'operator%'"); return `$mod(${a}, ${b})`;
      case '&': case '|': case '^': return big ? `$bit64(${JSON.stringify(op)}, ${a}, ${b})` : un ? `((${a} ${op} ${b})>>>0)` : `(${a} ${op} ${b})`;
      case '<<': return big ? `$shl64(${a}, ${b})` : un ? `((${a} << ${b})>>>0)` : `(${a} << ${b})`;
      case '>>': return big ? `$shr64(${a}, ${b})` : un ? `(${a} >>> ${b})` : `(${a} >> ${b})`;
    }
  },
  numBin(op, L, R, node){
    const lt = unref(L.t), rt = unref(R.t);
    if(['<<','>>'].includes(op)){ const t = arith(lt, lt); return E(this.arithCode(op, convN(L.c, lt.n, t.n), convN(R.c, rt.n, 'int'), t.n), t, {rv:true}); }
    const t = arith(lt, rt);
    const a = convN(L.c, lt.n, t.n), b = convN(R.c, rt.n, t.n);
    if(['==','!=','<','>','<=','>='].includes(op)) return E(`(${a} ${op === '==' ? '===' : op === '!=' ? '!==' : op} ${b})`, TY.bool, {rv:true});
    if(isFlt(t) && ['&','|','^','%'].includes(op)) this.err(`invalid operands of types '${tname(lt)}' and '${tname(rt)}' to binary 'operator${op}'`, node);
    return E(this.arithCode(op, a, b, t.n), t, {rv:true});
  },
  strOf(x, node){ const t = unref(x.t); if(t.k === 'str') return x.c; if(t.k === 'n' && (t.n === 'char' || t.n === 'uchar')) return `String.fromCharCode(${x.c})`; this.err(`cannot convert '${tname(t)}' to string`, node); },
  binEx(n){
    const op = n.op;
    if(op === '&&' || op === '||') return E(`(${this.cond(n.l)} ${op} ${this.cond(n.r)})`, TY.bool, {rv:true});
    const L = this.ex(n.l); const lt0 = unref(L.t);
    let R;
    if(op === '<<' && isOS(lt0)) return this.streamOut(L, n.r, n);
    if(op === '>>' && isIS(lt0)) return this.streamIn(L, n.r, n);
    R = this.ex(n.r);
    const lt = unref(L.t), rt = unref(R.t);
    if(lt.k === 'cls' || rt.k === 'cls'){
      const r = this.callOp(op, [L, R], n); if(r) return r;
      if(op === '!='){ const q = this.callOp('==', [L, R], n); if(q) return E(`!${q.c}`, TY.bool, {rv:true}); }
      if(lt.k === 'cls' && rt.k === 'cls' && lt.c === rt.c && (op === '==' || op === '!=')) this.err(`no match for 'operator${op}' (operand types are '${tname(lt)}' and '${tname(rt)}')`, n);
      this.err(`no match for 'operator${op}' (operand types are '${tname(lt)}' and '${tname(rt)}')`, n);
    }
    if(lt.k === 'n' && rt.k === 'n') return this.numBin(op, L, R, n);
    if(lt.k === 'str' || rt.k === 'str'){
      if(op === '+'){ return E(`(${this.strOf(L, n)} + ${this.strOf(R, n)})`, TY.str, {rv:true}); }
      if(['==','!=','<','>','<=','>='].includes(op)){ if(lt.k !== 'str' || rt.k !== 'str') this.err(`no match for 'operator${op}' (operand types are '${tname(lt)}' and '${tname(rt)}')`, n); return E(`(${L.c} ${op === '==' ? '===' : op === '!=' ? '!==' : op} ${R.c})`, TY.bool, {rv:true}); }
    }
    // pointers
    if((lt.k === 'ptr' || lt.k === 'arr') && rt.k === 'n' && (op === '+' || op === '-')){ const p = lt.k === 'arr' ? E(this.convert(L, {k:'ptr', to: lt.of}, n), {k:'ptr', to: lt.of}) : L; return E(`$pa(${p.c}, ${op === '-' ? '-' : ''}${this.paren(R.c)})`, lt.k === 'arr' ? {k:'ptr', to:lt.of} : lt, {rv:true}); }
    if(lt.k === 'n' && rt.k === 'ptr' && op === '+') return E(`$pa(${R.c}, ${this.paren(L.c)})`, rt, {rv:true});
    if(lt.k === 'ptr' && rt.k === 'ptr'){
      if(op === '-') return E(`(${L.c}.k - ${R.c}.k)`, TY.long, {rv:true});
      const pp = ptrIsP(lt);
      if(op === '==') return E(pp ? `$peq(${L.c}, ${R.c})` : `(${L.c} === ${R.c})`, TY.bool, {rv:true});
      if(op === '!=') return E(pp ? `!$peq(${L.c}, ${R.c})` : `(${L.c} !== ${R.c})`, TY.bool, {rv:true});
      if(['<','>','<=','>='].includes(op)) return E(`(${L.c}.k ${op} ${R.c}.k)`, TY.bool, {rv:true});
    }
    if((lt.k === 'ptr' || lt.k === 'fn' || lt.k === 'null') && (rt.k === 'null' || rt.k === 'ptr' || rt.k === 'fn' || rt.k === 'n') && (op === '==' || op === '!=')){
      const a = lt.k === 'null' ? 'null' : L.c, b = rt.k === 'null' || rt.k === 'n' ? 'null' : R.c;
      return E(`(${a} ${op === '==' ? '===' : '!=='} ${b})`, TY.bool, {rv:true});
    }
    if(rt.k === 'null' && lt.k === 'std' && (op === '==' || op === '!=')) return E(`(${L.c}.p ${op === '==' ? '===' : '!=='} null)`, TY.bool, {rv:true});
    if(lt.k === 'std' && rt.k === 'std' && lt.n === rt.n){
      if(op === '==') return E(`$eq(${L.c}, ${R.c})`, TY.bool, {rv:true}); if(op === '!=') return E(`!$eq(${L.c}, ${R.c})`, TY.bool, {rv:true});
      if(['<','>','<=','>='].includes(op)) return E(`($cmp(${L.c}, ${R.c}) ${op} 0)`, TY.bool, {rv:true});
    }
    if(lt.k === 'std' && (lt.n === 'unique_ptr' || lt.n === 'shared_ptr') && rt.k === 'std'){ if(op === '==') return E(`(${L.c}.p === ${R.c}.p)`, TY.bool, {rv:true}); if(op === '!=') return E(`(${L.c}.p !== ${R.c}.p)`, TY.bool, {rv:true}); }
    this.err(`invalid operands of types '${tname(lt)}' and '${tname(rt)}' to binary 'operator${op}'`, n);
  },
  paren(c){ return /^[\w$.]+$/.test(c) ? c : `(${c})`; },
  scoreCall(f, args){
    const ps = f.params; const min = ps.filter(p => !p.def).length;
    if(args.length < min || args.length > ps.length) return Infinity;
    let s = 0;
    for(let i = 0; i < args.length; i++){
      const pt = ps[i].t; let sc = this.score(args[i], pt);
      if(sc >= 100) return Infinity;
      if(pt.k === 'ref' && pt.rv && !args[i].rv) return Infinity;
      if(pt.k === 'ref' && !pt.c && !pt.rv && isPrim(pt.to) && !args[i].lv) return Infinity;
      s += sc;
    }
    return s;
  },
  callOp(op, args, node){
    const L = unref(args[0].t); const cands = [];
    if(L.k === 'cls'){ this.fillClass(L.c); const ms = this.findMethods(L.c, 'operator' + op); if(ms) for(const m of ms) cands.push({f:m, member:true, s:this.scoreCall(m, args.slice(1))}); }
    const fl = this.funcs.get('operator' + op); if(fl) for(const f of fl) cands.push({f, member:false, s:this.scoreCall(f, args)});
    let best = null; for(const c of cands) if(c.s < Infinity && (!best || c.s < best.s)) best = c;
    if(!best) return null;
    if(best.member) return this.userCall(best.f, args[0].c, args.slice(1), node);
    return this.retEx(best.f, `${best.f.js}(${this.prepArgs(best.f, args, node).join(', ')})`, node);
  },
  opCallCode(op, args){ const r = this.callOp(op, args, null); if(!r) this.err(`no match for 'operator${op}'`); return r.c; },
  findOpFree(){},
  unEx(n){
    const op = n.op;
    if(op === '&'){
      const x = this.ex(n.x); const t = unref(x.t);
      if(x.t.k === 'fn' && !x.lv) return x;
      if(isPrim(t) && x.lv) return E(this.refOf(x.lv, n), {k:'ptr', to:t}, {rv:true});
      if(t.k === 'arr') return E(this.convert(x, {k:'ptr', to:t.of}, n), {k:'ptr', to:t.of}, {rv:true});
      return E(x.c, {k:'ptr', to:t}, {rv:true});
    }
    const x = this.ex(n.x); const t = unref(x.t);
    if(op === '*'){
      if(t.k === 'ptr'){ if(ptrIsP(t)) return {c:`${x.c}.v`, t:t.to, lv:{mode:'pv', o:x.c}}; return {c:x.c, t:t.to, lv:true}; }
      if(t.k === 'std' && (t.n === 'unique_ptr' || t.n === 'shared_ptr')) return {c:`${x.c}.p`, t:t.a[0], lv:true};
      if(t.k === 'arr') return {c:`${x.c}[0]`, t:t.of, lv:{mode:'idx', o:x.c, k:'0'}};
      if(t.k === 'str') return E(`${x.c}.charCodeAt(0)`, TY.char, {rv:true});
      if(t.k === 'cls'){ const r = this.callOp('*', [x], n); if(r) return r; }
      this.err(`invalid type argument of unary '*' (have '${tname(t)}')`, n);
    }
    if(op === '++' || op === '--') return this.incdec(n, x, t);
    if(t.k === 'cls'){
      const r = op === '-' || op === '+' || op === '!' || op === '~' ? this.callOp(op, [x], n) : null; if(r) return r;
      if(op === '!'){ return E(`!${this.toBool(x, n)}`, TY.bool, {rv:true}); }
      this.err(`no match for 'operator${op}' (operand type is '${tname(t)}')`, n);
    }
    if(op === '!') return E(`!${this.toBool(x, n)}`, TY.bool, {rv:true});
    if(t.k !== 'n') this.err(`wrong type argument to unary '${op}'`, n);
    const pt = arith(t, TY.int); const c = convN(x.c, t.n, pt.n);
    if(op === '+') return E(c, pt, {rv:true, cv:x.cv});
    if(op === '-'){ if(pt.n === 'double' || pt.n === 'float' || pt.n === 'long' || pt.n === 'ulong' || pt.n === 'size') return E(`(-${this.paren(c)})`, pt, {rv:true, cv: x.cv !== undefined ? -x.cv : undefined}); return E(wrapN(`-${this.paren(c)}`, pt.n), pt, {rv:true}); }
    if(op === '~'){ if(isFlt(pt)) this.err("wrong type argument to bit-complement", n); return E(pt.n === 'uint' ? `(~${this.paren(c)}>>>0)` : `(~${this.paren(c)})`, pt, {rv:true}); }
    this.err('bad unary operator', n);
  },
  incdec(n, x, t){
    const op = n.op === '++' ? '+' : '-';
    if(t.k === 'cls'){ const post = !!n.post; const ms = this.findMethods(t.c, 'operator' + n.op); const args = post ? [E('0', TY.int)] : []; const r = this.callOp(n.op, [x].concat(args), n); if(r) return r; this.err(`no match for 'operator${n.op}' (operand type is '${tname(t)}')`, n); }
    if(!x.lv) this.err(`lvalue required as ${n.post ? 'increment' : 'decrement'} operand`, n);
    let step;
    if(t.k === 'n'){ step = (g) => t.n === 'bool' ? 'true' : this.arithCode(op, g, '1', arith(t, TY.int).n === t.n ? t.n : t.n === 'char' || t.n === 'uchar' || t.n === 'short' || t.n === 'ushort' ? t.n : arith(t, TY.int).n); }
    else if(t.k === 'ptr') step = g => `$pa(${g}, ${op === '-' ? '-1' : '1'})`;
    else this.err(`cannot increment value of type '${tname(t)}'`, n);
    if(t.k === 'n' && (t.n === 'char' || t.n === 'uchar' || t.n === 'short' || t.n === 'ushort')) step = g => wrapN(`${g} ${op} 1`, t.n);
    if(n.post && !this.discard){
      const tm = this.tmp();
      return E(this.withStab(x.lv, l => `(${tm} = ${this.lvGet(l)}, ${this.lvSet(l, step(tm))}, ${tm})`), t, {rv:true});
    }
    return E(this.withStab(x.lv, l => `(${this.lvSet(l, step(this.lvGet(l)))})`), t, {rv:true});
  },
  asgEx(n){
    const L = this.ex(n.l); const lt = unref(L.t); const op = n.op;
    if(op === '='){
      if(!L.lv && lt.k !== 'cls') this.err('lvalue required as left operand of assignment', n);
      const R = this.ex(n.r);
      if(lt.k === 'cls'){
        if(R.t.k === 'init'){ const tmpv = this.fromInit(R, lt, n); return E(`${this.asgFn(lt.c)}(${L.c}, ${tmpv})`, lt, {lv:true}); }
        const ms = this.findMethods(lt.c, 'operator=');
        if(ms){ const cands = ms; const f = this.pickOverload(cands, [R], n, 'operator='); return this.userCallRet(f, L.c, [R], n, lt); }
        const rc = this.convert(R, lt, n);
        return E(`${this.asgFn(lt.c)}(${L.c}, ${rc})`, lt, {lv:true});
      }
      if(!isPrim(lt)){
        const rc = R.t.k === 'init' ? this.fromInit(R, lt, n) : this.convertCopy(R, lt, n);
        if(lt.k === 'arr') this.err('invalid array assignment', n);
        return E(`$set(${L.c}, ${rc})`, lt, {lv:true});
      }
      if(R.t.k === 'init') return E(this.lvSet(L.lv, this.fromInit(R, lt, n)), lt, {rv:true});
      return E(`(${this.lvSet(L.lv, this.convert(R, lt, n))})`, lt, {lv:L.lv});
    }
    const bop = op.slice(0, -1);
    const R = this.ex(n.r);
    if(lt.k === 'cls'){
      const r = this.callOp(op, [L, R], n); if(r) return r;
      this.err(`no match for 'operator${op}' (operand types are '${tname(lt)}' and '${tname(unref(R.t))}')`, n);
    }
    if(!L.lv) this.err('lvalue required as left operand of assignment', n);
    const rt = unref(R.t);
    if(lt.k === 'str'){
      if(bop !== '+') this.err(`invalid operands to binary '${bop}'`, n);
      return E(this.withStab(L.lv, l => `(${this.lvSet(l, `${this.lvGet(l)} + ${this.strOf(R, n)}`)})`), lt, {rv:true});
    }
    if(lt.k === 'ptr' && (bop === '+' || bop === '-')) return E(this.withStab(L.lv, l => `(${this.lvSet(l, `$pa(${this.lvGet(l)}, ${bop === '-' ? '-' : ''}${this.paren(R.c)})`)})`), lt, {rv:true});
    if(lt.k !== 'n' || rt.k !== 'n') this.err(`invalid operands of types '${tname(lt)}' and '${tname(rt)}' to binary 'operator${op}'`, n);
    return E(this.withStab(L.lv, l => {
      const cur = E(this.lvGet(l), lt);
      const res = this.numBin(bop, cur, R, n);
      return `(${this.lvSet(l, convN(res.c, res.t.n, lt.n))})`;
    }), lt, {rv:true});
  },
  userCallRet(f, objCode, args, node, lt){ const r = this.userCall(f, objCode, args, node); return r; },
  asgFn(ci){
    if(ci.asgJs) return ci.asgJs;
    ci.asgJs = ci.js + '$asg'; const lines = [];
    for(const f of this.allFields(ci)){
      const t = f.t;
      if(t.k === 'cls'){ const ms = this.findMethods(t.c, 'operator='); lines.push(`${this.asgFn(t.c)}(d.${f.name}, s.${f.name});`); }
      else if(isPrim(t)) lines.push(`d.${f.name} = s.${f.name};`);
      else lines.push(`$set(d.${f.name}, ${this.copyCode('s.' + f.name, t)});`);
    }
    this.funcOut.push(`function ${ci.asgJs}(d, s){ if(d === s) return d;\n${lines.join('\n')}\nreturn d; }`);
    return ci.asgJs;
  },
  condEx(n){
    const c = this.cond(n.c); const a = this.ex(n.a), b = this.ex(n.b);
    const at = unref(a.t), bt = unref(b.t);
    let t;
    if(at.k === 'n' && bt.k === 'n') t = at.n === bt.n ? at : arith(at, bt);
    else if(at.k === 'null') t = bt; else if(bt.k === 'null') t = at; else t = at;
    if(at.k === 'init' || bt.k === 'init') this.err('cannot deduce type of conditional with braces', n);
    return E(`(${c} ? ${this.convert(a, t, n)} : ${this.convert(b, t, n)})`, t, {rv: a.rv && b.rv, lv: a.lv && b.lv && sameT(at, bt) && !isPrim(t) ? true : undefined});
  },
  memEx(n){
    const o = this.ex(n.o); let ot = unref(o.t); let obj = o.c;
    if(n.arrow){
      if(ot.k === 'ptr'){ obj = ptrIsP(ot) ? `${o.c}.v` : o.c; ot = ot.to; }
      else if(ot.k === 'std' && (ot.n === 'unique_ptr' || ot.n === 'shared_ptr')){ obj = `${o.c}.p`; ot = ot.a[0]; }
      else if(ot.k === 'cls'){ const r = this.callOp('->', [o], n); if(r){ const rt = unref(r.t); obj = rt.k === 'ptr' ? r.c : r.c; ot = rt.k === 'ptr' ? rt.to : rt; } else this.err(`base operand of '->' has non-pointer type '${tname(ot)}'`, n); }
      else this.err(`base operand of '->' has non-pointer type '${tname(ot)}'`, n);
    } else if(ot.k === 'ptr') this.err(`'${tname(ot)}' is a pointer; did you mean to use '->'?`, n);
    const name = n.name;
    if(ot.k === 'cls'){
      this.fillClass(ot.c);
      const ff = this.findField(ot.c, name);
      if(ff) return {c:`${obj}.${name}`, t: ff.f.t, lv:{mode:'prop', o:obj, name}};
      const st = this.findStatic(ot.c, name); if(st) return this.globalEx(st);
      this.err(`'${tname(ot)}' has no member named '${name}'`, n);
    }
    if(ot.k === 'std' && ot.n === 'pair'){
      if(name === 'first' || name === 'second') return {c:`${obj}.${name}`, t: ot.a[name === 'first' ? 0 : 1], lv:{mode:'prop', o:obj, name}};
    }
    this.err(`'${tname(ot)}' has no member named '${name}'`, n);
  },
  idxEx(n){
    const a = this.ex(n.a); const at = unref(a.t); const i = this.ex(n.i); const it = unref(i.t);
    if(at.k === 'cls'){ const r = this.callOp('[]', [a, i], n); if(r) return r; this.err(`no match for 'operator[]' (operand types are '${tname(at)}' and '${tname(it)}')`, n); }
    if(at.k === 'std' && at.n === 'map'){
      const e = `${a.c}.at$(${this.convert(i, at.a[0], n)}, () => ${this.defVal(at.a[1])})`;
      return {c:`${e}.second`, t: at.a[1], lv: isPrim(at.a[1]) ? {mode:'prop', o:e, name:'second'} : true};
    }
    if(it.k !== 'n') this.err(`invalid types for array subscript`, n);
    const ic = convN(i.c, it.n, 'int');
    if(at.k === 'arr') return {c:`${a.c}[${ic}]`, t: at.of, lv: isPrim(at.of) ? {mode:'idx', o:a.c, k:ic} : true};
    if(at.k === 'str'){ if(a.lv) return {c:`${a.c}.charCodeAt(${ic})`, t:TY.char, lv:{mode:'schar', base:a.lv, s:a.c, k:ic}}; return E(`${a.c}.charCodeAt(${ic})`, TY.char, {rv:true}); }
    if(at.k === 'std' && (at.n === 'vector' || at.n === 'array')) return {c:`${a.c}.a[${ic}]`, t: at.a[0], lv: isPrim(at.a[0]) ? {mode:'idx', o:`${a.c}.a`, k:ic} : true};
    if(at.k === 'ptr'){
      if(ptrIsP(at)){ const p = simple(a.c) ? a.c : this.tmp(); const pre = simple(a.c) ? '' : `(${p} = ${a.c}, `; const post = pre ? ')' : ''; return {c:`${pre}${p}.a[${p}.k + ${ic}]${post}`, t: at.to, lv:{mode:'idx', o:`${a.c}.a`, k:`${a.c}.k + ${ic}`}}; }
      return {c:`$ix(${a.c}, ${ic})`, t: at.to, lv:true};
    }
    if(at.k === 'std' && at.n === 'map'){
      const e = `${a.c}.at$(${this.convert(i, at.a[0], n)}, () => ${this.defVal(at.a[1])})`;
      return {c:`${e}.second`, t: at.a[1], lv: isPrim(at.a[1]) ? {mode:'prop', o:e, name:'second'} : true};
    }
    this.err(`invalid types '${tname(at)}[${tname(it)}]' for array subscript`, n);
  },
  castCode(a, t, node, kind){
    const from = unref(a.t);
    if(t.k === 'n'){
      if(from.k === 'n') return convN(a.c, from.n, t.n);
      if(from.k === 'ptr') return t.n === 'bool' ? `(${a.c}!==null)` : '0';
      return this.convert(a, t, node);
    }
    if(t.k === 'ptr'){
      if(kind === 'dynamic_cast' && t.to.k === 'cls') return `$dyn(${a.c}, ${JSON.stringify(t.to.c.name)})`;
      if(from.k === 'n' && a.cv === 0) return 'null';
      if(from.k === 'arr') return this.convert(a, t, node);
      return a.c;
    }
    if(t.k === 'cls' && from.k !== 'cls') return this.initCode(t, {kind:'ctor', args:[node.x]}, node);
    return this.convert(a, t, node);
  },
  castEx(n){
    const t = this.rt(n.type); const x = this.ex(n.x);
    if(n.kind === 'dynamic_cast' && t.k === 'ref'){ const ct = t.to; return E(`$dynref(${x.c}, ${JSON.stringify(ct.c.name)})`, ct, {lv:true}); }
    const tt = unref(t);
    if(t.k === 'ref') return {c: x.c, t: tt, lv: x.lv};
    return E(this.castCode(x, tt, n, n.kind), tt, {rv:true});
  },
  newEx(n){
    const t = this.rt(n.type);
    if(n.arrN){
      const cnt = this.convert(this.ex(n.arrN), TY.int, n);
      if(t.k === 'cls'){ const mk = this.ctorCall(t.c, [], n); return E(`$arr(${cnt}, () => ${mk})`, {k:'ptr', to:t}, {rv:true}); }
      let init = `$arr(${cnt}, () => ${this.defVal(t)})`;
      if(n.init){ const vals = n.init.items.map(x => this.convert(this.ex(x), t, n)); init = `$arrInit(${cnt}, [${vals.join(', ')}], () => ${this.defVal(t)})`; }
      return E(`new $P(${init}, 0)`, {k:'ptr', to:t}, {rv:true});
    }
    if(t.k === 'cls') return E(this.initCode(t, n.init ? {kind:'brace', items:n.init.items} : n.args ? {kind:'ctor', args:n.args} : null, Object.assign({}, n, {line:n.line})), {k:'ptr', to:t}, {rv:true});
    const code = this.initCode(t, n.init ? {kind:'brace', items:n.init.items} : n.args ? {kind:'ctor', args:n.args} : null, n);
    if(isPrim(t)) return E(`new $P([${code}], 0)`, {k:'ptr', to:t}, {rv:true});
    return E(code, {k:'ptr', to:t}, {rv:true});
  },
  delEx(n){
    const x = this.ex(n.x); const t = unref(x.t);
    if(t.k !== 'ptr') this.err("type argument of 'delete' must be a pointer", n);
    const to = t.to;
    if(to.k === 'cls' && this.clsDtor(to.c)){
      if(n.arr) return E(`$delArr(${x.c}, e => ${this.dtorCode(to, 'e')})`, TY.void, {rv:true});
      const p = simple(x.c) ? x.c : this.tmp(); const pre = simple(x.c) ? '' : `${p} = ${x.c}, `;
      return E(`(${pre}${p} !== null && (${this.dtorCode(to, p)}))`, TY.void, {rv:true});
    }
    return E('undefined', TY.void, {rv:true});
  },
  throwEx(n){
    if(!n.x) return E(`$rethrow(${this.fn.catchVar || 'null'})`, TY.void, {rv:true});
    const x = this.ex(n.x); const t = unref(x.t);
    let tag = 'int', val = x.c;
    if(t.k === 'cls'){ tag = 'cls'; val = x.rv ? x.c : this.copyCode(x.c, t); }
    else if(t.k === 'str') tag = 'str'; else if(t.k === 'n') tag = isFlt(t) ? 'double' : t.n === 'bool' ? 'bool' : t.n === 'char' ? 'char' : 'int'; else tag = 'ptr';
    return E(`$throw(${val}, ${JSON.stringify(tag)})`, TY.void, {rv:true});
  },
  strCtor(args, node){
    const t0 = unref(args[0].t);
    if(args.length === 2 && t0.k === 'n') return `$rep(${this.convert(args[0], TY.int, node)}, ${this.convert(args[1], TY.char, node)})`;
    if(args.length === 2) return `${args[0].c}.substring(0, ${this.convert(args[1], TY.int, node)})`;
    if(args.length === 3) return `$substr(${args[0].c}, ${this.convert(args[1], TY.int, node)}, ${this.convert(args[2], TY.int, node)})`;
    return args[0].c;
  },
  stdInit(t, init, node){
    const args = init.kind === 'copy' ? [this.ex(init.e)] : init.kind === 'ctor' ? init.args.map(x => this.ex(x)) : null;
    if(init.kind === 'brace'){ const items = init.items.map(x => this.ex(x)); if(t.n === 'pair' || (t.n === 'vector' && items.length === 1 && unref(items[0].t).k === 'std' && unref(items[0].t).n === 'vector' && t.a[0].k !== 'std')) return this.fromInit(E(null, {k:'init', items}), t, node);
      if(t.n === 'unique_ptr' || t.n === 'shared_ptr') return items.length ? this.convertCopy(items[0], t, node) : this.defVal(t);
      return this.fromInit(E(null, {k:'init', items}), t, node); }
    const e = t.a[0];
    if(args.length === 0) return this.defVal(t);
    const a0 = args[0], a0t = unref(a0.t);
    if(init.kind === 'copy' && a0t.k === 'init') return this.fromInit(a0, t, node);
    if(a0t.k === 'std' && a0t.n === t.n && args.length === 1){ return a0.rv ? a0.c : this.copyCode(a0.c, t); }
    if(a0t.k === 'std' && (a0t.n === 'unique_ptr' || a0t.n === 'shared_ptr') && t.n === a0t.n){ return a0.rv ? a0.c : this.copyCode(a0.c, t); }
    switch(t.n){
      case 'vector': {
        if(args.length === 1 && a0t.k === 'n') return `$vecN(${this.convert(a0, TY.int, node)}, () => ${this.defVal(e)})`;
        if(args.length >= 2 && a0t.k === 'n'){ const v = this.convertCopy(args[1], e, node); return needCopy(e) ? `$vecN(${this.convert(a0, TY.int, node)}, () => ${this.copyCode(v, e)})` : `$vecN(${this.convert(a0, TY.int, node)}, () => ${v})`; }
        if(args.length === 2 && a0t.k === 'ptr') return `$vecRange(${a0.c}, ${args[1].c})`;
        break; }
      case 'unique_ptr': { if(a0t.k === 'ptr'){ return `new $U(${a0.c})`; } break; }
      case 'shared_ptr': { if(a0t.k === 'ptr'){ return `new $Sh(${a0.c}, {n:1})`; } break; }
      case 'priority_queue': case 'set': case 'map': case 'stack': case 'queue': break;
      case 'ostream': return 'new $Os()';
      case 'istringstream': return `new $Is(${a0.c})`;
      case 'stringstream': return a0t.k === 'str' ? `new $Ss(${a0.c})` : 'new $Ss()';
    }
    if(args.length >= 1 && (t.n === 'priority_queue' || t.n === 'set' || t.n === 'map')) return this.defVal(t);
    this.err(`no matching constructor for '${tname(t)}'`, node);
  },
  lamEx(n){
    const hint = this.lamHint; this.lamHint = null;
    const saveFn = this.fn; const outer = this.fn;
    const names = new Set();
    // by-value captures
    const snaps = [];
    const scan = (o) => { if(!o || typeof o !== 'object') return; if(Array.isArray(o)){ o.forEach(scan); return; } if(o.e === 'id') names.add(o.name); for(const k in o) if(k !== 'line' && typeof o[k] === 'object') scan(o[k]); };
    scan(n.body);
    const caps = n.caps;
    const byVal = new Map();
    for(const c of caps.list) if(!c.ref) byVal.set(c.name, true);
    if(caps.def === '='){ for(const nm of names){ const v = this.lookup(nm); if(v && !v.global) byVal.set(nm, true); } }
    this.fn = {f: outer && outer.f, cls: outer && outer.cls, ret: n.ret ? this.rt(n.ret) : {k:'auto'}, temps: new Set(), tn: 0, boxed: outer ? outer.boxed : new Set(), needBox: outer ? outer.needBox : new Set(), env: outer ? outer.env : {}, lam: true, catchVar: outer && outer.catchVar, line: n.line};
    this.fn.f = outer && outer.f;
    this.pushScope();
    const wrapParams = [], wrapArgs = [];
    for(const [nm] of byVal){ const v = this.lookup(nm); if(!v) continue; const nv = this.declVar(nm, v.t, {js: v.js}); let rd = this.varRead(v);
      this.sc[this.sc.length - 1].set(nm, nv); wrapParams.push(v.js); wrapArgs.push(needCopy(v.t) && !v.ref ? this.copyCode(rd, v.t) : rd); }
    const ps = [];
    n.params.forEach((p, i) => {
      let t = this.rt(p.type); const base = unref(t);
      if(base.k === 'auto'){ if(!hint || !hint[i]) this.err('generic lambdas are only supported as arguments to standard algorithms', n); t = t.k === 'ref' ? {k:'ref', to:hint[i], c:t.c} : hint[i]; }
      const isRef = t.k === 'ref' && isPrim(t.to) && !t.c && !t.rv;
      const nm = p.name || '$p' + i;
      const v = this.declVar(nm, unref(t), {ref: isRef, js: jsName(nm)}); ps.push(jsName(nm)); n.ptypes = (n.ptypes || []); n.ptypes[i] = t;
    });
    const ptypes = n.params.map((p, i) => n.ptypes[i]);
    const body = this.blockBody(n.body.body);
    this.popScope();
    const f = this.fn; this.fn = saveFn;
    let ret = f.ret.k === 'auto' ? (f.inferred || TY.void) : f.ret;
    const temps = f.temps.size ? `let ${[...f.temps].join(',')};` : '';
    // lambdas that are bound to by-reference params would need P arguments: keep their parameter types
    let code = `((${ps.join(', ')}) => { ${temps}\n${body}\n})`;
    if(wrapParams.length) code = `((${wrapParams.join(', ')}) => ${code})(${wrapArgs.join(', ')})`;
    return E(code, {k:'fn', ret, params: ptypes}, {rv:true});
  },
});
