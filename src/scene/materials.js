// Surface presets. Each sets up a physically based material; color and gloss are applied every
// frame from the project, so sliders never rebuild anything.
import { PBRMaterial, Color3 } from '@babylonjs/core';

export const SURFACES = {
  original: { label: 'Original', swatch: 'linear-gradient(135deg,#888,#ccc)', models: true },
  matte: { label: 'Matte', swatch: '#9a97a3' },
  gloss: { label: 'Gloss', swatch: 'radial-gradient(circle at 30% 30%,#fff,#bbb 30%,#555)' },
  ceramic: { label: 'Ceramic', swatch: 'radial-gradient(circle at 30% 30%,#fff,#e8e4dc 35%,#9a958c)' },
  chrome: { label: 'Chrome', swatch: 'linear-gradient(160deg,#fff,#666 45%,#eee 55%,#333)' },
  iridescent: { label: 'Iridescent', swatch: 'linear-gradient(135deg,#ffb3e6,#b3c7ff,#b3ffe0,#fff3b3)' },
  velvet: { label: 'Velvet', swatch: 'radial-gradient(circle at 70% 70%,#e0709a,#7a1a3d)' },
  wax: { label: 'Wax', swatch: 'radial-gradient(circle at 35% 35%,#fff2d6,#e8b98a)' },
  glass: { label: 'Glass', swatch: 'linear-gradient(135deg,#ffffff55,#a8d8ff88,#ffffff33)' },
};

export function makeMaterial(name, preset, scene) {
  const m = new PBRMaterial(name, scene);
  m.metallic = 0;
  switch (preset) {
    case 'chrome': m.metallic = 1; break;
    case 'iridescent':
      m.metallic = 1; m.iridescence.isEnabled = true; m.iridescence.intensity = 1;
      m.iridescence.indexOfRefraction = 1.3; m.iridescence.minimumThickness = 120; m.iridescence.maximumThickness = 560; break;
    case 'ceramic': m.clearCoat.isEnabled = true; m.clearCoat.roughness = 0.05; break;
    case 'velvet': m.sheen.isEnabled = true; m.sheen.intensity = 1; m.sheen.roughness = 0.35; break;
    case 'wax':
      m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = 0.9;
      m.clearCoat.isEnabled = true; m.clearCoat.intensity = 0.4; m.clearCoat.roughness = 0.25; break;
    case 'glass':
      m.subSurface.isRefractionEnabled = true; m.subSurface.refractionIntensity = 1; m.subSurface.indexOfRefraction = 1.5; break;
  }
  m.preset = preset;
  return m;
}

// Per-frame values. gloss 0..1 maps to a sensible roughness range for each surface.
export function applySurface(m, mat) {
  const col = Color3.FromHexString(mat.color);
  const g = mat.gloss ?? 0.5;
  switch (m.preset) {
    case 'matte': m.albedoColor = col; m.roughness = 1 - g * 0.35; break;
    case 'velvet': m.albedoColor = col.scale(0.55); m.sheen.color = Color3.Lerp(col, Color3.White(), 0.35); m.roughness = 0.9 - g * 0.2; break;
    case 'chrome': case 'iridescent': m.albedoColor = col; m.roughness = (1 - g) * 0.5; break;
    case 'glass': m.albedoColor = Color3.White(); m.subSurface.tintColor = col; m.roughness = (1 - g) * 0.4; break;
    case 'wax': m.albedoColor = col; m.subSurface.tintColor = col; m.roughness = 0.75 - g * 0.4; break;
    default: m.albedoColor = col; m.roughness = (1 - g) * 0.8 + 0.05;
  }
}
