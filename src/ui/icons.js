// One icon set for the whole app (Lucide, line icons). icon('play') returns a small inline SVG.
import {
  Undo2, Redo2, Menu, Play, Pause, SkipBack, Music, Rotate3d, Sparkles, Maximize, Minimize, Box, Palette, Sun, Video, Upload,
  ChevronRight, Eye, EyeOff, Copy, Trash2, Plus, X, Power, CircleHelp, Diamond, DiamondPlus, ChevronLeft, ChevronsDownUp,
  Shapes, Type, Mountain, Layers, Move3d, Wand, Activity, Waves, Lightbulb, Clapperboard, Film, Grip, Keyboard,
  Paintbrush, Droplet, Group, ChevronUp, ChevronDown, Sliders, Hexagon, Scan, Zap, Check, Grid3x3, Columns3, MapPin,
} from 'lucide';

const SET = {
  undo: Undo2, redo: Redo2, menu: Menu, play: Play, pause: Pause, start: SkipBack, music: Music, orbit: Rotate3d,
  sparkle: Sparkles, full: Maximize, unfull: Minimize, objects: Box, look: Palette, light: Sun, camera: Video, export: Upload,
  chev: ChevronRight, eye: Eye, eyeoff: EyeOff, copy: Copy, trash: Trash2, plus: Plus, x: X, power: Power, help: CircleHelp,
  key: Diamond, addcue: DiamondPlus, prev: ChevronLeft, next: ChevronRight, collapse: ChevronsDownUp, shapes: Shapes,
  text: Type, model: Mountain, layers: Layers, place: Move3d, fx: Wand, lfo: Activity, wave: Waves, bulb: Lightbulb,
  cue: Clapperboard, film: Film, grip: Grip, keyboard: Keyboard, surface: Paintbrush, color: Droplet, cluster: Group,
  up: ChevronUp, down: ChevronDown, sliders: Sliders, detail: Hexagon, glitch: Scan, zap: Zap, check: Check, pattern: Grid3x3, split: Columns3, pin: MapPin,
};
const NS = 'http://www.w3.org/2000/svg';

export function icon(name, size = 16) {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'ic', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  for (const [tag, attrs] of SET[name] || SET.key) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    svg.append(n);
  }
  return svg;
}
// Swap the text glyphs in static HTML for icons: <button data-icon="play">.
export function hydrateIcons(root = document) {
  for (const b of root.querySelectorAll('[data-icon]')) {
    const i = b.querySelector('i.ico');
    const svg = icon(b.dataset.icon, +(b.dataset.size || 17));
    if (i) i.replaceWith(svg); else b.prepend(svg);
  }
}
