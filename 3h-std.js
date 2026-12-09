Object.assign(Gen.prototype, {
  stdMethod(t, name, o, n){
    const a = this.args(n); const c = o.c; const I = x => this.convert(x, TY.int, n); const S = x => this.strOf(x, n);
    const bad = () => this.err(`'${tname(t)}' has no member named '${name}'`, n);
    const need = k => { if(a.length < k) this.err(`too few arguments to function '${name}'`, n); };
    if(t.k === 'str'){
      const mut = code => { if(!o.lv) this.err(`cannot modify this string with '${name}'`, n); return R(`(${this.lvSet(o.lv, code)}, undefined)`, TY.void); };
      switch(name){
        case 'length': case 'size': return R(`${c}.length`, TY.size);
        case 'empty': return R(`(${c}.length === 0)`, TY.bool);
        case 'c_str': case 'data': return R(c, TY.str);
        case 'substr': return R(`$substr(${c}, ${a[0] ? I(a[0]) : 0}${a[1] ? ', ' + I(a[1]) : ''})`, TY.str);
        case 'find': return R(`$sfind(${c}, ${S(a[0])}, ${a[1] ? I(a[1]) : 0})`, TY.size);
        case 'rfind': return R(`$srfind(${c}, ${S(a[0])}${a[1] ? ', ' + I(a[1]) : ''})`, TY.size);
        case 'find_first_of': case 'find_last_of': case 'find_first_not_of': case 'find_last_not_of': return R(`$s_${name}(${c}, ${S(a[0])}${a[1] ? ', ' + I(a[1]) : ''})`, TY.size);
        case 'compare': return R(`$scmp(${c}, ${S(a[0])})`, TY.int);
        case 'at': return R(`$sat(${c}, ${I(a[0])})`, TY.char);
        case 'front': return R(`${c}.charCodeAt(0)`, TY.char);
        case 'back': return R(`${c}.charCodeAt(${c}.length - 1)`, TY.char);
        case 'starts_with': return R(`${c}.startsWith(${S(a[0])})`, TY.bool);
        case 'ends_with': return R(`${c}.endsWith(${S(a[0])})`, TY.bool);
        case 'append': return a.length === 2 && unref(a[0].t).k === 'n' ? mut(`${c} + $rep(${I(a[0])}, ${this.convert(a[1], TY.char, n)})`) : mut(`${c} + ${S(a[0])}`);
        case 'push_back': return mut(`${c} + ${S(a[0])}`);
        case 'pop_back': return mut(`${c}.slice(0, -1)`);
        case 'clear': return mut('""');
        case 'assign': return mut(S(a[0]));
        case 'insert': return mut(`$sins(${c}, ${I(a[0])}, ${S(a[1])})`);
        case 'erase': return mut(`$sera(${c}, ${a[0] ? I(a[0]) : 0}${a[1] ? ', ' + I(a[1]) : ''})`);
        case 'replace': return mut(`$srep(${c}, ${I(a[0])}, ${I(a[1])}, ${S(a[2])})`);
        case 'resize': return mut(`$sresize(${c}, ${I(a[0])}${a[1] ? ', ' + this.convert(a[1], TY.char, n) : ''})`);
        case 'swap': return R(`$swapStr(${o.o.lv ? this.refOf(o.o.lv, n) : 'null'}, ${this.refOf(a[0].lv, n)})`, TY.void);
        case 'reserve': case 'shrink_to_fit': return R('undefined', TY.void);
        case 'begin': return R(`new $P(Array.from(${c}, x => x.charCodeAt(0)), 0)`, ITT(TY.char));
      }
      bad();
    }
    if(t.k === 'std'){
      const E_ = t.a[0];
      const itE = () => ITT(t.n === 'map' ? {k:'std', n:'pair', a:t.a} : E_);
      switch(t.n){
        case 'vector': case 'array': {
          const cp = x => this.convertCopy(x, E_, n);
          switch(name){
            case 'size': return R(`${c}.a.length`, TY.size); case 'empty': return R(`(${c}.a.length === 0)`, TY.bool); case 'capacity': return R(`${c}.a.length`, TY.size); case 'max_size': return R('1073741823', TY.size);
            case 'push_back': need(1); return R(`${c}.a.push(${cp(a[0])})`, TY.void);
            case 'emplace_back': return R(`${c}.a.push(${E_.k === 'cls' ? this.ctorCall(E_.c, a, n) : cp(a[0])})`, TY.void);
            case 'push_front': return R(`${c}.a.unshift(${cp(a[0])})`, TY.void);
            case 'emplace_front': return R(`${c}.a.unshift(${E_.k === 'cls' ? this.ctorCall(E_.c, a, n) : cp(a[0])})`, TY.void);
            case 'pop_back': return R(`$vpop(${c})`, TY.void); case 'pop_front': return R(`$vpopf(${c})`, TY.void);
            case 'back': return {c:`$bkv(${c})`, t:E_, lv: isPrim(E_) ? {mode:'pv', o:`$bk(${c})`} : true};
            case 'front': return {c:`$frv(${c})`, t:E_, lv: isPrim(E_) ? {mode:'pv', o:`$fr(${c})`} : true};
            case 'at': return {c:`$at(${c}, ${I(a[0])})`, t:E_, lv: isPrim(E_) ? {mode:'pv', o:`$atP(${c}, ${I(a[0])})`} : true};
            case 'clear': return R(`(${c}.a.length = 0, undefined)`, TY.void);
            case 'resize': return R(`$resize(${c}, ${I(a[0])}, () => ${a[1] ? cp(a[1]) : this.defVal(E_)})`, TY.void);
            case 'assign': return R(`$vassign(${c}, ${I(a[0])}, () => ${cp(a[1])})`, TY.void);
            case 'fill': return R(`${c}.a.fill(${cp(a[0])})`, TY.void);
            case 'insert': { if(a.length === 2) return R(`$vins(${c}, ${a[0].c}, ${cp(a[1])})`, ITT(E_)); if(a.length === 3 && unref(a[1].t).k === 'n') return R(`$vinsN(${c}, ${a[0].c}, ${I(a[1])}, ${cp(a[2])})`, ITT(E_)); return R(`$vinsR(${c}, ${a[0].c}, ${a[1].c}, ${a[2].c})`, ITT(E_)); }
            case 'erase': return a.length === 1 ? R(`$ver(${c}, ${a[0].c})`, ITT(E_)) : R(`$verr(${c}, ${a[0].c}, ${a[1].c})`, ITT(E_));
            case 'begin': case 'cbegin': return R(`$beg(${c})`, ITT(E_)); case 'end': case 'cend': return R(`$end(${c})`, ITT(E_));
            case 'data': return R(`$beg(${c})`, ITT(E_));
            case 'swap': return R(`$swapObj(${c}, ${a[0].c})`, TY.void);
            case 'reserve': case 'shrink_to_fit': return R('undefined', TY.void);
            case 'remove': return R(`$lremove(${c}, ${this.convert(a[0], E_, n)})`, TY.void);
            case 'sort': return R(`$sort($beg(${c}), $end(${c}), ${a[0] ? this.fnCode(a[0], n) : 'null'})`, TY.void);
            case 'reverse': return R(`$reverse($beg(${c}), $end(${c}))`, TY.void);
            case 'unique': return R(`$vuniq(${c})`, TY.void);
          }
          bad(); }
        case 'set': switch(name){
          case 'size': return R(`${c}.a.length`, TY.size); case 'empty': return R(`(${c}.a.length === 0)`, TY.bool);
          case 'insert': return R(`${c}.ins(${this.convertCopy(a[0], E_, n)})`, {k:'std', n:'pair', a:[ITT(E_), TY.bool]});
          case 'emplace': return R(`${c}.ins(${this.convertCopy(a[0], E_, n)})`, {k:'std', n:'pair', a:[ITT(E_), TY.bool]});
          case 'count': return R(`${c}.count(${this.convert(a[0], E_, n)})`, TY.size); case 'contains': return R(`(${c}.count(${this.convert(a[0], E_, n)}) > 0)`, TY.bool);
          case 'find': return R(`${c}.find(${this.convert(a[0], E_, n)})`, ITT(E_));
          case 'erase': return unref(a[0].t).k === 'ptr' && unref(a[0].t).it ? R(`${c}.eraseIt(${a[0].c})`, ITT(E_)) : R(`${c}.erase(${this.convert(a[0], E_, n)})`, TY.size);
          case 'clear': return R(`(${c}.a.length = 0, undefined)`, TY.void);
          case 'begin': return R(`$beg(${c})`, ITT(E_)); case 'end': return R(`$end(${c})`, ITT(E_));
          case 'lower_bound': return R(`${c}.lb(${this.convert(a[0], E_, n)})`, ITT(E_)); case 'upper_bound': return R(`${c}.ub(${this.convert(a[0], E_, n)})`, ITT(E_));
        } bad();
        case 'map': { const K = t.a[0], V = t.a[1]; const PT = {k:'std', n:'pair', a:t.a};
          switch(name){
            case 'size': return R(`${c}.a.length`, TY.size); case 'empty': return R(`(${c}.a.length === 0)`, TY.bool);
            case 'at': return {c:`$mat(${c}, ${this.convert(a[0], K, n)}).second`, t:V, lv: isPrim(V) ? {mode:'prop', o:`$mat(${c}, ${this.convert(a[0], K, n)})`, name:'second'} : true};
            case 'insert': case 'emplace': { let pr; if(name === 'emplace' && a.length === 2) pr = `new $Pair(${this.convertCopy(a[0], K, n)}, ${this.convertCopy(a[1], V, n)})`; else pr = this.convertCopy(a[0], PT, n); return R(`${c}.ins(${pr})`, {k:'std', n:'pair', a:[ITT(PT), TY.bool]}); }
            case 'insert_or_assign': return R(`${c}.assign(${this.convertCopy(a[0], K, n)}, ${this.convertCopy(a[1], V, n)})`, TY.void);
            case 'count': return R(`${c}.count(${this.convert(a[0], K, n)})`, TY.size); case 'contains': return R(`(${c}.count(${this.convert(a[0], K, n)}) > 0)`, TY.bool);
            case 'find': return R(`${c}.find(${this.convert(a[0], K, n)})`, ITT(PT));
            case 'erase': return unref(a[0].t).k === 'ptr' && unref(a[0].t).it ? R(`${c}.eraseIt(${a[0].c})`, ITT(PT)) : R(`${c}.erase(${this.convert(a[0], K, n)})`, TY.size);
            case 'clear': return R(`(${c}.a.length = 0, undefined)`, TY.void);
            case 'begin': return R(`$beg(${c})`, ITT(PT)); case 'end': return R(`$end(${c})`, ITT(PT));
            case 'lower_bound': return R(`${c}.lb(${this.convert(a[0], K, n)})`, ITT(PT)); case 'upper_bound': return R(`${c}.ub(${this.convert(a[0], K, n)})`, ITT(PT));
          } bad(); }
        case 'stack': switch(name){
          case 'push': return R(`${c}.a.push(${this.convertCopy(a[0], E_, n)})`, TY.void); case 'emplace': return R(`${c}.a.push(${E_.k === 'cls' ? this.ctorCall(E_.c, a, n) : this.convertCopy(a[0], E_, n)})`, TY.void);
          case 'pop': return R(`$vpop(${c})`, TY.void); case 'top': return {c:`$bkv(${c})`, t:E_, lv: isPrim(E_) ? {mode:'pv', o:`$bk(${c})`} : true};
          case 'empty': return R(`(${c}.a.length === 0)`, TY.bool); case 'size': return R(`${c}.a.length`, TY.size);
        } bad();
        case 'queue': switch(name){
          case 'push': return R(`${c}.a.push(${this.convertCopy(a[0], E_, n)})`, TY.void); case 'emplace': return R(`${c}.a.push(${E_.k === 'cls' ? this.ctorCall(E_.c, a, n) : this.convertCopy(a[0], E_, n)})`, TY.void);
          case 'pop': return R(`$vpopf(${c})`, TY.void); case 'front': return {c:`$frv(${c})`, t:E_, lv: isPrim(E_) ? {mode:'pv', o:`$fr(${c})`} : true}; case 'back': return {c:`$bkv(${c})`, t:E_, lv: isPrim(E_) ? {mode:'pv', o:`$bk(${c})`} : true};
          case 'empty': return R(`(${c}.a.length === 0)`, TY.bool); case 'size': return R(`${c}.a.length`, TY.size);
        } bad();
        case 'priority_queue': switch(name){
          case 'push': return R(`${c}.push(${this.convertCopy(a[0], E_, n)})`, TY.void); case 'emplace': return R(`${c}.push(${E_.k === 'cls' ? this.ctorCall(E_.c, a, n) : this.convertCopy(a[0], E_, n)})`, TY.void);
          case 'pop': return R(`${c}.pop()`, TY.void); case 'top': return {c:`${c}.top()`, t:E_, lv:true};
          case 'empty': return R(`(${c}.a.length === 0)`, TY.bool); case 'size': return R(`${c}.a.length`, TY.size);
        } bad();
        case 'unique_ptr': case 'shared_ptr': switch(name){
          case 'get': return R(`${c}.p`, {k:'ptr', to:E_}); case 'use_count': return R(`${c}.c.n`, TY.long);
          case 'release': return R(`$urel(${c})`, {k:'ptr', to:E_});
          case 'reset': return R(`$ureset(${c}, ${a[0] ? a[0].c : 'null'}, ${t.n === 'shared_ptr' ? 'true' : 'false'}, ${E_.k === 'cls' && this.clsDtor(E_.c) ? this.dtorFn(E_) : 'null'})`, TY.void);
          case 'swap': return R(`$swapObj(${c}, ${a[0].c})`, TY.void);
          case 'unique': return R(`(${c}.c.n === 1)`, TY.bool);
        } bad();
        case 'ostream': case 'stringstream': case 'istream': case 'istringstream': {
          switch(name){
            case 'str': return a.length ? R(`${c}.setstr(${a[0].c})`, TY.void) : R(`${c}.str()`, TY.str);
            case 'flush': return R(c, t); case 'put': return R(`${c}.c(${this.convert(a[0], TY.char, n)})`, t);
            case 'precision': return R(`${c}.precision(${a[0] ? I(a[0]) : ''})`, TY.int); case 'width': return R(`${c}.width(${a[0] ? I(a[0]) : ''})`, TY.int);
            case 'fill': return R(`${c}.fillc(${a[0] ? this.convert(a[0], TY.char, n) : ''})`, TY.char);
            case 'get': return a.length ? R(`${c}.getInto($v => ${this.lvSet(a[0].lv, '$v')})`, t) : R(`${c}.get()`, TY.int);
            case 'getline': return R(`${c}.getline($v => ${this.lvSet(a[0].lv, '$v')}${a[2] ? ', ' + this.convert(a[2], TY.char, n) : ''})`, t);
            case 'ignore': return R(`${c}.ignore(${a[0] ? I(a[0]) : 1}${a[1] ? ', ' + this.convert(a[1], TY.char, n) : ''})`, t);
            case 'peek': return R(`${c}.peek()`, TY.int); case 'eof': return R(`${c}.eof()`, TY.bool); case 'fail': return R(`${c}.fail()`, TY.bool); case 'good': return R(`${c}.ok()`, TY.bool); case 'bad': return R('false', TY.bool);
            case 'clear': return R(`${c}.clear()`, TY.void); case 'unget': return R(`${c}.unget()`, t); case 'tie': case 'sync_with_stdio': return R('undefined', TY.void);
            case 'operator bool': break;
          }
          bad(); }
      }
    }
    bad();
  },
});
