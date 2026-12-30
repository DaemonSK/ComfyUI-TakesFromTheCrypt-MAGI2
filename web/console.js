import { api } from "/scripts/api.js";
import { active, scenes, selected, sourceFor, comparePair, warnings, escapeText as esc, pad, bytes, mediaSize, assetSize } from "./model.js";
import { ensureUniqueWidgetName, isolateCanvasPointerEvents } from "./ui_helpers.js";
import { style } from "./styles.js";
import { cardView, rememberCard, rememberAuto, referenceKey } from "./cards.js";
import { toolbar, bindToolbar } from "./view.js";
import { graphTiming, applyRender } from "./timeline.js";
import { livePlayer } from "./live.js";
import { previewPanel } from "./preview_panel.js";

const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
const btn = (label, action, css = "", pressed, disabled = false) =>
    '<button type="button" class="' + css + '" data-do="' + esc(action) + '"' +
    (pressed == null ? "" : ' aria-pressed="' + Boolean(pressed) + '"') + (disabled ? " disabled" : "") + '>' + label + '</button>';
const row = (...html) => '<div class="row">' + html.join("") + '</div>';
const pair = (a,b) => '<span class="tm2-pair">' + a + b + '</span>';
const cap = label => '<div class="cap">' + label + '</div>';
const notice = label => '<div class="notice">' + label + '</div>';
const box = (...html) => '<div class="cardx stack">' + html.join("") + '</div>';
const field = (name, value, label) => '<label>' + label + '<input autocomplete="off" name="' + name + '" maxlength="160" value="' + esc(value) + '"></label>';
const check = (name, label, on = false) => '<label><input type="checkbox" name="' + name + '"' + (on ? ' checked' : '') + '> ' + label + '</label>';
const number = (z, t) => pad(z.takes.indexOf(t) + 1);
const takeCount = z => z.takes.length + (z.takes.length === 1 ? " take" : " takes");
const msg = e => String(e?.message || e);
const refFields = ["references", "audio_refs", "video_refs"];

async function request(action, data = {}, keepalive = false) {
    const response = await api.fetchApi("/tftc_magi2/command", {
        method: "POST", headers: {"Content-Type": "application/json", "X-TM2": "1"},
        body: JSON.stringify({action, ...data}), keepalive,
    });
    let body;
    try { body = await response.json(); }
    catch { throw new Error("Director Console unavailable. Check that the server and node pack match."); }
    if (!response.ok || !body.ok) throw new Error(body.error || "Could not update this film.");
    return body.result;
}

function exportURL(path) {
    const parts = path.split("/");
    const filename = parts.pop();
    return api.apiURL("/view?" + new URLSearchParams({filename, subfolder: parts.join("/"), type: "output"}));
}

async function play(player) {
    if (!player) return;
    try { await player.play(); }
    catch (e) {
        if (e.name !== "NotAllowedError") return;
        player.muted = true;
        await player.play().catch(() => {});
    }
}

export function mountConsole(node, chat, h) {
    if (!document.getElementById("tm2-css")) {
        const css = document.createElement("style");
        css.id = "tm2-css";
        css.textContent = style;
        document.head.append(css);
    }
    const ui = node.m2chat, root = document.createElement("div");
    let ownSession = randomId();
    let session = ownSession, resumedAdvance = false;
    node.properties ??= {};
    root.className = "tm2";
    root.innerHTML = '<header class="tm2-top">' + toolbar() +
        '<div class="logo"><div class="title">Takes <em>from the</em> Crypt</div><div class="sub">The Pines Director Console · MAGI-2</div></div></header>' +
        '<div class="tm2-status" role="status" aria-live="polite"></div><div class="tm2-main"></div><div class="tm2-modal" hidden></div>';
    root.append(chat);
    const $ = sel => root.querySelector(sel);
    const main = $(".tm2-main"), modal = $(".tm2-modal"), status = $(".tm2-status");
    const live = livePlayer(main, showing => {
        ui.previewing = showing;
        if (!disposed && ui.status === "queued") h.setStatus(node, "queued", showing ? "" : ui.note);
    });
    const releaseEvents = isolateCanvasPointerEvents(root);
    for (const type of ["keydown", "keypress", "keyup"]) root.addEventListener(type, ev => {
        ev.stopPropagation();
        if (type !== "keydown" || modal.hidden) return;
        if (ev.key === "Escape") close();
        if (ev.key === "Enter" && ev.target.matches('input[type="text"], input:not([type])')) {
            ev.preventDefault();
            modal.querySelector("button.go:not([disabled])")?.click();
        }
    });
    // The host can query the binding during construction, before it returns the widget.
    const widget = node.addDOMWidget(ensureUniqueWidgetName(node, "chat"), "m2chat", root, {
        serialize: false, hideOnZoom: false, getMinHeight: () => 760,
        getValue: () => "", setValue: () => {},
    });
    let film, run, stoppedRun, opening, timer, loading = false, disposed = false, changed = false;
    let timing = {};
    let saving = Promise.resolve(), retired = [], refs = {}, scroll = 0, conflict = false;
    const warn = text => { status.textContent = text; if (text) root.scrollTop = 0; };
    const locked = () => run || ui.uploading || ui.chain || ["queued", "waiting", "thinking"].includes(ui.status);
    const preview = previewPanel({node, root, modal, request, panel, close, warn,
        locked:() => disposed || film?.running || locked()});
    const hasSource = () => sourceFor(film, resumedAdvance || Boolean(ui.chain && ui.chain.step > 1));
    const view = bindToolbar(root, theme => {
        node.properties.tm2_theme = theme;
        node.graph?.setDirtyCanvas?.(true, true);
    }, close);
    const readWidgets = names => Object.fromEntries(names.map(k => [k, h.widget(node, k)?.value]).filter(([,v]) => v !== undefined));
    const applyWidgets = values => {
        for (const k of h.fullHidden) if (Object.hasOwn(values || {}, k)) h.setWidget(node, k, values[k]);
    };
    let fixedClock = null;
    function meter() {
        const config = timing[film?.current] || {};
        const result = graphTiming(node,config.seconds ?? fixedClock?.duration);
        if (fixedClock) {
            result.duration = fixedClock.duration;
            result.fps = fixedClock.fps;
            result.frames = Math.max(1,Math.ceil(result.seconds * result.fps - 1e-6));
            result.length = result.frames / result.fps;
            result.aspect = fixedClock.aspect;
        }
        const source = selected(scenes(film)[scenes(film).indexOf(active(film))-1]);
        if (active(film)?.mode === "continue" && source?.fps) {
            result.fps = source.fps;
            result.frames = Math.max(1,Math.ceil(result.seconds * source.fps - 1e-6));
            result.length = result.frames / source.fps;
        }
        return {...result,timed:!!config.timed};
    }
    function clockText() {
        const m = meter();
        return m.frames + " frames · " + m.fps + " fps · " + m.length.toFixed(2) + "s";
    }
    function mediaList() {
        return refFields.map(name => {
            try {
                const group = JSON.parse(h.widget(node,name)?.value || "[]");
                return Array.isArray(group) ? group : [];
            } catch { return []; }
        });
    }
    function origin() {
        const {seconds,timed} = meter();
        return {film:film.id,scene:film.current,turn:randomId(),seconds,timed,source:sourceFor(film),media:mediaList()};
    }
    function eligible(o) {
        return !o || (o.film === film?.id && o.scene === film?.current &&
            o.seconds === meter().seconds && o.timed === meter().timed && o.source === sourceFor(film) &&
            (!o.media || referenceKey(o.media,film.pins) === referenceKey(mediaList(),film.pins)));
    }
    function snapshot() {
        if (active(film)) refs[film.current] = readWidgets(refFields);
        return {chat: {...h.readState(node), go: false}, draft: ui.input.value,
            controls: readWidgets(h.fullHidden), timing, refs, retired, auto: Number(ui.autoEl.value), review: !!ui.reviewEl.checked};
    }
    function restore() {
        const state = film?.state ?? {};
        loading = true;
        try {
            refs = state.refs || {};
            timing = state.timing || {};
            retired = state.retired || [];
            ui.pendingTurn = ui.pendingCard = null;
            ui.keepTried = new Set();
            h.clearPending(node);
            h.writeState(node, {...state.chat, go:false});
            applyWidgets(state.controls);
            applyWidgets(refs[film.current]);
            ui.input.value = state.draft || "";
            ui.autoEl.value = String(node.properties.m2chat_auto = state.auto ?? 0);
            ui.reviewEl.checked = node.properties.m2chat_review = !!state.review;
            h.setStatus(node, "idle");
            h.render(node);
            h.syncTools(node);
            changed = conflict = false;
        } finally { loading = false; }
    }
    function serial(fn) {
        const job = saving.then(fn);
        saving = job.catch(e => {
            if (msg(e).includes("another tab")) conflict = true;
            warn(msg(e));
        });
        return job;
    }
    function dirty() {
        if (!film || film.running || loading || disposed) return;
        changed = true;
        clearTimeout(timer);
        timer = setTimeout(() => flush().catch(() => {}), 450);
    }
    chat.addEventListener("input", dirty);
    chat.addEventListener("change", dirty);
    async function save() {
        if (!film || film.running || !changed || conflict) return;
        if (run && ui.status === "done") return; // Finish the take before publishing final chat changes.
        changed = false;
        try {
            film = await request("save", {id:film.id, revision:film.revision, state:snapshot()});
        } catch (e) { changed = true; throw e; }
    }
    async function flush() {
        await opening;
        clearTimeout(timer);
        if (film?.running) throw new Error("Reconnect to this film’s active job first.");
        if (!film || !active(film)) {
            if (!film) newFilm();
            throw new Error(film ? "Add or restore a scene first." : "Create or open a film first.");
        }
        if (conflict) throw new Error("This film changed in another tab. Reopen it before editing.");
        await serial(save);
    }
    function remember(value) {
        film = value;
        node.properties.tm2_film = film?.id || "";
        node.graph?.setDirtyCanvas?.(true, true);
    }
    async function switchFilm(action, data) {
        if (locked()) throw new Error("Finish or stop the current chat or render before switching films.");
        await serial(async () => {
            if (conflict && action !== "open") throw new Error("Reopen the film to resolve changes from another tab.");
            if (!conflict) await save();
            const next = await request(action, data);
            remember(next);
            restore();
            warn("");
            close();
            draw();
            root.scrollTop = 0;
        });
    }
    function change(action, data = {}) {
        if (!film || conflict) throw new Error("Open the film again before editing.");
        if (film.running) throw new Error("This film has a running job. Reconnect or wait for it to finish.");
        if (locked()) throw new Error("Finish or stop the current chat or render first.");
        return serial(async () => {
            const scene = film.current;
            changed = false;
            try {
                film = await request(action, {id:film.id, revision:film.revision, scene, state:snapshot(), ...data});
            } catch (e) { changed = true; throw e; }
            timing = film.state.timing || {};
            if (scene !== film.current || ["select","restore","remove"].includes(action)) {
                const pick = selected(active(film));
                if (action === "select") {
                    const values = film.state.refs?.[film.current] ?? await request("takeState", {id:film.id, take:data.take});
                    refs[film.current] = Object.fromEntries(refFields.filter(k => k in values).map(k => [k,values[k]]));
                }
                h.writeState(node, {...h.readState(node),chosen:pick?.prompt ?? "",cont:!!pick?.source,go:false});
                applyWidgets(refs[film.current]);
                h.render(node);
                dirty();
            }
            close();
            draw(action === "select");
            if (action === "mode") h.render(node);
        });
    }
    ui.stateWidget.serializeValue = () => JSON.stringify({...h.readState(node), tm2:{
        session, film:film?.id, scene:film?.current, source:hasSource(), advance:Boolean(ui.chain && ui.chain.step > 1),
        take:active(film)?.active, mode:active(film)?.mode, aspect:meter().aspect,
        preview:node.properties.tm2_preview,
    }});
    const media = id => esc(api.apiURL("/tftc_magi2/media/" + film.id + "/" + id));
    const player = (t, thumb = false) => '<video playsinline preload="metadata" ' +
        (thumb ? 'muted tabindex="-1" aria-hidden="true"' : 'controls') + ' src="' + media(t.id) + (thumb ? '#t=0.01' : '') + '"></video>';
    function takeList(z) {
        return '<div class="tm2-takes row">' + z.takes.map(t => btn("T" + number(z,t) + (t.rejected ? " · rejected" : ""),
            "select:" + t.id, "", t.id === z.active)).join("") + '</div>';
    }
    function draw(autoplay = false) {
        if (disposed) return;
        const z = active(film), group = scenes(film), t = selected(z), flags = warnings(film);
        const i = group.indexOf(z), prior = group[i-1];
        const banner = row('<strong class="flex">' + esc(film?.name || "Your first film") + '</strong>',
            btn("Films", "films"), btn("＋ New film", "new", "go"),
            film ? btn("The Crypt", "crypt") + btn("Assemble…", "assembly") : "");
        let html = '<div class="block stack">' + banner;
        chat.inert = !!film?.running;
        if (film?.running) html += box(notice("This film has a running job. Reconnect here if the previous tab closed."),
            row(btn("Reconnect to job","rejoin","go"),btn("Refresh","reload")));
        if (film?.missing?.length) html += notice(film.missing.length + " missing input files. Check references and chat images in The Crypt.");
        if (!film) html += '<small>Choose a film name to start. Your workflow’s chat and references can come along.</small>';
        if (film && !z) html += row('<span class="flex">No active scenes. Restore one in The Crypt or start a new one.</span>', btn("＋ Scene", "add"));
        if (z) {
            const strip = '<div class="strip">' + group.map((a,n) => btn((selected(a) ? player(selected(a),true) :
                '<div class="empty">' + pad(n+1) + '</div>') + '<span>' + pad(n+1) + (a.mode === "cut" ? " · Cut" : " · Cont.") +
                (flags.has(a.id) ? " ⚠" : "") + '</span>', "scene:" + a.id, "scene", a === z)).join("") + btn("＋ Scene", "add") + '</div>';
            const preview = '<div class="monitor main-player">' + (t ? player(t) : '<div class="empty-preview">Scene ' + pad(i+1) +
                '<small>Talk to the director, then choose a prompt.</small></div>') + '</div>';
            html += row('<b class="flex">' + pad(i+1) + '　' + esc(z.name) + '</b>',btn("Edit", "details"),
                btn("Remove scene…","remove","danger"), pair(btn("Cut","mode:cut","",z.mode === "cut"),
                btn("Continue","mode:continue","",z.mode === "continue",!prior))) +
                '<div class="tm2-shots">' + preview + strip + '</div>';
            const m = meter();
            html += '<div class="tm2-duration">' +
                '<label>Seconds <input type="number" step="0.1" min="0.1" max="3600" name="seconds" title="Leave blank to follow the workflow" placeholder="' +
                esc(m.duration) + '" value="' + esc(timing[z.id]?.seconds ?? "") + '"></label>' +
                '<label title="Ask the writer for camera cuts inside this clip. One scene still makes one take."><input type="checkbox" name="timed"' +
                (m.timed ? ' checked' : '') + '> Add timed shots</label>' + btn("Paste prompt","paste") +
                '<small data-meter>' + clockText() + '</small></div>';
            if (t) html += row(btn("↻ Retake", "retake", "go"), z.takes.length > 1 ? btn("Compare","compare") : "",
                btn("Takes · " + number(z,t) + " / " + pad(z.takes.length), "details"),
                '<small class="flex">' + (t.context ? t.duration.toFixed(2) + "s · Seed " + (t.seed_text || t.seed) : "Video only") + (t.rejected ? " · Rejected" : "") + '</small>',
                pair(btn("‹ Prev","prev","",null,i===0),btn("Next ›","next","",null,i===group.length-1)));
            if (flags.size) html += notice("Check continuity in " + group.map((a,n) => flags.has(a.id) ? pad(n+1) : "").filter(Boolean).join(" · ") +
                ". Earlier takes stay available.");
            if (z.mode === "continue" && !selected(prior)) html += notice("Render the previous scene first or choose Cut.");
            else html += '<small>' + (z.mode === "continue" ? 'Continue from ' + pad(i) + ' · Take ' + number(prior,selected(prior)) +
                (selected(prior).context ? '' : ' · video only') + ' · Use starts a cut' : 'Use starts a fresh shot (Cut)') +
                ' &nbsp;·&nbsp; ' + (t ? 'New renders add a take to this scene.' : 'This scene is ready for its first take.') + '</small>';
        }
        main.innerHTML = html + '</div>';
        root.dataset.transition = z?.mode || "cut";
        const s = $(".strip"), chosen = s?.querySelector('[aria-pressed="true"]');
        if (chosen) s.scrollTop = chosen.offsetTop - s.offsetTop;
        if (autoplay && t) play(main.querySelector(".main-player video"));
    }
    const updateMeter = () => {
        const field = main.querySelector("[data-meter]");
        if (!field) return;
        const text = clockText();
        if (field.textContent !== text) field.textContent = text;
        main.querySelector('[name="seconds"]').placeholder = String(meter().duration);
    };
    const syncClock = setInterval(() => { if (!disposed && root.isConnected && !run) updateMeter(); }, 1200);
    main.addEventListener("change", ev => {
        const name = ev.target.name;
        if (!film || !["timed","seconds"].includes(name)) return;
        if (film.running || (locked() && ui.status !== "waiting") || ui.chain) {
            warn("Wait for the current job before changing timing.");
            ev.target.value = timing[film.current]?.seconds || "";
            ev.target.checked = meter().timed;
            return;
        }
        const value = Number(ev.target.value);
        if (name === "seconds" && ev.target.value && !(value >= .1 && value <= 3600)) {
            warn("Scene length must be between 0.1 and 3600 seconds.");
            ev.target.value = timing[film.current]?.seconds || "";
            return;
        }
        const config = timing[film.current] ??= {};
        if (name === "timed") config.timed = ev.target.checked;
        else config.seconds = value || null;
        updateMeter();
        dirty();
        h.render(node);
        warn("");
    });
    function close() {
        preview.reset();
        modal.querySelectorAll("video").forEach(v => v.pause());
        modal.hidden = true;
        modal.replaceChildren();
        main.hidden = chat.hidden = false;
        root.scrollTop = scroll;
    }
    function panel(title, html) {
        preview.reset();
        if (modal.hidden) scroll = root.scrollTop;
        main.querySelectorAll("video").forEach(v => v.pause());
        main.hidden = chat.hidden = true;
        modal.hidden = false;
        modal.innerHTML = '<div class="stack">' + row('<strong class="flex">' + esc(title) + '</strong>',btn("Close ×","close")) + html + '</div>';
        root.scrollTop = 0;
    }
    function newFilm() {
        panel("New film", field("name", "", "Film name") + check("import", "Copy this chat and references into the new film", !film) +
            '<small>All existing films and takes stay saved. Your workflow settings carry over.</small>' + btn("Create film","create","go"));
        modal.querySelector("input").focus({preventScroll:true});
    }
    function crypt() {
        const removed = film.scenes.filter(z => z.removed);
        const total = mediaSize(film) + assetSize(film) + (film.working_bytes || 0);
        const videoSize = film.scenes.flatMap(z => z.takes).reduce((n,t) => n + (t.video_bytes ?? t.bytes),0);
        const pct = n => total > 0 ? Math.round(n * 1000 / total) / 10 + "%" : "0%";
        panel("The Crypt", row('<strong class="flex">' + esc(film.name) + '</strong>',btn("All films","films")) +
            cap("Film storage") + box(row('<b class="flex">' + bytes(total) + ' of media</b>',btn("Rename","rename")),
                '<div class="storage"><span style="width:' + pct(videoSize) + '"></span><span style="width:' + pct(mediaSize(film)-videoSize) +
                '"></span><span style="width:' + pct(assetSize(film)) + '"></span></div>',
                '<small>Video · ' + bytes(videoSize) + '　Audio and context · ' + bytes(mediaSize(film)-videoSize) + '　Working movies · ' + bytes(film.working_bytes || 0) + '　References and chat images · ' + bytes(assetSize(film)) + '</small>',
                film.missing?.length ? notice("Unavailable inputs · " + film.missing.map(esc).join(", ")) : "",
                '<small>Includes older, rejected and removed takes, with their sound, latents and continuation data. Original files and exported movies stay outside this archive.</small>') +
            (retired.length ? cap("Hidden chats") + retired.map((chat,i) => row('<span class="flex">' + esc(chat.name || chat.title || "Chat "+(i+1)) + '</span>',btn("Restore chat","showchat:"+i))).join("") : "") +
            cap("Included scenes") + scenes(film).map(z => row('<span class="flex">' + esc(z.name) + '</span>',
                '<small>' + takeCount(z) + ' · ' + bytes(z.takes.reduce((n,t)=>n+t.bytes,0)) + '</small>',btn("Inspect","scene:"+z.id))).join("") +
            cap("Removed scenes") + (removed.length ? removed.map(z => row('<span class="flex">' + esc(z.name) + '</span>',
                '<small>' + takeCount(z) + '</small>', btn("Restore","restore:"+z.id))).join("") : '<small>No scenes removed.</small>') +
            (film.exports.length ? cap("Exported movies") + film.exports.map(path => '<a target="_blank" rel="noopener" href="' +
                esc(exportURL(path)) + '">' + esc(path) + ' · ' + bytes(film.export_bytes?.[path] || 0) + '</a>').join("") : "") +
            box(cap("Delete entire film"), '<span>Only deleting this film permanently removes its archive.</span>',btn("Delete film…","delete","danger")));
    }
    function compare(z) {
        const pair = comparePair(z);
        panel("Compare takes", cap(esc(z.name)) + '<div class="tiles compare">' + pair.map((t,i) => box(
            '<b>' + (i ? "Newest" : "Previous") + ' · Take ' + number(z,t) + '</b>', player(t),
            '<span>' + esc(t.prompt) + '</span>',btn(t.id===z.active?"✓ Selected":"Choose this take","select:"+t.id,t.id===z.active?"go":"")
        )).join("") + '</div>' + row(btn("Play both","both"),btn("Retake again","retake","go")) + takeList(z));
        const [left,right] = modal.querySelectorAll("video");
        if (left && right) {
            left.muted = true;
            for (const [a,b] of [[left,right],[right,left]]) a.addEventListener("seeked", () => {
                if (Math.abs(b.currentTime-a.currentTime) > .12 && b.duration >= a.currentTime) b.currentTime = a.currentTime;
            });
        }
    }
    function assembly() {
        const group = scenes(film), flags = warnings(film);
        const complete = group.length && group.every(z => !!selected(z));
        panel("Assemble movie", field("movie",film.name,"Movie name") +
            '<small>MP4 · ' + esc(h.binName(node) || "Set the export folder first") + ' · Repeated names get a number.</small>' +
            box(cap("Optional export data"), check("embed","Embed workflow in MP4"), check("prompts","Save a separate prompts file"),
                '<small data-privacy>Both off · Movie only</small>') +
            cap("Film order") + group.map((z,i) => box(row(selected(z) ? '<div class="scene-frame">' + player(selected(z),true) + '</div>' : "",
                '<div class="flex"><b>' + pad(i+1) + ' · ' + esc(z.name) +
                '</b><br><small>' + (selected(z) ? 'Take ' + number(z,selected(z)) : 'No take yet') +
                (z.mode === "cut" ? ' · Cut' : ' · Continue') + (flags.has(z.id) ? ' · ⚠ Check continuity' : '') +
                '</small></div>', btn("Review","scene:"+z.id)))).join("") + (complete ? "" :
                notice("Each included scene needs a take. Render empty scenes or move them to The Crypt.")) +
            btn("Assemble selected takes", "assemble", "go", null, !complete || flags.size > 0 || !h.binName(node)));
        modal.querySelectorAll('input[type="checkbox"]').forEach(el => el.onchange = () => {
            modal.querySelector("[data-privacy]").textContent = $('[name="embed"]').checked ?
                "The workflow can include private chats, settings, paths, prompts and credentials." :
                $('[name="prompts"]').checked ? "Your prompts will be saved as plain text beside the movie." : "Both off · Movie only";
        });
    }
    const value = k => modal.querySelector('[name="' + k + '"]').value.trim();
    const checked = k => modal.querySelector('[name="' + k + '"]').checked;
    async function act(action, arg) {
        const z = active(film), group = scenes(film), t = selected(z), i = group.indexOf(z);
        warn("");
        switch (action) {
        case "close": close(); break;
        case "preview": await preview.open(); break;
        case "apply-preview": preview.apply(); break;
        case "rejoin": await reload(true); break;
        case "reload": await reload(); break;
        case "new": newFilm(); break;
        case "create": {
            const state = snapshot();
            state.refs = {};
            state.timing = {};
            if (!checked("import")) {
                state.chat = {keep:true};
                state.draft = "";
                state.retired = [];
                Object.assign(state.controls, {references:"[]", audio_refs:"[]", video_refs:"[]", script:"{}"});
            }
            await switchFilm("new", {name:value("name"),state});
            break;
        }
        case "films": {
            const films = await request("list");
            panel("Films", row(btn("＋ New film","new","go"), film ? btn("Rename current film","rename") : "") +
                (films.length ? films.map(f => box(row('<b class="flex">' + esc(f.name) + '</b>',
                    btn(f.id === film?.id ? "Reopen" : "Open","open:"+f.id)),
                    '<small>' + f.count + ' scenes · ' + bytes(f.size) + ' · ' + new Date(f.updated*1000).toLocaleString() + '</small>')).join("") :
                    "<small>No films here yet.</small>"));
            break;
        }
        case "open": await switchFilm("open",{id:arg}); break;
        case "rename": panel("Rename film",field("name",film.name,"Film name")+btn("Save name","renameNow","go")); break;
        case "renameNow": await change("rename",{name:value("name")}); break;
        case "add": await change("add"); break;
        case "prev": case "next": await change("scene",{scene:group[i+(action === "prev" ? -1 : 1)].id}); break;
        case "scene": case "restore": await change(action,{scene:arg}); break;
        case "mode": await change(action,{mode:arg}); break;
        case "details": panel("Scene details", field("title",z.name,"Scene name") + row(btn("Save name","title","go"),btn("＋ Scene","add")) +
            cap("Available takes") + (t ? takeList(z) + box('<small>Selected take · ' + number(z,t) + ' · ' + bytes(t.bytes) + '</small>',
            '<span>' + esc(t.prompt) + '</span>',row(btn("Retake","retake","go"),z.takes.length>1 ? btn("Compare","compare") : "")) :
            "<small>No takes yet.</small>")); break;
        case "title": await change("title",{name:value("title")}); break;
        case "select": await change("select",{take:arg}); break;
        case "remove": panel("Remove scene", box('<strong>Remove ' + pad(i+1) + ' · ' + esc(z.name) + '?</strong>',
            '<span>Move this scene out of the film. Keep ' + takeCount(z) + ', prompts and continuation files in The Crypt.</span>',
            group[i+1]?.mode === "continue" ? notice("Check the following continuations. The next Cut stays independent.") : "",
            row(btn("Cancel","close"),btn("Remove scene","removeNow","go")))); break;
        case "removeNow": await change("remove"); break;
        case "crypt": crypt(); break;
        case "showchat": {
            const state = h.readState(node);
            state.archive.unshift(...retired.splice(Number(arg),1));
            h.writeState(node, state);
            h.render(node);
            crypt();
            break;
        }
        case "delete": panel("Delete film", notice("Permanently remove every scene, take, chat and archived file owned by “" +
            esc(film.name) + "”, including removed scenes. This cannot be undone.") +
            '<b>All exported movies, original inputs and shared assets stay on disk.</b>' +
            field("confirm","","Type the exact film name to confirm") + row(btn("Cancel","crypt"),btn("Delete entire film","deleteNow","danger"))); break;
        case "deleteNow": {
            if (locked() || conflict || film?.running) throw new Error("Finish the current job and reopen the film before deleting.");
            const confirm = modal.querySelector('[name="confirm"]').value;
            await serial(async () => {
                await request("delete",{id:film.id, revision:film.revision, confirm});
                const controls = readWidgets(h.fullHidden);
                remember(null);
                retired = [];
                refs = {};
                changed = false;
                h.writeState(node,{});
                h.clearPending(node);
                applyWidgets({...controls, references:"[]", video_refs:"[]", audio_refs:"[]", script:"{}"});
                ui.input.value = "";
                h.render(node);
                close();
                draw();
                warn("Film removed. Exported movies were preserved.");
            });
            break;
        }
        case "paste":
            if (!ready()) return;
            panel("Paste prompt · Scene " + pad(i+1), box(
                '<label>MAGI-2 caption, JSON or plain text<textarea name="caption" rows="10" placeholder="Describe this clip or paste an enhanced prompt…"></textarea></label>',
                '<small>Review the exact caption on a card. No writer call or automatic render.</small>',
                row(btn("Cancel","close"),btn("Create card","pasteNow","go"))));
            modal.querySelector("textarea").focus();
            break;
        case "pasteNow": {
            if (!ready()) return;
            const source = origin();
            const text = await request("caption",{text:value("caption")});
            if (!eligible(source)) throw new Error("Scene changed. Paste again.");
            const state = h.readState(node);
            state.messages.push({role:"user",mode:"prompt",text:"Pasted caption",tm2Scene:source},
                {role:"assistant",text:"Ready to review.",prompts:[text]});
            state.go = false;
            h.writeState(node,state);
            if (ui.status === "waiting") await h.replace(node, state);
            ui.forceBottom = true;
            close(); h.render(node); dirty();
            break;
        }
        case "retake": panel("Retake",cap("Scene " + pad(i+1) + " · " + esc(z.name)) + box(
            row('<b class="flex">Based on Take ' + number(z,t) + '</b>',z.mode === "cut" ? "Cut" : "Continue from scene " + pad(i)),
            '<label>Retake prompt<textarea rows="6" name="redo">' + esc(t.prompt) + '</textarea></label>',
            check("same","Use this take’s references, timing and render settings",true),
            '<small>Same scene. All earlier takes stay available.</small>',row(btn("Cancel","close"),btn("Render new take","retakeNow","go")))); break;
        case "retakeNow": {
            const text = value("redo");
            if (!text) throw new Error("Enter a prompt for the retake.");
            if (!ready(z.mode === "continue")) return;
            if (checked("same")) {
                const state = await request("takeState",{id:film.id, take:t.id});
                if (ui.status === "waiting") throw new Error("Stop the waiting chat before restoring graph settings, or uncheck this option.");
                applyRender(node,state.render);
                timing[z.id] = {seconds:state.seconds,timed:state.timed};
                applyWidgets(state);
                dirty();
                h.render(node);
            }
            close();
            await h.usePrompt(node,text,z.mode === "continue");
            break;
        }
        case "compare": compare(z); break;
        case "both": {
            const players = Array.from(modal.querySelectorAll("video"));
            const paused = players.every(p => p.paused);
            for (const p of players) {
                if (paused) { p.currentTime = 0; play(p); } else p.pause();
            }
            modal.querySelector('[data-do="both"]').textContent = paused ? "Pause both" : "Play both";
            for (const p of players) p.onended = () => {
                if (players.every(v => v.paused)) {
                    const b = modal.querySelector('[data-do="both"]');
                    if (b) b.textContent = "Play both";
                }
            };
            break;
        }
        case "assembly": assembly(); break;
        case "assemble": {
            if (locked() || conflict) throw new Error("Finish the current job and reopen the film before exporting.");
            const options = {name:value("movie"), embed:checked("embed"), prompts:checked("prompts"), bin:h.binName(node)};
            if (!options.name) throw new Error("Name your movie first.");
            warn("Assembling selected takes…");
            await serial(async () => {
                await save();
                film = await request("assemble",{id:film.id, revision:film.revision, ...options});
                const path = film.exports.at(-1), url = esc(exportURL(path));
                warn("");
                panel("Movie exported", box('<video controls playsinline src="' + url + '"></video>',
                    '<a target="_blank" rel="noopener" href="' + url + '">' + esc(path) + '</a>',
                    '<small>' + (options.embed ? "Workflow included" : "Clean MP4") + (options.prompts ? " · Separate prompts file" : "") + '</small>'));
            });
            break;
        }
        }
    }
    root.addEventListener("click", async ev => {
        const b = ev.target.closest?.("button[data-do]");
        if (!b || chat.contains(b) || b.disabled) return;
        ev.preventDefault();
        b.disabled = true;
        try { await act(...b.dataset.do.split(":")); }
        catch (e) { warn(msg(e)); }
        finally { b.disabled = false; }
    });
    function ready(cont = false) {
        if (film?.running) { warn("Reconnect to this film’s active job first."); return false; }
        if (!film) { newFilm(); warn("Create or open a film to begin."); return false; }
        if (!active(film)) { warn("Add a scene or restore one in The Crypt."); return false; }
        if (conflict) { warn("This film changed in another tab. Reopen it before editing."); return false; }
        if ((run && ui.status !== "waiting") || ["thinking","queued"].includes(ui.status)) {
            warn("Wait for the current job to finish."); return false;
        }
        if (cont && !hasSource()) { warn("Continue needs an earlier scene with a selected take. Choose Cut or restore its source."); return false; }
        return true;
    }
    function initialize() {
        if (opening || disposed) return opening;
        opening = (async () => {
            preview.refresh();
            view.themeTo(node.properties.tm2_theme);
            ui.autoEl.value = String(node.properties.m2chat_auto ?? 0);
            ui.reviewEl.checked = !!node.properties.m2chat_review;
            h.render(node);
            const id = node.properties.tm2_film;
            if (id) {
                try {
                    const saved = await request("open",{id});
                    if (disposed) return;
                    remember(saved);
                    restore();
                } catch { warn("The saved film is unavailable on this server. Open Films or create a film from this workflow."); }
            }
            draw();
        })();
        return opening;
    }
    function startPreview(detail) {
        fixedClock = graphTiming(node);
        live.start(api, node.graph, detail.run, detail.preview_id, node.properties.tm2_preview?.enabled !== false);
        if (detail.preview_warning) warn(detail.preview_warning);
    }
    function reload(rejoin = false) {
        const key = film?.id;
        return serial(async () => {
            if (!key || disposed || film?.id !== key || !film.running) return;
            const latest = await request(rejoin ? "rejoin" : "open", {id:key, owner:ownSession, run:film.running.run});
            if (disposed || film?.id !== key) return;
            remember(latest);
            restore();
            if (rejoin && latest.running) {
                session = latest.running.session;
                resumedAdvance = !!latest.running.advance;
                run = latest.running.run;
                startPreview(latest.running);
                delete latest.running;
                ui.execId = "tm2-" + session;
                h.setStatus(node, "queued", "Reconnected to active job.");
                await h.refresh(node);
            }
            close();
            draw();
        });
    }
    const instance = {
        get session() { return session; },
        promptOrigin:origin, eligible,
        continuing() { return active(film)?.mode === "continue"; },
        canContinue() { return Boolean(hasSource()); },
        cards(state) { return cardView(film, state); },
        initialize, dirty, flush, warn, ready, reload,
        observing(detail) { return film?.running?.run === detail?.run && film?.id === detail?.film; },
        rejoined(detail) {
            if (disposed || ownSession === detail.owner || film?.id !== detail.film || session !== detail.session) return;
            // Only one canvas should write the chat or advance Auto. A previous
            // graph tab can remain mounted even after a new workflow is opened.
            clearTimeout(timer);
            changed = false;
            run = null;
            live.end();
            fixedClock = null;
            resumedAdvance = false;
            ui.chain = null;
            session = ownSession = randomId();
            ui.execId = "tm2-" + session;
            film.running = detail;
            h.setStatus(node, "idle", "The job was reconnected in another tab.");
            close();
            draw();
        },
        retireChats(items) { retired.push(...items); dirty(); },
        async source() {
            const id = hasSource();
            if (!id) throw new Error("Select a previous take or choose Cut.");
            return (await request("source", {id:film.id, take:id, session})).bin;
        },
        started(detail) {
            if (disposed || film?.id !== detail.film || session !== detail.session) return;
            run = detail.run;
            startPreview(detail);
        },
        owns(detail) { return Boolean(run && run === detail?.prompt_id); },
        failed() {
            fixedClock = null;
            stoppedRun = run;
            live.end();
            run = ui.pendingTurn = ui.pendingCard = null;
            ui.note = "";
            h.setStatus(node,"idle","Execution stopped. Your previous takes are safe.");
        },
        async completed(event) {
            if (run && run !== event.run) return;
            // Hold the final preview while the saved take is being looked up.
            if (event.take && film?.id === event.film && !disposed) live.finish();
            else live.end();
            run = null;
            fixedClock = null;
            const card = ui.pendingCard;
            ui.pendingCard = ui.pendingTurn = null;
            session = ownSession;
            resumedAdvance = false;
            ui.execId = "tm2-" + session;
            if (film?.id !== event.film || disposed) return;
            if (ui.status === "queued" || (!ui.chain && ui.status === "done")) {
                ui.note = "";
                h.setStatus(node, "idle", event.take ? "Take saved." : "Execution finished.");
            }
            await serial(async () => {
                if (event.take) {
                    const previous = film.current;
                    film = await request("open",{id:film.id});
                    timing = film.state.timing || {};
                    if (film.state.refs?.[film.current]) refs[film.current] = film.state.refs[film.current];
                    if (previous !== film.current) refs[film.current] = readWidgets(refFields);
                    conflict = false;
                    if (ui.chain || (card && previous === film.current)) {
                        const state = h.readState(node);
                        if (ui.chain) rememberAuto(state.messages,origin(),event.take);
                        else rememberCard(state.messages, card, event.take);
                        h.writeState(node, state);
                    }
                    await save();
                    h.render(node);
                    close();
                    draw(true);
                    root.scrollTop = 0;
                    warn("Take " + number(active(film),selected(active(film))) + " selected · all takes saved");
                } else await save();
            }).finally(() => live.end());
            // Prompt end also runs after an interrupt. No export output is
            // expected there, and ComfyUI already reported the original error.
            if (event.error && event.run !== stoppedRun) throw new Error(event.error);
        },
    };
    const cleanup = widget.onRemove?.bind(widget);
    widget.onRemove = () => {
        if (!disposed) {
            clearTimeout(timer);
            if (changed) serial(save);
            disposed = true;
            clearInterval(syncClock);
            live.end();
            view.dispose();
            instance.onDispose?.();
            releaseEvents();
            root.querySelectorAll("video").forEach(v => v.pause());
            request("release", {session}, true).catch(() => {});
        }
        cleanup?.();
    };
    return instance;
}
