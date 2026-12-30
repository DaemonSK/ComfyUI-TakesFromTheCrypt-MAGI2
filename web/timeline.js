// Read the actual edited Mamad caption. Never derive the text to render from its summary.
const value = (part, key) => (part.match(new RegExp("^" + key + ":\\s*([^\\n]+)", "mi"))?.[1] || "").trim();
const seconds = s => s.split(":").reduce((n, d) => n * 60 + Number(d), 0);
const trim = (s, n) => s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;
const range = s => {
    const pair = s.match(/^\s*((?:\d+:)?\d+(?:\.\d+)?)\s*[-–—]\s*((?:\d+:)?\d+(?:\.\d+)?)/);
    return pair ? pair.slice(1).map(seconds) : [];
};
export function timing(seconds, fps) {
    const frames = Math.max(1,Math.ceil(seconds * fps - 1e-6));
    return {frames, length:frames / fps};
}
export function summary(text, duration, timed) {
    const normalized = text.replaceAll("\r\n","\n");
    const segments = normalized.split(/^###\s+timeline_segments\s*\d+\s*$/mi).slice(1);
    const warnings = [], shots = [];
    const given = Number(value(normalized, "duration"));
    if (given && Math.abs(given - duration) > .001) warnings.push("Caption says " + given + "s. The scene is " + duration + "s.");
    let last = 0;
    for (const [at, segment] of segments.entries()) {
        const [from,to] = range(value(segment, "timestamp_range"));
        if (!Number.isFinite(from) || !Number.isFinite(to)) {
            warnings.push("Check the timing for shot " + (at + 1) + ".");
            continue;
        }
        if (from < 0 || from >= to || to > duration || Math.abs(from-last) > .001)
            warnings.push("Check the boundary at " + from + "s in shot " + (at+1) + ".");
        last = to;
        const speech = [];
        for (const cue of segment.split(/^#{4,6}\s+(?=(?:special_audio_events|dialogue_lines|causal_events)\d+\s*$)/gmi).slice(1)) {
            const [begin,end] = range(value(cue,"timestamp") || value(cue,"timestamp_range"));
            if (!(begin >= from && begin < end && end <= to))
                warnings.push("An event falls outside shot " + (at+1) + ".");
            if (cue.startsWith("dialogue_lines")) {
                speech.push({begin,end,line:value(cue,"text")});
            } else if (cue.startsWith("special_audio_events") && speech.some(d => begin < d.end && end > d.begin)) {
                const endOfLine = Math.max(...speech.filter(d => begin < d.end && end > d.begin).map(d=>d.end));
                const after = Math.round((endOfLine + .1) * 1000) / 1000;
                warnings.push("Sound overlaps dialogue at " + begin + "s. " +
                    (after < to ? "If it should follow the line, try " + after + "s." : "Check whether both should play together."));
            }
        }
        const action = value(segment, "segment_description") || value(segment, "primary_action");
        const camera = value(segment, "composition") || value(segment, "focus") || value(segment,"camera_position");
        if (!action) warnings.push("Shot " + (at+1) + " has no action summary.");
        shots.push({from,to,action:trim(action || "Open the full prompt to check this shot.",140),
            camera:trim(camera,94), words:trim(speech.map(d => "“" + d.line + "”").join("  "),105)});
    }
    if (shots.length && Math.abs(last - duration) > .001) warnings.push("The timeline ends at " + last + "s.");
    if (shots.length && timed != null && timed !== (shots.length > 1)) warnings.push("The shot count differs from the draft setting.");
    if (!shots.length && /#\s*(dynamic_layer|timeline_segments)/.test(normalized))
        warnings.push("Timeline unavailable after editing. Check the full text.");
    return {shots, warnings:[...new Set(warnings)], sample:trim(normalized.trim().replace(/\s+/g," "),164)};
}

function part(tag, label, css) {
    const e = document.createElement(tag);
    if (css) e.className = css;
    e.textContent = label;
    return e;
}

export function previewCard(card, body, bar, origin, stale) {
    const title = part("div", "", "tm2-caption-top");
    const descriptor = part("span","");
    const full = part("button", "Full prompt", "quiet tm2-full");
    full.type = "button";
    full.setAttribute("aria-expanded", "false");
    title.append(descriptor,full);
    const overview = part("div","","tm2-timeline");
    body.hidden = true;
    body.spellcheck = false;
    body.setAttribute("aria-label","Editable MAGI-2 prompt");
    const paint = () => {
        const text = body.value;
        const duration = origin?.seconds || Number(value(text,"duration")) || 10;
        const {shots,warnings,sample} = summary(text,duration,origin?.timed);
        descriptor.textContent = (origin ? duration + "s  ·  " : "") +
            (shots.length ? shots.length + (shots.length === 1 ? " shot" : " shots") : "Free text") +
            "  ·  One clip";
        overview.replaceChildren();
        for (const shot of shots) {
            const row = part("div","","tm2-cue");
            const block = part("div",shot.action);
            if (shot.camera) block.append(part("small",shot.camera));
            if (shot.words) block.append(part("q",shot.words.replace(/^“|”$/g,"")));
            row.append(part("b",shot.from + "–" + shot.to + "s"),block);
            overview.append(row);
        }
        if (!shots.length) overview.append(part("p",sample || "Enter a caption."));
        if (stale) warnings.unshift("This card belongs to another scene or setup. Open its scene or use Paste prompt to reuse it.");
        if (text.length > 56000) warnings.push("Long caption. Check the text encoder’s token limit.");
        for (const warning of warnings) overview.append(part("small",warning,"tm2-caution"));
    };
    full.onclick = () => {
        body.hidden = !body.hidden;
        card.classList.toggle("open",!body.hidden);
        full.textContent = body.hidden ? "Full prompt" : "Hide prompt";
        full.setAttribute("aria-expanded",String(!body.hidden));
        if (!body.hidden) body.focus({preventScroll:true});
    };
    body.addEventListener("input", paint);
    if (stale) for (const button of bar.querySelectorAll("button.use")) {
        button.dataset.stale = "true";
        button.disabled = true;
    }
    card.append(title,overview,body,bar);
    paint();
}

export function graphTiming(node, override) {
    const graph = node.graph;
    const source = (n,k) => {
        const slot = n?.inputs?.findIndex(p => p.name === k);
        if (slot == null || slot < 0) return;
        return n.getInputNode?.(slot) ?? graph?.getNodeById?.(graph?.links?.[n.inputs[slot].link]?.origin_id);
    };
    const nodes = graph?.nodes ?? [];
    const scene = nodes.find(n => n.type === "MAGI2HomeScenes" && source(n,"scenes")?.id === node.id);
    const widget = (n,k) => n?.widgets?.find(w => w.name === k)?.value;
    const read = (n,k) => widget(source(n,k),"value") ?? widget(n,k);
    const duration = Number(read(node,"seconds_per_scene") ?? read(scene,"seconds") ?? 10);
    const seconds = Number(override) || duration;
    const fps = Number(read(scene,"fps")) || 12.5;
    const resolution = source(scene,"width");
    const aspect = String(resolution?.widgets?.[0]?.value || "").match(/^\d+:\d+/)?.[0] ?? "";
    return {seconds,fps,aspect,duration,...timing(seconds,fps)};
}

export function applyRender(node, values) {
    const all = Object.entries(values ?? {}).map(([id,a]) => [node.graph.getNodeById(id) ??
        node.graph.getNodeById(Number(id)),a]);
    const changes = [];
    for (const [n,a] of all) {
        if (!n || n.type !== a.type) throw new Error("The workflow changed. Uncheck original settings or reconnect the original nodes.");
        for (const [name,val] of Object.entries(a.values)) {
            if (n.inputs?.find(i => i.name === name)?.link != null) continue;
            const w = n.widgets?.find(w => w.name === name);
            if (!w || w.value === val) continue;
            if (Array.isArray(w.options?.values) && !w.options.values.includes(val))
                throw new Error("Saved " + name + " is unavailable. Choose current settings.");
            changes.push([n,w,val]);
        }
    }
    for (const [n,w,val] of changes) {
        w.value = val;
        w.callback?.(val,undefined,n);
    }
    node.graph?.setDirtyCanvas?.(true,true);
}
