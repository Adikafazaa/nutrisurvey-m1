const svg = (d) =>
  `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const ICONS = {
  new: svg(`<path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/>`),
  open: svg(`<path d="M2 4h4l1.5 1.5H14v7.5H2z"/>`),
  save: svg(`<path d="M3 2h8l2 2v10H3z"/><path d="M5 2v4h5V2"/><rect x="5" y="9" width="6" height="5"/>`),
  undo: svg(`<path d="M6 4L2.5 7.5 6 11"/><path d="M3 7.5h6.5a4 4 0 0 1 0 8H8"/>`),
  redo: svg(`<path d="M10 4l3.5 3.5L10 11"/><path d="M13 7.5H6.5a4 4 0 0 0 0 8H8"/>`),
  cut: svg(`<circle cx="4.5" cy="11.5" r="2"/><circle cx="11.5" cy="11.5" r="2"/><path d="M5.8 10L11 3M10.2 10L5 3"/>`),
  copy: svg(`<rect x="5.5" y="4.5" width="7.5" height="9" rx="1"/><path d="M3.5 11H3V2.5h7V4"/>`),
  paste: svg(`<rect x="3.5" y="3.5" width="9" height="10.5" rx="1"/><path d="M6 2h4v2.5H6z"/>`),
  insertLine: svg(`<path d="M2.5 8h7M6 4.5V11.5"/><path d="M11.5 3.5h2M11.5 8h2M11.5 12.5h2"/>`),
  deleteLine: svg(`<path d="M2.5 8h7"/><path d="M11.5 3.5h2M11.5 8h2M11.5 12.5h2"/>`),
  headings: svg(`<path d="M3 13l1.5-4L11 2.5 13.5 5 7 11.5z"/><path d="M2.5 13.5h11"/>`),
  energy: svg(`<circle cx="6" cy="4.5" r="1.5"/><path d="M4 13l1.5-4.5L8 10v3"/><circle cx="11" cy="4.5" r="1.5"/><path d="M9.5 13l1-4.5 2.5 1.5"/>`),
  print: svg(`<path d="M4 5V2h8v3"/><rect x="2.5" y="5" width="11" height="5.5" rx="1"/><path d="M4.5 9h7v5h-7z"/>`),
  chart: svg(`<path d="M2.5 2.5v11h11"/><path d="M4.5 5h6M4.5 8h4M4.5 11h8"/>`),
  search: svg(`<circle cx="6.5" cy="6.5" r="4"/><path d="M9.5 9.5L13.5 13.5"/>`),
  nutrients: svg(`<circle cx="10.5" cy="5.5" r="3"/><path d="M8.5 7.5L2.5 13.5M4.5 11.5l1.5 1.5"/>`),
  anthro: svg(`<circle cx="8" cy="4" r="1.7"/><path d="M5 13l1.5-5h3L11 13M4 7.5h8"/>`),
  help: svg(`<circle cx="8" cy="8" r="5.5"/><path d="M6.4 6.2a1.7 1.7 0 0 1 3.2.6c0 1.2-1.6 1.4-1.6 2.5"/><circle cx="8" cy="11.6" r="0.5" fill="currentColor"/>`),
};
