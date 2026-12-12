export type InputLanguage = 'tinyc' | 'tinyasm' | 'machine';

export interface SampleProgram {
  id: string;
  title: string;
  language: InputLanguage;
  description: string;
  code: string;
}

export const SAMPLE_PROGRAMS: SampleProgram[] = [
  {
    id: 'collatz',
    title: 'コラッツの問題 (Slide 31: n=11)',
    language: 'tinyc',
    description:
      'n=11 から開始し、偶数なら n>>1、奇数なら n*3+1 を n=1 になるまで繰り返して out に出力します（11 → 34 → 17 → 52 → 26 → 13 → 40 → 20 → 10 → 5 → 16 → 8 → 4 → 2 → 1）。',
    code: `while(n>1){
  out(n);
  if(n&1) {
    n = n*3+1;
  } else {
    n = n>>1;
  }
}
out(n);
halt;
int n=11;
`,
  },
  {
    id: 'gcd',
    title: 'ユークリッドの互除法 (Slide 32: a=60, b=39)',
    language: 'tinyc',
    description:
      'XOR (^) によるスワップと引き算を用いて a=60 と b=39 の最大公約数を求めながら途中経過を出力します（最終出力: 3）。',
    code: `while(b){
  if(a<b){
    b=a^b;
    a=a^b;
    b=a^b;
  }
  out(a);
  a=a-b;
}
halt;
int a=60;
int b=39;
`,
  },
  {
    id: 'odd-filter',
    title: 'while文とif文: 奇数の出力 (Slide 30: n=10)',
    language: 'tinyc',
    description:
      'n=10 から 1 までカウントダウンしながら、n&1 が真（奇数）のときだけ out(n) を実行します（9, 7, 5, 3, 1）。',
    code: `while(n){
  if(n&1){
    out(n);
  }
  n=n-1;
}
halt;
int n=10;
`,
  },
  {
    id: 'do-while',
    title: 'do-while文の例 (Slide 29: n=5)',
    language: 'tinyc',
    description:
      'do { out(n); n=n-1; } while(n>=0); により 5, 4, 3, 2, 1, 0 を出力して停止します。',
    code: `do {
  out(n);
  n=n-1;
} while(n>=0);
halt;
int n=5;
`,
  },
  {
    id: 'asm-countdown',
    title: 'カウントダウン (Slide 26: TINYASM)',
    language: 'tinyasm',
    description:
      'TINYASM アセンブリ言語で記述したカウントダウンプログラム（N=3 → 3, 2, 1 を出力して HALT）。',
    code: `L1:\tPUSH N
\tOUT
\tPUSH N
\tPUSHI 1
\tSUB
\tPOP N
\tPUSH N
\tJNZ L1
\tHALT
N:\t3
`,
  },
  {
    id: 'asm-inc',
    title: 'ハンドアセンブル例題: N+1 (Slide 25: TINYASM)',
    language: 'tinyasm',
    description:
      'メモリ上の N (=3) に 1 を加算して N に書き戻し、結果 (4) を OUT に出力して停止する最小プログラムです。',
    code: `\tPUSH  N
\tPUSHI 1
\tADD
\tPOP   N
\tPUSH  N
\tOUT
\tHALT
N:\t3
`,
  },
  {
    id: 'machine-direct',
    title: '機械語コード直接入力例 (Slide 25: N+1)',
    language: 'machine',
    description:
      '16進機械語コード（番地:データ 形式、1行1語形式、または mem[12\'h000]=16\'h2007; 形式に対応）を直接メモリにロードして実行します。',
    code: `000:2007  // PUSH  N (007番地)
001:1001  // PUSHI 1
002:F000  // ADD
003:3007  // POP   N (007番地)
004:2007  // PUSH  N (007番地)
005:E000  // OUT
006:0000  // HALT
007:0003  // N = 3
`,
  },
];
