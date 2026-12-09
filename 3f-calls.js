const R = (c, t) => ({c, t, rv:true});
const ITT = to => ({k:'ptr', to, it:true});
Object.assign(Gen.prototype, {
  args(n){ return n.args.map(a => this.ex(a)); },
  callEx(n){
    const f = n.f;
    if(f.e === 'id') return this.callId(n, f);
    if(f.e === 'mem') return this.callMem(n, f);
    const fv = this.ex(f); return this.callValue(fv, this.args(n), n);
  },
  callValue(fv, args, n){
    const t = unref(fv.t);
    if(t.k === 'fn'){
      if(args.length !== t.params.length) this.err(`wrong number of arguments (${args.length}) in call to function of ${t.params.length} parameters`, n);
      const codes = t.params.map((p, i) => this.convertArg(p, args[i], n));
      return this.retEx2(t.ret, `${fv.c}(${codes.join(', ')})`);
    }
    if(t.k === 'std' && t.n === 'cmpobj') return R(`${fv.c}(${args.map(a => a.c).join(', ')})`, TY.bool);
    if(t.k === 'cls'){ const ms = this.findMethods(t.c, 'operator()'); if(ms){ const m = this.pickOverload(ms, args, n, 'operator()'); return this.userCall(m, fv.c, args, n); } }
    this.err(`expression of type '${tname(t)}' cannot be used as a function`, n);
  },
  retEx2(r, c){ if(r.k === 'ref'){ const t = r.to; if(isPrim(t)) return {c:`${c}.v`, t, lv:{mode:'pv', o:c}}; return {c, t, lv:true}; } return {c, t:r, rv:true}; },
  callId(n, f){
    const name = f.name;
    const v = this.lookup(name);
    if(v){ const fv = this.varEx(v); return this.callValue(fv, this.args(n), n); }
    if(this.fn && this.fn.cls){
      const ms = this.findMethods(this.fn.cls, name);
      if(ms){
        const args = this.args(n); const m = this.pickOverload(ms, args, n, name);
        if(!m.stat && this.fn.f && this.fn.f.stat) this.err(`cannot call member function '${name}' without object`, n);
        return this.userCall(m, '$this', args, n);
      }
      const ff = this.findField(this.fn.cls, name);
      if(ff){ const lv = {mode:'prop', o:'$this', name}; return this.callValue({c:`$this.${name}`, t:ff.f.t, lv}, this.args(n), n); }
    }
    if(name.includes('::')){
      const i = name.lastIndexOf('::'), cn = name.slice(0, i), mn = name.slice(i + 2);
      const ci = this.classes.get(cn);
      if(ci){ this.fillClass(ci); const ms = this.findMethods(ci, mn);
        if(ms){ const args = this.args(n); const m = this.pickOverload(ms, args, n, name); return this.userCall(m, '$this', args, n, true); }
        this.err(`'${mn}' is not a member of '${cn}'`, n); }
      if(this.builtinQual(name, n)) return this.builtinQual(name, n);
    }
    const fl = this.funcs.get(name), tl = this.ftmpl.get(name);
    if(fl || tl){
      const args = this.args(n);
      let cands = (fl || []).filter(c => this.scoreCall(c, args) < Infinity);
      let best = null, bs = Infinity;
      for(const c of cands){ const s = this.scoreCall(c, args); if(s < bs){ bs = s; best = c; } }
      if(!best && tl){ best = this.instFunc(tl, args, f.targs, n); }
      else if(best && tl && bs > 0){ const t2 = this.instFunc(tl, args, f.targs, n, true); if(t2 && this.scoreCall(t2, args) < bs) best = t2; }
      if(!best){ const an = args.map(a => a.t.k === 'init' ? '{...}' : tname(unref(a.t))).join(', '); this.err(`no matching function for call to '${name}(${an})'`, n); }
      this.ensureRet(best);
      return this.retEx(best, `${best.js}(${this.prepArgs(best, args, n).join(', ')})`, n);
    }
    if(this.globals.has(name)){ const g = this.globals.get(name); return this.callValue(this.globalEx(g), this.args(n), n); }
    const bf = this.BF[name]; if(bf) return bf.call(this, n, f);
    this.err(`'${name}' was not declared in this scope`, n);
  },
  instFuncExplicit(name, targs, node){
    const tl = this.ftmpl.get(name); return this.instFunc(tl, [], targs.map(t => t), node);
  },
  instFunc(tl, args, targs, node, soft){
    outer: for(const ft of tl){
      const d = ft.ast; const env = {}; const names = new Set(d.tp.map(p => p.name));
      d.tp.forEach((p, i) => { if(targs && targs[i] !== undefined) env[p.name] = targs[i].k !== undefined || targs[i].val !== undefined ? targs[i] : this.targ(targs[i], this.fn ? this.fn.env : {}); });
      const ps = d.params.filter(p => !p.variadic);
      if(args.length > ps.length || args.length < ps.filter(p => !p.def).length) continue;
      try { ps.forEach((p, i) => { if(i < args.length) this.unify(p.type, args[i].t, env, names); }); } catch(e){ if(e instanceof CError) continue; throw e; }
      for(const p of d.tp){ if(env[p.name] === undefined){ if(p.def) env[p.name] = p.type ? this.rt(p.def, env) : {val: this.constInt(p.def, env)}; else continue outer; } }
      const key = d.tp.map(p => { const v = env[p.name]; return v.val !== undefined ? v.val : tkey(v); }).join('_');
      if(ft.inst.has(key)) return ft.inst.get(key);
      const f = new FuncInfo(d.name, null); f.ast = d; f.env = env; f.line = d.line;
      f.params = ps.map(p => ({name:p.name, t: this.rt(p.type, env), def: p.def}));
      const retAst = d.ret; f.ret = retAst.k === 'auto' ? {k:'auto'} : this.rt(retAst, env);
      f.key = safeId(d.name) + '$' + key; f.js = 'f_' + f.key + '_' + (this.uid++);
      ft.inst.set(key, f); this.queue.push(f);
      return f;
    }
    return null;
  },
  unify(a, t, env, names){
    t = t.k === 'ref' ? t.to : t;
    switch(a.k){
      case 'ref': return this.unify(a.to, t, env, names);
      case 'ptr': if(t.k === 'ptr') this.unify(a.to, t.to, env, names); else if(t.k === 'arr') this.unify(a.to, t.of, env, names); else if(t.k === 'str' && a.to.k === 'name' && names.has(a.to.name)){ if(env[a.to.name] === undefined) env[a.to.name] = TY.char; } else throw new CError('mismatch', 0); return;
      case 'arr': if(t.k === 'arr') this.unify(a.of, t.of, env, names); return;
      case 'fn': if(t.k === 'fn'){ this.unify(a.ret, t.ret, env, names); a.params.forEach((p, i) => t.params[i] && this.unify(p, t.params[i], env, names)); } return;
      case 'name':
        if(names.has(a.name) && !a.args){ let u = t; if(u.k === 'arr') u = {k:'ptr', to:u.of}; if(u.k === 'init') throw new CError('mismatch', 0); if(env[a.name] === undefined) env[a.name] = u; else if(!sameT(env[a.name], u) && !(isNum(u) && isNum(env[a.name]))) throw new CError('conflicting deduction', 0); return; }
        if(a.args){
          if(t.k === 'std'){ a.args.forEach((x, i) => { if(t.a[i] && x.k !== 'val') this.unify(x, t.a[i], env, names); }); return; }
          if(t.k === 'cls' && t.c.tmplName === a.name){ const tp = t.c.ast.tp; a.args.forEach((x, i) => { const v = t.c.env[tp[i].name]; if(x.k === 'val'){ if(x.e.e === 'id' && names.has(x.e.name)) env[x.e.name] = v; } else if(v && v.k) this.unify(x, v, env, names); }); return; }
          throw new CError('mismatch', 0);
        }
    }
  },
  callMem(n, f){
    const o = this.ex(f.o); let ot = unref(o.t); let obj = o.c; const name = f.name;
    if(f.arrow){
      if(ot.k === 'ptr'){ obj = ptrIsP(ot) ? `${o.c}.v` : o.c; ot = ot.to; }
      else if(ot.k === 'std' && (ot.n === 'unique_ptr' || ot.n === 'shared_ptr')){ obj = `${o.c}.p`; ot = ot.a[0]; }
      else if(ot.k === 'cls'){ const r = this.callOp('->', [o], n); if(r){ const rt = unref(r.t); obj = r.c; ot = rt.k === 'ptr' ? rt.to : rt; } }
      else this.err(`base operand of '->' has non-pointer type '${tname(ot)}'`, n);
    } else if(ot.k === 'ptr' && ot.to.k === 'cls') this.err(`'${tname(ot)}' is a pointer; did you mean to use '->'?`, n);
    if(ot.k === 'cls'){
      this.fillClass(ot.c);
      const ms = this.findMethods(ot.c, name);
      if(ms){ const args = this.args(n); const m = this.pickOverload(ms, args, n, name); return this.userCall(m, obj, args, n); }
      const ff = this.findField(ot.c, name);
      if(ff) return this.callValue({c:`${obj}.${name}`, t:ff.f.t, lv:true}, this.args(n), n);
      this.err(`'${tname(ot)}' has no member named '${name}'`, n);
    }
    return this.stdMethod(ot, name, {c:obj, lv:o.lv, t:ot, o}, n);
  },
  // ---------- stream insertion / extraction ----------
  streamOut(L, rn, n){
    const R_ = this.ex(rn); const t = unref(R_.t); let c;
    const s = L.c;
    if(t.k === 'str') c = `${s}.s(${R_.c})`;
    else if(t.k === 'n'){ if(t.n === 'char' || t.n === 'uchar') c = `${s}.c(${R_.c})`; else if(t.n === 'bool') c = `${s}.b(${R_.c})`; else if(isFlt(t)) c = `${s}.d(${R_.c}, ${t.n === 'float'})`; else c = `${s}.n(${R_.c})`; }
    else if(t.k === 'manip') c = `${s}.m(${R_.c})`;
    else if(t.k === 'ptr' || t.k === 'null' || t.k === 'fn') c = `${s}.p(${R_.c})`;
    else if(t.k === 'cls' || t.k === 'std'){
      const r = this.callOp('<<', [L, R_], n); if(r) return r;
      if(t.k === 'std' && (t.n === 'unique_ptr' || t.n === 'shared_ptr')) c = `${s}.p_(${R_.c}.p)`;
      else this.err(`no match for 'operator<<' (operand types are '${tname(L.t)}' and '${tname(t)}')`, n);
    }
    else if(t.k === 'arr' && isNum(t.of) && t.of.n === 'char') c = `${s}.s(${R_.c})`;
    else this.err(`no match for 'operator<<' (operand types are '${tname(L.t)}' and '${tname(t)}')`, n);
    return {c, t: L.t, rv:true};
  },
  streamIn(L, rn, n){
    const R_ = this.ex(rn); const t = unref(R_.t);
    if(t.k === 'cls'){ const r = this.callOp('>>', [L, R_], n); if(r) return r; }
    if(!R_.lv) this.err(`no match for 'operator>>' (operand types are '${tname(L.t)}' and '${tname(t)}')`, n);
    let kind, wrap = x => x;
    if(t.k === 'str') kind = 's';
    else if(t.k === 'n'){ if(isFlt(t)) kind = 'd'; else if(t.n === 'char' || t.n === 'uchar') kind = 'c'; else if(t.n === 'bool') kind = 'b'; else { kind = 'i'; wrap = x => convN(x, 'long', t.n); } }
    else this.err(`no match for 'operator>>' (operand types are '${tname(L.t)}' and '${tname(t)}')`, n);
    const setc = this.lvSet(R_.lv, wrap('$v'));
    return {c: `${L.c}.rd(${JSON.stringify(kind)}, $v => ${setc})`, t: L.t, rv:true};
  },
  // ---------- ids that are library objects ----------
  builtinId(name, n){
    switch(name){
      case 'cout': return {c:'$cout', t:OSTREAM, lv:true}; case 'cerr': return {c:'$cerr', t:OSTREAM, lv:true}; case 'clog': return {c:'$cerr', t:OSTREAM, lv:true};
      case 'cin': return {c:'$cin', t:ISTREAM, lv:true};
      case 'endl': return R('$endl', TY.manip); case 'ends': return R('$ends', TY.manip); case 'flush': return R('$flush', TY.manip);
      case 'fixed': case 'scientific': case 'left': case 'right': case 'boolalpha': case 'noboolalpha': case 'showpoint': case 'noshowpoint': case 'hex': case 'dec': case 'oct': case 'skipws': case 'noskipws': case 'uppercase': case 'showpos': case 'noshowpos': case 'internal': case 'ws':
        return R(`$manip.${name}`, TY.manip);
      case 'npos': return R('$NPOS', TY.size);
    }
    return null;
  },
  builtinQual(name, n){
    switch(name){
      case 'ios::sync_with_stdio': case 'ios_base::sync_with_stdio': return R('undefined', TY.void);
    }
    return null;
  },
});
