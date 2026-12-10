// TINYC Compiler faithfully implementing tinyc.l + tinyc.y (plus tinyc2.y compound assignments & ternary operator)

export interface CompilerDiagnostic {
  line: number;
  column: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface CompileResult {
  success: boolean;
  asm: string;
  asmLineToC: Record<number, number>; // 1-based ASM line -> 1-based TINYC line
  diagnostics: CompilerDiagnostic[];
}

type TokenType =
  | 'AND'
  | 'OR'
  | 'EQ'
  | 'NE'
  | 'GE'
  | 'LE'
  | 'SHL'
  | 'SHR'
  | 'DO'
  | 'ELSE'
  | 'GOTO'
  | 'HALT'
  | 'IF'
  | 'IN'
  | 'INT'
  | 'OUT'
  | 'WHILE'
  | 'NUMBER'
  | 'NAME'
  | 'CHAR'
  | 'EOF';

interface Token {
  type: TokenType;
  value: string;
  labelId?: number; // Matches yylval.n = ++n in tinyc.l for DO, IF, WHILE, '?'
  line: number;
  column: number;
}

const KEYWORDS: Record<string, TokenType> = {
  do: 'DO',
  else: 'ELSE',
  goto: 'GOTO',
  halt: 'HALT',
  if: 'IF',
  in: 'IN',
  int: 'INT',
  out: 'OUT',
  while: 'WHILE',
};

function tokenizeTinyC(source: string, diagnostics: CompilerDiagnostic[]): Token[] {
  const tokens: Token[] = [];
  let pos = 0;
  let line = 1;
  let col = 1;
  let labelCounter = 0;

  const advance = (count: number = 1) => {
    for (let i = 0; i < count; i++) {
      if (source[pos] === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      pos++;
    }
  };

  while (pos < source.length) {
    const ch = source[pos];
    const next = source[pos + 1];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      advance(1);
      continue;
    }

    // Line comment //
    if (ch === '/' && next === '/') {
      while (pos < source.length && source[pos] !== '\n') {
        advance(1);
      }
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      const startLine = line;
      const startCol = col;
      advance(2);
      let closed = false;
      while (pos < source.length) {
        if (source[pos] === '*' && source[pos + 1] === '/') {
          advance(2);
          closed = true;
          break;
        }
        advance(1);
      }
      if (!closed) {
        diagnostics.push({
          line: startLine,
          column: startCol,
          severity: 'error',
          message: 'コメント /* が閉じられていません。',
        });
      }
      continue;
    }

    const startLine = line;
    const startCol = col;

    // 2-character operators matching tinyc.l
    const two = ch + (next ?? '');
    if (two === '&&') {
      tokens.push({ type: 'AND', value: '&&', line: startLine, column: startCol });
      advance(2);
      continue;
    }
    if (two === '||') {
      tokens.push({ type: 'OR', value: '||', line: startLine, column: startCol });
      advance(2);
      continue;
    }
    if (two === '==') {
      tokens.push({ type: 'EQ', value: '==', line: startLine, column: startCol });
      advance(2);
      continue;
    }
    if (two === '!=') {
      tokens.push({ type: 'NE', value: '!=', line: startLine, column: startCol });
      advance(2);
      continue;
    }
    if (two === '>=') {
      tokens.push({ type: 'GE', value: '>=', line: startLine, column: startCol });
      advance(2);
      continue;
    }
    if (two === '<=') {
      tokens.push({ type: 'LE', value: '<=', line: startLine, column: startCol });
      advance(2);
      continue;
    }
    if (two === '<<') {
      tokens.push({ type: 'SHL', value: '<<', line: startLine, column: startCol });
      advance(2);
      continue;
    }
    if (two === '>>') {
      tokens.push({ type: 'SHR', value: '>>', line: startLine, column: startCol });
      advance(2);
      continue;
    }

    // Number [0-9]+
    if (ch >= '0' && ch <= '9') {
      let numStr = '';
      while (pos < source.length && source[pos] >= '0' && source[pos] <= '9') {
        numStr += source[pos];
        advance(1);
      }
      tokens.push({ type: 'NUMBER', value: numStr, line: startLine, column: startCol });
      continue;
    }

    // Identifier / Keyword [a-zA-Z_][a-zA-Z0-9_]*
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      let id = '';
      while (
        pos < source.length &&
        ((source[pos] >= 'a' && source[pos] <= 'z') ||
          (source[pos] >= 'A' && source[pos] <= 'Z') ||
          (source[pos] >= '0' && source[pos] <= '9') ||
          source[pos] === '_')
      ) {
        id += source[pos];
        advance(1);
      }
      if (Object.prototype.hasOwnProperty.call(KEYWORDS, id)) {
        const kwType = KEYWORDS[id];
        const labelId =
          kwType === 'DO' || kwType === 'IF' || kwType === 'WHILE' ? ++labelCounter : undefined;
        tokens.push({ type: kwType, value: id, labelId, line: startLine, column: startCol });
      } else {
        tokens.push({ type: 'NAME', value: id, line: startLine, column: startCol });
      }
      continue;
    }

    // Ternary '?' gets label counter in tinyc2.y
    if (ch === '?') {
      tokens.push({
        type: 'CHAR',
        value: '?',
        labelId: ++labelCounter,
        line: startLine,
        column: startCol,
      });
      advance(1);
      continue;
    }

    // Single character token
    tokens.push({ type: 'CHAR', value: ch, line: startLine, column: startCol });
    advance(1);
  }

  tokens.push({ type: 'EOF', value: '', line, column: col });
  return tokens;
}

function fmtLabel(id: number, suffix: 'T' | 'F'): string {
  return `_${id.toString().padStart(3, '0')}${suffix}`;
}

export function compileTinyC(source: string): CompileResult {
  const diagnostics: CompilerDiagnostic[] = [];
  const tokens = tokenizeTinyC(source, diagnostics);

  let idx = 0;
  const asmLines: string[] = [];
  const asmLineToC: Record<number, number> = {};

  let sawHalt = false;
  let intBeforeHaltLine: number | null = null;
  let sawExecAfterInt = false;

  const emit = (lineText: string, cLine: number) => {
    asmLines.push(lineText);
    asmLineToC[asmLines.length] = cLine;
  };

  const peek = (offset: number = 0): Token => {
    return tokens[Math.min(idx + offset, tokens.length - 1)];
  };

  const isChar = (ch: string, offset: number = 0): boolean => {
    const t = peek(offset);
    return t.type === 'CHAR' && t.value === ch;
  };

  const consume = (): Token => {
    const t = tokens[idx];
    if (idx < tokens.length - 1) idx++;
    return t;
  };

  const expectType = (type: TokenType, desc: string): Token => {
    const t = peek();
    if (t.type !== type) {
      throw {
        line: t.line,
        column: t.column,
        message: `${desc} が必要ですが、"${t.value || 'EOF'}" が見つかりました。`,
      };
    }
    return consume();
  };

  const expectChar = (ch: string): Token => {
    const t = peek();
    if (t.type !== 'CHAR' || t.value !== ch) {
      throw {
        line: t.line,
        column: t.column,
        message: `"${ch}" が必要ですが、"${t.value || 'EOF'}" が見つかりました。`,
      };
    }
    return consume();
  };

  const parseStatements = (stopOnBrace: boolean) => {
    if (stopOnBrace && isChar('}')) {
      return;
    }
    while (peek().type !== 'EOF') {
      if (stopOnBrace && isChar('}')) {
        break;
      }
      parseStatement();
    }
  };

  const parseStatement = () => {
    const t = peek();

    // intdef: INT intlist ';'
    if (t.type === 'INT') {
      const intTok = consume();
      if (!sawHalt && intBeforeHaltLine === null) {
        intBeforeHaltLine = intTok.line;
      }
      parseIntItem();
      while (isChar(',')) {
        consume();
        parseIntItem();
      }
      expectChar(';');
      return;
    }

    if (intBeforeHaltLine !== null) {
      sawExecAfterInt = true;
    }

    // goto: GOTO NAME ';'
    if (t.type === 'GOTO') {
      const g = consume();
      const target = expectType('NAME', 'ジャンプ先ラベル名');
      expectChar(';');
      emit(`\tJMP ${target.value}`, g.line);
      return;
    }

    // halt: HALT ';'
    if (t.type === 'HALT') {
      const h = consume();
      expectChar(';');
      sawHalt = true;
      emit('\tHALT', h.line);
      return;
    }

    // out: OUT '(' expr ')' ';'
    if (t.type === 'OUT') {
      const o = consume();
      expectChar('(');
      parseExpr();
      expectChar(')');
      expectChar(';');
      emit('\tOUT', o.line);
      return;
    }

    // if: IF '(' expr ')' '{' statements '}' [ELSE '{' statements '}']
    if (t.type === 'IF') {
      const ifTok = consume();
      const id = ifTok.labelId ?? 1;
      expectChar('(');
      parseExpr();
      expectChar(')');
      emit(`\tJZ ${fmtLabel(id, 'F')}`, ifTok.line);
      expectChar('{');
      parseStatements(true);
      const closeIf = expectChar('}');

      if (peek().type === 'ELSE') {
        const elseTok = consume();
        emit(`\tJMP ${fmtLabel(id, 'T')}`, elseTok.line);
        emit(`${fmtLabel(id, 'F')}:`, elseTok.line);
        expectChar('{');
        parseStatements(true);
        const closeElse = expectChar('}');
        emit(`${fmtLabel(id, 'T')}:`, closeElse.line);
      } else {
        emit(`${fmtLabel(id, 'F')}:`, closeIf.line);
      }
      return;
    }

    // while: WHILE '(' expr ')' '{' statements '}'
    if (t.type === 'WHILE') {
      const wTok = consume();
      const id = wTok.labelId ?? 1;
      emit(`${fmtLabel(id, 'T')}:`, wTok.line);
      expectChar('(');
      parseExpr();
      expectChar(')');
      emit(`\tJZ ${fmtLabel(id, 'F')}`, wTok.line);
      expectChar('{');
      parseStatements(true);
      const closeBrace = expectChar('}');
      emit(`\tJMP ${fmtLabel(id, 'T')}`, closeBrace.line);
      emit(`${fmtLabel(id, 'F')}:`, closeBrace.line);
      return;
    }

    // do: DO '{' statements '}' WHILE '(' expr ')' ';'
    if (t.type === 'DO') {
      const dTok = consume();
      const id = dTok.labelId ?? 1;
      emit(`${fmtLabel(id, 'T')}:`, dTok.line);
      expectChar('{');
      parseStatements(true);
      expectChar('}');
      const wTok = expectType('WHILE', 'while');
      expectChar('(');
      parseExpr();
      expectChar(')');
      expectChar(';');
      emit(`\tJNZ ${fmtLabel(id, 'T')}`, wTok.line);
      return;
    }

    // label: NAME ':' OR assign: NAME (= | += | -= | *= | <<= | >>= | &= | |= | ^=) expr ';'
    if (t.type === 'NAME') {
      const nameTok = consume();
      if (isChar(':')) {
        consume();
        emit(`${nameTok.value}:`, nameTok.line);
        return;
      }

      if (isChar('=')) {
        consume();
        parseExpr();
        expectChar(';');
        emit(`\tPOP ${nameTok.value}`, nameTok.line);
        return;
      }

      // tinyc2.y compound assignment operators: +=, -=, *=, &=, |=, ^=, <<=, >>=
      const compoundMap: Record<string, string> = {
        '+': 'ADD',
        '-': 'SUB',
        '*': 'MUL',
        '&': 'BAND',
        '|': 'BOR',
        '^': 'BXOR',
      };
      if (t.type === 'NAME' && peek().type === 'CHAR' && compoundMap[peek().value] && isChar('=', 1)) {
        const opChar = consume().value;
        consume(); // '='
        emit(`\tPUSH ${nameTok.value}`, nameTok.line);
        parseExpr();
        expectChar(';');
        emit(`\t${compoundMap[opChar]}`, nameTok.line);
        emit(`\tPOP ${nameTok.value}`, nameTok.line);
        return;
      }
      if ((peek().type === 'SHL' || peek().type === 'SHR') && isChar('=', 1)) {
        const shiftTok = consume();
        consume(); // '='
        emit(`\tPUSH ${nameTok.value}`, nameTok.line);
        parseExpr();
        expectChar(';');
        emit(`\t${shiftTok.type === 'SHL' ? 'SHL' : 'SHR'}`, nameTok.line);
        emit(`\tPOP ${nameTok.value}`, nameTok.line);
        return;
      }

      throw {
        line: peek().line,
        column: peek().column,
        message: `"${nameTok.value}" の後に "=" または ":" が必要です。`,
      };
    }

    throw {
      line: t.line,
      column: t.column,
      message: `予期しないトークン "${t.value || 'EOF'}" です。`,
    };
  };

  const parseIntItem = () => {
    const nameTok = expectType('NAME', '変数名');
    if (isChar('=')) {
      consume();
      if (isChar('-')) {
        consume();
        const numTok = expectType('NUMBER', '整数値');
        emit(`${nameTok.value}: -${numTok.value}`, nameTok.line);
      } else {
        const numTok = expectType('NUMBER', '整数値');
        emit(`${nameTok.value}: ${numTok.value}`, nameTok.line);
      }
    } else {
      emit(`${nameTok.value}: 0`, nameTok.line);
    }
  };

  // Expression parser following exact precedence & associativity of tinyc.y / tinyc2.y:
  // 12 (lowest): ?: (right)
  // 11: || (left)
  // 10: && (left)
  // 9:  |  (left)
  // 8:  ^  (left)
  // 7:  &  (left)
  // 6:  == != (left)
  // 5:  >= <= > < (left)
  // 4:  << >> (left)
  // 3:  + - (left)
  // 2:  * (left)
  // 1 (highest): ! ~ unary- (right)

  const parseExpr = () => parseTernary();

  const parseTernary = () => {
    parseLogicalOr();
    if (isChar('?')) {
      const qTok = consume();
      const id = qTok.labelId ?? 1;
      emit(`\tJZ ${fmtLabel(id, 'F')}`, qTok.line);
      parseExpr();
      const colonTok = expectChar(':');
      emit(`\tJMP ${fmtLabel(id, 'T')}`, colonTok.line);
      emit(`${fmtLabel(id, 'F')}:`, colonTok.line);
      parseTernary();
      emit(`${fmtLabel(id, 'T')}:`, colonTok.line);
    }
  };

  const parseLogicalOr = () => {
    parseLogicalAnd();
    while (peek().type === 'OR') {
      const op = consume();
      parseLogicalAnd();
      emit('\tOR', op.line);
    }
  };

  const parseLogicalAnd = () => {
    parseBitOr();
    while (peek().type === 'AND') {
      const op = consume();
      parseBitOr();
      emit('\tAND', op.line);
    }
  };

  const parseBitOr = () => {
    parseBitXor();
    while (isChar('|')) {
      const op = consume();
      parseBitXor();
      emit('\tBOR', op.line);
    }
  };

  const parseBitXor = () => {
    parseBitAnd();
    while (isChar('^')) {
      const op = consume();
      parseBitAnd();
      emit('\tBXOR', op.line);
    }
  };

  const parseBitAnd = () => {
    parseEquality();
    while (isChar('&')) {
      const op = consume();
      parseEquality();
      emit('\tBAND', op.line);
    }
  };

  const parseEquality = () => {
    parseRelational();
    while (peek().type === 'EQ' || peek().type === 'NE') {
      const op = consume();
      parseRelational();
      emit(op.type === 'EQ' ? '\tEQ' : '\tNE', op.line);
    }
  };

  const parseRelational = () => {
    parseShift();
    while (
      peek().type === 'GE' ||
      peek().type === 'LE' ||
      isChar('<') ||
      isChar('>')
    ) {
      const op = consume();
      parseShift();
      if (op.type === 'GE') emit('\tGE', op.line);
      else if (op.type === 'LE') emit('\tLE', op.line);
      else if (op.value === '<') emit('\tLT', op.line);
      else emit('\tGT', op.line);
    }
  };

  const parseShift = () => {
    parseAdditive();
    while (peek().type === 'SHL' || peek().type === 'SHR') {
      const op = consume();
      parseAdditive();
      emit(op.type === 'SHL' ? '\tSHL' : '\tSHR', op.line);
    }
  };

  const parseAdditive = () => {
    parseMultiplicative();
    while (isChar('+') || isChar('-')) {
      const op = consume();
      parseMultiplicative();
      emit(op.value === '+' ? '\tADD' : '\tSUB', op.line);
    }
  };

  const parseMultiplicative = () => {
    parseUnary();
    while (isChar('*')) {
      const op = consume();
      parseUnary();
      emit('\tMUL', op.line);
    }
  };

  const parseUnary = () => {
    if (isChar('!')) {
      const op = consume();
      parseUnary();
      emit('\tNOT', op.line);
      return;
    }
    if (isChar('~')) {
      const op = consume();
      parseUnary();
      emit('\tBNOT', op.line);
      return;
    }
    if (isChar('-')) {
      const op = consume();
      parseUnary();
      emit('\tNEG', op.line);
      return;
    }
    parsePrimary();
  };

  const parsePrimary = () => {
    const t = peek();
    if (t.type === 'NAME') {
      consume();
      emit(`\tPUSH ${t.value}`, t.line);
      return;
    }
    if (t.type === 'NUMBER') {
      consume();
      emit(`\tPUSHI ${t.value}`, t.line);
      return;
    }
    if (t.type === 'IN') {
      consume();
      emit('\tIN', t.line);
      return;
    }
    if (isChar('(')) {
      consume();
      parseExpr();
      expectChar(')');
      return;
    }
    throw {
      line: t.line,
      column: t.column,
      message: `式の中に予期しないトークン "${t.value || 'EOF'}" があります。`,
    };
  };

  try {
    if (peek().type === 'EOF') {
      diagnostics.push({
        line: 1,
        column: 1,
        severity: 'error',
        message: 'プログラムが空です。',
      });
    } else {
      parseStatements(false);
    }
  } catch (err: unknown) {
    const e = err as { line?: number; column?: number; message?: string };
    diagnostics.push({
      line: e.line ?? 1,
      column: e.column ?? 1,
      severity: 'error',
      message: e.message ?? '構文エラーが発生しました。',
    });
  }

  if (intBeforeHaltLine !== null && sawExecAfterInt) {
    diagnostics.push({
      line: intBeforeHaltLine,
      column: 1,
      severity: 'warning',
      message:
        'TINYCでは int 宣言の位置にそのままデータ語が配置されます。CPUは0番地から実行を開始するため、int 宣言は halt; の後に配置してください。',
    });
  }

  const hasError = diagnostics.some((d) => d.severity === 'error');
  return {
    success: !hasError,
    asm: asmLines.join('\n') + (asmLines.length ? '\n' : ''),
    asmLineToC,
    diagnostics,
  };
}
