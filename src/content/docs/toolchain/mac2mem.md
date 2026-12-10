---
title: メモリ形式への変換 (mac2mem)
description: tinyasmの出力オブジェクトリストをVerilog HDLのメモリ初期化代入文に変換するPerlスクリプト
---

アセンブラ [`tinyasm`](/toolchain/tinyasm/) が出力した機械語リストを、[`ram.v`](/tinycpu/ram-v/) の `initial` ブロック内に貼り付けるための Verilog HDL メモリ初期化形式（`mem[12'h...] = 16'h...;`）に変換する Perl スクリプトです。

> 本サイトの [Playground](/playground/) では、中央ペインの **`tinyasm / mac2mem`** タブからワンクリックでこの変換結果をコピーできます。

- Raw ソースファイルダウンロード: [`mac2mem`](/src/mac2mem)

## ソースコード (`mac2mem`)

```perl
#!/usr/bin/perl

while(<>){
   if(/([0-9A-F]+):([0-9A-F]+)\s*(.*)/){
	print "mem[12'h$1] = 16'h$2;\t\/\/\t$3\n";
   } elsif(/\s+(\w+:)/){
	print "\t\t\t\t\/\/$1\n";
   }
}
```

## 実行パイプライン例

```bash
$ ./tinyc < collatz.tc > collatz.asm
$ ./tinyasm collatz.asm > collatz.mac
$ ./mac2mem collatz.mac > collatz.mem
```
