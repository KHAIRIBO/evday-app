// Pure calculator logic, kept apart from the screen so it can be tested.
// The expression is always stored raw ("1284×0.19"); thousands separators
// are added only for display and never parsed back.

export const MAX_LENGTH = 60;

const isOp = (c: string | undefined) => c !== undefined && '+−×÷'.includes(c);
const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';

const openCount = (e: string) => e.split('(').length - e.split(')').length;
const lastNumber = (e: string) => /[\d.]*$/.exec(e)![0];

export function pressDigit(expr: string, d: string): string {
  const last = expr.at(-1);
  const num = lastNumber(expr);
  if (d === '.') {
    if (num.includes('.')) return expr;
    if (last === ')' || last === '%') return `${expr}×0.`;
    return num ? `${expr}.` : `${expr}0.`;
  }
  if (last === ')' || last === '%') return `${expr}×${d}`;
  if (num === '0') return expr.slice(0, -1) + d;
  return expr + d;
}

export function pressOperator(expr: string, op: string): string {
  if (!expr || expr.endsWith('(')) return op === '−' ? `${expr}−` : expr;
  if (isOp(expr.at(-1))) {
    const base = expr.slice(0, -1);
    // A leading minus has nothing before it to operate on.
    return !base || base.endsWith('(') ? expr : base + op;
  }
  return expr + op;
}

export function pressPercent(expr: string): string {
  const last = expr.at(-1);
  return isDigit(last) || last === ')' || last === '.' ? `${expr}%` : expr;
}

/** One key for both brackets: closes when something is open and complete, otherwise opens. */
export function pressBracket(expr: string): string {
  const last = expr.at(-1);
  if (!expr || isOp(last) || last === '(') return `${expr}(`;
  return openCount(expr) > 0 ? `${expr})` : `${expr}×(`;
}

/** Null when the expression is incomplete or has no finite answer. */
export function evaluate(expr: string): number | null {
  let src = expr;
  while (isOp(src.at(-1)) || src.endsWith('(')) src = src.slice(0, -1);
  if (!src) return null;
  src += ')'.repeat(Math.max(0, openCount(src)));

  let i = 0;
  function sum(): number {
    let v = product();
    while (src[i] === '+' || src[i] === '−') v = src[i++] === '+' ? v + product() : v - product();
    return v;
  }
  function product(): number {
    let v = unary();
    while (src[i] === '×' || src[i] === '÷') v = src[i++] === '×' ? v * unary() : v / unary();
    return v;
  }
  function unary(): number {
    if (src[i] === '−') {
      i++;
      return -unary();
    }
    let v: number;
    if (src[i] === '(') {
      i++;
      v = sum();
      if (src[i++] !== ')') return NaN;
    } else {
      const m = /^\d*\.?\d*(e[+-]\d+)?/.exec(src.slice(i))![0];
      if (!m || m === '.') return NaN;
      i += m.length;
      v = Number(m);
    }
    while (src[i] === '%') {
      i++;
      v /= 100;
    }
    return v;
  }

  const v = sum();
  if (i !== src.length || !Number.isFinite(v)) return null;
  // Hides binary floating-point noise (0.1+0.2) without rounding real digits away.
  return Number(v.toPrecision(12));
}

/** The answer as an expression again, so the next key continues from it. */
export function toExpression(n: number): string {
  return String(n).replace(/^-/, '−');
}

export function formatNumber(n: number): string {
  if (n !== 0 && (Math.abs(n) >= 1e15 || Math.abs(n) < 1e-9)) return n.toExponential(6).replace('-', '−');
  return n.toLocaleString('en-US', { maximumFractionDigits: 10 }).replace(/^-/, '−');
}

export function formatExpression(expr: string): string {
  return expr
    .replace(/\d+(\.\d*)?(e[+-]\d+)?/g, (m) => {
      if (m.includes('e')) return m;
      const [int, frac] = m.split('.');
      const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return frac === undefined ? grouped : `${grouped}.${frac}`;
    })
    .replace(/([\d.)%])([+−×÷])/g, '$1 $2 ');
}
