---
title: アセンブラ (tinyasm)
description: TINYCPUをターゲットとするPerl製2パスアセンブラ TINYASM の仕様とソースコード
---

TINYCPU をターゲットとするアセンブラ **TINYASM** です。Perl の正規表現と連想配列（ハッシュ）を活用し、わずか65行でラベル解決付きの2パス・アセンブラを実装しています。

- Raw ソースファイルダウンロード: [`tinyasm`](/src/tinyasm)
- ブラウザ上で TINYASM を編集・実行: [Playground (TINYASM サンプル) を開く →](/playground/?sample=asm-countdown)

## 動作の仕組み（2パス方式）

1. **第1パス（ラベル収集とアドレス計算）**：
   - 入力行を `@source` 配列に保存しながら、`ラベル名:`（`(\w+):`）があればその時点の `$addr` を連想配列 `%label` に記録します。
   - 数値（データ語）または英大文字ニーモニックが存在する行ごとに `$addr` を 1 増やします。
2. **第2パス（機械語コード生成）**：
   - `*** LABEL LIST ***` にソート済みのラベル一覧と16進番地を出力します。
   - `*** MACHINE PROGRAM ***` に各行の番地・16ビット機械語（`%MCODE` + オペランド）・元のソース行を出力します。

## ソースコード (`tinyasm`)

```perl
#!/usr/bin/perl -W

%MCODE = (HALT=>0x0000,
         PUSHI=>0x1000,
         PUSH=>0x2000,
         POP=>0x3000,
         JMP=>0x4000,
         JZ=>0x5000,
         JNZ=>0x6000,
         IN=>0xD000,
         OUT=>0xE000,
         ADD=>0xF000,
         SUB=>0xF001,
         MUL=>0xF002,
         SHL=>0xF003,
         SHR=>0xF004,
         BAND=>0xF005,
         BOR=>0xF006,
         BXOR=>0xF007,
         AND=>0xF008,
         OR=>0xF009,
         EQ=>0xF00A,
         NE=>0xF00B,
         GE=>0xF00c,
         LE=>0xF00D,
         GT=>0xF00E,
         LT=>0xF00F,
         NEG=>0xF010,
         BNOT=>0xF011,
         NOT=>0xF012);

$addr=0;
while(<>){
    push(@source,$_);
    if(/(\w+):/){
       $label{$1}=$addr;
       s/\w+://;
    }
    if(/-?\d+|[A-Z]+/){
       $addr++;
    }
}

print "*** LABEL LIST ***\n";
foreach $l (sort(keys(%label))){
    printf "%-8s%03X\n",$l,$label{$l};
}

$addr=0;
print "\n*** MACHINE PROGRAM ***\n";
foreach (@source){
    $line = $_;
    s/\w+://;
    if(/PUSHI\s+(-?\d+)/){
       printf "%03X:%04X\t$line",$addr++,$MCODE{PUSHI}+($1&0xfff);
    } elsif(/(PUSH|POP|JMP|JZ|JNZ)\s+(\w+)/){
       printf "%03X:%04X\t$line",$addr++,$MCODE{$1}+$label{$2};
    }elsif(/(-?\d+)/){
       printf "%03X:%04X\t$line",$addr++,$1&0xffff;
    } elsif(/([A-Z]+)/){
       printf "%03X:%04X\t$line",$addr++,$MCODE{$1};
    } else {
       print "\t\t$line";
    }
}
```

## 主な変数の役割

| 変数名 | タイプ | 役割 |
| :--- | :--- | :--- |
| `%MCODE` | 連想配列（ハッシュ） | ニーモニックを機械語のベースコードに変換 |
| `$addr` | スカラー変数 | 現在処理している行に対応するメモリアドレス |
| `@source` | リスト（配列） | 入力されたソースコード全体を2回目のパスのために保存 |
| `%label` | 連想配列（ハッシュ） | ラベルリスト。各ラベル名に対応するアドレスを保存 |
