import {
  roundToEvenRings,
  type KolkaHeightOrigin,
} from './tailorChecks';
import type { FormulaStyle, FormulaType } from '../types/domain';

/**
 * SafeMathParser — TypeScript arithmetic expression evaluator
 * Uses a custom tokenizer + Shunting-Yard + RPN evaluator with strict arity checking.
 * Never uses eval() or Function(). Includes safety limits against expression abuse.
 */

export const FORMULA_VARIABLES = [
  { key: 'szerokosc', label: 'Szerokość (cm)', defaultValue: 200 },
  { key: 'wysokosc', label: 'Wysokość (cm)', defaultValue: 250 },
  { key: 'obszycie', label: 'Obszycie dolne (cm)', defaultValue: 5 },
  { key: 'cm_na_metr', label: 'Cm na metr', defaultValue: 100 },
  { key: 'kolka_na_metr', label: 'Kółka na metr', defaultValue: 6 },
  { key: 'ilosc_w_paczce', label: 'Ilość w paczce', defaultValue: 8 },
  { key: 'ilosc', label: 'Ilość w paczce (legacy)', defaultValue: 8 },
  { key: 'cenaKolka', label: 'Cena kółek (zł)', defaultValue: 24.99 },
  { key: 'rozmiar_tasma', label: 'Rozmiar taśmy (cm)', defaultValue: 5 },
  { key: 'marszczenie_tasma', label: 'Marszczenie taśmy', defaultValue: 2 },
  { key: 'szerokosc_szelki', label: 'Szerokość szelki (cm)', defaultValue: 10 },
  { key: 'wysokosc_szelki', label: 'Wysokość szelki (cm)', defaultValue: 10 },
  { key: 'obszycieGora', label: 'Obszycie górne (cm)', defaultValue: 5 },
  { key: 'wysokosc_tunelu', label: 'Wysokość tunelu (cm)', defaultValue: 8 },
  { key: 'typ', label: 'Typ zawieszenia (1=góra, 0=dół)', defaultValue: 1 },
  { key: 'czy_obszycie', label: 'Czy obszycie dolne (1=tak, 0=ołowianka)', defaultValue: 0 },
  { key: 'IloscKolek', label: 'Ilość kółek', defaultValue: 12 },
] as const;

export const SUGGESTED_VARS_BY_STYLE: Record<string, string[]> = {
  'kółka': ['szerokosc', 'wysokosc', 'obszycie', 'czy_obszycie', 'cm_na_metr', 'kolka_na_metr', 'IloscKolek', 'cenaKolka', 'ilosc_w_paczce'],
  'taśma': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'rozmiar_tasma', 'marszczenie_tasma'],
  'szelki': ['szerokosc', 'wysokosc', 'obszycie', 'czy_obszycie', 'cm_na_metr', 'kolka_na_metr', 'szerokosc_szelki', 'wysokosc_szelki', 'typ'],
  'zabki': ['szerokosc', 'wysokosc', 'obszycie', 'czy_obszycie', 'cm_na_metr', 'obszycieGora'],
  'tunel': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'wysokosc_tunelu'],
};

export interface FormulaFunctionSpec {
  name: string;
  signature: string;
  insert: string;
  description: string;
  minArgs: number;
  maxArgs: number;
}

export const FORMULA_FUNCTIONS: readonly FormulaFunctionSpec[] = [
  {
    name: 'ceil',
    signature: 'ceil(x)',
    insert: 'ceil(',
    description: 'Zaokrąglenie w górę do liczby całkowitej (np. ceil(1.2) = 2)',
    minArgs: 1,
    maxArgs: 1,
  },
  {
    name: 'floor',
    signature: 'floor(x)',
    insert: 'floor(',
    description: 'Zaokrąglenie w dół do liczby całkowitej (np. floor(1.8) = 1)',
    minArgs: 1,
    maxArgs: 1,
  },
  {
    name: 'round',
    signature: 'round(x)',
    insert: 'round(',
    description: 'Zaokrąglenie do najbliższej liczby całkowitej',
    minArgs: 1,
    maxArgs: 1,
  },
  {
    name: 'even',
    signature: 'even(x)',
    insert: 'even(',
    description: 'Najbliższa liczba parzysta (min. 2 dla x > 0 — jak kółka)',
    minArgs: 1,
    maxArgs: 1,
  },
  {
    name: 'min',
    signature: 'min(a, b)',
    insert: 'min(',
    description: 'Wartość minimalna z 2 lub więcej argumentów',
    minArgs: 2,
    maxArgs: 16,
  },
  {
    name: 'max',
    signature: 'max(a, b)',
    insert: 'max(',
    description: 'Wartość maksymalna z 2 lub więcej argumentów',
    minArgs: 2,
    maxArgs: 16,
  },
  {
    name: 'abs',
    signature: 'abs(x)',
    insert: 'abs(',
    description: 'Wartość bezwzględna |x|',
    minArgs: 1,
    maxArgs: 1,
  },
  {
    name: 'sqrt',
    signature: 'sqrt(x)',
    insert: 'sqrt(',
    description: 'Pierwiastek kwadratowy (x ≥ 0)',
    minArgs: 1,
    maxArgs: 1,
  },
] as const;

const FUNCTION_MAP = new Map<string, FormulaFunctionSpec>(
  FORMULA_FUNCTIONS.map((f) => [f.name, f])
);

/**
 * Formula keys actively consumed by `calculateSewingQuote` in `quoteEngine.ts`.
 */
export const ACTIVE_QUOTE_FORMULA_KEYS = [
  'ilosc_tkaniny',
  'szycie_proste',
  'wszycie_tasmy',
  'tasma_marszczaca',
  'ilosc_kolek',
  'ilosc_szelek',
] as const;

export function isFormulaKeyUsedByCalculator(key: string): boolean {
  return (ACTIVE_QUOTE_FORMULA_KEYS as readonly string[]).includes(key.trim());
}

/**
 * Non-destructive normalization for user-authored formulas.
 * Cleans whitespace, newlines, and trailing semicolons without altering mathematical constants.
 */
export function normalizeFormulaExpression(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/;+\s*$/u, '')
    .replace(/\r\n|\r|\n/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * Legacy PHP SQL dump migration helper (kept strictly for importing legacy SQL dumps).
 * Do NOT use on user-edited formulas in the configurator because `8 / 1.4` (5.714...) != `kolka_na_metr` (6).
 */
export function normalizeAndMigrateFormula(raw: string): string {
  let wzor = normalizeFormulaExpression(raw);
  // Legacy formula migrations matching save_wzor.php & migrate_wzory.php
  wzor = wzor.replace(/\bilosc\b/gu, 'ilosc_w_paczce');
  wzor = wzor.replace(/\(\s*8\s*\/\s*1\.4\s*\)/gu, 'kolka_na_metr');
  wzor = wzor.replace(/\b8\s*\/\s*1\.4\b/gu, 'kolka_na_metr');
  wzor = wzor.replace(/\/\s*100\b/gu, '/ cm_na_metr');
  return wzor.trim();
}

export function extractVariablesFromFormula(formula: string): string[] {
  const known = FORMULA_VARIABLES.map((v) => v.key);
  return known.filter((key) => new RegExp(`\\b${key}\\b`).test(formula));
}

type RpnItem =
  | { kind: 'number'; value: number }
  | { kind: 'op'; op: '+' | '-' | '*' | '/' | '^' | 'u-' | 'u+' }
  | { kind: 'func'; name: string; arity: number };

type OpStackEntry =
  | { kind: 'op'; op: '+' | '-' | '*' | '/' | '^' | 'u-' | 'u+' }
  | { kind: 'lparen'; isFuncCall: boolean }
  | { kind: 'func'; name: string };

interface CallFrame {
  name: string;
  commaCount: number;
  hasValueInCurrentArg: boolean;
}

export class SafeMathParser {
  private readonly vars: Record<string, number>;

  constructor(vars: Record<string, number> = {}) {
    const normalized: Record<string, number> = {};
    for (const [k, v] of Object.entries(vars)) {
      normalized[k] = Number.isFinite(Number(v)) ? Number(v) : 0;
    }
    if ('ilosc' in normalized && !('ilosc_w_paczce' in normalized)) {
      normalized.ilosc_w_paczce = normalized.ilosc;
    }
    if ('ilosc_w_paczce' in normalized && !('ilosc' in normalized)) {
      normalized.ilosc = normalized.ilosc_w_paczce;
    }
    if (!('kolka_na_metr' in normalized)) {
      normalized.kolka_na_metr = 6;
    }
    if (!('cm_na_metr' in normalized)) {
      normalized.cm_na_metr = 100;
    }
    this.vars = normalized;
  }

  public evaluate(rawExpr: string): number {
    const expr = normalizeFormulaExpression(rawExpr);
    if (!expr) {
      throw new Error('Wyrażenie jest puste');
    }
    if (expr.length > 500) {
      throw new Error('Wyrażenie przekracza limit 500 znaków');
    }

    const tokens = this.tokenize(expr);
    const resolvedTokens = tokens.map((tok) => {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(tok)) {
        if (FUNCTION_MAP.has(tok)) return tok;
        if (Object.prototype.hasOwnProperty.call(this.vars, tok)) {
          return String(this.vars[tok]);
        }
        throw new Error(`Nieznana zmienna lub funkcja w wyrażeniu: ${tok}`);
      }
      return tok;
    });

    const rpn = this.toRPN(resolvedTokens);
    const result = this.evalRPN(rpn);
    if (!Number.isFinite(result)) {
      throw new Error('Wynik poza zakresem liczbowym');
    }
    return result;
  }

  private tokenize(expr: string): string[] {
    const tokens: string[] = [];
    let i = 0;
    while (i < expr.length) {
      const ch = expr[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if (/[0-9.]/.test(ch)) {
        let num = ch;
        let dots = ch === '.' ? 1 : 0;
        i++;
        while (i < expr.length && /[0-9.]/.test(expr[i])) {
          if (expr[i] === '.') dots++;
          num += expr[i++];
        }
        if (dots > 1 || Number.isNaN(Number(num)) || num === '.') {
          throw new Error(`Nieprawidłowa liczba: ${num}`);
        }
        tokens.push(num);
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let id = ch;
        i++;
        while (i < expr.length && /[A-Za-z0-9_]/.test(expr[i])) {
          id += expr[i++];
        }
        tokens.push(id);
        continue;
      }
      if (/[+\-*/^(),]/.test(ch)) {
        tokens.push(ch);
        i++;
        continue;
      }
      throw new Error(`Niedozwolony znak w wyrażeniu: ${ch}`);
    }
    return tokens;
  }

  private isNumericToken(tok: string): boolean {
    return tok !== '' && !Number.isNaN(Number(tok));
  }

  private toRPN(tokens: string[]): RpnItem[] {
    const out: RpnItem[] = [];
    const stack: OpStackEntry[] = [];
    const callStack: CallFrame[] = [];

    // Standard algebraic precedence:
    // '^' binds tighter than unary minus/plus so `-2^2 = -(2^2) = -4`,
    // while prefix unary ops never pop preceding binary ops so `2^-3 = 2^(-3) = 0.125`.
    const prec: Record<'+' | '-' | '*' | '/' | '^' | 'u-' | 'u+', number> = {
      '^': 4,
      'u-': 3,
      'u+': 3,
      '*': 2,
      '/': 2,
      '+': 1,
      '-': 1,
    };
    const assoc: Record<'+' | '-' | '*' | '/' | '^' | 'u-' | 'u+', 'L' | 'R'> = {
      '^': 'R',
      'u-': 'R',
      'u+': 'R',
      '*': 'L',
      '/': 'L',
      '+': 'L',
      '-': 'L',
    };

    let prev: 'number' | 'func' | 'comma' | 'op' | '(' | ')' | null = null;

    const markValueInActiveCall = () => {
      if (callStack.length > 0) {
        callStack[callStack.length - 1].hasValueInCurrentArg = true;
      }
    };

    for (let idx = 0; idx < tokens.length; idx++) {
      const token = tokens[idx];
      const nextToken = idx + 1 < tokens.length ? tokens[idx + 1] : null;

      if (this.isNumericToken(token)) {
        if (prev === 'number' || prev === ')') {
          throw new Error('Brak operatora (np. *) między elementami wyrażenia');
        }
        out.push({ kind: 'number', value: Number(token) });
        markValueInActiveCall();
        prev = 'number';
      } else if (FUNCTION_MAP.has(token)) {
        if (prev === 'number' || prev === ')') {
          throw new Error(`Brak operatora (np. *) przed funkcją ${token}()`);
        }
        if (nextToken !== '(') {
          throw new Error(`Funkcja ${token} wymaga nawiasów, np. ${token}(...)`);
        }
        stack.push({ kind: 'func', name: token });
        prev = 'func';
      } else if (token === ',') {
        if (callStack.length === 0) {
          const prevTok = idx > 0 ? tokens[idx - 1] : null;
          if (
            prevTok &&
            nextToken &&
            this.isNumericToken(prevTok) &&
            this.isNumericToken(nextToken)
          ) {
            throw new Error(
              `Wykryto przecinek w liczbie dziesiętnej (${prevTok},${nextToken}) — użyj kropki (${prevTok}.${nextToken})`
            );
          }
          throw new Error(
            'Przecinek służy wyłącznie do rozdzielania argumentów funkcji (np. max(a, b)). W ułamkach używaj kropki.'
          );
        }

        const activeFrame = callStack[callStack.length - 1];
        if (!activeFrame.hasValueInCurrentArg || prev === 'comma' || prev === '(' || prev === 'op') {
          throw new Error(`Brak argumentu przed przecinkiem w funkcji ${activeFrame.name}()`);
        }

        while (stack.length > 0 && stack[stack.length - 1].kind !== 'lparen') {
          const popped = stack.pop()!;
          if (popped.kind === 'op') {
            out.push({ kind: 'op', op: popped.op });
          }
        }
        if (stack.length === 0) {
          throw new Error('Błędny separator argumentów funkcji');
        }
        const topParen = stack[stack.length - 1];
        if (topParen.kind !== 'lparen' || !topParen.isFuncCall) {
          const prevTok = idx > 0 ? tokens[idx - 1] : null;
          if (
            prevTok &&
            nextToken &&
            this.isNumericToken(prevTok) &&
            this.isNumericToken(nextToken)
          ) {
            throw new Error(
              `Wykryto przecinek w liczbie dziesiętnej (${prevTok},${nextToken}) — użyj kropki (${prevTok}.${nextToken})`
            );
          }
          throw new Error('Przecinek może występować wyłącznie między argumentami funkcji');
        }

        activeFrame.commaCount += 1;
        activeFrame.hasValueInCurrentArg = false;
        prev = 'comma';
      } else if (
        token === '+' ||
        token === '-' ||
        token === '*' ||
        token === '/' ||
        token === '^'
      ) {
        const isPrefixPosition =
          prev === null || prev === 'op' || prev === '(' || prev === 'comma';

        let opToken: '+' | '-' | '*' | '/' | '^' | 'u-' | 'u+' = token;
        if (token === '-' && isPrefixPosition) {
          opToken = 'u-';
        } else if (token === '+' && isPrefixPosition) {
          opToken = 'u+';
        } else if (isPrefixPosition) {
          throw new Error(`Nieoczekiwany operator „${token}” w tym miejscu wyrażenia`);
        }

        const isPrefixUnary = opToken === 'u-' || opToken === 'u+';

        // Prefix unary operators bind to the following operand and must never pop a preceding operator.
        if (!isPrefixUnary) {
          while (stack.length > 0) {
            const top = stack[stack.length - 1];
            if (
              top.kind === 'op' &&
              ((assoc[opToken] === 'L' && prec[opToken] <= prec[top.op]) ||
                (assoc[opToken] === 'R' && prec[opToken] < prec[top.op]))
            ) {
              out.push({ kind: 'op', op: top.op });
              stack.pop();
            } else {
              break;
            }
          }
        }

        stack.push({ kind: 'op', op: opToken });
        prev = 'op';
      } else if (token === '(') {
        if (prev === 'number' || prev === ')') {
          throw new Error('Brak operatora (np. *) przed nawiasem otwierającym');
        }
        const isFuncCall = prev === 'func';
        if (isFuncCall) {
          const funcEntry = stack[stack.length - 1];
          const funcName = funcEntry && funcEntry.kind === 'func' ? funcEntry.name : '';
          callStack.push({
            name: funcName,
            commaCount: 0,
            hasValueInCurrentArg: false,
          });
        }
        stack.push({ kind: 'lparen', isFuncCall });
        prev = '(';
      } else if (token === ')') {
        if (prev === 'op') {
          throw new Error('Brak wartości przed nawiasem zamykającym');
        }
        while (stack.length > 0 && stack[stack.length - 1].kind !== 'lparen') {
          const popped = stack.pop()!;
          if (popped.kind === 'op') {
            out.push({ kind: 'op', op: popped.op });
          }
        }
        if (stack.length === 0) {
          throw new Error('Błędne nawiasy w wyrażeniu');
        }
        const lparen = stack.pop()!;
        if (lparen.kind !== 'lparen') {
          throw new Error('Błędne nawiasy w wyrażeniu');
        }

        if (lparen.isFuncCall) {
          const funcEntry = stack.pop();
          const frame = callStack.pop();
          if (!funcEntry || funcEntry.kind !== 'func' || !frame) {
            throw new Error('Błąd składni wywołania funkcji');
          }
          if (frame.commaCount > 0 && !frame.hasValueInCurrentArg) {
            throw new Error(`Brak argumentu po przecinku w funkcji ${frame.name}()`);
          }
          const argCount = frame.hasValueInCurrentArg ? frame.commaCount + 1 : 0;
          const spec = FUNCTION_MAP.get(frame.name);
          if (!spec) {
            throw new Error(`Nieobsługiwana funkcja: ${frame.name}`);
          }
          if (argCount === 0) {
            throw new Error(`Funkcja ${frame.name}() wymaga argumentów`);
          }
          if (spec.minArgs === spec.maxArgs && argCount !== spec.minArgs) {
            const commaHint =
              argCount > 1 && spec.maxArgs === 1
                ? ' Jeśli wpisałeś ułamek z przecinkiem, użyj kropki (np. 1.5).'
                : '';
            throw new Error(
              `Funkcja ${frame.name}() wymaga dokładnie ${spec.minArgs} argumentu (podano ${argCount}).${commaHint}`
            );
          }
          if (argCount < spec.minArgs) {
            throw new Error(
              `Funkcja ${frame.name}() wymaga co najmniej ${spec.minArgs} argumentów (podano ${argCount})`
            );
          }
          if (argCount > spec.maxArgs) {
            throw new Error(
              `Funkcja ${frame.name}() przyjmuje maksymalnie ${spec.maxArgs} argumentów (podano ${argCount})`
            );
          }

          out.push({ kind: 'func', name: frame.name, arity: argCount });
          markValueInActiveCall();
        } else {
          if (prev === '(') {
            throw new Error('Puste nawiasy () w wyrażeniu');
          }
          markValueInActiveCall();
        }
        prev = ')';
      } else {
        throw new Error(`Nieznany token: ${token}`);
      }
    }

    if (prev === 'op') {
      throw new Error('Wyrażenie nie może kończyć się operatorem');
    }

    while (stack.length > 0) {
      const entry = stack.pop()!;
      if (entry.kind === 'lparen') {
        throw new Error('Błędne nawiasy w wyrażeniu');
      }
      if (entry.kind === 'op') {
        out.push({ kind: 'op', op: entry.op });
      } else {
        throw new Error(`Błędne wywołanie funkcji ${entry.name}()`);
      }
    }

    return out;
  }

  private evalRPN(rpn: RpnItem[]): number {
    const stack: number[] = [];

    for (const item of rpn) {
      if (item.kind === 'number') {
        stack.push(item.value);
        continue;
      }

      if (item.kind === 'op') {
        if (item.op === 'u-') {
          if (stack.length < 1) throw new Error('Błąd składni wyrażenia');
          stack.push(-stack.pop()!);
          continue;
        }
        if (item.op === 'u+') {
          if (stack.length < 1) throw new Error('Błąd składni wyrażenia');
          stack.push(+stack.pop()!);
          continue;
        }

        if (stack.length < 2) throw new Error('Błąd składni operatora');
        const b = stack.pop()!;
        const a = stack.pop()!;
        switch (item.op) {
          case '+':
            stack.push(a + b);
            break;
          case '-':
            stack.push(a - b);
            break;
          case '*':
            stack.push(a * b);
            break;
          case '/':
            if (b === 0) throw new Error('Dzielenie przez zero');
            stack.push(a / b);
            break;
          case '^':
            if (Math.abs(b) > 20) throw new Error('Zbyt duży wykładnik potęgi');
            stack.push(Math.pow(a, b));
            break;
        }
        continue;
      }

      // Function evaluation
      if (stack.length < item.arity) {
        throw new Error(`Błąd składni funkcji ${item.name}()`);
      }
      const args = stack.splice(stack.length - item.arity, item.arity);
      switch (item.name) {
        case 'sqrt': {
          const a = args[0];
          if (a < 0) throw new Error('Pierwiastek z liczby ujemnej');
          stack.push(Math.sqrt(a));
          break;
        }
        case 'ceil':
          stack.push(Math.ceil(args[0]));
          break;
        case 'floor':
          stack.push(Math.floor(args[0]));
          break;
        case 'round':
          stack.push(Math.round(args[0]));
          break;
        case 'even':
          stack.push(roundToEvenRings(args[0]));
          break;
        case 'abs':
          stack.push(Math.abs(args[0]));
          break;
        case 'min':
          stack.push(Math.min(...args));
          break;
        case 'max':
          stack.push(Math.max(...args));
          break;
        default:
          throw new Error(`Nieobsługiwana funkcja: ${item.name}`);
      }
    }

    if (stack.length !== 1) throw new Error('Nieprawidłowa struktura wzoru');
    return stack[0];
  }
}

export interface CalculatorSimulationResult {
  ok: boolean;
  error?: string;
  rawValue?: number;
  calculatorValue?: number;
  unit?: 'mb' | 'szt' | '';
  effectiveVars: Record<string, number>;
  appliedRules: string[];
  impliedPacks?: number;
  wasClampedNegative?: boolean;
  isUsedByCalculator: boolean;
}

/**
 * Evaluates a formula using the exact same input adjustments and post-processing
 * rules as `calculateSewingQuote` in `quoteEngine.ts`, returning both the raw
 * mathematical value and the effective calculator output.
 */
export function simulateFormulaForCalculator(params: {
  expr: string;
  typ: FormulaType;
  styl: FormulaStyle;
  formulaKey: string;
  testVars: Record<string, number>;
  pomiarKolka?: KolkaHeightOrigin;
}): CalculatorSimulationResult {
  const { expr, typ, styl, formulaKey, testVars, pomiarKolka = 'gora' } = params;
  const isUsed = isFormulaKeyUsedByCalculator(formulaKey);
  const effectiveVars: Record<string, number> = { ...testVars };
  const appliedRules: string[] = [];

  const detected = extractVariablesFromFormula(expr);

  // Rule 1: Firany force obszycie = 0 in quoteEngine.ts (except Kółka, Żabki & Szelki, where 0 = ołowianka and >0 = bottom hem)
  if (typ === 'firany' && styl !== 'kółka' && styl !== 'zabki' && styl !== 'szelki') {
    if (effectiveVars.obszycie !== 0 && detected.includes('obszycie')) {
      appliedRules.push(`Firany: kalkulator wymusza obszycie = 0 cm (zamiast ${effectiveVars.obszycie} cm)`);
    }
    effectiveVars.obszycie = 0;
  }
  effectiveVars.czy_obszycie = (Number(effectiveVars.obszycie) || 0) > 0 ? 1 : 0;

  // Rule 2: Measurement origin (od drążka vs od góry) is informational only — height stays unchanged.
  void styl;
  void pomiarKolka;

  if (!expr.trim()) {
    return {
      ok: false,
      error: 'Wpisz wyrażenie, aby przetestować.',
      effectiveVars,
      appliedRules,
      isUsedByCalculator: isUsed,
    };
  }

  try {
    const parser = new SafeMathParser(effectiveVars);
    const rawValue = parser.evaluate(expr);
    const wasClampedNegative = rawValue < 0;
    const nonNeg = Math.max(0, rawValue);

    if (wasClampedNegative) {
      appliedRules.push(`Wynik ujemny (${rawValue.toFixed(2)}) → kalkulator obcina do 0`);
    }

    const normalizedKey = formulaKey.trim();
    if (normalizedKey === 'ilosc_kolek') {
      const evenRings = roundToEvenRings(nonNeg);
      const packSize = Math.max(1, Number(effectiveVars.ilosc_w_paczce) || 8);
      const impliedPacks = evenRings > 0 ? Math.ceil(evenRings / packSize) : 0;
      if (Math.abs(evenRings - nonNeg) > 1e-9) {
        appliedRules.push(`Zaokrąglono do najbliższej parzystej (min. 2): ${nonNeg.toFixed(2)} → ${evenRings} szt.`);
      }
      return {
        ok: true,
        rawValue,
        calculatorValue: evenRings,
        unit: 'szt',
        impliedPacks,
        effectiveVars,
        appliedRules,
        wasClampedNegative,
        isUsedByCalculator: isUsed,
      };
    }

    if (normalizedKey === 'ilosc_szelek') {
      const ceiled = Math.ceil(nonNeg);
      if (Math.abs(ceiled - nonNeg) > 1e-9) {
        appliedRules.push(`Zaokrąglono w górę (ceil): ${nonNeg.toFixed(2)} → ${ceiled} szt.`);
      }
      return {
        ok: true,
        rawValue,
        calculatorValue: ceiled,
        unit: 'szt',
        effectiveVars,
        appliedRules,
        wasClampedNegative,
        isUsedByCalculator: isUsed,
      };
    }

    const roundedMb = Math.round(nonNeg * 100) / 100;
    const unit: 'mb' | '' =
      normalizedKey === 'ilosc_tkaniny' ||
      normalizedKey === 'szycie_proste' ||
      normalizedKey === 'wszycie_tasmy' ||
      normalizedKey === 'tasma_marszczaca'
        ? 'mb'
        : '';

    return {
      ok: true,
      rawValue,
      calculatorValue: roundedMb,
      unit,
      effectiveVars,
      appliedRules,
      wasClampedNegative,
      isUsedByCalculator: isUsed,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Błąd składni wzoru',
      effectiveVars,
      appliedRules,
      isUsedByCalculator: isUsed,
    };
  }
}

export interface FormulaValidationIssue {
  severity: 'error' | 'warning';
  scenario: string;
  message: string;
}

export interface FormulaValidationReport {
  valid: boolean;
  blockingError: string | null;
  errors: FormulaValidationIssue[];
  warnings: FormulaValidationIssue[];
  checkedScenarios: number;
  minResult: number | null;
  maxResult: number | null;
}

/**
 * Validates a formula across multiple realistic & boundary scenarios so division-by-zero,
 * negative outputs, invalid arity, or ambiguous decimal commas are caught before saving.
 */
export function validateFormulaAcrossScenarios(params: {
  expr: string;
  typ: FormulaType;
  styl: FormulaStyle;
  formulaKey?: string;
  testVars: Record<string, number>;
  pomiarKolka?: KolkaHeightOrigin;
}): FormulaValidationReport {
  const { expr, typ, styl, testVars } = params;
  const cleaned = normalizeFormulaExpression(expr);
  const errors: FormulaValidationIssue[] = [];
  const warnings: FormulaValidationIssue[] = [];

  if (!cleaned) {
    return {
      valid: false,
      blockingError: 'Wyrażenie jest puste',
      errors: [{ severity: 'error', scenario: 'Składnia', message: 'Wyrażenie jest puste' }],
      warnings: [],
      checkedScenarios: 0,
      minResult: null,
      maxResult: null,
    };
  }

  // Static warning: tight "digit,digit" inside min/max might be an accidental Polish decimal comma
  const tightCommaMatch = cleaned.match(/\b(?:min|max)\s*\([^)]*\d,\d[^)]*\)/);
  if (tightCommaMatch) {
    warnings.push({
      severity: 'warning',
      scenario: 'Zapis dziesiętny',
      message:
        'Wykryto zapis typu „1,5” bez spacji wewnątrz min()/max() — parser traktuje to jako dwa osobne argumenty. Dla ułamka użyj kropki (1.5).',
    });
  }

  // Static informational warning for legacy constant 8/1.4 (no longer silently rewritten!)
  if (/\b8\s*\/\s*1\.4\b/.test(cleaned)) {
    warnings.push({
      severity: 'warning',
      scenario: 'Stała historyczna',
      message:
        'Wzór zawiera „8 / 1.4” (≈ 5.714). Został zachowany dokładnie bez auto-zamiany na kolka_na_metr (6).',
    });
  }

  const baseVars: Record<string, number> = { ...testVars };
  if (typ === 'firany' && styl !== 'kółka' && styl !== 'zabki' && styl !== 'szelki') baseVars.obszycie = 0;

  interface ScenarioDef {
    name: string;
    vars: Record<string, number>;
    blocking: boolean;
  }

  const scenarios: ScenarioDef[] = [
    {
      name: 'Bieżący symulator',
      vars: baseVars,
      blocking: true,
    },
    {
      name: 'Mały wymiar (60×100 cm, obszycie 0, typ=0)',
      vars: {
        ...baseVars,
        szerokosc: 60,
        wysokosc: 100,
        obszycie: 0,
        obszycieGora: 0,
        typ: 0,
        IloscKolek: 4,
      },
      blocking: true,
    },
    {
      name: 'Typowy wymiar (200×250 cm, typ=1)',
      vars: {
        ...baseVars,
        szerokosc: 200,
        wysokosc: 250,
        obszycie: typ === 'firany' && styl !== 'kółka' && styl !== 'zabki' && styl !== 'szelki' ? 0 : 5,
        obszycieGora: 5,
        typ: 1,
        IloscKolek: 12,
      },
      blocking: true,
    },
    {
      name: 'Duży wymiar (400×320 cm, obszycie 10, typ=1)',
      vars: {
        ...baseVars,
        szerokosc: 400,
        wysokosc: 320,
        obszycie: typ === 'firany' && styl !== 'kółka' && styl !== 'zabki' && styl !== 'szelki' ? 0 : 10,
        obszycieGora: 10,
        typ: 1,
        IloscKolek: 24,
      },
      blocking: true,
    },
    {
      name: 'Brzeg zerowy (szer.=0, wys.=0, obszycie=0)',
      vars: {
        ...baseVars,
        szerokosc: 0,
        wysokosc: 0,
        obszycie: 0,
        obszycieGora: 0,
        typ: 0,
        IloscKolek: 0,
      },
      blocking: false,
    },
  ];

  // Add szelki-specific edge case where wysokosc < wysokosc_szelki
  if (styl === 'szelki' || /\bwysokosc_szelki\b/.test(cleaned)) {
    scenarios.push({
      name: 'Brzeg szelek (wys.=10 cm, szelka=15 cm, typ=1)',
      vars: {
        ...baseVars,
        szerokosc: 140,
        wysokosc: 10,
        wysokosc_szelki: 15,
        obszycie: 0,
        typ: 1,
      },
      blocking: false,
    });
  }

  let minResult: number | null = null;
  let maxResult: number | null = null;
  let checkedScenarios = 0;

  for (let i = 0; i < scenarios.length; i++) {
    const sc = scenarios[i];
    checkedScenarios++;
    try {
      const scVars: Record<string, number> = {
        ...sc.vars,
        czy_obszycie: (Number(sc.vars.obszycie) || 0) > 0 ? 1 : 0,
      };
      const parser = new SafeMathParser(scVars);
      const val = parser.evaluate(cleaned);
      if (sc.blocking) {
        minResult = minResult === null ? val : Math.min(minResult, val);
        maxResult = maxResult === null ? val : Math.max(maxResult, val);
      }
      if (val < 0) {
        warnings.push({
          severity: 'warning',
          scenario: sc.name,
          message: `Wynik ujemny (${val.toFixed(2)}) — w kalkulatorze zostanie obcięty do 0.`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Błąd obliczeń';
      if (sc.blocking) {
        errors.push({
          severity: 'error',
          scenario: sc.name,
          message: msg,
        });
        // If primary syntax/eval failed, no need to spam identical syntax errors across all scenarios
        if (i === 0) break;
      } else {
        warnings.push({
          severity: 'warning',
          scenario: sc.name,
          message: `${msg} przy wartościach zerowych/skrajnych.`,
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    blockingError: errors.length > 0 ? `${errors[0].scenario}: ${errors[0].message}` : null,
    errors,
    warnings,
    checkedScenarios,
    minResult,
    maxResult,
  };
}
