<?php
class SafeMathParser {
    private $vars = [];

    public function __construct($vars = []) {
        $this->vars = $vars;
    }

    public function evaluate($expr) {
        $expr = $this->normalizeExpr($expr);

        // Podstaw zmienne
        foreach ($this->vars as $key => $val) {
            $expr = preg_replace('/\b' . preg_quote($key, '/') . '\b/', $val, $expr);
        }

        // Sprawdź niepodstawione identyfikatory (pozwól na obsługiwane funkcje)
        if (preg_match_all('/[A-Za-z_][A-Za-z0-9_]*/u', $expr, $mm)) {
            $idents = array_values(array_unique($mm[0]));
            $allowedFunctions = ['sqrt'];
            $unknown = array_values(array_diff($idents, $allowedFunctions));
            if (!empty($unknown)) {
                $um = $unknown[0];
                $available = implode(', ', array_keys($this->vars));
                $bytes = @unpack('C*', (string)$um);
                $hex = $bytes ? implode(' ', array_map(fn($b) => sprintf('%02X', $b), $bytes)) : '';
                throw new Exception(
                    "Niepodstawiona zmienna: {$um} w wyrażeniu: $expr. " .
                    "Dostępne zmienne: $available. " .
                    "Szczegóły: {$um} (bytes: $hex)"
                );
            }
        }

        // Tokenizacja
        $tokens = $this->tokenize($expr);

        // Shunting-Yard: zamiana na Reverse Polish Notation
        $rpn = $this->toRPN($tokens);

        // Oblicz RPN
        return $this->evalRPN($rpn);
    }

    private function normalizeExpr($expr) {
        $expr = (string)$expr;
        $expr = trim($expr);
        // Usuń średniki i kontrolne whitespace z końca/początku
        $expr = preg_replace('/;+\s*$/u', '', $expr);
        $expr = preg_replace('/\r\n|\r|\n/u', ' ', $expr);
        // Zredukuj wielokrotne spacje
        $expr = preg_replace('/\s+/u', ' ', $expr);
        return trim($expr);
    }

    private function tokenize($expr) {
        $expr = (string)$expr;
        $tokens = [];
        $len = mb_strlen($expr, 'UTF-8');
        $i = 0;
        while ($i < $len) {
            $ch = mb_substr($expr, $i, 1, 'UTF-8');

            if (preg_match('/\s/u', $ch)) {
                $i++;
                continue;
            }

            // liczby
            if (preg_match('/[0-9.]/u', $ch)) {
                $num = $ch;
                $i++;
                while ($i < $len) {
                    $ch2 = mb_substr($expr, $i, 1, 'UTF-8');
                    if (preg_match('/[0-9.]/u', $ch2)) {
                        $num .= $ch2;
                        $i++;
                    } else {
                        break;
                    }
                }
                if (!is_numeric($num)) {
                    throw new Exception("Nieprawidłowa liczba: $num");
                }
                $tokens[] = $num;
                continue;
            }

            // identyfikatory (np. sqrt)
            if (preg_match('/[A-Za-z_]/u', $ch)) {
                $id = $ch;
                $i++;
                while ($i < $len) {
                    $ch2 = mb_substr($expr, $i, 1, 'UTF-8');
                    if (preg_match('/[A-Za-z0-9_]/u', $ch2)) {
                        $id .= $ch2;
                        $i++;
                    } else {
                        break;
                    }
                }
                $tokens[] = $id;
                continue;
            }

            // operatory i nawiasy
            if (preg_match('/[+\-*\/\^(),]/u', $ch)) {
                $tokens[] = $ch;
                $i++;
                continue;
            }

            throw new Exception("Niedozwolony znak w wyrażeniu: $ch");
        }

        return $tokens;
    }

    private function toRPN($tokens) {
        $out = [];
        $stack = [];

        $prec = ['u-' => 4, '^' => 3, '*' => 2, '/' => 2, '+' => 1, '-' => 1];
        $assoc = ['u-' => 'R', '^' => 'R', '*' => 'L', '/' => 'L', '+' => 'L', '-' => 'L'];

        $functions = ['sqrt' => 1];
        $prev = null;

        foreach ($tokens as $token) {
            if (is_numeric($token)) {
                $out[] = $token;
                $prev = 'number';
            } elseif (isset($functions[$token])) {
                $stack[] = $token;
                $prev = 'func';
            } elseif ($token === ',') {
                while (!empty($stack) && end($stack) !== '(') {
                    $out[] = array_pop($stack);
                }
                if (empty($stack)) {
                    throw new Exception("Błędny separator argumentów funkcji");
                }
                $prev = 'comma';
            } elseif (isset($prec[$token]) || $token === '-') {
                // unary minus
                $opToken = $token;
                if ($token === '-' && ($prev === null || $prev === 'op' || $prev === '(' || $prev === 'comma')) {
                    $opToken = 'u-';
                }

                while (!empty($stack)) {
                    $op = end($stack);
                    if (isset($prec[$op]) &&
                        (($assoc[$opToken] === 'L' && $prec[$opToken] <= $prec[$op]) ||
                         ($assoc[$opToken] === 'R' && $prec[$opToken] < $prec[$op]))) {
                        $out[] = array_pop($stack);
                    } else break;
                }
                $stack[] = $opToken;
                $prev = 'op';
            } elseif ($token === '(') {
                $stack[] = $token;
                $prev = '(';
            } elseif ($token === ')') {
                while (!empty($stack) && end($stack) !== '(') {
                    $out[] = array_pop($stack);
                }
                if (empty($stack) || array_pop($stack) !== '(') {
                    throw new Exception("Błędne nawiasy");
                }
                // funkcja przed nawiasem
                if (!empty($stack) && isset($functions[end($stack)])) {
                    $out[] = array_pop($stack);
                }
                $prev = ')';
            } else {
                throw new Exception("Nieznany token: $token");
            }
        }

        while (!empty($stack)) {
            $op = array_pop($stack);
            if ($op === '(' || $op === ')') throw new Exception("Błędne nawiasy");
            $out[] = $op;
        }

        return $out;
    }

    private function evalRPN($tokens) {
        $stack = [];
        foreach ($tokens as $token) {
            if (is_numeric($token)) {
                $stack[] = (float)$token;
            } elseif ($token === 'u-') {
                if (count($stack) < 1) throw new Exception("Błąd w wyrażeniu");
                $a = array_pop($stack);
                $stack[] = -1 * $a;
            } elseif ($token === 'sqrt') {
                if (count($stack) < 1) throw new Exception("Błąd w wyrażeniu");
                $a = array_pop($stack);
                if ($a < 0) throw new Exception("sqrt z liczby ujemnej");
                $stack[] = sqrt($a);
            } else {
                if (count($stack) < 2) throw new Exception("Błąd w wyrażeniu");
                $b = array_pop($stack);
                $a = array_pop($stack);
                switch ($token) {
                    case '+': $stack[] = $a + $b; break;
                    case '-': $stack[] = $a - $b; break;
                    case '*': $stack[] = $a * $b; break;
                    case '/': 
                        if ($b == 0) throw new Exception("Dzielenie przez zero");
                        $stack[] = $a / $b; 
                        break;
                    case '^': $stack[] = pow($a, $b); break;
                    default:
                        throw new Exception("Nieobsługiwany operator: $token");
                }
            }
        }
        if (count($stack) !== 1) throw new Exception("Błąd w obliczeniach");
        return $stack[0];
    }
}
