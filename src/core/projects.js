// Several projects on one device. Each project is saved under its own id; a small index keeps the
// names, dates and thumbnails for the Projects screen. Imported files (songs, models, images) are
// shared and cleaned up when no project uses them any more.
import { kvGet, kvSet, kvDel, assetGet, assetSet, assetDel, assetKeys } from './store.js';

const rid = () => 'p' + Math.random().toString(36).slice(2, 10);

export async function listProjects() {
  let list = await kvGet('projects');
  if (!list) { // first run with projects: move the single old project in
    list = [];
    const old = await kvGet('project');
    if (old) { const id = rid(); await kvSet('proj:' + id, old); list.push({ id, name: nameOf(old), updated: Date.now(), thumb: null }); await kvDel('project'); }
    await kvSet('projects', list);
  }
  return list.sort((a, b) => b.updated - a.updated);
}
const nameOf = (json) => { try { return JSON.parse(json).name || 'Untitled'; } catch { return 'Untitled'; } };
async function setIndex(fn) { const list = await listProjects(); fn(list); await kvSet('projects', list); return list; }

export const currentId = () => kvGet('current');
export const setCurrent = (id) => kvSet('current', id);
export async function readProject(id) { const s = await kvGet('proj:' + id); return s ? JSON.parse(s) : null; }

export async function saveProject(id, json, thumb) {
  await kvSet('proj:' + id, json);
  await setIndex((list) => {
    let e = list.find((x) => x.id === id);
    if (!e) list.push((e = { id, thumb: null }));
    e.name = nameOf(json); e.updated = Date.now(); if (thumb) e.thumb = thumb;
  });
}
export async function createProject(p) { const id = rid(); await saveProject(id, JSON.stringify(p)); return id; }
export async function duplicateProject(id) {
  const p = await readProject(id); if (!p) return null;
  p.name = p.name + ' copy';
  const nid = await createProject(p);
  const src = (await listProjects()).find((x) => x.id === id);
  if (src && src.thumb) await setIndex((list) => { list.find((x) => x.id === nid).thumb = src.thumb; });
  return nid;
}
export async function renameProject(id, name) {
  const p = await readProject(id); if (!p) return; p.name = name; await saveProject(id, JSON.stringify(p));
}
export async function deleteProject(id) {
  await kvDel('proj:' + id);
  await setIndex((list) => { const i = list.findIndex((x) => x.id === id); if (i >= 0) list.splice(i, 1); });
  await cleanAssets();
}

// ids of every imported file a project uses
export function assetsOf(p) {
  const out = new Set();
  if (p.song && p.song.asset) out.add(p.song.asset);
  if (p.world && p.world.bgImage) out.add(p.world.bgImage);
  for (const o of p.objects || []) if (o.asset) out.add(o.asset);
  return out;
}
export async function cleanAssets(extra = null) {
  const used = new Set(extra ? [...assetsOf(extra)] : []);
  for (const e of await listProjects()) { const p = await readProject(e.id); if (p) assetsOf(p).forEach((a) => used.add(a)); }
  for (const k of await assetKeys()) if (!used.has(k)) await assetDel(k);
}

// ---- project files: one .nadrisk file (a zip) holding the project and its imported files ----
export async function exportProjectFile(p) {
  const { zipSync, strToU8 } = await import('fflate');
  const files = { 'project.json': strToU8(JSON.stringify(p)) }, manifest = {};
  for (const id of assetsOf(p)) {
    const a = await assetGet(id); if (!a) continue;
    manifest[id] = { name: a.name, files: a.files.map((f) => f.name) };
    for (const [i, f] of a.files.entries()) files[`assets/${id}/${i}`] = new Uint8Array(await f.blob.arrayBuffer());
  }
  files['assets.json'] = strToU8(JSON.stringify(manifest));
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' });
}
export async function importProjectFile(file) {
  const { unzipSync, strFromU8 } = await import('fflate');
  const un = unzipSync(new Uint8Array(await file.arrayBuffer()));
  if (!un['project.json']) throw new Error('this is not a nadrisk studio project file');
  const p = JSON.parse(strFromU8(un['project.json'])), manifest = un['assets.json'] ? JSON.parse(strFromU8(un['assets.json'])) : {};
  for (const [id, m] of Object.entries(manifest)) {
    await assetSet(id, { name: m.name, files: m.files.map((name, i) => ({ name, blob: new Blob([un[`assets/${id}/${i}`]]) })) });
  }
  return createProject(p);
}
