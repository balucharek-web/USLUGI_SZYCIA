/**
 * SafeMathParser — TypeScript port of SafeMathParser.php
 * Evaluates arithmetic expressions using a tokenizer + Shunting-Yard + RPN evaluator.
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
  { key: 'IloscKolek', label: 'Ilość kółek', defaultValue: 12 },
] as const;

export const SUGGESTED_VARS_BY_STYLE: Record<string, string[]> = {
  'kółka': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'kolka_na_metr', 'IloscKolek', 'cenaKolka', 'ilosc_w_paczce'],
  'taśma': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'rozmiar_tasma', 'marszczenie_tasma'],
  'szelki': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'kolka_na_metr', 'szerokosc_szelki', 'wysokosc_szelki', 'typ'],
  'zabki': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'obszycieGora'],
  'tunel': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'wysokosc_tunelu'],
};

const ALLOWED_FUNCTIONS = new Set(['sqrt']);

export function normalizeAndMigrateFormula(raw: string): string {
  let wzor = String(raw ?? '').trim();
  wzor = wzor.replace(/;+\s*$/u, '');
  wzor = wzor.replace(/\r\n|\r|\n/gu, ' ');
  wzor = wzor.replace(/\s+/gu, ' ').trim();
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
    const expr = this.normalizeExpr(rawExpr);
    if (!expr) {
      throw new Error('Wyrażenie jest puste');
    }
    if (expr.length > 500) {
      throw new Error('Wyrażenie przekracza limit 500 znaków');
    }

    const tokens = this.tokenize(expr);
    const resolvedTokens = tokens.map((tok) => {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(tok)) {
        if (ALLOWED_FUNCTIONS.has(tok)) return tok;
        if (Object.prototype.hasOwnProperty.call(this.vars, tok)) {
          return String(this.vars[tok]);
        }
        throw new Error(`Nieznana zmienna w wyrażeniu: ${tok}`);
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

  private normalizeExpr(expr: string): string {
    return String(expr ?? '')
      .trim()
      .replace(/;+\s*$/u, '')
      .replace(/\r\n|\r|\n/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim();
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
        i++;
        while (i < expr.length && /[0-9.]/.test(expr[i])) {
          num += expr[i++];
        }
        if (Number.isNaN(Number(num)) || num === '.') {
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

  private toRPN(tokens: string[]): string[] {
    const out: string[] = [];
    const stack: string[] = [];
    const prec: Record<string, number> = { 'u-': 4, '^': 3, '*': 2, '/': 2, '+': 1, '-': 1 };
    const assoc: Record<string, 'L' | 'R'> = { 'u-': 'R', '^': 'R', '*': 'L', '/': 'L', '+': 'L', '-': 'L' };
    let prev: 'number' | 'func' | 'comma' | 'op' | '(' | ')' | null = null;

    for (const token of tokens) {
      if (!Number.isNaN(Number(token)) && token !== '') {
        out.push(token);
        prev = 'number';
      } else if (ALLOWED_FUNCTIONS.has(token)) {
        stack.push(token);
        prev = 'func';
      } else if (token === ',') {
        while (stack.length > 0 && stack[stack.length - 1] !== '(') {
          out.push(stack.pop()!);
        }
        if (stack.length === 0) throw new Error('Błędny separator argumentów funkcji');
        prev = 'comma';
      } else if (token in prec) {
        let opToken = token;
        if (token === '-' && (prev === null || prev === 'op' || prev === '(' || prev === 'comma')) {
          opToken = 'u-';
        }
        while (stack.length > 0) {
          const top = stack[stack.length - 1];
          if (
            top in prec &&
            ((assoc[opToken] === 'L' && prec[opToken] <= prec[top]) ||
              (assoc[opToken] === 'R' && prec[opToken] < prec[top]))
          ) {
            out.push(stack.pop()!);
          } else {
            break;
          }
        }
        stack.push(opToken);
        prev = 'op';
      } else if (token === '(') {
        stack.push(token);
        prev = '(';
      } else if (token === ')') {
        while (stack.length > 0 && stack[stack.length - 1] !== '(') {
          out.push(stack.pop()!);
        }
        if (stack.length === 0 || stack.pop() !== '(') {
          throw new Error('Błędne nawiasy w wyrażeniu');
        }
        if (stack.length > 0 && ALLOWED_FUNCTIONS.has(stack[stack.length - 1])) {
          out.push(stack.pop()!);
        }
        prev = ')';
      } else {
        throw new Error(`Nieznany token: ${token}`);
      }
    }

    while (stack.length > 0) {
      const op = stack.pop()!;
      if (op === '(' || op === ')') throw new Error('Błędne nawiasy w wyrażeniu');
      out.push(op);
    }

    return out;
  }

  private evalRPN(rpn: string[]): number {
    const stack: number[] = [];
    for (const token of rpn) {
      if (!Number.isNaN(Number(token)) && token !== '') {
        stack.push(Number(token));
      } else if (token === 'u-') {
        if (stack.length < 1) throw new Error('Błąd składni wyrażenia');
        stack.push(-stack.pop()!);
      } else if (token === 'sqrt') {
        if (stack.length < 1) throw new Error('Błąd składni sqrt');
        const a = stack.pop()!;
        if (a < 0) throw new Error('Pierwiastek z liczby ujemnej');
        stack.push(Math.sqrt(a));
      } else {
        if (stack.length < 2) throw new Error('Błąd składni operatora');
        const b = stack.pop()!;
        const a = stack.pop()!;
        switch (token) {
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
          default:
            throw new Error(`Nieobsługiwany operator: ${token}`);
        }
      }
    }
    if (stack.length !== 1) throw new Error('Nieprawidłowa struktura wzoru');
    return stack[0];
  }
}
