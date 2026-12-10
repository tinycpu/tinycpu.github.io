// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import react from '@astrojs/react';

export default defineConfig({
  site: 'https://tinycpu.github.io',
  image: {
    service: { entrypoint: 'astro/assets/services/noop' },
  },
  integrations: [
    starlight({
      title: 'TINYCPU',
      description: '教育・学習用16ビットスタックマシン TINYCPU / アセンブラ TINYASM / コンパイラ TINYC & インタラクティブシミュレータ',
      defaultLocale: 'root',
      locales: {
        root: {
          label: '日本語',
          lang: 'ja',
        },
      },
      customCss: ['./src/styles/custom.css'],
      sidebar: [
        {
          label: 'はじめに',
          items: [
            { label: 'トップページ (概要)', slug: 'overview' },
            { label: 'Playground (エディタ & シミュレータ)', link: '/playground/' },
            { label: 'コンパイル・アセンブル例 (コラッツの問題)', slug: 'examples/collatz' },
          ],
        },
        {
          label: 'TINYCPU (ハードウェア設計)',
          items: [
            { label: 'TINYCPUの命令セット', slug: 'tinycpu/isa' },
            { label: '各種定数定義 (defs.v)', slug: 'tinycpu/defs-v' },
            { label: '算術論理演算回路 (alu.v)', slug: 'tinycpu/alu-v' },
            { label: 'カウンタ (counter.v)', slug: 'tinycpu/counter-v' },
            { label: 'ステートマシン (state.v)', slug: 'tinycpu/state-v' },
            { label: 'スタック (stack.v)', slug: 'tinycpu/stack-v' },
            { label: 'メモリ (ram.v)', slug: 'tinycpu/ram-v' },
            { label: 'TINYCPU本体 (tinycpu.v)', slug: 'tinycpu/tinycpu-v' },
          ],
        },
        {
          label: '周辺回路・FPGA実装',
          items: [
            { label: 'TINYCPUのトップ回路 (cpu_top.v)', slug: 'fpga/cpu-top-v' },
            { label: 'チャタリング除去回路 (chattering.v)', slug: 'fpga/chattering-v' },
            { label: 'LCD制御回路 (lcdctrl.v)', slug: 'fpga/lcdctrl-v' },
            { label: 'ユーザ制約ファイル (UCF)', slug: 'fpga/ucf' },
            { label: 'TIPS: ブロックRAMと分散RAM', slug: 'fpga/ram-tips' },
          ],
        },
        {
          label: 'TINYASM & TINYC (ソフトウェア)',
          items: [
            { label: 'アセンブラ (tinyasm)', slug: 'toolchain/tinyasm' },
            { label: '字句解析 (tinyc.l)', slug: 'toolchain/tinyc-l' },
            { label: '構文解析 (tinyc.y / tinyc2.y)', slug: 'toolchain/tinyc-y' },
            { label: 'メモリ形式への変換 (mac2mem)', slug: 'toolchain/mac2mem' },
          ],
        },
        {
          label: '講義資料・文献',
          items: [
            { label: 'Course Materials (英語講義資料)', slug: 'materials/course-materials' },
            { label: '書籍・連載・論文・リンク', slug: 'materials/references' },
          ],
        },
      ],
    }),
    react(),
  ],
});
