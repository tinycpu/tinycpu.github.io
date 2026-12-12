// IEEE-1364 VCD (Value Change Dump) Parser & Fast Query Utilities for GTKWave-style Viewer

export type VcdRadix = 'hex' | 'sdec' | 'udec' | 'bin';

export interface VcdTransition {
  time: number;
  value: string; // Normalized bit-string of length `width`, chars in '0'|'1'|'x'|'z'
}

export interface VcdSignal {
  uid: string;
  idCode: string;
  name: string;
  range: string;
  displayName: string; // e.g. "pcout[11:0]" or "clk"
  fullName: string;    // e.g. "tinycpu_tb.tinycpu0.pcout[11:0]"
  scopePath: string[]; // e.g. ["tinycpu_tb", "tinycpu0"]
  varType: string;
  width: number;
}

export interface VcdScopeNode {
  name: string;
  fullPath: string;
  children: VcdScopeNode[];
  signalUids: string[];
}

export interface ParsedVcd {
  timescaleValue: number;
  timescaleUnit: string;
  endTime: number;
  signals: VcdSignal[];
  signalByUid: Record<string, VcdSignal>;
  rootScopes: VcdScopeNode[];
  wavesByIdCode: Record<string, VcdTransition[]>;
}

export function normalizeBitString(rawBits: string, width: number): string {
  const lower = rawBits.toLowerCase();
  if (width <= 1) {
    const c = lower[0] ?? 'x';
    return c === '0' || c === '1' || c === 'z' ? c : 'x';
  }
  if (lower.length === width) {
    return lower;
  }
  if (lower.length > width) {
    return lower.slice(lower.length - width);
  }
  const first = lower[0] ?? '0';
  const padChar = first === 'x' ? 'x' : first === 'z' ? 'z' : '0';
  return padChar.repeat(width - lower.length) + lower;
}

export function parseVcd(vcdText: string): ParsedVcd {
  let timescaleValue = 1;
  let timescaleUnit = 'ns';
  let endTime = 0;

  const signals: VcdSignal[] = [];
  const signalByUid: Record<string, VcdSignal> = {};
  const widthByIdCode: Record<string, number> = {};
  const wavesByIdCode: Record<string, VcdTransition[]> = {};

  const rootScopes: VcdScopeNode[] = [];
  const scopeStack: VcdScopeNode[] = [];

  // Split header vs value change section at $enddefinitions
  const endDefIdx = vcdText.indexOf('$enddefinitions');
  const headerPart = endDefIdx >= 0 ? vcdText.slice(0, endDefIdx) : vcdText;
  const bodyPart = endDefIdx >= 0 ? vcdText.slice(endDefIdx) : '';

  // Tokenize header commands ($cmd ... $end)
  const headerCmdRegex = /\$(\w+)([\s\S]*?)\$end\b/g;
  let match: RegExpExecArray | null;
  let uidCounter = 0;

  while ((match = headerCmdRegex.exec(headerPart)) !== null) {
    const cmd = match[1];
    const content = match[2].trim();

    if (cmd === 'timescale') {
      const tsMatch = content.match(/^(\d+)\s*([a-zA-Z]+)$/);
      if (tsMatch) {
        timescaleValue = parseInt(tsMatch[1], 10) || 1;
        timescaleUnit = tsMatch[2];
      }
    } else if (cmd === 'scope') {
      const parts = content.split(/\s+/);
      const scopeName = parts[1] ?? parts[0] ?? 'scope';
      const parent = scopeStack[scopeStack.length - 1];
      const fullPath = parent ? `${parent.fullPath}.${scopeName}` : scopeName;

      // Reuse scope node if duplicate $scope appears
      let existing = (parent ? parent.children : rootScopes).find((s) => s.name === scopeName);
      if (!existing) {
        existing = {
          name: scopeName,
          fullPath,
          children: [],
          signalUids: [],
        };
        if (parent) parent.children.push(existing);
        else rootScopes.push(existing);
      }
      scopeStack.push(existing);
    } else if (cmd === 'upscope') {
      scopeStack.pop();
    } else if (cmd === 'var') {
      // $var <type> <width> <idCode> <reference> [range] $end
      const parts = content.split(/\s+/);
      if (parts.length >= 4) {
        const varType = parts[0];
        const width = parseInt(parts[1], 10) || 1;
        const idCode = parts[2];
        const name = parts[3];
        const range = parts.length >= 5 ? parts.slice(4).join('') : '';
        const displayName = range && !name.includes('[') ? `${name}${range}` : name;
        const scopePath = scopeStack.map((s) => s.name);
        const fullName =
          scopePath.length > 0 ? `${scopePath.join('.')}.${displayName}` : displayName;

        const uid = `sig_${++uidCounter}`;
        const sig: VcdSignal = {
          uid,
          idCode,
          name,
          range,
          displayName,
          fullName,
          scopePath,
          varType,
          width,
        };
        signals.push(sig);
        signalByUid[uid] = sig;

        if (!widthByIdCode[idCode] || width > widthByIdCode[idCode]) {
          widthByIdCode[idCode] = width;
        }
        if (!wavesByIdCode[idCode]) {
          wavesByIdCode[idCode] = [];
        }

        const curScope = scopeStack[scopeStack.length - 1];
        if (curScope) {
          curScope.signalUids.push(uid);
        }
      }
    }
  }

  // Parse body value changes line by line / token by token
  let currentTime = 0;
  const lines = bodyPart.split(/\r?\n/);

  const pushTransition = (idCode: string, rawBits: string) => {
    const w = widthByIdCode[idCode];
    if (!w) return;
    const arr = wavesByIdCode[idCode];
    const norm = normalizeBitString(rawBits, w);
    if (arr.length > 0) {
      const last = arr[arr.length - 1];
      if (last.time === currentTime) {
        last.value = norm;
        return;
      }
      if (last.value === norm) {
        return;
      }
    }
    arr.push({ time: currentTime, value: norm });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const first = line[0];
    if (first === '#') {
      const t = parseInt(line.slice(1), 10);
      if (!Number.isNaN(t)) {
        currentTime = t;
        if (t > endTime) endTime = t;
      }
      continue;
    }

    if (first === '$') {
      // Skip $enddefinitions, $dumpvars, $end, $dumpon, $dumpoff, $comment
      continue;
    }

    if (first === '0' || first === '1' || first === 'x' || first === 'X' || first === 'z' || first === 'Z') {
      const bit = first.toLowerCase();
      const idCode = line.slice(1).trim();
      if (idCode) {
        pushTransition(idCode, bit);
      }
      continue;
    }

    if (first === 'b' || first === 'B') {
      const spIdx = line.indexOf(' ');
      const tabIdx = line.indexOf('\t');
      const splitAt =
        spIdx >= 0 && tabIdx >= 0 ? Math.min(spIdx, tabIdx) : Math.max(spIdx, tabIdx);
      if (splitAt > 1) {
        const bits = line.slice(1, splitAt);
        const idCode = line.slice(splitAt + 1).trim();
        if (idCode) {
          pushTransition(idCode, bits);
        }
      }
      continue;
    }
  }

  if (endTime === 0 && currentTime > 0) {
    endTime = currentTime;
  }

  return {
    timescaleValue,
    timescaleUnit,
    endTime,
    signals,
    signalByUid,
    rootScopes,
    wavesByIdCode,
  };
}

/**
 * Binary-search the value of a signal at timestamp `t`
 */
export function getValueAtTime(transitions: VcdTransition[] | undefined, t: number): string {
  if (!transitions || transitions.length === 0) return 'x';
  if (t < transitions[0].time) return 'x';

  let lo = 0;
  let hi = transitions.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (transitions[mid].time <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return transitions[ans].value;
}

/**
 * Format a normalized bit-string in the chosen radix
 */
export function formatVcdValue(bits: string, width: number, radix: VcdRadix = 'hex'): string {
  if (width === 1) {
    return bits;
  }
  const hasX = bits.includes('x');
  const hasZ = bits.includes('z');

  if (radix === 'bin') {
    return bits;
  }

  if (radix === 'udec' || radix === 'sdec') {
    if (hasX && !hasZ && /^x+$/.test(bits)) return 'x';
    if (hasZ && !hasX && /^z+$/.test(bits)) return 'z';
    if (hasX || hasZ) return formatVcdValue(bits, width, 'hex');

    if (width <= 32) {
      const u = parseInt(bits, 2) >>> 0;
      if (radix === 'udec') return String(u);
      const signBit = 1 << (width - 1);
      if (width === 32) {
        return String(u | 0);
      }
      return String(u & signBit ? u - (1 << width) : u);
    }
    const bigU = BigInt('0b' + bits);
    if (radix === 'udec') return bigU.toString(10);
    const signMask = 1n << BigInt(width - 1);
    const fullMod = 1n << BigInt(width);
    return (bigU & signMask ? bigU - fullMod : bigU).toString(10);
  }

  // Default: Hex formatting (4 bits per nibble, left-padded to multiple of 4)
  const rem = bits.length % 4;
  const padChar = bits[0] === 'x' ? 'x' : bits[0] === 'z' ? 'z' : '0';
  const padded = rem === 0 ? bits : padChar.repeat(4 - rem) + bits;
  let hex = '';
  for (let i = 0; i < padded.length; i += 4) {
    const nib = padded.slice(i, i + 4);
    if (nib === 'xxxx') hex += 'x';
    else if (nib === 'zzzz') hex += 'z';
    else if (nib.includes('x')) hex += 'X';
    else if (nib.includes('z')) hex += 'Z';
    else hex += parseInt(nib, 2).toString(16).toUpperCase();
  }
  return '0x' + hex;
}

export function formatSimTime(ticks: number, tsValue: number, tsUnit: string): string {
  const scaled = ticks * tsValue;
  return `${scaled} ${tsUnit}`;
}
