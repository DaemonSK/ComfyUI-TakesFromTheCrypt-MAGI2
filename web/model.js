/** Pure selection and continuity rules. A cut always terminates a dependency chain. */
export const scenes = film => film?.scenes.filter(z => !z.removed) ?? [];
export const selected = z => z?.takes.find(t => t.id === z.active);
export const active = film => scenes(film).find(z => z.id === film.current);
export const pad = n => String(n).padStart(2, "0");
export function sourceFor(film, advance = false) {
    const group = scenes(film);
    const i = group.findIndex(z => z.id === film.current);
    return selected(group[i - (advance ? 0 : 1)])?.id ?? null;
}
export function warnings(film) {
    const result = new Set();
    let prev = null, stale = false;
    for (const z of scenes(film)) {
        const take = selected(z);
        stale = z.mode === "continue" && (!prev || stale || Boolean(take && take.source !== prev));
        if (take && z.mode === "cut" && take.source) stale = true;
        if (stale) result.add(z.id);
        prev = z.active;
    }
    return result;
}
export function comparePair(z) {
    const now = selected(z);
    if (!now || z.takes.length < 2) return [];
    const newest = z.takes.at(-1);
    return [now === newest ? z.takes.find(t => t.id === now.prior) ?? z.takes.at(-2) : now, newest];
}
export const bytes = size => size >= 1073741824 ? (size/1073741824).toFixed(2)+" GB" : (size/1048576).toFixed(1)+" MB";
export const mediaSize = f => f.scenes.reduce((n,z) => n + z.takes.reduce((s,t) => s+t.bytes,0),0);
export const assetSize = f => Object.values(f.assets || {}).reduce((sum,n) => sum+n,0);
export const escapeText = text => String(text ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
