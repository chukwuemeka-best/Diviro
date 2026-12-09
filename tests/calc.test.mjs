import { evaluate } from '../js/calc-engine.js';
let fails = 0, n = 0;
const T = (expr, want, o = {}) => { n++; const r = evaluate(expr, o); const got = r.ok ? r.value : 'ERR'; const ok = want === 'ERR' ? !r.ok : r.ok && Math.abs(got - want) < 1e-9 * Math.max(1, Math.abs(want)); if (!ok) { fails++; console.log('FAIL', expr, 'want', want, 'got', got, r.error || ''); } };
T('2+3*4', 14); T('-2^2', -4); T('2^3^2', 512); T('(2+3)*4', 20); T('10/4', 2.5); T('7-10', -3); T('2(3+4)', 14); T('2π', 2 * Math.PI); T('(1+2)(3+4)', 21);
T('0.1+0.2', 0.3); T('1/3*3', 1); T('5!', 120); T('0!', 1); T('3!+2', 8); T('50%', 0.5); T('200+10%', 220); T('200-10%', 180); T('200*10%', 20);
T('sqrt(16)', 4); T('sqrt(2)^2', 2); T('cbrt(27)', 3); T('abs(-5)', 5); T('log(1000)', 3); T('ln(e)', 1); T('exp(0)', 1); T('2^10', 1024); T('2^-1', 0.5); T('10^2', 100);
T('sin(30)', 0.5); T('cos(60)', 0.5); T('tan(45)', 1); T('sin(90)', 1); T('cos(0)', 1); T('asin(0.5)', 30); T('acos(0.5)', 60); T('atan(1)', 45);
T('sin(pi/2)', 1, { deg: false }); T('cos(pi)', -1, { deg: false }); T('atan(1)', Math.PI / 4, { deg: false });
T('sinh(0)', 0); T('cosh(0)', 1); T('tanh(0)', 0);
T('1/0', 'ERR'); T('sqrt(-1)', 'ERR'); T('2++', 'ERR'); T('(2+3', 'ERR'); T('2+3)', 'ERR'); T('', 'ERR'); T('abc', 'ERR'); T('ln(0)', 'ERR'); T('(-8)!', 'ERR'); T('2.5!', 'ERR');
T('1+2+3+4+5+6+7+8+9+10', 55); T('100/4/5', 5); T('2*3*4*5', 120); T('((((1+1)+1)+1)+1)', 5); T('1e3+1', 1001); T('.5+.5', 1); T('3×4', 12); T('12÷4', 3); T('−5+2', -3); T('2*-3', -6); T('-(2+3)', -5); T('4^0.5', 2);
T('9.99*3', 29.97); T('0.7+0.1', 0.8); T('1.1*1.1', 1.21); T('123456789*987654321', 121932631112635269);
T('1/3', 1 / 3); T('22/7', 22 / 7);
const r = evaluate('0.1+0.2'); n++; if (r.text !== '0.3') { fails++; console.log('FAIL display', r.text); }
const big = evaluate('10^20'); n++; if (!/e/i.test(big.text)) { fails++; console.log('FAIL big', big.text); }
const small = evaluate('10^-20'); n++; if (!/e/i.test(small.text)) { fails++; console.log('FAIL small', small.text); }
console.log(`${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
