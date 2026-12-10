export interface SampleProgram {
  id: string;
  title: string;
  language: 'tinyc' | 'tinyasm';
  description: string;
  defaultInput: number;
  inputQueue?: number[];
  code: string;
}

export const SAMPLE_PROGRAMS: SampleProgram[] = [
  {
    id: 'collatz',
    title: 'コラッツの問題 (Wiki掲載例)',
    language: 'tinyc',
    description:
      '自然数 n が偶数のときは 2 で割り (n >> 1)、奇数のときは 3 倍して 1 を足す操作を n が 1 になるまで繰り返し出力します（例: n = 6 → 6, 3, 10, 5, 16, 8, 4, 2, 1）。',
    defaultInput: 6,
    code: `n=in;
while(n>1){
  out(n);
  if(n&1){
   n= n*3+1;
  } else {
   n = n>>1;
  }
 }
out(n);
halt;
int n;
`,
  },
  {
    id: 'sum1ton',
    title: '1 から N までの総和',
    language: 'tinyc',
    description: '入力ポート in から N を読み込み、1 + 2 + ... + N の合計を計算して out に出力します（例: N = 10 → 55）。',
    defaultInput: 10,
    code: `n = in;
sum = 0;
while (n > 0) {
  sum = sum + n;
  n = n - 1;
}
out(sum);
halt;
int n, sum;
`,
  },
  {
    id: 'fibonacci',
    title: 'フィボナッチ数列',
    language: 'tinyc',
    description: '入力 N 項分のフィボナッチ数列 (1, 1, 2, 3, 5, 8, 13, 21...) を順番に out へ出力します。',
    defaultInput: 8,
    code: `count = in;
a = 1;
b = 1;
while (count > 0) {
  out(a);
  next = a + b;
  a = b;
  b = next;
  count = count - 1;
}
halt;
int count, a, b, next;
`,
  },
  {
    id: 'gcd',
    title: '最大公約数 (ユークリッドの互除法)',
    language: 'tinyc',
    description: '入力キューから 2 つの自然数 a, b を読み込み (例: 48 と 18)、引き算による互除法で最大公約数 (6) を出力します。',
    defaultInput: 48,
    inputQueue: [48, 18],
    code: `a = in;
b = in;
while (a != b) {
  if (a > b) {
    a = a - b;
  } else {
    b = b - a;
  }
}
out(a);
halt;
int a, b;
`,
  },
  {
    id: 'factorial',
    title: '階乗計算 (N!)',
    language: 'tinyc',
    description: 'do-while 文と乗算命令 (MUL) を使って入力 N の階乗を計算します（例: N = 5 → 120）。',
    defaultInput: 5,
    code: `n = in;
ans = 1;
if (n > 0) {
  do {
    ans = ans * n;
    n = n - 1;
  } while (n > 0);
}
out(ans);
halt;
int n, ans;
`,
  },
  {
    id: 'asm-countdown',
    title: 'カウントダウン (TINYASM アセンブリ例)',
    language: 'tinyasm',
    description: 'TINYASM アセンブリ言語を直接記述し、入力値から 1 ずつ減算しながら 0 になるまで出力します。',
    defaultInput: 5,
    code: `\tIN
\tPOP count
LOOP:
\tPUSH count
\tOUT
\tPUSH count
\tPUSHI 1
\tSUB
\tPOP count
\tPUSH count
\tJNZ LOOP
\tPUSH count
\tOUT
\tHALT
count: 0
`,
  },
];
