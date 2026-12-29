import { useEffect, useState } from 'react';
import { MermaidDiagram } from '../../../libs/diagram/MermaidDiagram.tsx';
import type { DiagramStyle } from '../../../libs/diagram/themes.ts';
import { useDarkTheme } from '../../../libs/ui/use-dark-theme.ts';
import { renderMermaid, sanitizeDiagramSvg } from './diagram.ts';

const SOURCE_DEBOUNCE_MS = 300;

// 背景与面板底色一致。
const LIGHT: DiagramStyle = { preset: 'clean-light', colors: { background: '#ffffff' } };
const DARK: DiagramStyle = { preset: 'dark', colors: { background: '#151517' } };

export function MermaidBlock({ source }: { source: string }) {
  const [settled, setSettled] = useState(source);
  const dark = useDarkTheme();
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(source), SOURCE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [source]);
  return <MermaidDiagram source={settled} style={dark ? DARK : LIGHT} render={renderMermaid} sanitize={sanitizeDiagramSvg} />;
}
