/** Pointer position inside an SVG in its own viewBox units. */
export function svgPoint(svg: SVGSVGElement, ev: PointerEvent): { x: number; y: number } {
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

export const SIM_STYLES = `
  :host { display: block; }
  .sim { display: grid; grid-template-columns: minmax(0, 3fr) minmax(220px, 2fr); gap: 16px; align-items: start; }
  @media (max-width: 760px) { .sim { grid-template-columns: 1fr; } }
  svg { width: 100%; height: auto; background: var(--surface-2, #f8fafc); border-radius: 14px; touch-action: none; user-select: none; }
  .panel { display: flex; flex-direction: column; gap: 12px; }
  .readout { font-size: 1.6rem; font-weight: 800; }
  .readout small { font-size: 0.9rem; font-weight: 600; color: var(--text-muted, #64748b); }
  .ctl { display: flex; flex-direction: column; gap: 4px; font-size: 0.85rem; font-weight: 600; }
  .ctl input[type=range] { width: 100%; }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .tasks { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
  .tasks li { padding: 8px 10px; border-radius: 10px; background: var(--surface-2, #f1f5f9); font-size: 0.9rem; }
  .tasks li.done { background: rgba(34, 197, 94, 0.14); }
  .tasks li.done::before { content: '✓ '; color: #16a34a; font-weight: 800; }
  .tasks li:not(.done)::before { content: '○ '; color: #94a3b8; }
  .hint { font-size: 0.85rem; color: var(--text-muted, #64748b); margin: 0; }
  .handle { cursor: grab; }
  .stepper { display: inline-flex; align-items: center; gap: 6px; }
  .stepper button { width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--border, #cbd5e1); background: var(--surface, #fff); color: inherit; cursor: pointer; font-weight: 800; }
  select { padding: 6px 8px; border-radius: 8px; border: 1px solid var(--border, #cbd5e1); background: transparent; color: inherit; }
`;
