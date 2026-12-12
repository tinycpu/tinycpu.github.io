// TINYASM assembler & mac2mem converter for Slide/iverilog TinyCPU (9 instructions, no IN)

export const MCODE: Record<string, number> = {
  HALT: 0x0000,
  PUSHI: 0x1000,
  PUSH: 0x2000,
  POP: 0x3000,
  JMP: 0x4000,
  JZ: 0x5000,
  JNZ: 0x6000,
  OUT: 0xe000,
  ADD: 0xf000,
  SUB: 0xf001,
  MUL: 0xf002,
  SHL: 0xf003,
  SHR: 0xf004,
  BAND: 0xf005,
  BOR: 0xf006,
  BXOR: 0xf007,
  AND: 0xf008,
  OR: 0xf009,
  EQ: 0xf00a,
  NE: 0xf00b,
  GE: 0xf00c,
  LE: 0xf00d,
  GT: 0xf00e,
  LT: 0xf00f,
  NEG: 0xf010,
  BNOT: 0xf011,
  NOT: 0xf012,
};

const ADDR_OPS = new Set(['PUSH', 'POP', 'JMP', 'JZ', 'JNZ']);

export interface AssemblerDiagnostic {
  line: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface AssembledLine {
  lineNumber: number;
  rawLine: string;
  address: number | null;
  word: number | null;
  label?: string;
}

export interface AssembleResult {
  success: boolean;
  words: number[];
  labels: Record<string, number>;
  lines: AssembledLine[];
  addrToLine: Record<number, number>;
  lineToAddr: Record<number, number>;
  listing: string;
  machineCodeText: string;
  verilogMem: string;
  diagnostics: AssemblerDiagnostic[];
}

function stripComment(line: string): string {
  return line.replace(/(\/\/|#|;).*$/, '');
}

export function assembleTinyAsm(source: string): AssembleResult {
  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') {
    rawLines.pop();
  }

  const labels: Record<string, number> = {};
  const diagnostics: AssemblerDiagnostic[] = [];

  // Pass 1: Label collection & address counting
  let addr = 0;
  for (let idx = 0; idx < rawLines.length; idx++) {
    const lineNum = idx + 1;
    let work = stripComment(rawLines[idx]);

    const labelMatch = work.match(/^\s*([A-Za-z_]\w*)\s*:/);
    if (labelMatch) {
      const labelName = labelMatch[1];
      if (Object.prototype.hasOwnProperty.call(labels, labelName)) {
        diagnostics.push({
          line: lineNum,
          severity: 'error',
          message: `ラベル "${labelName}" が重複して定義されています。`,
        });
      } else {
        labels[labelName] = addr;
      }
      work = work.replace(/^\s*[A-Za-z_]\w*\s*:/, '');
    }

    const trimmed = work.trim();
    if (trimmed.length > 0) {
      addr++;
      if (addr > 4096) {
        diagnostics.push({
          line: lineNum,
          severity: 'error',
          message: 'プログラムサイズが4096ワード（12ビットアドレス上限）を超えています。',
        });
        break;
      }
    }
  }

  // Pass 2: Machine code generation
  const words: number[] = [];
  const lines: AssembledLine[] = [];
  const addrToLine: Record<number, number> = {};
  const lineToAddr: Record<number, number> = {};

  const listingParts: string[] = ['*** LABEL LIST ***'];
  for (const l of Object.keys(labels).sort()) {
    listingParts.push(`${l.padEnd(8, ' ')}${labels[l].toString(16).toUpperCase().padStart(3, '0')}`);
  }
  listingParts.push('');
  listingParts.push('*** MACHINE PROGRAM ***');

  const machineParts: string[] = [];
  const verilogParts: string[] = [];

  addr = 0;
  for (let idx = 0; idx < rawLines.length; idx++) {
    const lineNum = idx + 1;
    const rawLine = rawLines[idx];
    let work = stripComment(rawLine);
    let lineLabel: string | undefined;

    const labelMatch = work.match(/^\s*([A-Za-z_]\w*)\s*:/);
    if (labelMatch) {
      lineLabel = labelMatch[1];
      work = work.replace(/^\s*[A-Za-z_]\w*\s*:/, '');
    }

    const trimmed = work.trim();
    if (trimmed.length === 0) {
      lines.push({
        lineNumber: lineNum,
        rawLine,
        address: null,
        word: null,
        label: lineLabel,
      });
      listingParts.push(`\t\t${rawLine}`);
      if (lineLabel) {
        verilogParts.push(`\t\t\t\t//${lineLabel}:`);
      }
      continue;
    }

    let word: number | null = null;
    const pushiMatch = trimmed.match(/^PUSHI\s+(-?\d+|0x[0-9a-fA-F]+)$/i);
    const addrOpMatch = trimmed.match(/^(PUSH|POP|JMP|JZ|JNZ)\s+([A-Za-z_]\w*|\d+|0x[0-9a-fA-F]+)$/i);
    const numMatch = trimmed.match(/^(-?\d+|0x[0-9a-fA-F]+)$/);
    const opMatch = trimmed.match(/^([A-Za-z]+)$/);

    if (pushiMatch) {
      const rawVal = pushiMatch[1];
      const val = rawVal.toLowerCase().startsWith('0x') ? parseInt(rawVal, 16) : parseInt(rawVal, 10);
      if (!rawVal.toLowerCase().startsWith('0x') && (val < -2048 || val > 2047)) {
        diagnostics.push({
          line: lineNum,
          severity: 'warning',
          message: `PUSHI の即値 ${val} が12ビット符号付き整数の範囲 (-2048〜2047) を超えています（下位12ビットに切り詰められます）。`,
        });
      }
      word = (MCODE.PUSHI + (val & 0xfff)) & 0xffff;
    } else if (addrOpMatch) {
      const mnemonic = addrOpMatch[1].toUpperCase();
      const target = addrOpMatch[2];
      let targetAddr: number | undefined;
      if (Object.prototype.hasOwnProperty.call(labels, target)) {
        targetAddr = labels[target];
      } else if (/^(0x[0-9a-fA-F]+|\d+)$/i.test(target)) {
        targetAddr = target.toLowerCase().startsWith('0x') ? parseInt(target, 16) : parseInt(target, 10);
      } else {
        diagnostics.push({
          line: lineNum,
          severity: 'error',
          message: `未定義のラベル "${target}" が参照されています。`,
        });
        targetAddr = 0;
      }
      word = (MCODE[mnemonic] + (targetAddr & 0xfff)) & 0xffff;
    } else if (numMatch) {
      const rawVal = numMatch[1];
      const val = rawVal.toLowerCase().startsWith('0x') ? parseInt(rawVal, 16) : parseInt(rawVal, 10);
      if (val < -32768 || val > 65535) {
        diagnostics.push({
          line: lineNum,
          severity: 'warning',
          message: `データ値 ${val} が16ビット範囲を超えています（下位16ビットに切り詰められます）。`,
        });
      }
      word = val & 0xffff;
    } else if (opMatch) {
      const mnemonic = opMatch[1].toUpperCase();
      if (mnemonic === 'IN') {
        diagnostics.push({
          line: lineNum,
          severity: 'error',
          message:
            'この TinyCPU (iverilog版) には IN 命令はありません。初期値はラベル付きデータ（例: n: 11）でメモリに設定してください。',
        });
        word = 0;
      } else if (ADDR_OPS.has(mnemonic) || mnemonic === 'PUSHI') {
        diagnostics.push({
          line: lineNum,
          severity: 'error',
          message: `命令 "${mnemonic}" にはオペランドが必要です。`,
        });
        word = MCODE[mnemonic];
      } else if (Object.prototype.hasOwnProperty.call(MCODE, mnemonic)) {
        word = MCODE[mnemonic];
      } else {
        diagnostics.push({
          line: lineNum,
          severity: 'error',
          message: `不明なニーモニック "${opMatch[1]}" です。`,
        });
        word = 0;
      }
    } else {
      diagnostics.push({
        line: lineNum,
        severity: 'error',
        message: `解釈できないアセンブリ行です: "${trimmed}"`,
      });
      word = 0;
    }

    const curAddr = addr++;
    const finalWord = (word ?? 0) & 0xffff;
    words.push(finalWord);
    addrToLine[curAddr] = lineNum;
    lineToAddr[lineNum] = curAddr;

    lines.push({
      lineNumber: lineNum,
      rawLine,
      address: curAddr,
      word: finalWord,
      label: lineLabel,
    });

    const addrHex = curAddr.toString(16).toUpperCase().padStart(3, '0');
    const wordHex = finalWord.toString(16).toUpperCase().padStart(4, '0');
    listingParts.push(`${addrHex}:${wordHex}\t${rawLine}`);
    machineParts.push(`${addrHex}:${wordHex}\t// ${rawLine.trim()}`);
    verilogParts.push(`mem[12'h${addrHex}] = 16'h${wordHex};\t//\t${rawLine.trim()}`);
  }

  const hasError = diagnostics.some((d) => d.severity === 'error');

  return {
    success: !hasError,
    words,
    labels,
    lines,
    addrToLine,
    lineToAddr,
    listing: listingParts.join('\n') + '\n',
    machineCodeText: machineParts.join('\n') + (machineParts.length ? '\n' : ''),
    verilogMem: verilogParts.join('\n') + (verilogParts.length ? '\n' : ''),
    diagnostics,
  };
}
