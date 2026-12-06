const svg = (d) =>
  `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const ICONS = {
  history: svg(`<path d="M3 8a5 5 0 1 0 1.4-3.45"/><path d="M2.5 2.5v2.75h2.75"/><path d="M8 5.5v3l2 1.2"/>`),
  new: svg(`<path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/>`),
  open: svg(`<path d="M2 4h4l1.5 1.5H14v7.5H2z"/>`),
  save: svg(`<path d="M3 2h8l2 2v10H3z"/><path d="M5 2v4h5V2"/><rect x="5" y="9" width="6" height="5"/>`),
  cut: svg(`<circle cx="4.5" cy="11.5" r="2"/><circle cx="11.5" cy="11.5" r="2"/><path d="M5.8 10L11 3M10.2 10L5 3"/>`),
  copy: svg(`<rect x="5.5" y="4.5" width="7.5" height="9" rx="1"/><path d="M3.5 11H3V2.5h7V4"/>`),
  paste: svg(`<rect x="3.5" y="3.5" width="9" height="10.5" rx="1"/><path d="M6 2h4v2.5H6z"/>`),
  undo: svg(`<path d="M5.5 3.5L2.5 6.5l3 3"/><path d="M3 6.5h6a3.25 3.25 0 1 1 0 6.5H6"/>`),
  redo: svg(`<path d="M10.5 3.5l3 3-3 3"/><path d="M13 6.5H7a3.25 3.25 0 1 0 0 6.5h3"/>`),
  insertLine: svg(`<path d="M2.5 8h7M6 4.5V11.5"/><path d="M11.5 3.5h2M11.5 8h2M11.5 12.5h2"/>`),
  deleteLine: svg(`<path d="M2.5 8h7"/><path d="M11.5 3.5h2M11.5 8h2M11.5 12.5h2"/>`),
  headings: svg(`<path d="M3 13l1.5-4L11 2.5 13.5 5 7 11.5z"/><path d="M2.5 13.5h11"/>`),
  energy: svg(`<circle cx="6" cy="4.5" r="1.5"/><path d="M4 13l1.5-4.5L8 10v3"/><circle cx="11" cy="4.5" r="1.5"/><path d="M9.5 13l1-4.5 2.5 1.5"/>`),
  print: svg(`<path d="M4 5V2h8v3"/><rect x="2.5" y="5" width="11" height="5.5" rx="1"/><path d="M4.5 9h7v5h-7z"/>`),
  chart: svg(`<path d="M2.5 2.5v11h11"/><path d="M4.5 5h6M4.5 8h4M4.5 11h8"/>`),
  autosum: svg(`<path d="M12.5 3.5H4.2l4.3 4.5-4.3 4.5h8.3"/>`),
  search: svg(`<circle cx="6.5" cy="6.5" r="4"/><path d="M9.5 9.5L13.5 13.5"/>`),
  nutrients: svg(`<circle cx="10.5" cy="5.5" r="3"/><path d="M8.5 7.5L2.5 13.5M4.5 11.5l1.5 1.5"/>`),
  anthro: svg(`<circle cx="8" cy="4" r="1.7"/><path d="M5 13l1.5-5h3L11 13M4 7.5h8"/>`),
  help: svg(`<circle cx="8" cy="8" r="5.5"/><path d="M6.4 6.2a1.7 1.7 0 0 1 3.2.6c0 1.2-1.6 1.4-1.6 2.5"/><circle cx="8" cy="11.6" r="0.5" fill="currentColor"/>`),
  robot: svg(`<path d="M8 2v2M5.5 4h5A2.5 2.5 0 0 1 13 6.5v4A2.5 2.5 0 0 1 10.5 13h-5A2.5 2.5 0 0 1 3 10.5v-4A2.5 2.5 0 0 1 5.5 4z"/><circle cx="6.2" cy="8" r="0.65" fill="currentColor"/><circle cx="9.8" cy="8" r="0.65" fill="currentColor"/><path d="M6.2 10.5h3.6"/>`),
  gear: svg(`<circle cx="8" cy="8" r="2.1"/><circle cx="8" cy="8" r="4.3"/><path d="M8 2v1.7M8 12.3V14M2 8h1.7M12.3 8H14M3.75 3.75l1.2 1.2M11.05 11.05l1.2 1.2M12.25 3.75l-1.2 1.2M4.95 11.05l-1.2 1.2"/>`),
  arrowUp: svg(`<path d="M8 12.5V3.5M4.2 7.3L8 3.5l3.8 3.8"/>`),
};
