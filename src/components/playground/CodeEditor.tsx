import React, { useEffect, useRef } from 'react';
import { basicSetup } from 'codemirror';
import { EditorState, StateEffect, StateField, Compartment } from '@codemirror/state';
import { EditorView, Decoration, keymap, type DecorationSet } from '@codemirror/view';
import { cpp } from '@codemirror/lang-cpp';
import { oneDark } from '@codemirror/theme-one-dark';

const setHighlightLines = StateEffect.define<{
  activeLine: number | null;
  errorLines: number[];
}>();

const activeLineDeco = Decoration.line({ class: 'cm-active-exec-line' });
const errorLineDeco = Decoration.line({ class: 'cm-error-diag-line' });

const lineHighlightField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    decos = decos.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setHighlightLines)) {
        const builder: { from: number; deco: Decoration }[] = [];
        const doc = tr.state.doc;
        if (e.value.activeLine !== null && e.value.activeLine >= 1 && e.value.activeLine <= doc.lines) {
          const lineInfo = doc.line(e.value.activeLine);
          builder.push({ from: lineInfo.from, deco: activeLineDeco });
        }
        for (const errLine of e.value.errorLines) {
          if (errLine >= 1 && errLine <= doc.lines) {
            const lineInfo = doc.line(errLine);
            builder.push({ from: lineInfo.from, deco: errorLineDeco });
          }
        }
        builder.sort((a, b) => a.from - b.from);
        decos = Decoration.set(builder.map((b) => b.deco.range(b.from)));
      }
    }
    return decos;
  },
  provide: (f) => EditorView.decorations.from(f),
});

interface CodeEditorProps {
  value: string;
  onChange: (val: string) => void;
  language: 'tinyc' | 'tinyasm';
  activeLine: number | null;
  errorLines: number[];
  onBuildShortcut?: () => void;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  value,
  onChange,
  language,
  activeLine,
  errorLines,
  onBuildShortcut,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langCompartment = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onBuildRef = useRef(onBuildShortcut);
  onChangeRef.current = onChange;
  onBuildRef.current = onBuildShortcut;

  useEffect(() => {
    if (!containerRef.current) return;

    const state = EditorState.create({
      doc: value,
      extensions: [
        basicSetup,
        oneDark,
        lineHighlightField,
        langCompartment.current.of(language === 'tinyc' ? cpp() : []),
        keymap.of([
          {
            key: 'Mod-Enter',
            run: () => {
              onBuildRef.current?.();
              return true;
            },
          },
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes (e.g. loading a sample program)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentText = view.state.doc.toString();
    if (currentText !== value) {
      view.dispatch({
        changes: { from: 0, to: currentText.length, insert: value },
      });
    }
  }, [value]);

  // Sync language compartment
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: langCompartment.current.reconfigure(language === 'tinyc' ? cpp() : []),
    });
  }, [language]);

  // Sync active execution line & error lines
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setHighlightLines.of({ activeLine, errorLines }),
    });
  }, [activeLine, errorLines]);

  return <div ref={containerRef} className="tinycpu-cm-wrapper" />;
};
