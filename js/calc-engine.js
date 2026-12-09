// Scientific calculator engine: tokenizer + recursive-descent parser. No eval, no Function.
// evaluate(expr, { deg = true, ans = 0 }) -> { ok:true, value, text } | { ok:false, error }
const D2R = Math.PI / 180;
const MAX_LEN = 1000, MAX_DEPTH = 150;
class CalcError extends Error {}
const fail = (m) => { throw new CalcError(m); };

const FUNS = new Set(['sqrt', 'cbrt', 'abs', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'log', 'ln', 'exp']);
const CONSTS = { pi: Math.PI, e: Math.E };

function tokenize(src) {
  const s = String(src);
  if (s.length > MAX_LEN) fail('Expression is too long');
  const out = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i, txt = '';
      while (j < s.length) {
        if (/[0-9]/.test(s[j])) { txt += s[j++]; }
        else if (s[j] === ',' && /^\d{3}(?!\d)/.test(s.slice(j + 1)) && /^\d+$/.test(txt)) { j++; }
        else break;
      }
      if (s[j] === '.') { txt += s[j++]; while (j < s.length && /[0-9]/.test(s[j])) txt += s[j++]; }
      if (txt === '.' || !/[0-9]/.test(txt)) fail('Bad number');
      const m = /^[eE]([+-]?\d+)/.exec(s.slice(j));
      if (m) { txt += 'e' + m[1]; j += m[0].length; }
      if (s[j] === '.') fail('Bad number');
      out.push({ t: 'num', v: Number(txt) }); i = j; continue;
    }
    if (/[A-Za-z]/.test(c)) {
      let j = i; while (j < s.length && /[A-Za-z]/.test(s[j])) j++;
      const w = s.slice(i, j).toLowerCase(); i = j;
      if (w === 'ans' || w === 'pi' || w === 'e' || FUNS.has(w)) out.push({ t: 'name', n: w });
      else fail('Unknown word "' + w + '"');
      continue;
    }
    i++;
    if (c === '+') out.push({ t: 'op', o: '+' });
    else if (c === '-' || c === '−' || c === '–') out.push({ t: 'op', o: '-' });
    else if (c === '*' || c === '×' || c === '·') out.push({ t: 'op', o: '*' });
    else if (c === '/' || c === '÷') out.push({ t: 'op', o: '/' });
    else if (c === '^') out.push({ t: 'op', o: '^' });
    else if (c === '(') out.push({ t: 'lp' });
    else if (c === ')') out.push({ t: 'rp' });
    else if (c === '!') out.push({ t: 'post', o: '!' });
    else if (c === '%') out.push({ t: 'post', o: '%' });
    else if (c === '²') out.push({ t: 'post', o: '2' });
    else if (c === '³') out.push({ t: 'post', o: '3' });
    else if (c === 'π') out.push({ t: 'name', n: 'pi' });
    else if (c === '√') out.push({ t: 'name', n: 'sqrt' });
    else if (c === '∛') out.push({ t: 'name', n: 'cbrt' });
    else fail('Unexpected "' + c + '"');
  }
  return out;
}

function fact(n) {
  if (!Number.isInteger(n) || n < 0) fail('Factorial needs a whole number, 0 or more');
  if (n > 170) fail('Result is too large');
  let r = 1; for (let k = 2; k <= n; k++) r *= k; return r;
}
function pow(a, b) {
  if (a === 0 && b < 0) fail('Cannot divide by zero');
  if (a < 0 && !Number.isInteger(b)) fail('Invalid input: negative number to a fractional power');
  const r = Math.pow(a, b);
  if (!Number.isFinite(r)) fail('Result is too large');
  return r;
}
const snap = (x) => (Math.abs(x) < 1e-15 ? 0 : x);

function callFn(n, x, deg, ) {
  const toR = (v) => (deg ? v * D2R : v), fromR = (v) => (deg ? v / D2R : v);
  switch (n) {
    case 'sqrt': if (x < 0) fail('Invalid input: square root of a negative number'); return Math.sqrt(x);
    case 'cbrt': return Math.cbrt(x);
    case 'abs': return Math.abs(x);
    case 'sin': { if (deg) { const r = ((x % 360) + 360) % 360; if (r % 180 === 0) return 0; return Math.sin(r * D2R); } return snap(Math.sin(x)); }
    case 'cos': { if (deg) { const r = ((x % 360) + 360) % 360; if ((r - 90) % 180 === 0) return 0; return Math.cos(r * D2R); } return snap(Math.cos(x)); }
    case 'tan': {
      if (deg) { const r = ((x % 360) + 360) % 360; if ((r - 90) % 180 === 0) fail('Undefined: tan of 90 degrees'); if (r % 180 === 0) return 0; return Math.tan(r * D2R); }
      const c = Math.cos(x); if (Math.abs(c) < 1e-15) fail('Undefined: tan of this angle'); return snap(Math.tan(x));
    }
    case 'asin': if (x < -1 || x > 1) fail('Invalid input: asin needs a number from -1 to 1'); return fromR(Math.asin(x));
    case 'acos': if (x < -1 || x > 1) fail('Invalid input: acos needs a number from -1 to 1'); return fromR(Math.acos(x));
    case 'atan': return fromR(Math.atan(x));
    case 'sinh': return Math.sinh(x);
    case 'cosh': return Math.cosh(x);
    case 'tanh': return Math.tanh(x);
    case 'asinh': return Math.asinh(x);
    case 'acosh': if (x < 1) fail('Invalid input: acosh needs 1 or more'); return Math.acosh(x);
    case 'atanh': if (x <= -1 || x >= 1) fail('Invalid input: atanh needs a number between -1 and 1'); return Math.atanh(x);
    case 'log': if (x <= 0) fail('Invalid input: log needs a number above 0'); return Math.log10(x);
    case 'ln': if (x <= 0) fail('Invalid input: ln needs a number above 0'); return Math.log(x);
    case 'exp': return Math.exp(x);
    default: return fail('Unknown function');
  }
}

class Parser {
  constructor(toks, opts) { this.t = toks; this.i = 0; this.deg = opts.deg !== false; this.ans = Number.isFinite(opts.ans) ? opts.ans : 0; this.depth = 0; }
  peek() { return this.t[this.i]; }
  enter() { if (++this.depth > MAX_DEPTH) fail('Expression is too complex'); }
  leave() { this.depth--; }
  expr() { // + and -
    let { v: left } = this.term();
    for (;;) {
      const k = this.peek();
      if (!(k && k.t === 'op' && (k.o === '+' || k.o === '-'))) break;
      this.i++;
      const r = this.term();
      const rv = r.pct ? left * r.v : r.v; // 200+10% = 220
      left = k.o === '+' ? left + rv : left - rv;
      chk(left);
    }
    return left;
  }
  term() { // * / and implicit multiplication
    let a = this.unary();
    for (;;) {
      const k = this.peek();
      if (!k) break;
      if (k.t === 'op' && (k.o === '*' || k.o === '/')) {
        this.i++; const b = this.unary();
        if (k.o === '/') { if (b.v === 0) fail('Cannot divide by zero'); a = { v: a.v / b.v, pct: false }; } else a = { v: a.v * b.v, pct: false };
        chk(a.v);
      } else if (k.t === 'num' || k.t === 'lp' || k.t === 'name') {
        if (k.t === 'num' && this.t[this.i - 1] && this.t[this.i - 1].t === 'num') fail('Bad expression');
        const b = this.power(); a = { v: a.v * b.v, pct: false }; chk(a.v);
      } else break;
    }
    return a;
  }
  unary() {
    const k = this.peek();
    if (k && k.t === 'op' && (k.o === '-' || k.o === '+')) {
      this.i++; this.enter(); const r = this.unary(); this.leave();
      return { v: k.o === '-' ? -r.v : r.v, pct: r.pct };
    }
    return this.power();
  }
  power() {
    const base = this.postfix();
    const k = this.peek();
    if (k && k.t === 'op' && k.o === '^') {
      this.i++; this.enter(); const e = this.unary(); this.leave(); // right-associative, allows 2^-3
      return { v: pow(base.v, e.v), pct: false };
    }
    return base;
  }
  postfix() {
    let r = this.primary();
    for (;;) {
      const k = this.peek();
      if (!(k && k.t === 'post')) break;
      this.i++;
      if (k.o === '!') r = { v: fact(r.v), pct: false };
      else if (k.o === '%') r = { v: r.v / 100, pct: true };
      else r = { v: pow(r.v, k.o === '2' ? 2 : 3), pct: false };
    }
    return r;
  }
  primary() {
    const k = this.peek();
    if (!k) fail('Bad expression: something is missing at the end');
    this.i++;
    if (k.t === 'num') return { v: k.v, pct: false };
    if (k.t === 'lp') {
      this.enter(); const v = this.expr(); this.leave();
      const c = this.peek(); if (!c || c.t !== 'rp') fail('Bad expression: missing )');
      this.i++; return { v, pct: false };
    }
    if (k.t === 'name') {
      if (k.n === 'pi' || k.n === 'e') return { v: CONSTS[k.n], pct: false };
      if (k.n === 'ans') return { v: this.ans, pct: false };
      let arg;
      const n = this.peek();
      if (n && n.t === 'lp') {
        this.i++; this.enter(); arg = this.expr(); this.leave();
        const c = this.peek(); if (!c || c.t !== 'rp') fail('Bad expression: missing )');
        this.i++;
      } else { this.enter(); arg = this.unary().v; this.leave(); }
      const v = callFn(k.n, arg, this.deg); chk(v); return { v, pct: false };
    }
    return fail(k.t === 'rp' ? 'Bad expression: extra )' : 'Bad expression');
  }
}
function chk(v) { if (Number.isNaN(v)) fail('Invalid input'); if (!Number.isFinite(v)) fail('Result is too large'); }

export function roundSig(n, digits = 12) { if (n === 0 || !Number.isFinite(n)) return n === 0 ? 0 : n; return Number(n.toPrecision(digits)); }
export function format(n) {
  if (!Number.isFinite(n)) return String(n);
  const v = roundSig(n);
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e12 || a < 1e-6) return v.toExponential().replace('e+', 'e');
  return String(v);
}
export function evaluate(expr, opts = {}) {
  try {
    const src = String(expr == null ? '' : expr);
    if (!src.trim()) return { ok: false, error: 'Enter a calculation' };
    const toks = tokenize(src);
    const p = new Parser(toks, opts);
    const v = p.expr();
    if (p.i < toks.length) fail(toks[p.i].t === 'rp' ? 'Bad expression: extra )' : 'Bad expression');
    chk(v);
    const value = roundSig(v) || 0;
    return { ok: true, value, text: format(value) };
  } catch (e) {
    if (e instanceof CalcError) return { ok: false, error: e.message };
    if (e instanceof RangeError) return { ok: false, error: 'Expression is too complex' };
    return { ok: false, error: 'Bad expression' };
  }
}
