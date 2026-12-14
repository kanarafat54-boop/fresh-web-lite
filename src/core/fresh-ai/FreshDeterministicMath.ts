/**
 * Fresh deterministic arithmetic kernel.
 *
 * Parses a deliberately small arithmetic language into an AST and evaluates
 * exact rational values with BigInt. No eval(), Function(), or external model.
 * Unsupported natural-language/math syntax is left to the normal Fresh AI path.
 */
export type FreshMathResult =
  | { kind: "computed"; expression: string; exact: string; numerator: string; denominator: string; approximate?: boolean }
  | { kind: "error"; expression: string; error: string };

type Token = { type: "number" | "operator" | "left" | "right" | "identifier"; value: string };
type Rational = { n: bigint; d: bigint; approximate?: boolean };
type Node =
  | { type: "literal"; value: Rational }
  | { type: "sqrt"; value: Node }
  | { type: "unary"; operator: "+" | "-"; value: Node }
  | { type: "binary"; operator: "+" | "-" | "*" | "/" | "%" | "^"; left: Node; right: Node };

const MAX_EXPRESSION_LENGTH = 256;
const MAX_TOKENS = 128;
const MAX_BITS = 4096;

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) [a, b] = [b, a % b];
  return a || 1n;
}
function rational(n: bigint, d = 1n, approximate = false): Rational {
  if (d === 0n) throw new Error("Division by zero is undefined.");
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d);
  const value = { n: n / g, d: d / g };
  if (value.n.toString(2).replace("-", "").length > MAX_BITS || value.d.toString(2).length > MAX_BITS) {
    throw new Error("The result exceeds the deterministic computation limit.");
  }
  return approximate ? { ...value, approximate: true } : value;
}
function decimal(value: string): Rational {
  const [whole, fraction = ""] = value.split(".");
  const scale = 10n ** BigInt(fraction.length);
  return rational(BigInt((whole || "0") + fraction), scale);
}
function tokenize(source: string): Token[] {
  if (source.length > MAX_EXPRESSION_LENGTH) throw new Error("The expression is too long.");
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const rest = source.slice(i);
    if (/^\s+/.test(rest)) { i += rest.match(/^\s+/)![0].length; continue; }
    const identifier = rest.match(/^sqrt\b/i);
    const number = rest.match(/^(?:\d+\.\d+|\d+|\.\d+)/);
    if (identifier) { tokens.push({ type: "identifier", value: identifier[0].toLowerCase() }); i += identifier[0].length; }
    else if (number) { tokens.push({ type: "number", value: number[0] }); i += number[0].length; }
    else if ("+-*/%^".includes(source[i])) { tokens.push({ type: "operator", value: source[i] }); i++; }
    else if (source[i] === "(") { tokens.push({ type: "left", value: "(" }); i++; }
    else if (source[i] === ")") { tokens.push({ type: "right", value: ")" }); i++; }
    else throw new Error("Only numbers, +, -, *, /, %, ^ and parentheses are supported in this calculation.");
    if (tokens.length > MAX_TOKENS) throw new Error("The expression contains too many parts.");
  }
  if (!tokens.length) throw new Error("Enter a mathematical expression.");
  return tokens;
}
class Parser {
  private index = 0;
  private readonly tokens: Token[];
  constructor(tokens: Token[]) { this.tokens = tokens; }
  private peek() { return this.tokens[this.index]; }
  private take() { return this.tokens[this.index++]; }
  parse(): Node {
    const node = this.expression();
    if (this.index !== this.tokens.length) throw new Error("The expression has an unexpected extra value or operator.");
    return node;
  }
  private expression(): Node {
    let node = this.term();
    while (this.peek()?.type === "operator" && ["+", "-"].includes(this.peek().value)) {
      const operator = this.take().value as "+" | "-";
      node = { type: "binary", operator, left: node, right: this.term() };
    }
    return node;
  }
  private term(): Node {
    let node = this.unary();
    while (this.peek()?.type === "operator" && ["*", "/", "%"].includes(this.peek().value)) {
      const operator = this.take().value as "*" | "/" | "%";
      node = { type: "binary", operator, left: node, right: this.unary() };
    }
    return node;
  }
  private unary(): Node {
    if (this.peek()?.type === "operator" && ["+", "-"].includes(this.peek().value)) {
      const operator = this.take().value as "+" | "-";
      return { type: "unary", operator, value: this.unary() };
    }
    return this.power();
  }
  private power(): Node {
    let node = this.primary();
    if (this.peek()?.type === "operator" && this.peek().value === "^") {
      this.take();
      node = { type: "binary", operator: "^", left: node, right: this.unary() };
    }
    return node;
  }
  private primary(): Node {
    const token = this.take();
    if (!token) throw new Error("The expression ends unexpectedly.");
    if (token.type === "number") return { type: "literal", value: decimal(token.value) };
    if (token.type === "identifier" && token.value === "sqrt") {
      if (this.peek()?.type !== "left") throw new Error("Square root must use parentheses, for example sqrt(2).");
      this.take();
      const value = this.expression();
      if (this.peek()?.type !== "right") throw new Error("A closing parenthesis is missing after square root.");
      this.take();
      return { type: "sqrt", value };
    }
    if (token.type === "left") {
      const node = this.expression();
      if (this.peek()?.type !== "right") throw new Error("A closing parenthesis is missing.");
      this.take();
      return node;
    }
    throw new Error("A number or opening parenthesis was expected.");
  }
}
function integerSqrt(value: bigint): bigint {
  if (value < 0n) throw new Error("Square root of a negative number is not supported in real arithmetic.");
  if (value < 2n) return value;
  let x = value, y = (x + 1n) >> 1n;
  while (y < x) { x = y; y = (x + value / x) >> 1n; }
  return x;
}
function sqrtRational(value: Rational): Rational {
  if (value.n < 0n) throw new Error("Square root of a negative number is not supported in real arithmetic.");
  if (value.n === 0n) return rational(0n, 1n, Boolean(value.approximate));
  const n = integerSqrt(value.n), d = integerSqrt(value.d);
  if (n * n === value.n && d * d === value.d) return rational(n, d, Boolean(value.approximate));
  const scale = 10n ** 12n;
  const scaledRoot = integerSqrt((value.n * scale * scale) / value.d);
  return rational(scaledRoot, scale, true);
}
function pow(base: Rational, exponent: Rational): Rational {
  if (exponent.d !== 1n || exponent.n > 1000n || exponent.n < -1000n) {
    throw new Error("Powers must use whole-number exponents between -1000 and 1000.");
  }
  const e = exponent.n < 0n ? -exponent.n : exponent.n;
  if (base.n === 0n && exponent.n < 0n) throw new Error("Zero cannot be raised to a negative power.");
  const result = rational(base.n ** e, base.d ** e, Boolean(base.approximate || exponent.approximate));
  return exponent.n < 0n ? rational(result.d, result.n, Boolean(result.approximate)) : result;
}
function evaluate(node: Node): Rational {
  if (node.type === "literal") return node.value;
  if (node.type === "sqrt") return sqrtRational(evaluate(node.value));
  if (node.type === "unary") {
    const value = evaluate(node.value);
    return node.operator === "-" ? rational(-value.n, value.d, Boolean(value.approximate)) : value;
  }
  const a = evaluate(node.left), b = evaluate(node.right);
  switch (node.operator) {
    case "+": return rational(a.n * b.d + b.n * a.d, a.d * b.d, Boolean(a.approximate || b.approximate));
    case "-": return rational(a.n * b.d - b.n * a.d, a.d * b.d, Boolean(a.approximate || b.approximate));
    case "*": return rational(a.n * b.n, a.d * b.d, Boolean(a.approximate || b.approximate));
    case "/": return rational(a.n * b.d, a.d * b.n, Boolean(a.approximate || b.approximate));
    case "%":
      if (a.d !== 1n || b.d !== 1n) throw new Error("Remainder (%) currently requires whole numbers.");
      if (b.n === 0n) throw new Error("Remainder by zero is undefined.");
      return rational(a.n % b.n, 1n, Boolean(a.approximate || b.approximate));
    case "^": return pow(a, b);
  }
}
function normalizeMathSymbols(source: string): string {
  let expression = source.replace(/×/g, "*").replace(/÷/g, "/");
  expression = expression.replace(/(\d+(?:\.\d+)?)\s*√\s*(\d+(?:\.\d+)?|\([^()]*\))/g, "$1*sqrt($2)");
  expression = expression.replace(/√\s*(\d+(?:\.\d+)?|\([^()]*\))/g, "sqrt($1)");
  expression = expression.replace(/(\d+(?:\.\d+)?)\s*%(?=\s*(?:$|[+\-*/)]))/g, "($1/100)");
  return expression;
}
function format(value: Rational): string {
  if (value.d === 1n) return value.n.toString();
  let d = value.d, twos = 0, fives = 0;
  while (d % 2n === 0n) { d /= 2n; twos++; }
  while (d % 5n === 0n) { d /= 5n; fives++; }
  if (d === 1n && Math.max(twos, fives) <= 12) {
    const places = Math.max(twos, fives);
    const scaled = value.n * (10n ** BigInt(places)) / value.d;
    const negative = scaled < 0n;
    const digits = (negative ? -scaled : scaled).toString().padStart(places + 1, "0");
    const whole = places ? digits.slice(0, -places) : digits;
    const fraction = places ? digits.slice(-places).replace(/0+$/, "") : "";
    return (negative ? "-" : "") + whole + (fraction ? "." + fraction : "");
  }
  return value.n.toString() + "/" + value.d.toString();
}

/** Returns null for ordinary prose; math-like malformed expressions return a safe error. */
export function resolveFreshDeterministicMath(input: string): FreshMathResult | null {
  // Accept the common calculator-style trailing equals sign (for example, "2+4=").
  // Only one final equals sign is syntax sugar; embedded or repeated equals remain unsupported.
  const raw = input.trim();
  const withoutEquals = raw.endsWith("=") && !raw.endsWith("==") ? raw.slice(0, -1).trim() : raw;
  const expression = normalizeMathSymbols(withoutEquals);
  if (!expression || expression.length > MAX_EXPRESSION_LENGTH) return null;
  if (!/\d/.test(expression) || !/[+*/%^]|\d\s*-|\(/.test(expression)) return null;
  if (!/^[\d\s.+\-*/%^()a-z]+$/i.test(expression)) return null;
  try {
    const value = evaluate(new Parser(tokenize(expression)).parse());
    return { kind: "computed", expression, exact: format(value), numerator: value.n.toString(), denominator: value.d.toString(), ...(value.approximate ? { approximate: true } : {}) };
  } catch (error) {
    return { kind: "error", expression, error: error instanceof Error ? error.message : "The expression could not be evaluated." };
  }
}
