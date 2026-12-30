// Adapted from ComfyUI-Director-Chat 1.3.0 by David Galardi. MIT, see LICENSE-Director-Chat.txt.
import { mountConsole } from "./console.js";
import { cardView, mergeTurns } from "./cards.js";
import { presentViewer } from "./view.js";
import { app } from "/scripts/app.js";
import { api } from "/scripts/api.js";

// Director Chat: the chat that lives inside the node. While the workflow waits at the node, messages go to the
// server and the LLM answers; prompt cards have a Use button that sends that prompt down the workflow. While
// nothing runs, Send and Use queue the workflow. The conversation is kept in the hidden chat_state widget.
import { previewCard } from "./timeline.js";
const EVENT = "directorchat.state";
const nodes = new Set();

const STYLE = `
.m2chat{display:flex;flex-direction:column;gap:6px;height:100%;box-sizing:border-box;font:12px/1.45 sans-serif;
  color:var(--input-text,#ddd)}
.m2chat-status{font-size:11px;opacity:.75;padding:0 2px}
.m2chat-status.live{color:#7fd38f;opacity:1}
.m2chat-status.busy{color:#e6c25a;opacity:1}
.m2chat-log{flex:1;min-height:80px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:6px;
  border-radius:6px;background:var(--comfy-input-bg,#222);border:1px solid var(--border-color,#444)}
.m2chat-msg{max-width:92%;padding:6px 8px;border-radius:8px;white-space:pre-wrap;word-break:break-word}
.m2chat-msg.user{align-self:flex-end;background:#2f4f7a}
.m2chat-msg.assistant{align-self:flex-start;background:var(--comfy-menu-bg,#333)}
.m2chat-msg.error{background:#6b2a2a}
.m2chat-usage{margin-top:4px;font-size:10px;opacity:.55}
.m2chat-card{margin-top:6px;border:1px solid #5a7;border-radius:6px;overflow:hidden}
.m2chat-card.chosen{border-color:#7fd38f;box-shadow:0 0 0 1px #7fd38f}
.m2chat-card.closed{opacity:.55}
.m2chat-card.closed .m2chat-card-text{max-height:2.6em;overflow:hidden;cursor:pointer}
.m2chat-card.closed.open .m2chat-card-text{max-height:220px;overflow-y:auto}
.m2chat-stage{align-self:stretch;text-align:center;font-size:10px;opacity:.6;border-top:1px dashed #777;padding-top:2px;margin:4px 0}
.m2chat-card-text{padding:6px 8px;white-space:pre-wrap;outline:none;max-height:220px;overflow-y:auto;
  background:rgba(0,0,0,.18)}
.m2chat-card-bar{display:flex;justify-content:space-between;align-items:center;gap:6px;padding:4px 6px;
  background:rgba(90,170,119,.18);font-size:11px}
.m2chat-row{display:flex;gap:6px}
.m2chat-input{flex:1;resize:none;height:auto;min-height:54px;align-self:stretch;box-sizing:border-box;padding:6px;border-radius:6px;font:inherit;
  color:inherit;background:var(--comfy-input-bg,#222);border:1px solid var(--border-color,#444)}
.m2chat button{cursor:pointer;border:none;border-radius:6px;padding:5px 10px;font:inherit;color:#fff;background:#3b6ea8}
.m2chat button.use{background:#2e8b57}
.m2chat button.cont{background:#7a5a2e}
.m2chat-auto-info{font-size:11px;opacity:.75}
.m2chat-purge{border:1px solid #555;border-radius:4px;padding:4px;display:flex;flex-direction:column;gap:4px}
.m2chat-purge-list{max-height:160px;overflow-y:auto;display:flex;flex-direction:column;gap:2px;font-size:11px}
.m2chat-purge-row{display:flex;align-items:center;gap:4px;cursor:pointer}
.m2chat-purge-row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.m2chat-settings{gap:10px;overflow-y:auto}
.m2chat-option{display:flex;gap:8px;align-items:flex-start;padding:6px;border:1px solid #444;border-radius:6px;cursor:pointer}
.m2chat-option input[type=checkbox]{margin-top:2px}
.m2chat-option div{display:flex;flex-direction:column;gap:2px;font-size:11px}
.m2chat-option span{opacity:.75}
.m2chat-auto-row{font-size:11px;display:flex;align-items:center;gap:3px;justify-content:center;opacity:.85}
.m2chat-auto{width:38px;font-size:11px;padding:1px 2px}
.m2chat button.cont.main{background:#a8772e;box-shadow:0 0 0 2px #e0b060}
.m2chat button.quiet{background:var(--comfy-menu-bg,#444)}
.m2chat button:disabled{opacity:.45;cursor:default}
.m2chat-saved{flex:1;min-width:0;padding:4px;border-radius:6px;font:inherit;color:inherit;
  background:var(--comfy-input-bg,#222);border:1px solid var(--border-color,#444)}
.m2chat-thumbs{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:4px}
.m2chat-thumbs img{max-width:140px;max-height:110px;border-radius:4px;display:block}
.m2chat-pending{display:flex;flex-wrap:wrap;gap:6px}
.m2chat-pending-item{position:relative}
.m2chat-pending-item img{height:56px;border-radius:4px;display:block}
.m2chat-pending-item button{position:absolute;top:2px;right:2px;padding:0 5px;font-size:10px}
.m2chat-empty{opacity:.55;text-align:center;margin:auto;padding:10px}
.m2chat{position:relative}
.m2chat button.on{outline:2px solid #7fa8d8}
.m2chat-clips{max-height:260px;overflow-y:auto;display:flex;flex-direction:column;gap:2px;scrollbar-width:thin}
.m2chat-clip{display:flex;align-items:center;gap:6px;padding:1px 6px;border-radius:5px;background:var(--comfy-input-bg,#222);font-size:11px;flex-shrink:0}
.m2chat-clip span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m2chat-clip button{padding:2px 8px;font-size:11px}
.m2chat-clip.done span{opacity:.5;text-decoration:line-through}
.m2chat-clip.next{outline:1px solid #e6c25a}
.m2chat-tabs{display:flex;gap:4px;border-bottom:1px solid var(--border-color,#444)}
.m2chat-tab{cursor:pointer;padding:4px 12px;border-radius:6px 6px 0 0;opacity:.6;user-select:none}
.m2chat-tab.on{opacity:1;background:var(--comfy-input-bg,#222);border:1px solid var(--border-color,#444);border-bottom:none}
.m2chat-pane{display:flex;flex-direction:column;gap:6px;flex:1;min-height:0}
.m2chat-tools{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.m2chat-tools label{display:flex;align-items:center;gap:4px;font-size:11px;white-space:nowrap}
.m2chat-tools select{flex:1;min-width:90px;padding:3px;border-radius:6px;font:inherit;color:inherit;
  background:var(--comfy-input-bg,#222);border:1px solid var(--border-color,#444)}
.m2chat-refs{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:4px}
.m2chat-ref{position:relative;aspect-ratio:3/4;border-radius:5px;overflow:hidden;cursor:pointer;
  background:var(--comfy-input-bg,#222);border:1px dashed var(--border-color,#555);display:flex;
  align-items:center;justify-content:center;font-size:18px;opacity:.5}
.m2chat-ref.full{border:1px solid #5a7;opacity:1}
.m2chat-ref.next{opacity:.9;border-color:#7fa8d8}
.m2chat-ref.over{outline:2px solid #e6c25a}
.m2chat-ref img{width:100%;height:100%;object-fit:cover;display:block}
.m2chat-ref .num{position:absolute;left:2px;top:2px;font-size:10px;padding:0 4px;border-radius:4px;background:rgba(0,0,0,.7)}
.m2chat-ref .x{position:absolute;right:2px;top:2px;font-size:10px;padding:0 4px;border-radius:4px;background:rgba(120,30,30,.9);
  display:none}
.m2chat-ref .ed{position:absolute;right:2px;bottom:14px;font-size:10px;padding:0 4px;border-radius:4px;
  background:rgba(40,70,120,.9);display:none}
.m2chat-ref:hover .x,.m2chat-ref:hover .ed{display:block}
.m2chat-ref .lab{position:absolute;left:0;right:0;bottom:0;font-size:9px;padding:1px 2px;background:rgba(0,0,0,.7);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}
.m2chat-audios{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
.m2chat-audio{position:relative;display:flex;align-items:center;gap:4px;min-width:0;height:24px;padding:0 4px;border-radius:5px;
  cursor:pointer;font-size:10px;background:var(--comfy-input-bg,#222);border:1px dashed var(--border-color,#555);opacity:.5}
.m2chat-audio.full{border:1px solid #a87fd8;opacity:1}
.m2chat-audio.next{opacity:.9;border-color:#7fa8d8;justify-content:center}
.m2chat-audio.over{outline:2px solid #e6c25a}
.m2chat-audio .name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m2chat-audio .num{font-weight:bold;color:#c9a8f0}
.m2chat-audio .span{opacity:.7;white-space:nowrap}
.m2chat-audio .btn{padding:0 3px;border-radius:4px;background:rgba(0,0,0,.45)}
.m2chat-audio .btn:hover{background:rgba(255,255,255,.18)}
.m2chat-audio .x{background:rgba(120,30,30,.9)}
.m2chat-audio .ed,.m2chat-audio .cut,.m2chat-audio .x{display:none}
.m2chat-audio:hover .ed,.m2chat-audio:hover .cut,.m2chat-audio:hover .x{display:inline}
.m2chat-sound{display:flex;flex-direction:column;align-items:center;justify-content:center;aspect-ratio:3/4;font-size:28px;
  background:#1f1a2a;gap:2px}
.m2chat-sound small{font-size:10px;opacity:.8}
.m2chat-play{position:absolute;left:2px;top:2px;padding:0 5px;font-size:11px;line-height:16px;background:#000a;border:none;
  border-radius:4px;cursor:pointer;color:#eee}
.m2chat-play:hover{background:#2f6b3f}
.m2chat-cut input[type=number]{width:64px;padding:3px;border-radius:6px;font:inherit;color:inherit;
  background:var(--comfy-input-bg,#222);border:1px solid var(--border-color,#444)}
.m2chat-videos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}
.m2chat-video{position:relative;display:flex;align-items:center;gap:5px;min-width:0;height:44px;padding:2px 4px 2px 2px;
  border-radius:5px;cursor:pointer;font-size:10px;background:var(--comfy-input-bg,#222);border:1px dashed var(--border-color,#555);opacity:.5}
.m2chat-video.full{border:1px solid #d8a35a;opacity:1}
.m2chat-video.next{opacity:.9;border-color:#7fa8d8;justify-content:center}
.m2chat-video.over{outline:2px solid #e6c25a}
.m2chat-video video{width:64px;height:38px;object-fit:cover;border-radius:4px;background:#000;flex:none;pointer-events:none}
.m2chat-video .info{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.m2chat-video .line{display:flex;gap:4px;align-items:center;min-width:0}
.m2chat-video .name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m2chat-video .num{font-weight:bold;color:#f0c890}
.m2chat-video .span{opacity:.75;white-space:nowrap}
.m2chat-video .btn{padding:0 3px;border-radius:4px;background:rgba(0,0,0,.45);white-space:nowrap}
.m2chat-video .btn:hover{background:rgba(255,255,255,.18)}
.m2chat-video .btn.off{opacity:.45;text-decoration:line-through}
.m2chat-video .x{background:rgba(120,30,30,.9)}
.m2chat-video .hover{display:none}
.m2chat-video:hover .hover{display:inline}
.m2chat-clip{position:relative;aspect-ratio:3/4;background:#000}
.m2chat-clip video{width:100%;height:100%;object-fit:cover;display:block}
.m2chat-clip small{position:absolute;left:2px;bottom:2px;font-size:10px;padding:0 4px;border-radius:4px;background:rgba(0,0,0,.75)}
.m2chat-viewer-stage video{position:absolute;inset:0;margin:auto;max-width:100%;max-height:100%}
.m2chat-refbar{display:flex;align-items:center;gap:6px;font-size:11px;user-select:none}
.m2chat-refbar .fold{cursor:pointer;padding:1px 6px;border-radius:4px;opacity:.9;background:rgba(255,255,255,.05)}
.m2chat-refbar .fold:hover{opacity:1;background:rgba(255,255,255,.14)}
.m2chat-refbar .fold.closed{opacity:.6}
.m2chat-picker{position:absolute;inset:28px 0 0 0;z-index:5;display:flex;flex-direction:column;gap:6px;padding:8px;
  border-radius:6px;background:var(--comfy-menu-bg,#2a2a2a);border:1px solid var(--border-color,#555)}
.m2chat-picker-grid{flex:1;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));
  grid-auto-rows:max-content;gap:6px;align-content:start}
.m2chat-picker-grid figure{margin:0;cursor:pointer;border-radius:5px;overflow:hidden;background:#111}
.m2chat-picker-grid figure:hover{outline:2px solid #7fa8d8}
.m2chat-picker-grid img{width:100%;aspect-ratio:3/4;object-fit:cover;display:block}
.m2chat-picker-grid figure{position:relative}
.m2chat-folder{display:flex;flex-direction:column;background:#1d2430 !important}
.m2chat-folder-icon{aspect-ratio:3/4;display:flex;align-items:center;justify-content:center;font-size:34px}
.m2chat-trash{position:absolute;top:2px;right:2px;padding:0 4px;font-size:11px;line-height:16px;opacity:0;background:#000a;border:none;border-radius:4px;cursor:pointer}
.m2chat-picker-grid figure:hover .m2chat-trash{opacity:1}
.m2chat-trash:hover{background:#a33}
.m2chat-crumbs{font-size:11px;opacity:.85}
.m2chat-crumb{cursor:pointer;text-decoration:underline}
.m2chat-picker button.danger{background:#a33;color:#fff}
.m2chat-picker-grid figcaption{font-size:9px;padding:1px 3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m2chat-field{display:flex;flex-direction:column;gap:3px;font-size:11px}
.m2chat-field textarea{flex:1;min-height:200px;resize:none;padding:6px;border-radius:6px;font:11px/1.4 monospace;
  color:inherit;background:var(--comfy-input-bg,#222);border:1px solid var(--border-color,#444)}
.m2chat-field input[type=number],.m2chat-picker input[type=text],.m2chat-ref-label,.m2chat-script-tone{padding:4px;border-radius:6px;
  font:inherit;color:inherit;background:var(--comfy-input-bg,#222);border:1px solid var(--border-color,#444)}
.m2chat-viewer{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.92);display:flex;flex-direction:column;
  font:12px/1.4 sans-serif;color:#eee;user-select:none}
.m2chat-viewer-stage{flex:1;position:relative;overflow:hidden;cursor:grab}
.m2chat-viewer-stage.drag{cursor:grabbing}
.m2chat-viewer-stage img{position:absolute;left:0;top:0;transform-origin:0 0;max-width:none;image-rendering:auto}
.m2chat-viewer-bar{display:flex;gap:8px;align-items:center;padding:6px 10px;background:#111}
.m2chat-viewer-bar .cap{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m2chat-viewer-bar button{padding:3px 10px;border-radius:6px;border:1px solid #555;background:#2a2a2a;color:#eee;cursor:pointer}
.m2chat-viewer-bar button.go{background:#2f6b3f;border-color:#5a7}
.m2chat-viewer-nav{position:absolute;top:50%;transform:translateY(-50%);font-size:28px;padding:10px 14px;cursor:pointer;
  background:rgba(0,0,0,.4);border-radius:8px;z-index:1}
.m2chat-viewer-nav:hover{background:rgba(255,255,255,.15)}
.m2chat-zoom{position:absolute;right:2px;bottom:2px;font-size:10px;padding:0 4px;border-radius:4px;background:rgba(0,0,0,.75);
  display:none;cursor:zoom-in}
.m2chat-ref:hover .m2chat-zoom,.m2chat-picker-grid figure:hover .m2chat-zoom{display:block}
.m2chat-ref .m2chat-zoom{bottom:auto;top:16px}
.m2chat-thumbs img,.m2chat-pending-item img{cursor:zoom-in}
`;

function addStyle() {
    if (document.getElementById("m2chat-style")) return;
    const style = document.createElement("style");
    style.id = "m2chat-style";
    style.textContent = STYLE;
    document.head.appendChild(style);
}

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}

// Image viewer (🔍): fit to the window, wheel to zoom at the cursor, drag to move, double click for 100 %,
// ← → between the pictures, Esc or a click outside to close. items: [{url, caption}]; action: {label, run(index)}.
function openViewer(items, start = 0, action = null) {
    if (!items?.length) return;
    let index = Math.max(0, Math.min(start, items.length - 1));
    let scale = 1, fit = 1, x = 0, y = 0;
    const box = el("div", "m2chat-viewer");
    const stage = el("div", "m2chat-viewer-stage");
    const img = el("img");
    img.draggable = false;
    stage.appendChild(img);
    const bar = el("div", "m2chat-viewer-bar");
    const cap = el("span", "cap");
    const zoomEl = el("span", "", "");
    const fitBtn = el("button", "", say("Ajustar", "Fit"));
    const realBtn = el("button", "", "100 %");
    const openBtn = el("button", "", say("Abrir en pestaña", "Open in tab"));
    const closeBtn = el("button", "", "✕");
    bar.append(cap, zoomEl, fitBtn, realBtn, openBtn);
    let useBtn = null;
    if (action) {
        useBtn = el("button", "go", action.label);
        bar.appendChild(useBtn);
    }
    bar.appendChild(closeBtn);
    const prev = el("div", "m2chat-viewer-nav", "‹");
    const next = el("div", "m2chat-viewer-nav", "›");
    prev.style.left = "10px";
    next.style.right = "10px";
    if (items.length > 1) stage.append(prev, next);
    box.append(stage, bar);

    const apply = () => {
        img.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
        zoomEl.textContent = `${Math.round(scale * 100)} %`;
    };
    const fitNow = () => {
        const w = img.naturalWidth || 1, h = img.naturalHeight || 1;
        const sw = stage.clientWidth, sh = stage.clientHeight;
        fit = Math.min(sw / w, sh / h, 1);
        scale = fit;
        x = (sw - w * scale) / 2;
        y = (sh - h * scale) / 2;
        apply();
    };
    const zoomAt = (factor, cx, cy) => {
        const s = Math.max(Math.min(fit, 0.1), Math.min(scale * factor, 8));
        x = cx - (cx - x) * (s / scale);
        y = cy - (cy - y) * (s / scale);
        scale = s;
        apply();
    };
    const show = () => {
        const item = items[index];
        cap.textContent = (items.length > 1 ? `${index + 1}/${items.length} · ` : "") + (item.caption || "");
        img.onload = () => {
            cap.textContent += ` · ${img.naturalWidth}×${img.naturalHeight}`;
            fitNow();
        };
        img.src = item.url;
        prev.style.visibility = index > 0 ? "" : "hidden";
        next.style.visibility = index < items.length - 1 ? "" : "hidden";
    };
    const go = step => {
        const to = index + step;
        if (to < 0 || to >= items.length) return;
        index = to;
        show();
    };
    const close = presentViewer(box, () => {
        document.removeEventListener("keydown", onKey, true);
        window.removeEventListener("resize", fitNow);
    });
    const onKey = e => {
        if (e.key === "Escape") close();
        else if (e.key === "ArrowLeft") go(-1);
        else if (e.key === "ArrowRight") go(1);
        else if (e.key === "+" || e.key === "=") zoomAt(1.25, stage.clientWidth / 2, stage.clientHeight / 2);
        else if (e.key === "-") zoomAt(0.8, stage.clientWidth / 2, stage.clientHeight / 2);
        else if (e.key === "0") fitNow();
        else return;
        e.preventDefault();
        e.stopPropagation();
    };
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", fitNow);
    stage.addEventListener("wheel", e => {
        e.preventDefault();
        e.stopPropagation();
        const r = stage.getBoundingClientRect();
        zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    }, {passive: false});
    let drag = null, moved = false;
    stage.addEventListener("pointerdown", e => {
        if (e.target === prev || e.target === next) return;
        drag = {sx: e.clientX, sy: e.clientY, x, y};
        moved = false;
        stage.classList.add("drag");
        stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener("pointermove", e => {
        if (!drag) return;
        if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 3) moved = true;
        x = drag.x + e.clientX - drag.sx;
        y = drag.y + e.clientY - drag.sy;
        apply();
    });
    stage.addEventListener("pointerup", e => {
        const wasDrag = drag;
        drag = null;
        stage.classList.remove("drag");
        // A plain click outside the picture closes the viewer.
        if (wasDrag && !moved && e.target === stage) close();
    });
    stage.addEventListener("dblclick", e => {
        const r = stage.getBoundingClientRect();
        if (Math.abs(scale - 1) < 0.01) fitNow();
        else zoomAt(1 / scale, e.clientX - r.left, e.clientY - r.top);
    });
    prev.onclick = e => { e.stopPropagation(); go(-1); };
    next.onclick = e => { e.stopPropagation(); go(1); };
    fitBtn.onclick = fitNow;
    realBtn.onclick = () => zoomAt(1 / scale, stage.clientWidth / 2, stage.clientHeight / 2);
    openBtn.onclick = () => window.open(items[index].url, "_blank");
    closeBtn.onclick = close;
    if (useBtn) useBtn.onclick = () => { close(); action.run(index); };
    show();
}

function zoomButton(open) {
    const z = el("span", "m2chat-zoom", "🔍");
    z.title = say("Ver en grande", "View large");
    z.onclick = e => {
        e.stopPropagation();
        open();
    };
    return z;
}

function readState(node) {
    try {
        const data = JSON.parse(node.m2chat.stateWidget?.value || "{}");
        return {messages: Array.isArray(data.messages) ? data.messages : [], chosen: data.chosen || "", go: !!data.go,
                archive: Array.isArray(data.archive) ? data.archive : [], seen: Array.isArray(data.seen) ? data.seen : [],
                cont: !!data.cont, used: data.used && typeof data.used === "object" ? data.used : null,
                sequence: Array.isArray(data.sequence) ? data.sequence : [],
                name: typeof data.name === "string" ? data.name : "",
                id: typeof data.id === "string" ? data.id : "", keep: !!data.keep};
    } catch {
        return {messages: [], chosen: "", go: false, archive: [], seen: [], cont: false, used: null, sequence: [], name: "",
                id: "", keep: false};
    }
}

function writeState(node, state) {
    node.tm2?.dirty();
    const w = node.m2chat.stateWidget;
    if (!w) return;
    w.value = JSON.stringify({messages: state.messages || [], chosen: state.chosen || "", go: !!state.go,
                              archive: state.archive || [], seen: state.seen || [], cont: !!state.cont,
                              used: state.used || null, sequence: state.sequence || [], name: state.name || "",
                              id: state.id || "", keep: !!state.keep});
    w.callback?.(w.value);
    node.graph?.setDirtyCanvas?.(true, false);
}

function widget(node, name) {
    return node.widgets?.find(w => w.name === name);
}

function hideWidget(w) {
    if (!w) return;
    w.hidden = true;
    w.computeSize = () => [0, -4];
    if (w.element) w.element.style.display = "none";

    w.options = {...(w.options || {}), hidden: true};
}

async function post(node, action, text = "", images = undefined, extra = {}) {
    const system = widget(node, "system_prompt")?.value;
    const systemPreset = widget(node, "system_preset")?.value;
    const reasoning = widget(node, "reasoning")?.value;
    const saver = widget(node, "saver")?.value;
    const directorCraft = widget(node, "director_craft")?.value;
    const sendVideo = widget(node, "send_video")?.value;
    const references = node.m2chat.full ? readRefs(node) : undefined;
    const audioRefs = node.m2chat.full && widget(node, "audio_refs") ? readAudios(node) : undefined;
    const videoRefs = node.m2chat.full && widget(node, "video_refs") ? readVideos(node) : undefined;
    const script = node.m2chat.full && widget(node, "script") ? readScript(node) : undefined;
    try {
        const r = await api.fetchApi("/directorchat/action", {
            method: "POST", headers: {"Content-Type": "application/json"},
            body: JSON.stringify({node: node.m2chat.execId, action, text, system, system_preset: systemPreset, director_craft: directorCraft, send_video: sendVideo, reasoning, saver, images, references, script,
                                  audio_refs: audioRefs, video_refs: videoRefs, ...extra}),
        });
        const data = await r.json();
        if (!data.ok) setStatus(node, "idle", data.error || "the chat is not running");
        return !!data.ok;
    } catch (error) {
        setStatus(node, "idle", String(error));
        return false;
    }
}

async function queueRun(node) {
    try {
        await node.tm2.flush();
        const accepted = await app.queuePrompt(0, 1);
        if (accepted === false) throw new Error("ComfyUI could not queue this run. Check the highlighted nodes and try again.");
    } catch (error) {
        node.m2chat.note = String(error);
        setStatus(node,"idle",String(error));
        stopChain(node, String(error));
        node.tm2.warn(String(error));
    }
}

function setStatus(node, status, note = "") {
    const ui = node.m2chat;
    ui.status = status;
    const text = {
        waiting: "● Live: the workflow is waiting for you. Write, or press Use on a prompt.",
        thinking: "● The LLM is writing…",
        done: "✓ Prompt sent. The workflow continues.",
        stopped: "Chat stopped.",
        idle: "Ready · Chat, Prompt or Use will start the workflow.",
        queued: ui.previewing ? "▶ Rendering the take." : "▶ Workflow queued.",
    }[status] || status;
    const live = status === "waiting" || status === "thinking";
    const fresh = ui.newPictures?.length ? ` · new: ${ui.newPictures.map(n => `Picture ${n}`).join(", ")}` : "";
    const pictures = ui.full ? (fresh ? ` ·${fresh.slice(2)}` : "")
        : live && ui.pictures != null
            ? ` · 📷 ${ui.pictures} picture(s) in this run (to change them: Stop, then send again)` : "";
    const chain = !ui.chain ? "" : (ui.chain.step > ui.chain.total ? " · ▶ Auto final check"
        : ` · ▶ Auto ${ui.chain.step}/${ui.chain.total}`) + (ui.chain?.review ? " · review" : "")
        + (ui.chain?.retry ? ` · retry ${ui.chain.retry}` : "");
    ui.statusEl.textContent = (note ? `${text} (${note})` : text) + pictures + chain;
    ui.statusEl.className = "m2chat-status" + (status === "waiting" ? " live" : status === "thinking" ? " busy" : "");
    const busy = status === "thinking";
    ui.send.disabled = busy;
    if (ui.sendClip) ui.sendClip.disabled = busy || !node.tm2?.canContinue();
    ui.fresh.disabled = busy;
    ui.saved.disabled = busy || ui.saved.options.length < 2;
    ui.purge.disabled = ui.saved.options.length < 2;
    ui.stop.style.display = status === "waiting" || status === "thinking" || ui.chain ? "" : "none";
    for (const b of ui.log.querySelectorAll("button.use")) b.disabled = busy || b.dataset.stale === "true" ||
        (b.classList.contains("cont") && !node.tm2?.canContinue());
}

// Under each reply: did the LLM reason, how many tokens, and the cost when the provider tells it (OpenRouter does).
function usageLine(usage) {
    const n = value => Number(value).toLocaleString();
    const parts = [usage.reasoned
        ? "🧠 " + say("razonó", "reasoned") + (usage.reasoning ? ` · ${n(usage.reasoning)} tokens` : "")
        : say("sin razonamiento", "no reasoning")];
    if (usage.in != null || usage.out != null) {
        parts.push(`${n(usage.in ?? 0)}` + (usage.cached ? ` (${n(usage.cached)} ${say("en caché", "cached")})` : "")
                   + ` → ${n(usage.out ?? 0)} tokens`);
    }
    if (usage.cost != null) parts.push("$" + (usage.cost < 0.01 ? Number(usage.cost).toFixed(4) : Number(usage.cost).toFixed(3)));
    const line = el("div", "m2chat-usage", parts.join(" · "));
    line.title = say("Lo que costó esta respuesta: tokens enviados → recibidos (los de razonamiento van incluidos en los "
                     + "recibidos). El costo solo aparece si el proveedor lo informa.",
                     "What this reply cost: tokens sent → received (reasoning tokens are part of the received ones). "
                     + "The cost shows only when the provider reports it.");
    return line;
}

// ---- Keep this chat's images (Settings, per chat, off by default) ----
// Attachments and clip frames live in input/director_chat, emptied each time ComfyUI starts. A chat with Keep on
// copies them to input/director_chat_kept/<chat id> (JPEG, 1024 px): they stay until the chat is deleted, and the
// export carries them. Only their names are in the chat (and so in the workflow), never the images themselves.
const KEPT_FOLDER = "director_chat_kept";

function newChatId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

async function keptCall(body) {
    const r = await api.fetchApi("/directorchat/kept", {method: "POST", headers: {"Content-Type": "application/json"},
                                                       body: JSON.stringify(body)});
    const data = await r.json();
    if (!data.ok) throw new Error(data.error || "kept images");
    return data;
}

function unkept(messages) {
    const names = [];
    for (const m of messages) for (const image of m.images || []) {
        if ((image.subfolder || "director_chat") === "director_chat") names.push(image.name);
    }
    return names;
}

async function keepPass(node) {
    const ui = node.m2chat;
    let state = readState(node);
    if (!state.keep || ui.keeping) return;
    ui.keepTried = ui.keepTried || new Set();
    const names = unkept(state.messages).filter(name => !ui.keepTried.has(name));
    if (!names.length) return;
    if (!state.id) { state.id = newChatId(); writeState(node, state); }
    ui.keeping = true;
    try {
        const {kept} = await keptCall({action: "keep", chat_id: state.id, names});
        names.forEach(name => ui.keepTried.add(name));  // a file already gone is not asked for again
        state = readState(node);  // the chat may have moved on meanwhile
        let changed = false;
        for (const m of state.messages) {
            m.images = (m.images || []).map(image => {
                const next = (image.subfolder || "director_chat") === "director_chat" && kept[image.name];
                if (next) changed = true;
                return next ? {...image, ...next} : image;
            });
        }
        if (changed) {
            writeState(node, state);
            render(node);
            if (ui.status === "waiting") await post(node, "replace", JSON.stringify({messages: state.messages, chosen: state.chosen || ""}));
        }
    } catch (error) {
        setStatus(node, ui.status, say(`imágenes: ${error.message || error}`, `images: ${error.message || error}`));
    } finally {
        ui.keeping = false;
    }
}

function setKeep(node, on) {
    const state = readState(node);
    state.keep = !!on;
    if (on && !state.id) state.id = newChatId();
    writeState(node, state);
    node.m2chat.keepTried = new Set();
    if (on) keepPass(node);
}

function render(node) {
    const ui = node.m2chat;
    const state = readState(node);
    if (ui.keepEl) ui.keepEl.checked = state.keep;
    if (state.keep) setTimeout(() => keepPass(node), 0);
    const current = state.messages.length || state.name ? `▸ ${chatName(state)}` : say("▸ Chat nuevo", "▸ New chat");
    ui.saved.replaceChildren(el("option", "", state.archive.length
        ? `${current} · ${say("anteriores", "previous")} (${state.archive.length})` : current));
    if (ui.rename) ui.rename.title = say(`Renombrar este chat (${chatName(state)})`, `Rename this chat (${chatName(state)})`);
    ui.saved.options[0].value = "";
    state.archive.forEach((chat, index) => {
        const option = el("option", "", `${chatName(chat) || chat.title || "(empty)"} · ${(chat.messages || []).length} msg`);
        option.value = String(index);
        ui.saved.appendChild(option);
    });
    ui.saved.value = "";
    ui.saved.disabled = !state.archive.length;
    ui.saved.title = say("El chat abierto; despliega para abrir uno anterior (el actual se guarda en la lista).",
                         "The open chat; open the list to go to a previous one (the current one is kept in the list).");
    const atBottom = ui.log.scrollHeight - ui.log.scrollTop - ui.log.clientHeight < 40;
    ui.log.replaceChildren();
    if (!state.messages.length) {
        ui.log.appendChild(el("div", "m2chat-empty", "Write your idea below. Ask for the prompt when it is ready."));
    }
    const cards = node.tm2?.cards(state) ?? cardView(null, state);
    state.messages.forEach((message, at) => {
        const bubble = el("div", `m2chat-msg ${message.role}${message.error ? " error" : ""}`);
        if (message.images?.length) {
            const strip = el("div", "m2chat-thumbs");
            const shown = message.images.map(image => ({
                url: api.apiURL(`/view?${new URLSearchParams({filename: image.name,
                    subfolder: image.subfolder || "director_chat", type: "input"})}`),
                caption: image.name}));
            shown.forEach((item, at) => {
                const img = el("img");
                img.src = item.url;
                img.title = `${item.caption}\n${say("Clic para verla en grande", "Click to view it large")}`;
                img.onclick = () => openViewer(shown, at);
                strip.appendChild(img);
            });
            bubble.appendChild(strip);
        }
        if (message.text) bubble.appendChild(el("div", "", message.error ? `⚠ ${message.text}` : message.text));
        (message.prompts || []).forEach((prompt, index) => {
            const info = cards.get(message)[index];
            const choice = info.turn ? {turn:info.turn, option:index, origin:info.origin} : null;
            const stale = info.stale || (node.tm2 && !node.tm2.eligible(info.origin));
            const card = el("div", "m2chat-card" + (info.selected ? " chosen" : "") + (message.closed ? " closed" : ""));
            const body = el("textarea", "m2chat-card-text");
            body.value = prompt;
            body.rows = 10;
            body.addEventListener("input", () => {
                const state = readState(node);
                const item = state.messages[Number(body.dataset.message)];
                if (item?.prompts) {
                    item.prompts[index] = body.value;
                    if (info.turn) item.tm2Edited = true;
                    writeState(node, state);
                }
            });
            body.dataset.message = at;
            // The console keeps the full text editable even when a chat stage has closed.

            body.title = "You can edit the prompt before using it.";
            const bar = el("div", "m2chat-card-bar");
            const chosen = info.selected ? " · " + info.selected : "";
            const clip = Number(message.clips?.[index] || 0);
            bar.appendChild(el("span", "", info.label + chosen));
            const actions = el("div", "m2chat-row");
            const follow = node.tm2?.continuing();
            if (ui.full && ui.bin) {  // Continue on the left, Use (the main action) always on the right
                const cont = el("button", "use cont" + (follow ? " main" : ""), "Continue ⤳");
                cont.title = "Send this prompt as a continuation: the clip starts where the selected source take ended.";
                cont.onclick = () => usePrompt(node, body.value.trim(), true, clip, choice);
                actions.appendChild(cont);
            }
            const use = el("button", "use", "Use ▶");
            use.title = "Start a fresh shot (Cut) as a take of the selected scene.";
            use.onclick = () => usePrompt(node, body.value.trim(), false, clip, choice);
            actions.appendChild(use);
            bar.appendChild(actions);
            previewCard(card, body, bar, info.origin, stale);
            bubble.appendChild(card);
        });
        if (message.usage) bubble.appendChild(usageLine(message.usage));
        ui.log.appendChild(bubble);
        if (message.stage_end) ui.log.appendChild(el("div", "m2chat-stage", say("── etapa cerrada ──", "── stage closed ──")));
    });
    if (atBottom || ui.forceBottom) ui.log.scrollTop = ui.log.scrollHeight;
    ui.forceBottom = false;
    if (ui.full) {
        syncTools(node);
        renderRefs(node);
        renderVideos(node);
        renderAudios(node);
        renderScript(node);
    }
    setStatus(node, ui.status, ui.note);
}

// Images attached in the chat go to ComfyUI/input/h3_chat; the message keeps their names.
async function uploadAttachments(node) {
    const ui = node.m2chat;
    const images = [];
    for (const item of ui.pending) {
        if (item.uploaded) {
            images.push(item.uploaded);
            continue;
        }
        const form = new FormData();
        form.append("image", item.file, item.file.name);
        form.append("subfolder", "director_chat");
        form.append("type", "input");
        const r = await api.fetchApi("/upload/image", {method: "POST", body: form});
        if (r.status !== 200) throw new Error(`could not upload ${item.file.name} (${r.status})`);
        const data = await r.json();
        item.uploaded = {name: data.name, subfolder: "director_chat"};
        images.push(item.uploaded);
    }
    return images;
}

function addAttachments(node, files) {
    const ui = node.m2chat;
    if (!ui.full) return;
    let n = 0;
    for (const file of files || []) {
        if (!file?.type?.startsWith("image/") || ui.pending.length >= 8) continue;
        const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "");
        const named = new File([file], `chat_${Date.now()}_${n++}.${ext}`, {type: file.type});
        ui.pending.push({file: named, url: URL.createObjectURL(named)});
    }
    renderPending(node);
}

function renderPending(node) {
    const ui = node.m2chat;
    ui.pendingEl.replaceChildren();
    ui.pendingEl.style.display = ui.pending.length ? "" : "none";
    ui.pending.forEach((item, index) => {
        const box = el("div", "m2chat-pending-item");
        const img = el("img");
        img.src = item.url;
        img.title = say("Clic para verla en grande", "Click to view it large");
        img.onclick = () => openViewer(ui.pending.map(p => ({url: p.url, caption: p.file.name})), index);
        const remove = el("button", "quiet", "✕");
        remove.title = "Remove this image.";
        remove.onclick = () => {
            URL.revokeObjectURL(item.url);
            ui.pending.splice(index, 1);
            renderPending(node);
        };
        box.append(img, remove);
        ui.pendingEl.appendChild(box);
    });
}

function clearPending(node) {
    const ui = node.m2chat;
    for (const item of ui.pending) URL.revokeObjectURL(item.url);
    ui.pending = [];
    renderPending(node);
}

// Export folders are independent of the native working project.
function binName(node) {
    return node.properties?.tm2_export || "Films/Clip_Bin";
}

// mode: the button pressed: "chat" (words only), "prompt" (a new scene), "continue" (Continuar: the next clip)
async function sendMessage(node, continuous = false, chain = null, mode = null) {
    const ui = node.m2chat;
    if (!chain && !node.tm2.ready(continuous === true)) return;
    if (widget(node,"wait_for_chat")?.value === false && ui.status !== "waiting") {
        node.tm2.warn("Turn on Wait for the chat in Settings to talk or draft. Paste prompt or use a saved card to render directly.");
        return;
    }
    let text = ui.input.value.trim();
    if (chain && (ui.status === "thinking" || ui.uploading)) return;
    if ((!text && !ui.pending.length && !continuous && !chain) || ui.status === "thinking" || ui.uploading) return;
    const origin = (mode === "prompt" || mode === "continue") && !chain ? node.tm2.promptOrigin() : null;
    ui.pendingCard = ui.pendingTurn = null;
    if (chain && !continuous) text = `▶ Auto ${chain.step}/${chain.total}` + (text ? ` · ${text}` : "");  // the opening, or Simple's next clip
    let frames = null;
    let clipImages = [];
    if (continuous) {
        const bin = binName(node);
        if (!bin) {
            if (continuous !== "try") {
                setStatus(node, ui.status, "Choose a previous take before continuing.");
                return;
            }
        }
        ui.uploading = true;
        setStatus(node, ui.status, "Reading the selected take…");
        try {
            const selected = await node.tm2.source();
            ui.sourceBin = selected;
            const r = await api.fetchApi("/directorchat/clip_frames", {
                method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({bin_name: selected, review: !!chain?.review,
                                                                                         video: !!widget(node, "send_video")?.value})});
            const data = await r.json();
            if (!data.ok) throw new Error(data.error || "could not read the last clip");
            if (chain && chain.clip && data.clip === chain.clip) {
                throw new Error(SPANISH ? `no llegó un clip nuevo al selected take (el último sigue siendo ${data.clip})`
                                        : `no new clip reached the selected take (the newest is still ${data.clip})`);
            }
            if (chain) chain.clip = data.clip;
            clipImages = data.images;
            frames = {clip: data.clip, times: data.times};
            if (data.video) frames.video = data.video;
            if (data.video_error) setStatus(node, ui.status, `video: ${data.video_error} (frames only)`);
        } catch (error) {
            if (chain) {
                ui.uploading = false;
                stopChain(node, error.message || String(error));
                return;
            }
            if (continuous !== "try") {
                setStatus(node, ui.status, `🎞: ${error.message || error}`);
                return;
            }  // writing a clip: without a clip to look at, it is asked as a normal message
        } finally {
            ui.uploading = false;
        }
        text = chain ? (chain.step > chain.total ? "▶ Auto · final check" : `▶ Auto ${chain.step}/${chain.total}`)
                + (chain.retry ? ` · retry ${chain.retry}` : "") + (text ? ` · ${text}` : "")
            : text || SAY.fromClip;  // (a "try" without frames keeps its own text)
    }
    ui.forceBottom = true;
    let images = [];
    if (ui.pending.length) {
        ui.uploading = true;
        try {
            images = await uploadAttachments(node);
        } catch (error) {
            setStatus(node, ui.status, String(error.message || error));
            return;
        } finally {
            ui.uploading = false;
        }
    }
    images = images.concat(clipImages);  // the clip's frames always come last
    if (ui.status === "waiting") {
        try { await node.tm2.flush(); }
        catch (error) { node.tm2.warn(String(error)); return; }
        const extra = frames ? {frames} : {};
        if (mode && !chain) extra.mode = mode;
        if (chain) {
            extra.auto = {step: chain.step, total: chain.total, review: chain.review, retry: chain.retry,
                          bin: ui.sourceBin || binName(node), clip: chain.clip, fresh: !!chain.fresh,
                          opening: !!chain.fresh && chain.step === 2};
            chain.phase = "asking";
            chain.thought = false;
        }
        if (origin) ui.pendingTurn = {origin, at:readState(node).messages.length, text};
        if (await post(node, "send", text, images, extra)) {
            ui.input.value = "";
            clearPending(node);
        } else {
            ui.pendingTurn = null;
            if (chain) stopChain(node, SPANISH ? "no se pudo enviar el mensaje" : "the message could not be sent");
        }
        return;
    }
    clearPending(node);
    await queueWithMessage(node, text, images, frames, mode, origin);
}

// Send 🎞 with Auto N: the chat writes N clips alone. Each turn it looks at the newest selected take clip, writes the next
// prompt (always carrying on without a cut) and sends it; when the run ends the next run starts and it goes again.
function autoCount(node) {
    const n = parseInt(node.m2chat.autoEl?.value, 10);
    return Number.isFinite(n) ? Math.max(0, Math.min(AUTO_MAX, n)) : 0;
}

// fresh: started with ✦ Prompt: the first clip is a new scene, the others continue it. Otherwise (🎞 Continuar)
// every clip continues the newest selected take clip.
function startChain(node, fresh = false) {
    const ui = node.m2chat;
    if (!node.tm2.ready(!fresh)) return;
    if (widget(node,"wait_for_chat")?.value === false && ui.status !== "waiting") {
        node.tm2.warn("Turn on Wait for the chat in Settings to use Auto.");
        return;
    }
    if (ui.chain || ui.status === "thinking" || ui.uploading) return;
    const total = autoCount(node);
    if (!total) { sendMessage(node, !fresh, null, fresh ? "prompt" : "continue"); return; }
    if (ui.bin && !binName(node)) {
        setStatus(node, ui.status, "Choose a previous take before continuing.");
        return;
    }
    ui.chain = {step: 1, total, clip: null, phase: "next", thought: false, review: !!ui.reviewEl?.checked, retry: 0,
                redo: false, fresh};
    if (ui.status === "waiting") {
        sendMessage(node, !fresh, ui.chain);
    } else {
        setStatus(node, "queued");
        queueRun(node);  // the run starts, the chat waits, and the first auto turn is sent from there
    }
}

function stopChain(node, why = "") {
    const ui = node.m2chat;
    if (!ui.chain) return;
    ui.chain = null;
    setStatus(node, ui.status, (SPANISH ? "auto detenido" : "auto stopped") + (why ? `: ${why}` : ""));
}

function chainState(node, status, messages = []) {
    const ui = node.m2chat;
    const chain = ui.chain;
    if (!chain) return;
    if (status === "stopped") return stopChain(node);
    if (status === "thinking" && chain.phase === "asking") chain.thought = true;
    else if (status === "done" && chain.phase === "asking") {
        chain.phase = "running";
        const last = [...messages].reverse().find(m => m.role === "assistant" && m.prompts?.length);
        chain.redo = last?.review?.verdict === "redo";  // the clip was rejected: this part is made again
        if (last) recordUse(node, last.prompts[0], ui.bin && !(chain.fresh && chain.step === 1));  // the opening is a new scene
    }
    else if (status === "waiting" && chain.phase === "next") {
        chain.phase = "sending";
        const opening = chain.fresh && chain.step === 1 && !chain.retry;  // Prompt + Auto: no clip to look at yet
        setTimeout(() => { if (ui.chain === chain) sendMessage(node, ui.bin && !opening, chain); }, 300);
    } else if (status === "waiting" && chain.phase === "asking" && chain.thought) {
        const last = messages[messages.length - 1];  // the LLM's answer: done follows, unless it failed
        const said = String(last?.text || "");
        if (last?.role === "assistant" && said.startsWith("✓ Auto finished")) {
            ui.chain = null;
            setStatus(node, status, SPANISH ? `auto terminado: ${chain.total} clip(s), revisados` : `auto done: ${chain.total} clip(s), reviewed`);
        } else if (last?.role === "assistant" && (last.error || said.startsWith("■ Auto stopped"))) {
            stopChain(node, said.startsWith("■ Auto stopped: ") ? said.slice(16) :
                (SPANISH ? "el LLM no escribió un prompt" : "the LLM wrote no prompt"));
        }
    }
}

async function queueWithMessage(node, text, images = [], frames = null, mode = null, origin = null) {
    const ui = node.m2chat;
    const state = readState(node);
    const message = images.length ? {role: "user", text, images} : {role: "user", text};
    if (frames && images.length) message.frames = frames;
    if (mode) message.mode = mode;
    if (origin) message.tm2Scene = origin;
    state.messages.push(message);
    state.go = false;
    writeState(node, state);
    ui.input.value = "";
    ui.status = "queued";
    ui.note = "";
    render(node);
    await queueRun(node);
}

// The prompts actually sent on (Use, Continue or Auto), in order: saved with the chat and in its export.
function recordUse(node, text, cont) {
    const state = readState(node);
    state.sequence.push({prompt: text, continue: !!cont, at: new Date().toISOString()});
    writeState(node, state);
}

async function usePrompt(node, text, cont = false, clip = 0, choice = null) {
    if (!text) return;
    const ui = node.m2chat;
    if (!node.tm2?.ready(cont)) return;
    if (choice?.origin && !node.tm2.eligible(choice.origin)) {
        node.tm2.warn("That card belongs to a different scene, source, timing or reference setup. Open its scene or paste it here.");
        return;
    }
    if (/^\s*-{3,}\s*$/m.test(text)) {
        node.tm2.warn("Remove the standalone --- separator. One card renders one scene.");
        return;
    }
    ui.pendingCard = choice;
    recordUse(node, text, cont);
    if (ui.status === "waiting") {
        const state = readState(node);
        state.cont = cont;
        writeState(node, state);
        try { await node.tm2.flush(); }
        catch (error) { node.tm2.warn(String(error)); return; }
        await post(node, "use", text, undefined, {continue: cont, clip});
        return;
    }
    if (ui.full && clip) markClip(node, clip, true);  // the run starts now: the clip is done
    const state = readState(node);
    state.chosen = text;
    state.cont = cont;
    state.used = {continue: cont};  // told to the LLM on the next message
    state.go = true;
    writeState(node, state);
    ui.status = "queued";
    ui.note = "with the chosen prompt";
    render(node);
    await queueRun(node);
    // The film snapshot always saves go=false. Clear the one-shot UI flag without
    // scheduling a redundant save that could race selected take's completion event.
    const widget = ui.stateWidget;
    if (widget && readState(node).go) widget.value = JSON.stringify({...readState(node),go:false});
}

const MAX_SAVED = Number.MAX_SAFE_INTEGER;

const CHAT_NAME_MAX = 60;

function chatName(chat) {  // the name you gave the chat, or its first words
    return (chat?.name || "").trim() || title(chat?.messages || []);
}

function title(messages) {
    const first = messages.find(m => m.role === "user")?.text || "(empty)";
    const short = first.replace(/\s+/g, " ").trim();
    return short.length > 48 ? short.slice(0, 47) + "…" : short;
}

// Puts `next` in place of the current chat; the current one (if it has messages) is saved at the top of the list.
async function swapChat(node, next, archive) {
    node.m2chat.pendingTurn = null;
    const state = readState(node);
    if (state.messages.length && node.m2chat.keepChats) {
        archive.unshift({title: chatName(state), name: state.name || "", messages: state.messages,
                         chosen: state.chosen, sequence: state.sequence, id: state.id || "", keep: !!state.keep});
    }
    const waiting = node.m2chat.status === "waiting";
    node.m2chat.keepTried = new Set();
    writeState(node, {messages: next.messages, chosen: next.chosen || "", go: false, archive: archive.slice(0, MAX_SAVED),
                      seen: state.seen, cont: false, used: null, sequence: next.sequence || [], name: next.name || "",
                      id: next.id || "", keep: !!next.keep});
    render(node);
    if (waiting) await post(node, "replace", JSON.stringify({messages: next.messages, chosen: next.chosen || ""}));
}

// 🧹 Close stage: the prompts so far reach the LLM as one line each; the conversation stays as context
async function closeStage(node) {
    const ui = node.m2chat;
    if (ui.status === "thinking") return;
    const state = readState(node);
    const open = state.messages.filter(m => m.role === "assistant" && m.prompts?.length && !m.closed);
    if (!open.length) {
        setStatus(node, ui.status, say("🧹 no hay prompts nuevos que cerrar", "🧹 no new prompts to close"));
        return;
    }
    open.forEach(m => { m.closed = true; });
    state.messages[state.messages.length - 1].stage_end = true;  // the divider, and a new stage after it
    writeState(node, state);
    ui.forceBottom = true;
    render(node);
    if (ui.status === "waiting") await post(node, "replace", JSON.stringify({messages: state.messages, chosen: state.chosen || ""}));
    setStatus(node, ui.status, say(`🧹 etapa cerrada: ${open.length} respuesta(s) con prompts`, `🧹 stage closed: ${open.length} reply(ies) with prompts`));
}

function newChat(node) {
    const ui = node.m2chat;
    if (ui.status === "thinking") return;
    if (!readState(node).messages.length) return;
    if (!ui.keepChats && ui.fresh.dataset.armed !== "1") {  // Simple: New chat erases, so it asks once
        ui.fresh.dataset.armed = "1";
        ui.fresh.textContent = "Erase chat?";
        setTimeout(() => { ui.fresh.dataset.armed = ""; ui.fresh.textContent = "New chat"; }, 3000);
        return;
    }
    ui.fresh.dataset.armed = "";
    ui.fresh.textContent = "New chat";
    swapChat(node, {messages: [], chosen: ""}, ui.keepChats ? readState(node).archive : []);
}

function openSaved(node, index) {
    if (node.m2chat.status === "thinking") return;
    const archive = readState(node).archive;
    const [saved] = archive.splice(index, 1);
    if (saved) swapChat(node, {messages: saved.messages || [], chosen: saved.chosen || "", sequence: saved.sequence || [],
                               name: saved.name || "", id: saved.id || "", keep: !!saved.keep}, archive);
}

// ---- Export / import: the whole chat as a .json file, to load it again in any workflow ----
const EXPORT_FORMAT = "magi2_prompt_chat";
const EXPORT_SETTINGS = ["system_preset", "system_prompt", "references", "reasoning", "max_tokens", "director_craft",
                         "send_video", "audio_refs", "video_refs", "saver"];

async function exportChat(node) {
    const state = readState(node);
    if (!state.messages.length) return;
    let images = null;
    const kept = state.messages.flatMap(m => m.images || []).filter(i => String(i.subfolder || "").startsWith(KEPT_FOLDER + "/"));
    if (kept.length) {
        try {
            images = (await keptCall({action: "data", items: kept})).images;
        } catch (error) {
            setStatus(node, node.m2chat.status, say(`exportar imágenes: ${error.message || error}`, `export images: ${error.message || error}`));
        }
    }
    const settings = {};
    for (const name of EXPORT_SETTINGS) {
        const w = widget(node, name);
        if (w) settings[name] = w.value;
    }
    if (String(settings.system_preset || "").startsWith(OWN_MARK) && presetTexts[settings.system_preset] !== undefined) {
        settings.system_preset_text = presetTexts[settings.system_preset];  // a saved (★) prompt travels with the chat
    }
    const data = {format: EXPORT_FORMAT, version: 1, saved: new Date().toISOString(), title: chatName(state),
                  name: state.name || "", messages: state.messages, chosen: state.chosen, sequence: state.sequence, settings,
                  id: state.id || "", keep: !!state.keep};
    if (images && Object.keys(images).length) data.images = images;  // Keep on: the chat travels whole
    const stamp = data.saved.slice(0, 16).replace(/[T:]/g, "-");
    const slug = text => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w\- ]+/g, "").trim()
        .replace(/\s+/g, "_").slice(0, 60);
    const name = (state.name || "").trim() && slug(state.name)
        ? `${slug(state.name)}.json`
        : `DirectorChat_${stamp}_${slug(title(state.messages)).slice(0, 40)}.json`;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: "application/json"}));
    link.download = name;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
    setStatus(node, node.m2chat.status, `exported ${name}`);
}

async function importChat(node, file) {
    const ui = node.m2chat;
    if (ui.status === "thinking") return;
    let data;
    try {
        data = JSON.parse(await file.text());
        if (data?.format !== EXPORT_FORMAT || !Array.isArray(data.messages)) throw new Error("not an Director Chat export");
    } catch (error) {
        setStatus(node, ui.status, `import: ${error.message || error}`);
        return;
    }
    const settings = data.settings && typeof data.settings === "object" ? data.settings : {};
    for (const name of EXPORT_SETTINGS) {
        const w = widget(node, name);
        if (!w || !(name in settings)) continue;
        if (name === "system_preset" && Array.isArray(w.options?.values) && !w.options.values.includes(settings[name])) {
            // a saved (★) prompt this ComfyUI does not have: its text comes in as your own (User)
            if (typeof settings.system_preset_text === "string" && settings.system_preset_text.trim()) {
                setWidget(node, "system_preset", "User");
                setWidget(node, "system_prompt", settings.system_preset_text);
                settings.system_prompt = settings.system_preset_text;
            }
            continue;
        }
        if (name === "system_prompt" && settings.system_preset_text && widget(node, "system_preset")?.value === "User"
            && settings.system_prompt === settings.system_preset_text) {
            continue;
        }
        w.value = settings[name];
        w.callback?.(w.value);
    }
    let id = typeof data.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(data.id) ? data.id : "";
    if (data.images && typeof data.images === "object" && Object.keys(data.images).length) {
        try {
            id = id || newChatId();
            const {kept} = await keptCall({action: "restore", chat_id: id, images: data.images});
            for (const m of data.messages) {
                m.images = (m.images || []).map(image => kept[`${image.subfolder}/${image.name}`] || image);
            }
        } catch (error) {
            setStatus(node, ui.status, say(`importar imágenes: ${error.message || error}`, `import images: ${error.message || error}`));
        }
    }
    // the current chat goes to Previous chats (the full chat) and the imported one takes its place
    await swapChat(node, {messages: data.messages, chosen: data.chosen || "", id, keep: !!data.keep && !!id,
                          sequence: Array.isArray(data.sequence) ? data.sequence : [],
                          name: typeof data.name === "string" ? data.name.slice(0, CHAT_NAME_MAX) : ""},
                   ui.keepChats ? readState(node).archive : []);
    if (ui.full) {
        renderRefs(node);
        renderVideos(node);
        renderAudios(node);
        syncSystem(node, true);
    }
    render(node);
    setStatus(node, ui.status, `imported ${file.name}`);
}

// ---- Director Chat (full): tabs, its own reference pictures, settings in the System tab ----
const AUTO_MAX = 20;  // as in prompt_chat.py
const SCRIPT_TAB = false;  // the Script tab (script, ▶ Clip, auto mode) is switched off for now
const FULL_HIDDEN = ["system_prompt", "wait_for_chat", "max_tokens", "reasoning", "skill", "references", "script",
                     "system_preset", "director_craft", "send_video", "audio_refs", "video_refs", "saver"];
const MAX_REFS = 9;
const MAX_AUDIOS = 3;  // Director Chat Reference to Video: ref_audio_1..3 (<Audio 1..3>)
const AUDIO_EXT = /\.(wav|mp3|flac|ogg|m4a|opus|aac)$/i;
const isAudioFile = f => f.type?.startsWith("audio/") || AUDIO_EXT.test(f.name || "");

const MAX_VIDEOS = 2;  // reference videos of the chat (Ref2VA ref_video_1..2)
const VIDEO_MAX = 15;  // seconds: Director Chat reference videos are 2-15 s
const VIDEO_EXT = /\.(mp4|webm|mov|mkv|avi|m4v)$/i;
const isVideoFile = f => f.type?.startsWith("video/") || VIDEO_EXT.test(f.name || "");

function readVideos(node) {
    try {
        const list = JSON.parse(widget(node, "video_refs")?.value || "[]");
        return Array.isArray(list) ? list.filter(r => r && r.name).slice(0, MAX_VIDEOS) : [];
    } catch {
        return [];
    }
}

function writeVideos(node, list) {
    node.tm2?.dirty();
    const w = widget(node, "video_refs");
    if (!w) return;
    w.value = JSON.stringify(list.slice(0, MAX_VIDEOS));
    w.callback?.(w.value);
    node.graph?.setDirtyCanvas?.(true, false);
    renderVideos(node);
    renderAudios(node);
    if (node.tm2) render(node);
}

// Mamad assigns a single reference number to a video and its soundtrack.
function referenceName(node, kind, i) {
    if (node.inputs?.some(p=>p.name === "external_media" && p.link != null)) return kind + " " + (i+1);
    const images = kind === "Picture" ? 0 : readRefs(node).length;
    const videos = kind === "Audio" ? readVideos(node).length : 0;
    return "ref_" + (images + videos + i + 1);
}

function videoSpan(item) {
    const total = item.seconds;
    const start = item.start || 0;
    let end = item.length ? start + item.length : (total ?? start + VIDEO_MAX);
    if (total != null) end = Math.min(end, total);
    return [start, Math.min(end, start + VIDEO_MAX)];
}

async function fillVideoInfo(node) {
    const list = readVideos(node);
    let changed = false;
    for (const item of list) {
        if (item.seconds != null) continue;
        try {
            const q = new URLSearchParams({path: `${item.subfolder ? item.subfolder + "/" : ""}${item.name}`});
            const r = await (await api.fetchApi(`/directorchat/video_info?${q}`)).json();
            if (r.ok) Object.assign(item, {seconds: r.seconds, audio: r.audio, width: r.width, height: r.height});
            else item.seconds = 0;
            changed = true;
        } catch {}
    }
    if (changed) writeVideos(node, list);
}

// A video in large: plays only the part [start, end] in a loop. Esc or ✕ closes.
function openVideoViewer(url, caption, start = 0, end = null) {
    stopSound();
    const box = el("div", "m2chat-viewer");
    const stage = el("div", "m2chat-viewer-stage");
    const video = el("video");
    video.controls = true;
    video.autoplay = true;
    video.src = url;
    stage.appendChild(video);
    const bar = el("div", "m2chat-viewer-bar");
    const cap = el("span", "cap", caption + (end != null ? ` · ${clock(start)}–${clock(end)}` : ""));
    const openBtn = el("button", "", say("Abrir en pestaña", "Open in tab"));
    const closeBtn = el("button", "", "✕");
    bar.append(cap, openBtn, closeBtn);
    box.append(stage, bar);
    video.addEventListener("loadedmetadata", () => { try { video.currentTime = start; } catch {} });
    video.addEventListener("timeupdate", () => {
        if (end != null && video.currentTime >= end) video.currentTime = start;
        if (video.currentTime < start - 0.3) video.currentTime = start;
    });
    const close = presentViewer(box, () => {
        document.removeEventListener("keydown", onKey, true);
        video.pause();
    });
    const onKey = e => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    };
    document.addEventListener("keydown", onKey, true);
    stage.addEventListener("click", e => { if (e.target === stage) close(); });
    openBtn.onclick = () => window.open(url, "_blank");
    closeBtn.onclick = close;
}

function renderVideos(node) {
    const ui = node.m2chat;
    if (!ui.videosEl) return;
    if (!widget(node, "video_refs")) { ui.videosEl.dataset.off = "1"; ui.videosEl.style.display = "none"; return; }
    const list = readVideos(node);
    ui.videosEl.replaceChildren();
    for (let i = 0; i < MAX_VIDEOS; i++) {
        const item = list[i];
        const slot = el("div", "m2chat-video" + (item ? " full" : i === list.length ? " next" : ""));
        if (item) {
            const path = `${item.subfolder ? item.subfolder + "/" : ""}${item.name}`;
            const [start, end] = videoSpan(item);
            const thumb = el("video");
            thumb.muted = true;
            thumb.preload = "metadata";
            thumb.src = `${inputUrl(item)}#t=${Math.max(0.1, start)}`;
            const info = el("div", "info");
            const top = el("div", "line");
            const bottom = el("div", "line");
            const view = el("span", "btn", "▶");
            view.title = say("Ver la parte que se usa", "Watch the part that is used");
            view.onclick = e => { e.stopPropagation(); openVideoViewer(inputUrl(item), `Video ${i + 1} · ${path}`, start, end); };
            const sound = el("span", "btn" + (item.sound === false || !item.audio ? " off" : ""),
                             item.sound !== false && item.audio ? "🔊 On" : "🔇");
            sound.title = !item.audio
                ? say("Este video no tiene sonido.", "This video has no sound.")
                : item.sound === false
                    ? say("Su sonido no va con él. Clic para enviarlo (como <Audio N>, antes de los samples).",
                          "Include the sound in this video reference.")
                    : say("Su sonido va con él (video_audio). Clic para quitarlo.",
                          "This video includes its sound. Click to mute it.");
            sound.onclick = e => {
                e.stopPropagation();
                if (!item.audio) return;
                const current = readVideos(node);
                current[i] = {...current[i], sound: current[i].sound === false};
                writeVideos(node, current);
            };
            const ed = el("span", "btn hover", "✎");
            ed.title = say("Etiqueta para el LLM: baile, movimiento de cámara, la escena…",
                           "Label for the LLM: dance, camera move, the scene…");
            ed.onclick = e => { e.stopPropagation(); editVideoLabel(node, i); };
            const scissors = el("span", "btn hover", "✂");
            scissors.title = say(`Elegir qué parte se usa (máx. ${VIDEO_MAX} s)`, `Choose the part that is used (${VIDEO_MAX} s at most)`);
            scissors.onclick = e => { e.stopPropagation(); editVideoCut(node, i); };
            const toSample = el("span", "btn hover", "→🔉");
            toSample.title = say("Sacar su sonido (la parte elegida) a un slot de Audio, como un archivo .wav junto al video",
                                 "Take its sound (the chosen part) to an Audio slot, as a .wav file next to the video");
            toSample.onclick = e => { e.stopPropagation(); videoToSample(node, i); };
            const x = el("span", "btn x hover", "✕");
            x.title = say("Quitar este video", "Remove this video");
            x.onclick = e => {
                e.stopPropagation();
                const current = readVideos(node);
                current.splice(i, 1);
                writeVideos(node, current);
            };
            top.append(el("span", "num", referenceName(node,"Video",i)), el("span", "name", item.label || item.original_name || item.name), ed, scissors, x);
            bottom.append(view, el("span", "span", ((item.start || item.length) ? "✂ " : "") + clock(end - start)),
                          sound, ...(item.audio ? [toSample] : []));
            info.append(top, bottom);
            slot.append(thumb, info);
            slot.title = `Video ${i + 1} (${referenceName(node,"Video",i)}): ${path}` + (item.label ? ` — ${item.label}` : "") +
                `\n${say("Usa", "Uses")} ${clock(start)}–${clock(end)}` +
                (item.seconds ? ` ${say("de", "of")} ${clock(item.seconds)}` : "") + "\n" + say("Clic para cambiarlo.", "Click to change it.");
            slot.onclick = () => openPicker(node, i, "video");
        } else {
            slot.textContent = i === list.length ? say("＋ Video", "＋ Video") : "";
            slot.title = i === list.length ? say(`Añadir un video de referencia (movimiento, coreografía, cámara, escena) desde input, subirlo o soltarlo aquí. Se usan hasta ${VIDEO_MAX} s, a 24 fps y 768 de lado corto. Va a ref_video del Ref2VA.`,
                                                 `Add a reference video (motion, choreography, camera, scene) from input, upload it or drop it here. Use 2–${VIDEO_MAX} seconds. The video and its sound share one MAGI-2 reference.`) : "";
            if (i === list.length) slot.onclick = () => openPicker(node, i, "video");
        }
        slot.addEventListener("dragover", e => {
            if ([...(e.dataTransfer?.types || [])].includes("Files")) {
                e.preventDefault();
                e.stopPropagation();
                slot.classList.add("over");
            }
        });
        slot.addEventListener("dragleave", () => slot.classList.remove("over"));
        slot.addEventListener("drop", async e => {
            slot.classList.remove("over");
            const files = [...(e.dataTransfer?.files || [])].filter(isVideoFile);
            if (!files.length) return;
            e.preventDefault();
            e.stopPropagation();
            try {
                setVideo(node, Math.min(i, readVideos(node).length), await uploadInput(files[0]));
            } catch (error) {
                setStatus(node, ui.status, String(error.message || error));
            }
        });
        ui.videosEl.appendChild(slot);
    }
    if (list.some(item => item.seconds == null)) fillVideoInfo(node);
    syncRefsFold(node);
}

function setVideo(node, at, item) {
    const list = readVideos(node);
    const old = list[at];
    const entry = {name: item.name, subfolder: item.subfolder || "", label: old?.label || "", start: 0, length: 0,
                   sound: true, seconds: item.seconds ?? null, audio: item.audio ?? null};
    if (at < list.length) list[at] = entry; else list.push(entry);
    writeVideos(node, list);
}

function editVideoLabel(node, at) {
    const ui = node.m2chat;
    const list = readVideos(node);
    if (!list[at]) return;
    ui.labelRow.replaceChildren();
    const input = el("input", "m2chat-ref-label");
    input.type = "text";
    input.maxLength = 60;
    input.value = list[at].label || "";
    input.placeholder = say("qué es para el LLM: baile, movimiento de cámara, la escena, cómo camina…",
                            "what it is for the LLM: dance, camera move, the scene, how she walks…");
    input.style.flex = "1";
    const ok = el("button", "", "OK");
    const cancel = el("button", "quiet", "✕");
    const close = () => { ui.labelRow.style.display = "none"; ui.labelRow.replaceChildren(); };
    const save = () => {
        const current = readVideos(node);
        if (current[at]) current[at] = {...current[at], label: input.value.trim().slice(0, 60)};
        writeVideos(node, current);
        close();
    };
    ok.onclick = save;
    cancel.onclick = close;
    input.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); save(); }
        if (e.key === "Escape") close();
    });
    ui.labelRow.append(el("span", "", `Video ${at + 1}`), input, ok, cancel);
    ui.labelRow.style.display = "";
    input.focus();
}

function editVideoCut(node, at) {
    const ui = node.m2chat;
    const item = readVideos(node)[at];
    if (!item) return;
    ui.labelRow.replaceChildren();
    const total = item.seconds;
    const number = (value, title) => {
        const input = el("input");
        input.type = "number";
        input.min = "0";
        input.step = "0.1";
        input.value = String(value || 0);
        input.title = title;
        return input;
    };
    const start = number(item.start, say("Segundo donde empieza", "Second where it starts"));
    const length = number(item.length, say(`Cuántos segundos usar (0 = hasta el final, máx. ${VIDEO_MAX})`, `How many seconds to use (0 = to the end, ${VIDEO_MAX} at most)`));
    length.max = String(VIDEO_MAX);
    const read = () => ({s: Math.max(0, Number(start.value) || 0), l: Math.min(VIDEO_MAX, Math.max(0, Number(length.value) || 0))});
    const watch = el("button", "", "▶");
    watch.title = say("Ver esta parte", "Watch this part");
    watch.onclick = () => {
        const v = read();
        const [s0, e0] = videoSpan({...item, start: v.s, length: v.l});
        openVideoViewer(inputUrl(item), `Video ${at + 1} · ${item.name}`, s0, e0);
    };
    const ok = el("button", "", "OK");
    const whole = el("button", "quiet", say("Todo", "Whole"));
    whole.title = say(`Desde el inicio (hasta ${VIDEO_MAX} s)`, `From the start (up to ${VIDEO_MAX} s)`);
    const cancel = el("button", "quiet", "✕");
    const close = () => { ui.labelRow.style.display = "none"; ui.labelRow.replaceChildren(); };
    const save = (s0, l0) => {
        const current = readVideos(node);
        if (current[at]) current[at] = {...current[at], start: Math.round(s0 * 100) / 100, length: Math.round(l0 * 100) / 100};
        writeVideos(node, current);
        close();
    };
    ok.onclick = () => { const v = read(); save(v.s, v.l); };
    whole.onclick = () => save(0, 0);
    cancel.onclick = close;
    for (const input of [start, length]) input.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); ok.click(); }
        if (e.key === "Escape") close();
    });
    const row = el("span", "m2chat-cut m2chat-tools");
    row.append(say("desde", "from"), start, say("s, usar", "s, use"), length,
               say(`s (0 = hasta el final, máx. ${VIDEO_MAX}) · el video dura ${clock(total)}`,
                   `s (0 = to the end, ${VIDEO_MAX} at most) · the video lasts ${clock(total)}`));
    ui.labelRow.append(el("span", "", `✂ Video ${at + 1}`), row, watch, ok, whole, cancel);
    ui.labelRow.style.display = "";
    start.focus();
}

async function videoToSample(node, at) {
    const ui = node.m2chat;
    const item = readVideos(node)[at];
    if (!item) return;
    const audios = readAudios(node);
    if (audios.length >= MAX_AUDIOS) {
        setStatus(node, ui.status, say("Los 3 slots de Audio están llenos: quita uno primero.", "The 3 Audio slots are full: remove one first."));
        return;
    }
    setStatus(node, ui.status, say("Sacando el sonido del video…", "Taking the video's sound…"));
    try {
        const r = await (await api.fetchApi("/directorchat/video_to_sample", {method: "POST",
            headers: {"Content-Type": "application/json"}, body: JSON.stringify({video: item})})).json();
        if (!r.ok) throw new Error(r.error || "error");
        const list = readAudios(node);
        list.push(r.audio);
        const videos = readVideos(node);  // the sound is now a sample: it no longer goes with the video too
        if (videos[at]) videos[at] = {...videos[at], sound: false};
        writeVideos(node, videos);
        writeAudios(node, list);
        setStatus(node, ui.status, say(`Sonido del Video ${at + 1} → Audio ${list.length} (${r.audio.name}); el video ya no lleva su sonido (🔊 para volver a ponérselo).`,
                                       `Sound of Video ${at + 1} → Audio ${list.length} (${r.audio.name}); the video no longer carries it (🔊 to put it back).`));
    } catch (error) {
        setStatus(node, ui.status, String(error.message || error));
    }
}

// Pictures, videos and audio each fold away on their own; the line above them shows what each holds.
const FOLDS = [["pictures", "refsEl"], ["audios", "audiosEl"], ["videos", "videosEl"]];

function foldState(node) {
    const saved = node.properties?.m2chat_folds;
    return saved && typeof saved === "object" ? saved : {};
}

function syncRefsFold(node) {
    const ui = node.m2chat;
    if (!ui.refBar) return;
    const folded = foldState(node);
    const counts = {
        pictures: readRefs(node).length,
        videos: widget(node, "video_refs") ? readVideos(node).length : null,
        audios: widget(node, "audio_refs") ? readAudios(node).length : null,
    };
    const names = {pictures: say("Imágenes", "Pictures"), videos: say("Videos", "Videos"), audios: say("Audios", "Audio")};
    ui.refBar.replaceChildren();
    for (const [key, part] of FOLDS) {
        const section = ui[part];
        if (counts[key] === null) continue;  // the node has no such slots
        const hidden = !!folded[key];
        if (section) section.style.display = hidden || section.dataset.off ? "none" : "";
        const chip = el("span", "fold" + (hidden ? " closed" : ""), `${hidden ? "▸" : "▾"} ${names[key]} (${counts[key]})`);
        chip.title = hidden ? say(`Mostrar ${names[key].toLowerCase()}`, `Show ${names[key].toLowerCase()}`)
                            : say(`Ocultar ${names[key].toLowerCase()}`, `Hide ${names[key].toLowerCase()}`);
        chip.onclick = () => {
            node.properties = node.properties || {};
            node.properties.m2chat_folds = {...foldState(node), [key]: !hidden};
            node.graph?.setDirtyCanvas?.(true, false);
            if (!hidden && ui.labelRow) { ui.labelRow.style.display = "none"; ui.labelRow.replaceChildren(); }
            syncRefsFold(node);
        };
        ui.refBar.appendChild(chip);
    }
}

function readAudios(node) {
    try {
        const list = JSON.parse(widget(node, "audio_refs")?.value || "[]");
        return Array.isArray(list) ? list.filter(r => r && r.name).slice(0, MAX_AUDIOS) : [];
    } catch {
        return [];
    }
}

function writeAudios(node, list) {
    node.tm2?.dirty();
    const w = widget(node, "audio_refs");
    if (!w) return;
    w.value = JSON.stringify(list.slice(0, MAX_AUDIOS));
    w.callback?.(w.value);
    node.graph?.setDirtyCanvas?.(true, false);
    renderAudios(node);
    if (node.tm2) render(node);
}

function clock(seconds) {
    if (seconds == null || !isFinite(seconds)) return "?";
    const m = Math.floor(seconds / 60), sec = seconds - m * 60;
    return `${m}:${sec < 10 ? "0" : ""}${sec.toFixed(seconds < 60 && seconds % 1 ? 1 : 0)}`;
}

// One shared player: ▶ on a sample (its cut part) or on a file of the browser. Pressing it again stops it.
const player = {audio: null, key: "", stopAt: null, button: null};

function stopSound() {
    if (player.audio) player.audio.pause();
    if (player.button) player.button.textContent = "▶";
    player.key = "";
    player.button = null;
}

function playSound(url, button, start = 0, end = null) {
    const key = `${url}|${start}|${end}`;
    if (player.key === key) return stopSound();
    stopSound();
    if (!player.audio) {
        player.audio = new Audio();
        player.audio.addEventListener("timeupdate", () => {
            if (player.stopAt != null && player.audio.currentTime >= player.stopAt) stopSound();
        });
        player.audio.addEventListener("ended", stopSound);
    }
    const audio = player.audio;
    player.key = key;
    player.stopAt = end;
    player.button = button;
    if (button) button.textContent = "■";
    const begin = () => {
        try { audio.currentTime = start || 0; } catch {}
        audio.play().catch(() => stopSound());
    };
    if (audio.src !== url) {
        audio.src = url;
        audio.addEventListener("loadedmetadata", begin, {once: true});
        audio.load();
    } else begin();
}

function audioLength(item) {  // seconds of the part used, when the file's length is known
    const total = item.seconds;
    const start = item.start || 0;
    const end = item.length ? start + item.length : total;
    if (end == null) return null;
    return Math.max(0, Math.min(end, total ?? end) - start);
}

async function fillAudioSeconds(node) {  // the file lengths, for the slots (asked once per file)
    const list = readAudios(node);
    let changed = false;
    for (const item of list) {
        if (item.seconds != null) continue;
        try {
            const q = new URLSearchParams({path: `${item.subfolder ? item.subfolder + "/" : ""}${item.name}`});
            const r = await (await api.fetchApi(`/directorchat/audio_info?${q}`)).json();
            if (r.ok) { item.seconds = r.seconds; changed = true; }
        } catch {}
    }
    if (changed) writeAudios(node, list);
}

function renderAudios(node) {
    const ui = node.m2chat;
    if (!ui.audiosEl) return;
    if (!widget(node, "audio_refs")) { ui.audiosEl.dataset.off = "1"; ui.audiosEl.style.display = "none"; return; }
    const list = readAudios(node);
    ui.audiosEl.replaceChildren();
    for (let i = 0; i < MAX_AUDIOS; i++) {
        const item = list[i];
        const slot = el("div", "m2chat-audio" + (item ? " full" : i === list.length ? " next" : ""));
        if (item) {
            const path = `${item.subfolder ? item.subfolder + "/" : ""}${item.name}`;
            const cut = item.start || item.length;
            const used = audioLength(item);
            const play = el("span", "btn", "▶");
            play.title = say("Escuchar la parte que se usa", "Listen to the part that is used");
            play.onclick = e => {
                e.stopPropagation();
                playSound(inputUrl(item), play, item.start || 0, item.length ? (item.start || 0) + item.length : null);
            };
            const ed = el("span", "btn ed", "✎");
            ed.title = say("Etiqueta para el LLM: voz de Ana, lluvia, risa…", "Label for the LLM: Ana's voice, rain, laugh…");
            ed.onclick = e => { e.stopPropagation(); editAudioLabel(node, i); };
            const scissors = el("span", "btn cut", "✂");
            scissors.title = say("Elegir qué parte se usa (inicio y duración)", "Choose the part that is used (start and length)");
            scissors.onclick = e => { e.stopPropagation(); editAudioCut(node, i); };
            const x = el("span", "btn x", "✕");
            x.title = say("Quitar este audio", "Remove this audio");
            x.onclick = e => {
                e.stopPropagation();
                stopSound();
                const current = readAudios(node);
                current.splice(i, 1);
                writeAudios(node, current);
            };
            slot.append(el("span", "num", referenceName(node,"Audio",i)), play,
                        el("span", "name", item.label || item.original_name || item.name),
                        el("span", "span", (cut ? "✂ " : "") + clock(used)), ed, scissors, x);
            slot.title = `Audio ${i + 1} (${referenceName(node,"Audio",i)}): ${path}` + (item.label ? ` — ${item.label}` : "") +
                (cut ? `\n${say("Usa", "Uses")} ${clock(item.start || 0)}–${item.length ? clock((item.start || 0) + item.length) : say("final", "end")}` : "") +
                "\n" + say("Clic para cambiarlo.", "Click to change it.");
            slot.onclick = () => openPicker(node, i, "audio");
        } else {
            slot.textContent = i === list.length ? say("＋ Audio", "＋ Audio") : "";
            slot.title = i === list.length ? say("Añadir un audio de referencia (voz, sonido, música) desde input, subirlo o soltarlo aquí. Va a ref_audio del Ref2VA.",
                                                 "Add a reference audio (voice, sound, music) from input, upload it or drop it here. Use 2–30 seconds of audio.") : "";
            if (i === list.length) slot.onclick = () => openPicker(node, i, "audio");
        }
        slot.addEventListener("dragover", e => {
            if ([...(e.dataTransfer?.types || [])].includes("Files")) {
                e.preventDefault();
                e.stopPropagation();
                slot.classList.add("over");
            }
        });
        slot.addEventListener("dragleave", () => slot.classList.remove("over"));
        slot.addEventListener("drop", async e => {
            slot.classList.remove("over");
            const files = [...(e.dataTransfer?.files || [])].filter(isAudioFile);
            if (!files.length) return;
            e.preventDefault();
            e.stopPropagation();
            try {
                setAudio(node, Math.min(i, readAudios(node).length), await uploadInput(files[0]));
            } catch (error) {
                setStatus(node, ui.status, String(error.message || error));
            }
        });
        ui.audiosEl.appendChild(slot);
    }
    if (list.some(item => item.seconds == null)) fillAudioSeconds(node);
    syncRefsFold(node);
}

function setAudio(node, at, item) {
    const list = readAudios(node);
    const old = list[at];
    const entry = {name: item.name, subfolder: item.subfolder || "", label: old?.label || "",
                   start: 0, length: 0, seconds: item.seconds ?? null};
    if (at < list.length) list[at] = entry; else list.push(entry);
    writeAudios(node, list);
}

function editAudioLabel(node, at) {
    const ui = node.m2chat;
    const list = readAudios(node);
    if (!list[at]) return;
    ui.labelRow.replaceChildren();
    const input = el("input", "m2chat-ref-label");
    input.type = "text";
    input.maxLength = 60;
    input.value = list[at].label || "";
    input.placeholder = say("qué es para el LLM: voz de Ana, lluvia, risa, música de fondo…",
                            "what it is for the LLM: Ana's voice, rain, laugh, background music…");
    input.style.flex = "1";
    const ok = el("button", "", "OK");
    const cancel = el("button", "quiet", "✕");
    const close = () => { ui.labelRow.style.display = "none"; ui.labelRow.replaceChildren(); };
    const save = () => {
        const current = readAudios(node);
        if (current[at]) current[at] = {...current[at], label: input.value.trim().slice(0, 60)};
        writeAudios(node, current);
        close();
    };
    ok.onclick = save;
    cancel.onclick = close;
    input.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); save(); }
        if (e.key === "Escape") close();
    });
    ui.labelRow.append(el("span", "", `Audio ${at + 1}`), input, ok, cancel);
    ui.labelRow.style.display = "";
    input.focus();
}

function editAudioCut(node, at) {
    const ui = node.m2chat;
    const list = readAudios(node);
    const item = list[at];
    if (!item) return;
    ui.labelRow.replaceChildren();
    const total = item.seconds;
    const number = (value, title) => {
        const input = el("input");
        input.type = "number";
        input.min = "0";
        input.step = "0.1";
        if (total) input.max = String(total);
        input.value = String(value || 0);
        input.title = title;
        return input;
    };
    const start = number(item.start, say("Segundo donde empieza", "Second where it starts"));
    const length = number(item.length, say("Cuántos segundos usar (0 = hasta el final)", "How many seconds to use (0 = to the end)"));
    const read = () => ({s: Math.max(0, Number(start.value) || 0), l: Math.max(0, Number(length.value) || 0)});
    const play = el("button", "", "▶");
    play.title = say("Escuchar esta parte", "Listen to this part");
    play.onclick = () => { const v = read(); playSound(inputUrl(item), play, v.s, v.l ? v.s + v.l : null); };
    const ok = el("button", "", "OK");
    const whole = el("button", "quiet", say("Todo", "Whole"));
    whole.title = say("Usar el archivo entero", "Use the whole file");
    const cancel = el("button", "quiet", "✕");
    const close = () => { stopSound(); ui.labelRow.style.display = "none"; ui.labelRow.replaceChildren(); };
    const save = (s, l) => {
        const current = readAudios(node);
        if (current[at]) current[at] = {...current[at], start: Math.round(s * 100) / 100, length: Math.round(l * 100) / 100};
        writeAudios(node, current);
        close();
    };
    ok.onclick = () => { const v = read(); save(v.s, v.l); };
    whole.onclick = () => save(0, 0);
    cancel.onclick = close;
    for (const input of [start, length]) input.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); ok.click(); }
        if (e.key === "Escape") close();
    });
    const row = el("span", "m2chat-cut m2chat-tools");
    row.append(say("desde", "from"), start, say("s, usar", "s, use"), length,
               say(`s (0 = hasta el final) · el archivo dura ${clock(total)}`, `s (0 = to the end) · the file lasts ${clock(total)}`));
    ui.labelRow.append(el("span", "", `✂ Audio ${at + 1}`), row, play, ok, whole, cancel);
    ui.labelRow.style.display = "";
    start.focus();
}

function readRefs(node) {
    try {
        const list = JSON.parse(widget(node, "references")?.value || "[]");
        return Array.isArray(list) ? list.filter(r => r && r.name).slice(0, MAX_REFS) : [];
    } catch {
        return [];
    }
}

function writeRefs(node, refs) {
    node.tm2?.dirty();
    const w = widget(node, "references");
    if (!w) return;
    w.value = JSON.stringify(refs.slice(0, MAX_REFS));
    w.callback?.(w.value);
    node.graph?.setDirtyCanvas?.(true, false);
    renderRefs(node);
    renderVideos(node);
    renderAudios(node);
    if (node.tm2) render(node);
}

function inputUrl(item) {
    const q = new URLSearchParams({filename: item.name, subfolder: item.subfolder || "", type: "input"});
    return api.apiURL(`/view?${q}`);
}

function setWidget(node, name, value) {
    node.tm2?.dirty();
    const w = widget(node, name);
    if (!w) return;
    w.value = value;
    w.callback?.(value);
    node.graph?.setDirtyCanvas?.(true, false);
}

function renderRefs(node) {
    const ui = node.m2chat;
    if (!ui.refsEl) return;
    const refs = readRefs(node);
    ui.refsEl.replaceChildren();
    for (let i = 0; i < MAX_REFS; i++) {
        const ref = refs[i];
        const slot = el("div", "m2chat-ref" + (ref ? " full" : i === refs.length ? " next" : ""));
        if (ref) {
            const img = el("img");
            img.src = inputUrl(ref);
            img.loading = "lazy";
            slot.title = `Picture ${i + 1} (${referenceName(node,"Picture",i)}): ${ref.subfolder ? ref.subfolder + "/" : ""}${ref.name}` +
                         (ref.label ? ` (${ref.label})` : "") + "\nClick to change it, ✎ to label it, drag to reorder.";
            const x = el("span", "x", "✕");
            x.title = "Remove this picture.";
            x.onclick = e => {
                e.stopPropagation();
                const list = readRefs(node);
                list.splice(i, 1);
                writeRefs(node, list);
            };
            const ed = el("span", "ed", "✎");
            ed.title = "Label this picture for the LLM (e.g. her, outfit, place).";
            ed.onclick = e => {
                e.stopPropagation();
                editLabel(node, i);
            };
            const zoom = zoomButton(() => openViewer(refs.map((r, n) => ({url: inputUrl(r),
                caption: `Picture ${n + 1}${r.label ? ` (${r.label})` : ""} · ${r.subfolder ? r.subfolder + "/" : ""}${r.name}`})), i));
            slot.append(img, el("span", "num", String(i + 1)), x, ed, zoom);
            if (ref.label) slot.appendChild(el("span", "lab", ref.label));
            slot.draggable = true;
            slot.addEventListener("dragstart", e => {
                e.dataTransfer.setData("text/m2chat-ref", String(i));
                e.dataTransfer.effectAllowed = "move";
            });
            slot.onclick = () => openPicker(node, i);
        } else {
            slot.textContent = i === refs.length ? "+" : "";
            slot.title = i === refs.length ? "Add a reference picture: pick one from ComfyUI/input, upload, or drop a file here." : "";
            if (i === refs.length) slot.onclick = () => openPicker(node, i);
        }
        slot.addEventListener("dragover", e => {
            if ([...(e.dataTransfer?.types || [])].some(t => t === "Files" || t === "text/m2chat-ref")) {
                e.preventDefault();
                e.stopPropagation();
                slot.classList.add("over");
            }
        });
        slot.addEventListener("dragleave", () => slot.classList.remove("over"));
        slot.addEventListener("drop", async e => {
            slot.classList.remove("over");
            const moved = e.dataTransfer?.getData("text/m2chat-ref");
            if (moved !== "" && moved != null) {
                e.preventDefault();
                e.stopPropagation();
                const list = readRefs(node);
                const from = Number(moved);
                const [item] = list.splice(from, 1);
                if (item) list.splice(Math.min(i, list.length), 0, item);
                writeRefs(node, list);
                return;
            }
            const files = [...(e.dataTransfer?.files || [])].filter(f => f.type?.startsWith("image/"));
            if (!files.length) return;
            e.preventDefault();
            e.stopPropagation();  // a picture dropped on the slots is a reference, not a chat attachment
            await addRefFiles(node, files, i);
        });
        ui.refsEl.appendChild(slot);
    }
    syncRefsFold(node);
}

function editLabel(node, at) {
    const ui = node.m2chat;
    const list = readRefs(node);
    if (!list[at]) return;
    ui.labelRow.replaceChildren();
    const input = el("input", "m2chat-ref-label");
    input.type = "text";
    input.maxLength = 60;
    input.value = list[at].label || "";
    input.placeholder = "what this picture is for the LLM: her, outfit, place…";
    input.style.flex = "1";
    const ok = el("button", "", "OK");
    const cancel = el("button", "quiet", "✕");
    const close = () => { ui.labelRow.style.display = "none"; ui.labelRow.replaceChildren(); };
    const save = () => {
        const current = readRefs(node);
        if (current[at]) current[at] = {...current[at], label: input.value.trim().slice(0, 60)};
        writeRefs(node, current);
        close();
    };
    ok.onclick = save;
    cancel.onclick = close;
    input.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); save(); }
        if (e.key === "Escape") close();
    });
    ui.labelRow.append(el("span", "", `Picture ${at + 1}`), input, ok, cancel);
    ui.labelRow.style.display = "";
    input.focus();
}

async function uploadInput(file, subfolder = "") {
    const form = new FormData();
    form.append("image", file, file.name);
    form.append("type", "input");
    if (subfolder) form.append("subfolder", subfolder);
    const r = await api.fetchApi("/upload/image", {method: "POST", body: form});
    if (r.status !== 200) throw new Error(`could not upload ${file.name} (${r.status})`);
    const data = await r.json();
    return {name: data.name, subfolder: data.subfolder || "", label: ""};
}

async function addRefFiles(node, files, at) {
    const list = readRefs(node);
    let index = Math.min(at, list.length);
    for (const file of files) {
        if (list.length >= MAX_REFS && index >= list.length) break;
        try {
            const ref = await uploadInput(file);
            if (index < list.length) list[index] = ref; else list.push(ref);
            index++;
        } catch (error) {
            setStatus(node, node.m2chat.status, String(error.message || error));
        }
    }
    writeRefs(node, list);
}

function setRef(node, at, item) {
    const list = readRefs(node);
    const ref = {name: item.name, subfolder: item.subfolder || "", label: list[at]?.label || ""};
    if (at < list.length) list[at] = ref; else list.push(ref);
    writeRefs(node, list);
}

// The picture browser of a reference slot: the folders of ComfyUI/input (enter, go up, create, upload into,
// search below) and its pictures. 🗑 moves a picture or a folder to input/_papelera (emptied when ComfyUI
// starts), after asking; the slots that used it are emptied. ✕ on a slot only takes the picture out of the chat.
const say = (es, en) => (SPANISH ? es : en);

function dropRefsOf(node, path, folder) {
    const list = readRefs(node);
    const kept = list.filter(ref => {
        const sub = (ref.subfolder || "").replace(/\\/g, "/");
        if (folder) return !(sub === path || sub.startsWith(path + "/"));
        return `${sub ? sub + "/" : ""}${ref.name}` !== path;
    });
    if (kept.length !== list.length) writeRefs(node, kept);
    return list.length - kept.length;
}

function dropVideosOf(node, path, folder) {
    if (!widget(node, "video_refs")) return 0;
    const list = readVideos(node);
    const kept = list.filter(item => {
        const sub = (item.subfolder || "").replace(/\\/g, "/");
        if (folder) return !(sub === path || sub.startsWith(path + "/"));
        return `${sub ? sub + "/" : ""}${item.name}` !== path;
    });
    if (kept.length !== list.length) writeVideos(node, kept);
    return list.length - kept.length;
}

function dropAudiosOf(node, path, folder) {
    if (!widget(node, "audio_refs")) return 0;
    const list = readAudios(node);
    const kept = list.filter(item => {
        const sub = (item.subfolder || "").replace(/\\/g, "/");
        if (folder) return !(sub === path || sub.startsWith(path + "/"));
        return `${sub ? sub + "/" : ""}${item.name}` !== path;
    });
    if (kept.length !== list.length) writeAudios(node, kept);
    return list.length - kept.length;
}

async function openPicker(node, at, kind = "picture") {
    const ui = node.m2chat;
    const audio = kind === "audio";
    const video = kind === "video";
    const choose = item => (audio ? setAudio(node, at, item) : video ? setVideo(node, at, item) : setRef(node, at, item));
    const fits = f => (audio ? isAudioFile(f) : video ? isVideoFile(f) : f.type.startsWith("image/"));
    ui.picker?.remove();
    let folder = String(node.properties?.m2chat_folder || "");
    const box = el("div", "m2chat-picker");
    const head = el("div", "m2chat-tools");
    const search = el("input");
    search.type = "text";
    search.style.flex = "1";
    const makeFolder = el("button", "", say("＋ Carpeta", "＋ Folder"));
    makeFolder.title = say("Crear una carpeta aquí", "Create a folder here");
    const upload = el("button", "", say("Subir…", "Upload…"));
    upload.title = video
        ? say("Subir videos a esta carpeta (también puedes soltarlos aquí). Uno solo se pone en la casilla.",
              "Upload videos to this folder (or drop them here). A single one goes into the slot.")
        : audio
        ? say("Subir audios a esta carpeta (también puedes soltarlos aquí). Uno solo se pone en la casilla.",
              "Upload audio files to this folder (or drop them here). A single one goes into the slot.")
        : say("Subir imágenes a esta carpeta (también puedes soltarlas aquí). Una sola se pone en la casilla.",
              "Upload pictures to this folder (or drop them here). A single one goes into the slot.");
    const file = el("input");
    file.type = "file";
    file.accept = audio ? "audio/*,.wav,.mp3,.flac,.ogg,.m4a,.opus,.aac"
        : video ? "video/*,.mp4,.webm,.mov,.mkv,.avi,.m4v" : "image/*";
    file.multiple = true;
    file.style.display = "none";
    const close = el("button", "quiet", "✕");
    head.append(el("b", "", audio ? `🔊 Audio ${at + 1}` : video ? `🎬 Video ${at + 1}` : `Picture ${at + 1}`), search, makeFolder, upload, file, close);
    const crumbs = el("div", "m2chat-crumbs");
    const bar = el("div", "m2chat-tools");  // folder name or delete confirmation
    bar.style.display = "none";
    const grid = el("div", "m2chat-picker-grid");
    grid.addEventListener("wheel", e => e.stopPropagation(), {passive: true});
    box.append(head, crumbs, bar, grid);
    ui.root.appendChild(box);
    ui.picker = box;
    const done = () => { stopSound(); box.remove(); ui.picker = null; };
    close.onclick = done;

    const remember = () => {
        node.properties = node.properties || {};
        node.properties.m2chat_folder = folder;
    };
    const closeBar = () => { bar.style.display = "none"; bar.replaceChildren(); };
    const fail = error => { grid.replaceChildren(el("div", "m2chat-empty", String(error?.message || error))); };
    let timer = null;
    let ticket = 0;

    const load = async () => {
        const mine = ++ticket;
        search.placeholder = say(`Buscar en input/${folder}…`, `Search input/${folder}…`).replace("/…", "…");
        crumbs.replaceChildren();
        const parts = folder ? folder.split("/") : [];
        const go = path => () => { folder = path; remember(); search.value = ""; closeBar(); load(); };
        const rootCrumb = el("span", "m2chat-crumb", "input");
        rootCrumb.onclick = go("");
        crumbs.appendChild(rootCrumb);
        parts.forEach((part, i) => {
            crumbs.append(el("span", "", " › "));
            const crumb = el("span", "m2chat-crumb", part);
            crumb.onclick = go(parts.slice(0, i + 1).join("/"));
            crumbs.appendChild(crumb);
        });
        grid.textContent = say("Cargando…", "Loading…");
        let data;
        try {
            const q = search.value.trim();
            data = await (await api.fetchApi(`/directorchat/browse?folder=${encodeURIComponent(folder)}&q=${encodeURIComponent(q)}&kind=${kind}`)).json();
            if (!data.ok) throw new Error(data.error || "error");
        } catch (error) {
            if (mine !== ticket) return;
            if (folder) { folder = ""; remember(); return load(); }  // the remembered folder is gone
            return fail(error);
        }
        if (mine !== ticket) return;
        grid.replaceChildren();
        if (folder && !search.value.trim()) {
            const up = el("figure", "m2chat-folder");
            up.append(el("div", "m2chat-folder-icon", "↩"), el("figcaption", "", say("Volver", "Back")));
            up.onclick = go(parts.slice(0, -1).join("/"));
            grid.appendChild(up);
        }
        for (const item of data.folders || []) {
            const path = folder ? `${folder}/${item.name}` : item.name;
            const fig = el("figure", "m2chat-folder");
            fig.title = path;
            fig.append(el("div", "m2chat-folder-icon", "📁"), el("figcaption", "", `${item.name} · ${item.pictures}`));
            fig.onclick = go(path);
            fig.appendChild(trashButton(path, true, item.pictures));
            grid.appendChild(fig);
        }
        if (audio) (data.images || []).forEach(item => {
            const path = `${item.subfolder ? item.subfolder + "/" : ""}${item.name}`;
            const fig = el("figure");
            const tile = el("div", "m2chat-sound");
            tile.append("🎵", el("small", "", clock(item.seconds)));
            const play = el("button", "m2chat-play", "▶");
            play.title = say("Escuchar", "Listen");
            play.onclick = e => { e.stopPropagation(); playSound(inputUrl(item), play); };
            fig.title = path;
            fig.append(tile, el("figcaption", "", search.value.trim() ? path : item.name), play);
            fig.onclick = () => { choose(item); done(); };
            fig.appendChild(trashButton(path, false, 1));
            grid.appendChild(fig);
        });
        if (video) (data.images || []).forEach(item => {
            const path = `${item.subfolder ? item.subfolder + "/" : ""}${item.name}`;
            const fig = el("figure");
            const tile = el("div", "m2chat-clip");
            const thumb = el("video");
            thumb.muted = true;
            thumb.preload = "metadata";
            thumb.src = `${inputUrl(item)}#t=0.5`;
            tile.append(thumb, el("small", "", clock(item.seconds) + (item.audio === false ? " 🔇" : "")));
            fig.title = path + (item.audio === false ? say(" (sin sonido)", " (no sound)") : "");
            fig.append(tile, el("figcaption", "", search.value.trim() ? path : item.name));
            fig.onclick = () => { choose(item); done(); };
            fig.appendChild(trashButton(path, false, 1));
            fig.appendChild(zoomButton(() => openVideoViewer(inputUrl(item), path)));
            fig.addEventListener("mouseenter", () => { thumb.play().catch(() => {}); });
            fig.addEventListener("mouseleave", () => { thumb.pause(); });
            grid.appendChild(fig);
        });
        const viewList = audio || video ? [] : (data.images || []).map(item => ({
            url: inputUrl(item), caption: `${item.subfolder ? item.subfolder + "/" : ""}${item.name}`}));
        (audio || video ? [] : data.images || []).forEach((item, n) => {
            const path = viewList[n].caption;
            const fig = el("figure");
            const img = el("img");
            img.loading = "lazy";
            img.src = inputUrl(item);
            fig.title = path;
            fig.append(img, el("figcaption", "", search.value.trim() ? path : item.name));
            fig.onclick = () => { setRef(node, at, item); done(); };
            fig.appendChild(trashButton(path, false, 1));
            fig.appendChild(zoomButton(() => openViewer(viewList, n, {
                label: say(`Usar como Picture ${at + 1}`, `Use as Picture ${at + 1}`),
                run: k => { setRef(node, at, (data.images || [])[k]); done(); }})));
            grid.appendChild(fig);
        });
        if (!grid.children.length || (grid.children.length === 1 && folder && !search.value.trim())) {
            grid.appendChild(el("div", "m2chat-empty", video ? say("No hay videos aquí.", "No videos here.")
                                                              : audio ? say("No hay audios aquí.", "No audio files here.")
                                                              : say("No hay imágenes aquí.", "No pictures here.")));
        }
        if (data.more) grid.appendChild(el("div", "m2chat-empty", say("Hay más: usa la búsqueda.", "More here: use the search.")));
    };

    function trashButton(path, isFolder, pictures) {
        const button = el("button", "m2chat-trash", "🗑");
        if (String(path).replaceAll("\\","/").split("/").includes("director_chat_kept")) {
            button.hidden = button.disabled = true;
            return button;
        }
        button.title = say(isFolder ? "Borrar esta carpeta y todo lo que tiene" : "Borrar esta imagen de input",
                           isFolder ? "Delete this folder and everything in it" : "Delete this picture from input");
        button.onclick = event => {
            event.stopPropagation();
            bar.replaceChildren();
            const what = isFolder
                ? say(`¿Borrar la carpeta "${path}" con ${pictures} imagen(es)?`, `Delete the folder "${path}" with ${pictures} picture(s)?`)
                : say(`¿Borrar "${path}"?`, `Delete "${path}"?`);
            const yes = el("button", "danger", say("Borrar", "Delete"));
            const no = el("button", "quiet", say("Cancelar", "Cancel"));
            no.onclick = closeBar;
            yes.onclick = async () => {
                yes.disabled = true;
                try {
                    const r = await (await api.fetchApi("/directorchat/input_trash", {method: "POST",
                        headers: {"Content-Type": "application/json"}, body: JSON.stringify({path})})).json();
                    if (!r.ok) throw new Error(r.error || "error");
                    const freed = dropRefsOf(node, path, isFolder) + dropAudiosOf(node, path, isFolder)
                        + dropVideosOf(node, path, isFolder);
                    closeBar();
                    setStatus(node, ui.status, say(`movido a input/_papelera: ${path}`, `moved to input/_papelera: ${path}`)
                        + (freed ? say(` (quitado de ${freed} casilla(s))`, ` (taken out of ${freed} slot(s))`) : ""));
                    load();
                } catch (error) {
                    yes.disabled = false;
                    bar.replaceChildren(el("span", "", String(error.message || error)), no);
                }
            };
            const text = el("span", "", what + say(" Va a la papelera hasta reiniciar ComfyUI.", " It goes to the trash until ComfyUI restarts."));
            text.style.flex = "1";
            bar.append(text, yes, no);
            bar.style.display = "";
        };
        return button;
    }

    makeFolder.onclick = () => {
        bar.replaceChildren();
        const name = el("input");
        name.type = "text";
        name.placeholder = say("Nombre de la carpeta", "Folder name");
        name.style.flex = "1";
        const ok = el("button", "", say("Crear", "Create"));
        const no = el("button", "quiet", say("Cancelar", "Cancel"));
        no.onclick = closeBar;
        ok.onclick = async () => {
            try {
                const r = await (await api.fetchApi("/directorchat/input_folder", {method: "POST",
                    headers: {"Content-Type": "application/json"}, body: JSON.stringify({folder, name: name.value})})).json();
                if (!r.ok) throw new Error(r.error || "error");
                folder = r.folder;
                remember();
                closeBar();
                search.value = "";
                load();
            } catch (error) {
                setStatus(node, ui.status, String(error.message || error));
            }
        };
        name.addEventListener("keydown", e => {
            if (e.key === "Enter") { e.preventDefault(); ok.click(); }
            if (e.key === "Escape") closeBar();
        });
        bar.append(name, ok, no);
        bar.style.display = "";
        name.focus();
    };

    const send = async files => {
        files = [...(files || [])].filter(fits);
        if (!files.length) return;
        grid.textContent = say("Subiendo…", "Uploading…");
        const refs = [];
        for (const f of files) {
            try {
                refs.push(await uploadInput(f, folder));
            } catch (error) {
                setStatus(node, ui.status, String(error.message || error));
            }
        }
        if (files.length === 1 && refs.length === 1) { choose(refs[0]); done(); return; }
        load();
    };
    upload.onclick = () => file.click();
    file.onchange = () => { const files = file.files; send(files).then(() => { file.value = ""; }); };
    box.addEventListener("dragover", e => { e.preventDefault(); e.stopPropagation(); });
    box.addEventListener("drop", e => { e.preventDefault(); e.stopPropagation(); send(e.dataTransfer?.files); });
    search.oninput = () => { clearTimeout(timer); timer = setTimeout(load, 250); };
    search.addEventListener("keydown", e => { if (e.key === "Escape") done(); });
    await load();
    search.focus();
}

// Older workflows connected LoadImage nodes to reference_images.*: their files move into the node's own slots
// (when the node has none yet) and the old inputs are removed. Bypassed or missing sources are skipped.
function migrateConnectedPictures(node) {
    const graph = node.graph;
    if (!graph || !node.inputs?.length) return;
    const getLink = id => (graph.getLink ? graph.getLink(id) : graph.links?.[id]);
    const fileOf = (id, depth = 0) => {
        const source = graph.getNodeById(id);
        if (!source || source.mode === 4 || depth > 3) return null;
        const pick = source.widgets?.find(w => w.name === "image");
        if (pick && typeof pick.value === "string" && /\.(png|jpe?g|webp|bmp)$/i.test(pick.value.replace(/ \[input\]$/, ""))) {
            const path = pick.value.replace(/ \[input\]$/, "").replace(/\\/g, "/");
            const cut = path.lastIndexOf("/");
            return {name: path.slice(cut + 1), subfolder: cut > 0 ? path.slice(0, cut) : "", label: ""};
        }
        for (const input of source.inputs || []) {
            const link = input.link != null ? getLink(input.link) : null;
            if (link && input.type === "IMAGE") return fileOf(link.origin_id, depth + 1);
        }
        return null;
    };
    const found = [];
    for (let i = node.inputs.length - 1; i >= 0; i--) {
        const input = node.inputs[i];
        if (!input.name.startsWith("reference_images")) continue;
        const link = input.link != null ? getLink(input.link) : null;
        if (link) {
            const ref = fileOf(link.origin_id);
            if (ref) found.unshift(ref);
            node.disconnectInput(i);
        }
        node.removeInput(i);
    }
    if (found.length && !readRefs(node).length) writeRefs(node, found);
}

function syncTools(node) {
    const ui = node.m2chat;
    if (!ui.reasoningEl) return;
    ui.reasoningEl.checked = !!widget(node, "reasoning")?.value;
    syncSystem(node);
    ui.waitEl.checked = widget(node, "wait_for_chat")?.value !== false;
    if (ui.craftEl) ui.craftEl.checked = widget(node, "director_craft")?.value === true;
    if (ui.videoEl) ui.videoEl.checked = !!widget(node, "send_video")?.value;
    if (ui.saverEl) ui.saverEl.checked = !!widget(node, "saver")?.value;
    if (document.activeElement !== ui.tokensEl) ui.tokensEl.value = widget(node, "max_tokens")?.value ?? 2000;
}

// ---- Script tab: paste a script or have the chat write one; it is split into clips and followed clip by clip ----
const SPANISH = (navigator.language || "").toLowerCase().startsWith("es");
const SAY = SPANISH ? {
    generate: (idea, total, seconds, count, tone) => `Escribe el guion. Idea: ${idea}. Duración total: ${total} segundos, ` +
        `en clips de ${seconds} segundos (${count} clips).${tone ? ` Tono: ${tone}.` : ""} Usa la biblia creativa y las ` +
        "imágenes de referencia si las hay. Dame el guion completo y su desglose en clips.",
    split: seconds => `Divide el guion en clips de ${seconds} segundos y dame el desglose.`,
    write: n => `Escribe el prompt del clip ${n}.`,
    fromClip: "Continúa desde el último clip.",
    useScript: (n, edited) => (edited
        ? "Empieza con el guion de la pestaña Script (lo edité): divídelo de nuevo en clips y escribe el prompt del clip 1."
        : `Empieza con el guion: escribe el prompt del clip ${n}.`),
} : {
    generate: (idea, total, seconds, count, tone) => `Write the script. Idea: ${idea}. Total length: ${total} seconds, ` +
        `in ${seconds}-second clips (${count} clips).${tone ? ` Tone: ${tone}.` : ""} Use the creative bible and the ` +
        "reference pictures if there are any. Give the full script and its breakdown into clips.",
    split: seconds => `Split the script into ${seconds}-second clips and give me the breakdown.`,
    write: n => `Write the prompt for clip ${n}.`,
    fromClip: "Carry on from the last clip.",
    useScript: (n, edited) => (edited
        ? "Start with the script in the Script tab (I edited it): split it into clips again and write the prompt for clip 1."
        : `Start with the script: write the prompt for clip ${n}.`),
};

function emptyScript() {
    return {mode: "paste", text: "", brief: {idea: "", seconds: 60, tone: ""}, clips: [], undo: null};
}

function readScript(node) {
    try {
        const data = JSON.parse(widget(node, "script")?.value || "{}");
        const base = emptyScript();
        return {...base, ...data, brief: {...base.brief, ...(data.brief || {})},
                clips: Array.isArray(data.clips) ? data.clips : []};
    } catch {
        return emptyScript();
    }
}

function writeScript(node, script) {
    node.tm2?.dirty();
    setWidget(node, "script", JSON.stringify(script));
}

function markClip(node, n, done) {
    const script = readScript(node);
    if (!script.clips[n - 1]) return;
    script.clips[n - 1].done = done;
    writeScript(node, script);
    renderScript(node);
}

function secondsPerScene(node) {
    const input = node.inputs?.find(i => i.name === "seconds_per_scene");
    const link = input?.link != null ? (node.graph.getLink ? node.graph.getLink(input.link) : node.graph.links?.[input.link]) : null;
    const source = link ? node.graph.getNodeById(link.origin_id) : null;
    const value = Number(source?.widgets?.find(w => typeof w.value === "number")?.value);
    return value > 0 ? value : 10;
}

// one clip of the script: a [CONTINUE] clip is asked with the frames of the newest Bin clip, as Send ⤳
function writeClip(node, n) {
    const ui = node.m2chat;
    if (ui.status === "thinking") return;
    const s = readScript(node);
    if (s.draft) { s.draft = false; writeScript(node, s); }  // writing a clip uses the draft
    const clip = s.clips[n - 1];
    ui.input.value = SAY.write(n);
    ui.showTab("chat");
    sendMessage(node, clip?.link === "continue" && n > 1 && binName(node) ? "try" : false);
}

function nextClip(node) {
    const s = readScript(node);
    const index = s.clips.findIndex(c => !c.done);
    return index < 0 ? null : index + 1;
}

function syncNextButton(node) {
    const ui = node.m2chat;
    if (!ui.nextBtn) return;
    const s = readScript(node);
    const n = !s.draft && s.clips.length ? nextClip(node) : null;
    ui.nextBtn.style.display = n ? "" : "none";
    if (n) {
        ui.nextBtn.textContent = `▶ Clip ${n}/${s.clips.length}`;
        ui.nextBtn.title = (SPANISH ? `Pedir el prompt del clip ${n}: ` : `Ask for the prompt of clip ${n}: `) + s.clips[n - 1].summary;
    }
}

function sendAuto(node, text) {
    const ui = node.m2chat;
    if (ui.status === "thinking") return;
    ui.input.value = text;
    ui.showTab("chat");
    sendMessage(node);
}

function buildScriptPane(node) {
    const ui = node.m2chat;
    const pane = el("div", "m2chat-pane");
    pane.style.display = "none";
    const modes = el("div", "m2chat-tools");
    const paste = el("button", "quiet", SPANISH ? "Pegar" : "Paste");
    paste.title = "Paste your own script.";
    const generate = el("button", "quiet", SPANISH ? "Generar" : "Generate");
    generate.title = "Let the chat write the script from a short brief.";
    const setMode = mode => { const s = readScript(node); s.mode = mode; writeScript(node, s); renderScript(node); };
    paste.onclick = () => setMode("paste");
    generate.onclick = () => setMode("generate");
    modes.append(el("b", "", "Script"), paste, generate);

    const brief = el("div", "m2chat-field");
    const idea = el("textarea");
    idea.style.minHeight = "54px";
    idea.placeholder = SPANISH ? "La idea en una o dos líneas…" : "The idea in a line or two…";
    const briefRow = el("div", "m2chat-tools");
    const total = el("input");
    total.type = "number";
    total.min = "5";
    total.max = "3600";
    total.step = "5";
    total.style.width = "70px";
    const tone = el("input", "m2chat-script-tone");
    tone.type = "text";
    tone.placeholder = SPANISH ? "tono, final… (opcional)" : "tone, ending… (optional)";
    tone.style.flex = "1";
    const go = el("button", "", SPANISH ? "Generar guion" : "Generate script");
    const saveBrief = () => {
        const s = readScript(node);
        s.brief = {idea: idea.value, seconds: Math.max(5, Math.round(Number(total.value) || 60)), tone: tone.value};
        writeScript(node, s);
    };
    idea.oninput = saveBrief;
    total.onchange = saveBrief;
    tone.oninput = saveBrief;
    // the script is written here, apart from the chat; it waits in the tab until "Use script"
    go.onclick = async () => {
        saveBrief();
        const s = readScript(node);
        if (!s.brief.idea.trim()) { idea.focus(); return; }
        if (s.request || ui.status === "thinking") return;
        s.request = {idea: s.brief.idea.trim(), seconds: s.brief.seconds, clip_seconds: secondsPerScene(node),
                     tone: s.brief.tone.trim()};
        s.error = "";
        writeScript(node, s);
        renderScript(node);
        if (ui.status === "waiting") {
            if (!(await post(node, "draft"))) { const t = readScript(node); t.request = null; writeScript(node, t); renderScript(node); }
        } else {
            await queueRun(node);
        }
    };
    briefRow.append(el("span", "", SPANISH ? "duración total (s)" : "total length (s)"), total, tone, go);
    brief.append(idea, briefRow);

    const textField = el("div", "m2chat-field");
    textField.style.flex = "1";
    const text = el("textarea");
    text.spellcheck = false;
    text.placeholder = SPANISH ? "Pega aquí tu guion: escenas, acciones y diálogos." : "Paste your script here: scenes, action and dialogue.";
    text.oninput = () => { const s = readScript(node); s.text = text.value; writeScript(node, s); };
    text.addEventListener("wheel", e => e.stopPropagation(), {passive: true});
    textField.append(text);

    const tools = el("div", "m2chat-tools");
    const split = el("button", "", SPANISH ? "Dividir en clips" : "Split into clips");
    split.onclick = () => { if (readScript(node).text.trim()) sendAuto(node, SAY.split(secondsPerScene(node))); };
    const undo = el("button", "quiet", SPANISH ? "↶ Deshacer" : "↶ Undo");
    undo.title = SPANISH ? "Volver al guion anterior a la última reescritura del chat." : "Back to the script before the chat's last rewrite.";
    undo.onclick = () => {
        const s = readScript(node);
        if (s.undo == null) return;
        [s.text, s.undo] = [s.undo, s.text];
        writeScript(node, s);
        renderScript(node);
    };
    const clear = el("button", "quiet", "🗑");
    clear.title = SPANISH ? "Borrar el guion y sus clips." : "Erase the script and its clips.";
    clear.onclick = () => {
        if (clear.dataset.armed !== "1") {
            clear.dataset.armed = "1";
            clear.textContent = SPANISH ? "¿Borrar?" : "Erase?";
            setTimeout(() => { clear.dataset.armed = ""; clear.textContent = "🗑"; }, 3000);
            return;
        }
        clear.dataset.armed = "";
        clear.textContent = "🗑";
        const s = emptyScript();
        s.mode = readScript(node).mode;
        writeScript(node, s);
        renderScript(node);
    };
    tools.append(split, undo, clear);

    const draftRow = el("div", "m2chat-tools");
    const draftInfo = el("span", "m2chat-auto-info");
    const useScript = el("button", "", SPANISH ? "✓ Usar guion" : "✓ Use script");
    useScript.title = SPANISH ? "El chat empieza a trabajar con este guion: escribe el prompt del primer clip."
                              : "The chat starts working with this script: it writes the first clip's prompt.";
    useScript.onclick = () => {
        const s = readScript(node);
        const edited = (s.text || "").trim() !== (s.based_on || "").trim() || !s.clips.length;
        s.draft = false;
        writeScript(node, s);
        renderScript(node);
        const next = Math.max(1, s.clips.findIndex(c => !c.done) + 1);
        sendAuto(node, SAY.useScript(next, edited));
    };
    draftRow.append(useScript, draftInfo);
    const clips = el("div", "m2chat-clips");
    clips.addEventListener("wheel", e => e.stopPropagation(), {passive: true});
    const autoRow = el("div", "m2chat-tools");
    const autoBtn = el("button", "cont", "▶ Auto");
    autoBtn.title = SPANISH
        ? "Modo auto: el chat genera los clips pendientes del guion uno tras otro. Revisa cada clip nuevo del selected take; si tiene un error lo mueve a «rejected» y lo repite (máx. 2 reintentos por clip), si está bien escribe el siguiente y decide si es Continue o escena nueva."
        : "Auto mode: the chat makes the script's pending clips one after another. It reviews each new selected take clip; a failed one goes to 'rejected' and is made again (at most 2 retries per clip), a good one is followed by the next clip, as Continue or a new scene.";
    autoBtn.onclick = () => (readScript(node).auto?.on ? stopAuto(node) : startAuto(node));
    const autoInfo = el("span", "m2chat-auto-info");
    autoRow.append(autoBtn, autoInfo);
    pane.append(modes, brief, textField, tools, draftRow, clips, autoRow);
    Object.assign(ui, {scriptEl: text, scriptParts: {paste, generate, brief, idea, total, tone, undo, clips, autoBtn, autoInfo,
                                                    go, draftRow, draftInfo, useScript, split}});
    return pane;
}

function clearRequest(node) {  // a run that ended before the script was written: Generate works again
    const s = readScript(node);
    if (!s.request) return;
    s.request = null;
    writeScript(node, s);
    renderScript(node);
}

function renderScript(node) {
    syncNextButton(node);
    const ui = node.m2chat;
    const parts = ui.scriptParts;
    if (!parts) return;
    const s = readScript(node);
    parts.paste.classList.toggle("on", s.mode === "paste");
    parts.generate.classList.toggle("on", s.mode === "generate");
    parts.brief.style.display = s.mode === "generate" ? "" : "none";
    if (document.activeElement !== parts.idea) parts.idea.value = s.brief.idea || "";
    if (document.activeElement !== parts.total) parts.total.value = s.brief.seconds || 60;
    if (document.activeElement !== parts.tone) parts.tone.value = s.brief.tone || "";
    if (document.activeElement !== ui.scriptEl) ui.scriptEl.value = s.text || "";
    ui.scriptEl.readOnly = false;
    parts.undo.style.display = s.undo != null ? "" : "none";
    parts.clips.replaceChildren();
    const next = s.clips.findIndex(c => !c.done);
    s.clips.forEach((clip, index) => {
        const row = el("div", "m2chat-clip" + (clip.done ? " done" : index === next ? " next" : ""));
        const box = el("input");
        box.type = "checkbox";
        box.checked = !!clip.done;
        box.title = SPANISH ? "Hecho" : "Done";
        box.onchange = () => markClip(node, index + 1, box.checked);
        const mark = clip.link === "continue" ? "↪ " : clip.link === "new" ? "✦ " : "";
        const label = el("span", "", `${index + 1}. ${mark}${clip.summary}`);
        label.title = `${clip.summary}` + (!mark ? "" : "\n" + (clip.link === "continue"
            ? (SPANISH ? "↪ Continúa el clip anterior sin corte: se escribe con los fotogramas del último clip del Bin." : "↪ Carries on the clip before it without a cut: written from the last Bin clip's frames.")
            : (SPANISH ? "✦ Escena nueva" : "✦ New scene")));
        const write = el("button", "quiet", SPANISH ? "Escribir" : "Write");
        write.title = SPANISH ? `Pedir el prompt del clip ${index + 1}` : `Ask for the prompt of clip ${index + 1}`;
        write.onclick = () => writeClip(node, index + 1);
        row.append(box, label, write);
        parts.clips.appendChild(row);
    });
    // long scripts scroll: keep the next clip in view (done clips above it, the rest below)
    const nextRow = parts.clips.querySelector(".m2chat-clip.next");
    if (nextRow && parts.clips.scrollHeight > parts.clips.clientHeight) {
        parts.clips.scrollTop = Math.max(0, nextRow.offsetTop - parts.clips.offsetTop - 2 * nextRow.offsetHeight);
    }
    parts.go.disabled = !!s.request;
    parts.go.textContent = s.request ? (SPANISH ? "✍ Escribiendo…" : "✍ Writing…") : (SPANISH ? "Generar guion" : "Generate script");
    parts.useScript.style.display = s.draft && !s.request ? "" : "none";
    parts.split.style.display = s.draft || s.request ? "none" : "";  // a draft is split by Use script
    parts.draftInfo.textContent = s.request
        ? (SPANISH ? "Escribiendo el guion (el chat no lo ve)…" : "Writing the script (the chat does not see it)…")
        : s.error ? `⚠ ${s.error}`
        : s.draft ? (SPANISH ? "Borrador: revísalo o edítalo. El chat no lo usa hasta que pulses Usar guion."
                             : "Draft: read or edit it. The chat does not use it until you press Use script.")
        : "";
    parts.draftRow.style.display = s.request || s.error || s.draft ? "" : "none";
    const auto = s.auto || {};
    parts.autoBtn.textContent = auto.on ? (SPANISH ? "■ Detener auto" : "■ Stop auto") : "▶ Auto";
    parts.autoBtn.classList.toggle("main", !!auto.on);
    const left = s.clips.filter(c => !c.done).length;
    const tries = Object.values(auto.retries || {}).reduce((a, b) => a + b, 0);
    parts.autoInfo.textContent = auto.on
        ? (SPANISH ? `en marcha · ${auto.waiting ? `generando clip ${auto.waiting.clip}` : "empezando"} · quedan ${left}` +
                     (tries ? ` · ${tries} rechazado(s)` : "")
                   : `running · ${auto.waiting ? `making clip ${auto.waiting.clip}` : "starting"} · ${left} left` +
                     (tries ? ` · ${tries} rejected` : ""))
        : (SPANISH ? `${left} clip(s) pendiente(s)` : `${left} clip(s) left`);
    if (!s.clips.length) {
        parts.clips.appendChild(el("div", "m2chat-empty", SPANISH ? "Sin clips todavía: usa «Dividir en clips» o «Generar guion»."
                                                                 : "No clips yet: use Split into clips or Generate script."));
    }
}

function setAuto(node, on, bin = null) {
    const s = readScript(node);
    s.auto = on ? {on: true, bin, retries: {}, waiting: null} : {...(s.auto || {}), on: false, waiting: null};
    writeScript(node, s);
    renderScript(node);
}

async function startAuto(node) {
    const ui = node.m2chat;
    const s = readScript(node);
    if (!s.clips.some(c => !c.done)) {
        setStatus(node, ui.status, SPANISH ? "Auto: no hay clips pendientes. Divide el guion en clips." : "Auto: no clip left. Split the script into clips.");
        return;
    }
    const bin = binName(node);
    if (!bin) {
        setStatus(node, ui.status, "Select a film first.");

        return;
    }
    if (ui.status === "thinking") return;
    ui.autoStopped = false;
    if (s.draft) { s.draft = false; writeScript(node, s); }  // starting the auto mode uses the draft
    setAuto(node, true, bin);
    ui.showTab("chat");
    if (ui.status === "waiting") await post(node, "auto");
    else await queueRun(node);
}

function stopAuto(node) {
    node.m2chat.autoStopped = true;  // a chat still thinking sends its script back: it must not switch auto on again
    setAuto(node, false);
}

const presetTexts = {};
const OWN_MARK = "★ ";  // as in prompt_chat.py: your saved system prompts
let presetInfo = null;  // {names, craft_tokens} from the server

async function loadPresetInfo(force = false) {
    if (presetInfo && !force) return presetInfo;
    try {
        const r = await api.fetchApi("/directorchat/system_presets");
        presetInfo = await r.json();
        if (Array.isArray(presetInfo.names)) presetInfo.names = presetInfo.names.filter(p => p === "User" || p.startsWith("★"));
    } catch {
        presetInfo = presetInfo || {names: null, craft_tokens: 0};
    }
    return presetInfo;
}

const estimateTokens = text => Math.round(String(text || "").length / 3.8);  // as in prompt_chat.py (±10%)

// under the System text: its size, and what really goes with every message (with the guides that are on)
function showTokens(node) {
    const ui = node.m2chat;
    if (!ui.sysTokensEl) return;
    const own = estimateTokens(ui.systemEl.value);
    const preset = String(widget(node, "system_preset")?.value || "");
    const craft = widget(node, "director_craft")?.value && !preset.toLowerCase().startsWith("h3 image")
        ? (presetInfo?.craft_tokens || 0) : 0;
    const n = v => v.toLocaleString();
    ui.sysTokensEl.textContent = craft
        ? say(`System: ~${n(own)} tokens · con la guía: ~${n(own + craft)} tokens por mensaje`,
              `System: ~${n(own)} tokens · with the guide: ~${n(own + craft)} tokens per message`)
        : say(`System: ~${n(own)} tokens por mensaje`, `System: ~${n(own)} tokens per message`);
    ui.sysTokensEl.title = say("Estimación (±10%): cada modelo cuenta un poco distinto. La guía es Director's Craft, si está activada en Settings. Lo exacto sale en la línea gris bajo cada respuesta.",
                               "Estimate (±10%): each model counts a little differently. The guide is Director's Craft, when on in Settings. The exact count is in the grey line under each reply.");
}

async function savePreset(node) {
    const ui = node.m2chat;
    const text = ui.systemEl.value.trim();
    if (!text) { setStatus(node, ui.status, say("el system prompt está vacío", "the system prompt is empty")); return; }
    const current = String(widget(node, "system_preset")?.value || "");
    const input = el("input", "m2chat-ref-label");
    input.type = "text";
    input.maxLength = 60;
    input.value = current.startsWith(OWN_MARK) ? current.slice(OWN_MARK.length) : "";
    input.placeholder = say("Nombre para guardarlo (el mismo nombre lo reemplaza)", "Name to save it (the same name replaces it)");
    input.style.flex = "1";
    const ok = el("button", "", "OK");
    const cancel = el("button", "quiet", "✕");
    const row = ui.presetRow;
    const hidden = [...row.children];
    const close = () => { input.remove(); ok.remove(); cancel.remove(); hidden.forEach(c => { c.style.display = c.dataset.was || ""; }); };
    const save = async () => {
        const name = input.value.trim();
        if (!name) { input.focus(); return; }
        try {
            const r = await api.fetchApi("/directorchat/system_preset_save", {method: "POST",
                body: JSON.stringify({name, text})});
            const data = await r.json();
            if (!data.ok) throw new Error(data.error || "not saved");
            presetTexts[data.name] = text;
            ui.presetDirty = null;
            if (presetInfo) presetInfo.names = data.names;
            setPresetChoices(node, data.names);
            setWidget(node, "system_preset", data.name);
            close();
            syncSystem(node, true);
            setStatus(node, ui.status, say(`💾 guardado como ${data.name}`, `💾 saved as ${data.name}`));
        } catch (error) {
            setStatus(node, ui.status, say(`no se pudo guardar: ${error.message || error}`, `could not save: ${error.message || error}`));
        }
    };
    hidden.forEach(c => { c.dataset.was = c.style.display; c.style.display = "none"; });
    ok.onclick = save;
    cancel.onclick = close;
    input.addEventListener("keydown", e => {
        e.stopPropagation();
        if (e.key === "Enter") save();
        if (e.key === "Escape") close();
    });
    row.append(input, ok, cancel);
    input.focus();
}

async function deletePreset(node) {
    const ui = node.m2chat;
    const name = String(widget(node, "system_preset")?.value || "");
    if (!name.startsWith(OWN_MARK)) return;
    if (ui.deleteArmed !== name) {  // a second click confirms, no dialog
        ui.deleteArmed = name;
        ui.presetDelete.textContent = say("🗑 ¿borrar?", "🗑 delete?");
        setTimeout(() => { if (ui.deleteArmed === name) { ui.deleteArmed = null; ui.presetDelete.textContent = "🗑"; } }, 4000);
        return;
    }
    ui.deleteArmed = null;
    ui.presetDelete.textContent = "🗑";
    try {
        const r = await api.fetchApi("/directorchat/system_preset_delete", {method: "POST", body: JSON.stringify({name})});
        const data = await r.json();
        if (!data.ok) throw new Error(data.error || "not deleted");
        // its text stays as your own (User), so nothing you were using disappears
        setWidget(node, "system_prompt", presetTexts[name] ?? ui.systemEl.value);
        delete presetTexts[name];
        if (presetInfo) presetInfo.names = data.names;
        setPresetChoices(node, data.names);
        setWidget(node, "system_preset", "User");
        syncSystem(node, true);
        setStatus(node, ui.status, say(`🗑 ${name} borrado (su texto quedó en User)`, `🗑 ${name} deleted (its text stays in User)`));
    } catch (error) {
        setStatus(node, ui.status, say(`no se pudo borrar: ${error.message || error}`, `could not delete: ${error.message || error}`));
    }
}

// the selector's choices: the node's list plus your saved prompts (saved ones appear without a restart)
function setPresetChoices(node, names) {
    const preset = widget(node, "system_preset");
    if (!preset || !Array.isArray(names) || !names.length) return;
    if (preset.options) preset.options.values = names;
}

// the System tab shows your own text (User, editable) or the chosen ready-made prompt (read-only)
async function syncSystem(node, changed = false) {
    const ui = node.m2chat;
    if (!ui.presetEl) return;
    const preset = widget(node, "system_preset");
    if (!presetInfo) { await loadPresetInfo(); setPresetChoices(node, presetInfo?.names); }
    const choices = preset?.options?.values || ["User"];
    if (ui.presetEl.options.length !== choices.length || [...ui.presetEl.options].some((o, i) => o.value !== choices[i])) {
        ui.presetEl.replaceChildren(...choices.map(c => { const o = el("option", "", c); o.value = c; return o; }));
    }
    const name = choices.includes(preset?.value) ? preset.value : "User";
    ui.presetEl.value = name;
    const own = name === "User";
    ui.systemEl.readOnly = !own && !name.startsWith(OWN_MARK);
    ui.systemEl.style.opacity = ui.systemEl.readOnly ? "0.8" : "";
    if (ui.presetDelete) ui.presetDelete.style.display = name.startsWith(OWN_MARK) ? "" : "none";
    if (own) {
        if (changed || document.activeElement !== ui.systemEl) ui.systemEl.value = widget(node, "system_prompt")?.value ?? "";
        showTokens(node);
        return;
    }
    if (presetTexts[name] === undefined) {
        try {
            const r = await api.fetchApi(`/directorchat/system_preset?name=${encodeURIComponent(name)}`);
            const data = await r.json();
            presetTexts[name] = data.ok ? data.text : "";
        } catch {
            presetTexts[name] = "";
        }
    }
    if (changed) ui.presetDirty = null;
    if (ui.presetEl.value === name && ui.presetDirty !== name && (changed || document.activeElement !== ui.systemEl)) {
        ui.systemEl.value = presetTexts[name];
    }
    showTokens(node);
}

function buildFull(node, root, parts) {
    const ui = node.m2chat;
    const tabs = el("div", "m2chat-tabs");
    const chatTab = el("div", "m2chat-tab on", "Chat");
    const scriptTab = el("div", "m2chat-tab", "Script");
    const systemTab = el("div", "m2chat-tab", "System");
    const settingsTab = el("div", "m2chat-tab", "Settings");
    tabs.append(chatTab, ...(SCRIPT_TAB ? [scriptTab] : []), systemTab, settingsTab);

    const tools = el("div", "m2chat-tools");
    tools.style.display = "none";

    const refBar = el("div", "m2chat-refbar");
    const refsEl = el("div", "m2chat-refs");
    const videosEl = el("div", "m2chat-videos");
    const audiosEl = el("div", "m2chat-audios");
    const labelRow = el("div", "m2chat-tools");
    labelRow.style.display = "none";
    const chatPane = el("div", "m2chat-pane");
    chatPane.append(parts.top, parts.purgePanel, tools, refBar, refsEl, audiosEl, videosEl, labelRow, parts.statusEl, parts.log, parts.pendingEl, parts.row);

    const systemPane = el("div", "m2chat-pane");
    systemPane.style.display = "none";
    const systemField = el("div", "m2chat-field");
    systemField.style.flex = "1";
    const systemEl = el("textarea");
    systemEl.spellcheck = false;
    systemEl.placeholder = SPANISH
        ? "Pega aquí tu system prompt: define para qué es el chat (referencia a video, imagen a video, texto a video, imágenes…) y la estructura de sus prompts. Vacío: el LLM solo conversa."
        : "Paste your system prompt here: it decides what the chat is for (reference-to-video, image-to-video, text-to-video, images…) and how its prompts are built. Empty: the LLM just talks.";
    systemEl.oninput = () => {
        const preset = String(widget(node, "system_preset")?.value || "");
        if (!systemEl.readOnly && !preset.startsWith(OWN_MARK)) setWidget(node, "system_prompt", systemEl.value);
        if (preset.startsWith(OWN_MARK)) {
            node.m2chat.presetDirty = preset;  // unsaved edits of a saved prompt are not overwritten
            presetSave.textContent = say("💾 guardar cambios", "💾 save changes");
        }
        showTokens(node);
    };
    // ready-made system prompts (the pack's system_prompts folder) or User: your own text
    const presetEl = el("select");
    presetEl.title = "Your style preferences accompany the MAGI-2 scene guide.";


    presetEl.onchange = () => { setWidget(node, "system_preset", presetEl.value); syncSystem(node, true); };
    const presetRow = el("div", "m2chat-tools");
    const presetSave = el("button", "quiet", "💾");
    presetSave.title = say("Guardar este system prompt con un nombre: aparece en la lista con ★ y sirve en cualquier workflow. Se guarda en ComfyUI/user/director_chat/system_prompts, así que actualizar el nodo no lo borra. Con el nombre de uno tuyo, lo reemplaza; desde uno de fábrica, crea uno tuyo.",
                           "Save this system prompt with a name: it shows in the list with ★ and works in any workflow. It is kept in ComfyUI/user/director_chat/system_prompts, so updating the node never deletes it. With the name of one of yours it replaces it; from a ready-made one it makes one of yours.");
    presetSave.onclick = () => { presetSave.textContent = "💾"; savePreset(node); };
    const presetDelete = el("button", "quiet", "🗑");
    presetDelete.title = say("Borrar este system prompt guardado (★). Pide confirmar con un segundo clic; su texto queda en User.",
                             "Delete this saved (★) system prompt. A second click confirms; its text stays in User.");
    presetDelete.style.display = "none";
    presetDelete.onclick = () => deletePreset(node);
    presetRow.append(el("b", "", "System prompt"), presetEl, presetSave, presetDelete);
    const sysTokensEl = el("span", "m2chat-auto-info");
    systemField.append(presetRow, el("span", "m2chat-auto-info", SPANISH ? "Se aplica desde el próximo mensaje." : "Applies from the next message."), systemEl, sysTokensEl);
    systemPane.append(systemField);

    // Settings: every switch of the chat, each with one line saying what it does
    const settingsPane = el("div", "m2chat-pane m2chat-settings");
    settingsPane.style.display = "none";
    const option = (name, title, line, fallback) => {
        const row = el("label", "m2chat-option");
        const box = el("input");
        box.type = "checkbox";
        box.onchange = () => { setWidget(node, name, box.checked); showTokens(node); };
        const text = el("div");
        text.append(el("b", "", title), el("span", "", line));
        row.append(box, text);
        settingsPane.appendChild(row);
        box.dataset.fallback = fallback ? "1" : "";
        return box;
    };
    const craftEl = option("director_craft", say("Director's Craft (video)", "Director's Craft (video)"),
        say("Manual de dirección (puesta en escena, cámara, continuidad, diálogo, luz, ritmo, reparaciones) que se suma al system prompt para video. Se edita en director_craft.txt.",
            "Directing manual (staging, camera, continuity, dialogue, light, rhythm, repairs) added to the system prompt for video. Edit director_craft.txt."), false);
    const videoEl = option("send_video", say("Enviar video del clip (selected take)", "Send the clip as video (selected take)"),
        "Send a video when the local provider supports it. Otherwise the writer receives ordered review frames.", false);

    const reasoningEl = option("reasoning", say("Razonamiento", "Reasoning"),
        say("El LLM piensa antes de responder: más lento y más tokens, a menudo mejores prompts.",
            "The LLM thinks before answering: slower and more tokens, often better prompts."), false);
    const saverEl = option("saver", say("Modo ahorro", "Saver mode"),
        say("Chats largos más baratos: los prompts antiguos le llegan al LLM en una línea (los de las 2 últimas respuestas completos), los fotogramas de un clip van una vez y luego solo su último frame, y cada video de referencia manda 3 fotogramas en vez de 6. Tú sigues viendo todo igual. Para cortar a mano usa 🧹.",
            "Send fewer reference video frames and shorten older clip reviews. Your full chat and previous takes stay in the film."), false);
    const keepRow = el("label", "m2chat-option");
    const keepEl = el("input");
    keepEl.type = "checkbox";
    keepEl.onchange = () => setKeep(node, keepEl.checked);
    const keepText = el("div");
    keepText.append(el("b", "", say("Conservar las imágenes de este chat", "Keep this chat's images")),
        el("span", "", say("Las imágenes adjuntas y los fotogramas de los clips se borran al reiniciar ComfyUI. Activado: este chat las guarda (JPEG, 1024 px) en input/director_chat_kept hasta que lo borres, y su exportación las lleva dentro. Solo desde ahora: las ya borradas no vuelven.",
            "The film keeps its own reference copies. Enable this to keep separate Director Chat JPEGs for chat export too.")));
    keepRow.append(keepEl, keepText);
    settingsPane.appendChild(keepRow);
    const waitEl = option("wait_for_chat", say("Esperar al chat", "Wait for the chat"),
        say("El workflow se detiene en el chat hasta que eliges un prompt. Apagado: usa el último prompt elegido sin esperar (para encolar varias ejecuciones).",
            "Pause the workflow while you direct. With this off, Run uses the selected take’s prompt. Use or Continue can still submit a reviewed card."), true);
    const tokensRow = el("label", "m2chat-option");
    const tokensEl = el("input");
    tokensEl.type = "number";
    tokensEl.min = "256";
    tokensEl.max = "16000";
    tokensEl.step = "256";
    tokensEl.style.width = "80px";
    tokensEl.onchange = () => {
        const value = Math.max(256, Math.min(16000, Math.round(Number(tokensEl.value) || 2000)));
        tokensEl.value = value;
        setWidget(node, "max_tokens", value);
    };
    const tokensText = el("div");
    tokensText.append(el("b", "", "Max tokens"), el("span", "", "Chat answer budget. Enhanced prompts reserve at least 12,288 tokens."));

    tokensRow.append(tokensEl, tokensText);
    settingsPane.appendChild(tokensRow);
    settingsPane.appendChild(el("span", "m2chat-auto-info", say("Se aplica desde el próximo mensaje.", "Applies from the next message.")));
    settingsPane.appendChild(el("span","m2chat-auto-info","Auto 0 waits for your choice. Use starts a fresh shot. Continue starts from the selected source. Add timed shots keeps every camera angle in one take."));

    const scriptPane = buildScriptPane(node);
    const show = which => {
        chatTab.classList.toggle("on", which === "chat");
        scriptTab.classList.toggle("on", which === "script");
        systemTab.classList.toggle("on", which === "system");
        settingsTab.classList.toggle("on", which === "settings");
        chatPane.style.display = which === "chat" ? "" : "none";
        scriptPane.style.display = which === "script" ? "" : "none";
        systemPane.style.display = which === "system" ? "" : "none";
        settingsPane.style.display = which === "settings" ? "" : "none";
        if (which === "script") renderScript(node);
        ui.picker?.remove();
        ui.picker = null;
        syncTools(node);
    };
    chatTab.onclick = () => show("chat");
    systemTab.onclick = () => show("system");
    settingsTab.onclick = () => show("settings");
    scriptTab.onclick = () => show("script");
    ui.showTab = show;
    systemEl.addEventListener("wheel", e => e.stopPropagation(), {passive: true});
    root.append(tabs, chatPane, scriptPane, systemPane, settingsPane);
    Object.assign(ui, {keepEl, presetRow, presetDelete, sysTokensEl, reasoningEl, saverEl, refBar, refsEl, videosEl, audiosEl, labelRow, systemEl, presetEl, waitEl, tokensEl, craftEl, videoEl});
}

function build(node, keepChats, bin = true) {
    addStyle();
    node.m2chat = {bin};
    const root = el("div", "m2chat");
    const statusEl = el("div", "m2chat-status");
    const top = el("div", "m2chat-row");
    const saved = el("select", "m2chat-saved");
    saved.title = "Open a previous chat (the current one is kept in this list).";
    const fresh = el("button", "quiet", "New chat");
    fresh.title = "Start an empty chat. The current one is kept in Previous chats.";
    const purge = el("button", "quiet", "🗑");
    purge.title = "Choose which previous chats to hide (the current chat stays).";
    // 🗑 opens a list of the previous chats: tick the ones to delete
    const purgePanel = el("div", "m2chat-purge");
    purgePanel.style.display = "none";
    const closePurge = () => { purgePanel.style.display = "none"; purgePanel.replaceChildren(); };
    const openPurge = () => {
        const archive = readState(node).archive;
        if (!archive.length) return;
        purgePanel.replaceChildren();
        const list = el("div", "m2chat-purge-list");
        list.addEventListener("wheel", e => e.stopPropagation(), {passive: true});
        const boxes = archive.map((chat, index) => {
            const row = el("label", "m2chat-purge-row");
            const box = el("input");
            box.type = "checkbox";
            box.value = String(index);
            row.append(box, el("span", "", `${chatName(chat) || chat.title || "(empty)"} · ${(chat.messages || []).length} msg`));
            list.appendChild(row);
            return box;
        });
        const go = el("button", "", "Hide 0");
        const all = el("button", "quiet", "All");
        const cancel = el("button", "quiet", "Cancel");
        const count = () => {
            const n = boxes.filter(b => b.checked).length;
            go.textContent = `Hide ${n}`;
            go.disabled = !n;
            all.textContent = n === boxes.length ? "None" : "All";
        };
        boxes.forEach(b => { b.onchange = count; });
        all.onclick = () => { const on = !boxes.every(b => b.checked); boxes.forEach(b => { b.checked = on; }); count(); };
        cancel.onclick = closePurge;
        go.onclick = () => {
            const drop = new Set(boxes.filter(b => b.checked).map(b => Number(b.value)));
            const state = readState(node);
            if (state.archive.length !== archive.length) { openPurge(); return; }  // the list changed meanwhile
            node.tm2?.retireChats(state.archive.filter((_, index) => drop.has(index)));
            state.archive = state.archive.filter((_, index) => !drop.has(index));
            writeState(node, state);
            closePurge();
            render(node);
        };
        const foot = el("div", "m2chat-row");
        foot.append(go, all, cancel);
        purgePanel.append(list, foot);
        count();
        purgePanel.style.display = "";
    };
    purge.onclick = () => (purgePanel.style.display === "none" ? openPurge() : closePurge());
    const exportButton = el("button", "quiet", "⤓");
    exportButton.title = "Export this chat to a .json file: the conversation, the prompts used in order, the system "
        + "prompt and the reference pictures (by file name; with Keep this chat's images on, its images go inside). "
        + "Import loads it again, in any workflow.";
    exportButton.onclick = () => exportChat(node);
    const importButton = el("button", "quiet", "⤒");
    importButton.title = "Import a chat exported with ⤓. It takes the place of this chat"
        + (keepChats ? ", which goes to Previous chats." : ", which is replaced.");
    const importFile = el("input");
    importFile.type = "file";
    importFile.accept = ".json,application/json";
    importFile.style.display = "none";
    importFile.onchange = () => {
        const file = importFile.files?.[0];
        importFile.value = "";
        if (file) importChat(node, file);
    };
    importButton.onclick = () => importFile.click();
    const rename = el("button", "quiet", "✎");
    rename.onclick = () => {
        const state = readState(node);
        const input = el("input", "m2chat-ref-label");
        input.type = "text";
        input.maxLength = CHAT_NAME_MAX;
        input.value = state.name || "";
        input.placeholder = say(`Nombre del chat (vacío = "${title(state.messages)}")`, `Chat name (empty = "${title(state.messages)}")`);
        input.style.flex = "1";
        const ok = el("button", "", "OK");
        const cancel = el("button", "quiet", "✕");
        const hidden = [...top.children];
        const close = () => { input.remove(); ok.remove(); cancel.remove(); hidden.forEach(c => { c.style.display = c.dataset.was || ""; }); };
        const save = () => {
            const current = readState(node);
            current.name = input.value.replace(/\s+/g, " ").trim().slice(0, CHAT_NAME_MAX);
            writeState(node, current);
            close();
            render(node);
        };
        hidden.forEach(c => { c.dataset.was = c.style.display; c.style.display = "none"; });
        ok.onclick = save;
        cancel.onclick = close;
        input.addEventListener("keydown", e => {
            e.stopPropagation();
            if (e.key === "Enter") { e.preventDefault(); save(); }
            if (e.key === "Escape") close();
        });
        top.append(input, ok, cancel);
        input.focus();
        input.select();
    };
    const stage = el("button", "quiet", "🧹");
    stage.title = say("Cerrar etapa: desde aquí el LLM recibe los prompts anteriores en una sola línea (deja de releerlos completos), pero conserva la conversación como contexto. Para cambiar de lugar, personajes o rumbo sin empezar un chat nuevo. Tú los sigues viendo y puedes usarlos.",
                      "Close stage: from here the LLM gets the earlier prompts as one line each (it stops rereading them in full) but keeps the conversation as context. To change place, characters or direction without a new chat. You still see them and can use them.");
    stage.onclick = () => closeStage(node);
    if (keepChats) {
        top.append(saved, rename, fresh, stage, purge, exportButton, importButton, importFile);
    } else {
        fresh.title = "Erase this chat and start an empty one (asks once).";
        fresh.style.flex = "1";
        top.append(rename, fresh, exportButton, importButton, importFile);
    }
    const log = el("div", "m2chat-log");
    const input = el("textarea", "m2chat-input");
    input.placeholder = SPANISH
        ? "Mensaje… (Enter: Chat · Ctrl+Enter: Prompt · Shift+Enter: nueva línea)"
        : "Message… (Enter: Chat · Ctrl+Enter: Prompt · Shift+Enter: new line)";
    const chatBtn = el("button", "", "💬 Chat");
    chatBtn.title = SPANISH ? "Conversar: el LLM responde con palabras, sin prompts, salvo que se lo pidas (\u201chazlo\u201d, \u201cdame el prompt\u201d) (Enter)."
                            : "Discuss the idea with your local writer (Enter). Press Prompt when you want a caption.";
    const send = el("button", "", "✦ Prompt");
    send.title = SPANISH
        ? "Pedir un prompt para la escena seleccionada (Ctrl+Enter). Con Auto N: el primero abre la historia y los demás la continúan solos, cada uno mirando el clip anterior."
        : "Write a prompt for the selected scene (Ctrl+Enter). With Auto N the first clip opens the story and the others continue it.";
    const sendClip = el("button", "cont", SPANISH ? "🎞 Continuar" : "🎞 Continue");
    sendClip.title = SPANISH
        ? "Pedir un prompt que continúe la toma elegida de la escena anterior. Auto genera los siguientes clips."
        : "Ask for a prompt continuing the selected take of the previous scene. Auto carries the sequence forward.";
    sendClip.title += " The entire selected duration is new footage.";

    sendClip.onclick = () => startChain(node);
    const autoEl = el("input", "m2chat-auto");
    autoEl.type = "number";
    autoEl.min = "0";
    autoEl.max = String(AUTO_MAX);
    autoEl.value = String(node.properties?.m2chat_auto ?? 0);
    autoEl.title = "Auto 0 waits for your choice. A higher number schedules that many scenes, one at a time.";


    autoEl.onchange = () => {
        autoEl.value = String(autoCount(node));
        node.properties = node.properties || {};
        node.properties.m2chat_auto = Number(autoEl.value);
    };
    const autoRow = el("label", "m2chat-auto-row", "Auto ");
    autoRow.title = autoEl.title;
    autoRow.append(autoEl);
    const reviewEl = el("input");
    reviewEl.type = "checkbox";
    reviewEl.checked = !!node.properties?.m2chat_review;
    reviewEl.onchange = () => {
        node.properties = node.properties || {};
        node.properties.m2chat_review = reviewEl.checked;
    };
    const reviewRow = el("label", "m2chat-auto-row");
    reviewRow.append(reviewEl, document.createTextNode(" Review"));
    const stop = el("button", "quiet", "Stop");
    reviewRow.title = SPANISH
        ? "Auto revisa la toma seleccionada, guarda cada intento y permite dos reintentos."
        : "Review the selected Auto take and retry up to twice. Every rejected take stays in the film. Use randomized seeds.";
    stop.title = "Stop the waiting workflow.";
    const buttons = el("div", "m2chat-row tm2-actions");
    buttons.append(chatBtn, send, stop);
    if (keepChats && bin) {
        buttons.insertBefore(sendClip, stop);
        buttons.insertBefore(autoRow, stop);
        buttons.insertBefore(reviewRow, stop);
    } else if (keepChats && !bin) {  // Simple: Auto writes the next clip after each run, without looking at it
        autoEl.title = autoRow.title = SPANISH
            ? "Auto: cuántos clips escribe el chat solo (0 = apagado). Pon el número y pulsa ✦ Prompt: el LLM reparte la historia, escribe el clip 1 y lo lanza; al terminar cada run escribe el siguiente, siguiendo la historia (no ve los clips: cada uno es su propio plano). Lo que escribas mientras corre se usa en la siguiente vuelta. Stop lo detiene."
            : "Auto: how many clips the chat writes alone (0 = off). Set it and press ✦ Prompt: the LLM splits the story, writes clip 1 and runs it; when each run ends it writes the next one, carrying the story on (it does not see the clips: each is its own shot). What you type while it runs is used in the next turn. Stop ends it.";
        buttons.insertBefore(autoRow, stop);
    }
    if (keepChats && SCRIPT_TAB) {
        const nextBtn = el("button", "cont", "▶ Clip");
        nextBtn.style.display = "none";
        nextBtn.onclick = () => { const n = nextClip(node); if (n) writeClip(node, n); };
        buttons.insertBefore(nextBtn, stop);
        node.m2chat.nextBtn = nextBtn;
    }
    const attach = el("button", "quiet", "📎");
    attach.title = "Attach an image to your message (or paste it with Ctrl+V, or drop it here).";
    const picker = el("input");
    picker.type = "file";
    picker.accept = "image/*";
    picker.multiple = true;
    picker.style.display = "none";
    picker.onchange = () => { addAttachments(node, picker.files); picker.value = ""; };
    attach.onclick = () => picker.click();
    if (keepChats) buttons.prepend(attach, picker);
    const pendingEl = el("div", "m2chat-pending");
    pendingEl.style.display = "none";
    const row = el("div", "m2chat-row tm2-composer");
    row.append(input, buttons);
    if (keepChats) {
        buildFull(node, root, {top, purgePanel, statusEl, log, pendingEl, row});
    } else {
        root.append(top, statusEl, log, pendingEl, row);
    }
    if (keepChats) {
        input.addEventListener("paste", e => {
            const files = [...(e.clipboardData?.items || [])].filter(i => i.kind === "file").map(i => i.getAsFile());
            if (files.some(f => f?.type?.startsWith("image/"))) {
                e.preventDefault();
                addAttachments(node, files);
            }
        });
        for (const type of ["dragenter", "dragover"]) {
            root.addEventListener(type, e => {
                if ([...(e.dataTransfer?.types || [])].includes("Files")) {
                    e.preventDefault();
                    e.stopPropagation();
                }
            });
        }
        root.addEventListener("drop", e => {
            if (!e.dataTransfer?.files?.length) return;
            e.preventDefault();
            e.stopPropagation();  // otherwise ComfyUI would load the image as a new node
            addAttachments(node, e.dataTransfer.files);
        });
    }
    for (const type of ["keydown", "keyup", "keypress"]) {
        root.addEventListener(type, e => e.stopPropagation());
    }
    log.addEventListener("wheel", e => e.stopPropagation(), {passive: true});
    input.addEventListener("keydown", e => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (e.ctrlKey || e.metaKey) send.click(); else chatBtn.click();
        }
    });
    chatBtn.onclick = () => sendMessage(node, false, null, "chat");
    send.onclick = () => {
        if (keepChats && autoCount(node)) return startChain(node, !node.tm2.continuing());
        return sendMessage(node, false, null, "prompt");
    };

    fresh.onclick = () => newChat(node);
    saved.onchange = () => { if (saved.value !== "") openSaved(node, Number(saved.value)); };
    stop.onclick = () => {
        if (keepChats && readScript(node).auto?.on) stopAuto(node);
        const running = ["waiting", "thinking"].includes(node.m2chat.status);
        stopChain(node);
        if (running) post(node, "stop");
    };
    Object.assign(node.m2chat, {root, statusEl, log, input, send, sendClip, stop, autoEl, reviewEl, saved, rename, fresh, purge, pendingEl, pending: [],
                                keepChats, full: keepChats, status: "idle", note: "", execId: String(node.id)});
    node.m2chat.stateWidget = widget(node, "chat_state");
    hideWidget(node.m2chat.stateWidget);
    if (keepChats) for (const name of FULL_HIDDEN) hideWidget(widget(node, name));
    node.tm2 = mountConsole(node, root, {render, usePrompt, readState, writeState, widget, setWidget, hideWidget,
        setStatus, stopChain, syncTools, clearPending, binName, refresh, fullHidden: FULL_HIDDEN,
        replace:(n,state) => post(n,"replace", JSON.stringify({messages:state.messages,chosen:state.chosen || ""}))});
    node.m2chat.execId = "tm2-" + node.tm2.session;
    render(node);
}

function matches(node, id) {
    return node.m2chat.execId === String(id);
}

function onState(detail) {
    for (const node of nodes) {
        if (!node.m2chat || !matches(node, detail.node)) continue;
        node.m2chat.execId = String(detail.node);
        node.m2chat.status = detail.status === "done" ? "done" : detail.status;
        node.m2chat.note = detail.note || "";
        node.m2chat.pictures = detail.pictures ?? null;
        node.m2chat.newPictures = detail.fresh || [];
        const state = readState(node);
        const pending = node.m2chat.pendingTurn;
        const messages = mergeTurns(state.messages, detail.messages || [], pending);
        if (pending && messages.length > pending.at) node.m2chat.pendingTurn = null;
        writeState(node, {messages, chosen: detail.chosen || "", go: state.go,
                          archive: state.archive, seen: detail.seen ?? state.seen, cont: state.cont,
                          used: detail.used !== undefined ? detail.used : state.used, sequence: state.sequence,
                          name: state.name, id: state.id, keep: state.keep});
        if (node.m2chat.full && detail.script && typeof detail.script === "object") {
            const typing = document.activeElement === node.m2chat.scriptEl;
            const script = typing ? {...detail.script, text: readScript(node).text} : {...detail.script};
            if (node.m2chat.autoStopped && script.auto) script.auto = {...script.auto, on: false, waiting: null};
            writeScript(node, script);
        }
        render(node);
        chainState(node, detail.status, detail.messages || []);
    }
}

async function refresh(node) {
    try {
        const r = await api.fetchApi(`/directorchat/state?node=${encodeURIComponent(node.m2chat.execId)}`);
        const data = await r.json();
        if (data.status && data.status !== "idle") onState(data);
    } catch {
        // the server answers when the node is waiting; nothing to do otherwise
    }
}

app.registerExtension({
    name: "TFTC.MAGI2.Director",
    setup() {
        api.addEventListener(EVENT, e => onState(e.detail || {}));
        api.addEventListener("tm2.rejoined", event => {
            for (const node of nodes) node.tm2?.rejoined(event.detail);
        });
        api.addEventListener("tm2.started", event => {
            for (const node of nodes) {
                if (node.tm2?.session === event.detail.session) node.tm2.started(event.detail);
            }
        });
        api.addEventListener("execution_interrupted", event => {
            for (const node of nodes) {
                if (!node.tm2?.owns(event.detail)) continue;
                node.tm2.failed();
                if (node.m2chat?.chain) stopChain(node);
                if (node.m2chat && ["waiting", "thinking"].includes(node.m2chat.status)) setStatus(node, "stopped");
                if (node.m2chat?.full) clearRequest(node);
                if (node.m2chat?.full && readScript(node).auto?.on) {
                    stopAuto(node);
                    setStatus(node, "stopped", SPANISH ? "auto detenido" : "auto stopped");
                }
            }
        });
        api.addEventListener("execution_error", event => {
            for (const node of nodes) {
                if (!node.tm2?.owns(event.detail)) continue;
                node.tm2.failed();
                if (node.m2chat?.chain) stopChain(node, SPANISH ? "error en el workflow" : "workflow error");
                if (node.m2chat?.full) clearRequest(node);
                if (node.m2chat?.full && readScript(node).auto?.on) {
                    stopAuto(node);
                    setStatus(node, "stopped", SPANISH ? "auto detenido: error en el workflow" : "auto stopped: workflow error");
                }
            }
        });
        // auto mode: when a run that the chat sent a prompt into finishes, queue the next one
        api.addEventListener("tm2.completed", async event => {
            for (const node of nodes) {
                if (node.tm2?.session !== event.detail.session) {
                    if (node.tm2?.observing(event.detail)) node.tm2.reload().catch(e => node.tm2.warn(String(e)));
                    continue;
                }
                try { await node.tm2.completed(event.detail); }
                catch (error) { stopChain(node,String(error)); node.tm2.warn(String(error)); continue; }
                if (!event.detail.take) continue;
                const chain = node.m2chat?.chain;
                if (chain && chain.phase === "running") {
                    if (chain.redo) {  // the corrected take is done: review it before going on
                        chain.redo = false;
                        chain.retry += 1;
                        chain.phase = "next";
                        setStatus(node, "queued");
                        setTimeout(() => queueRun(node), 300);
                    } else if (chain.review && chain.step === chain.total) {  // one more turn to check the last clip
                        chain.step += 1;
                        chain.retry = 0;
                        chain.phase = "next";
                        setStatus(node, "queued");
                        setTimeout(() => queueRun(node), 300);
                    } else if (chain.step >= chain.total) {
                        node.m2chat.chain = null;
                        setStatus(node, "idle", SPANISH ? `auto terminado: ${chain.total} clip(s)` : `auto done: ${chain.total} clip(s)`);
                    } else {
                        chain.step += 1;
                        chain.retry = 0;
                        chain.phase = "next";
                        setStatus(node, "queued");
                        setTimeout(() => queueRun(node), 300);
                    }
                    continue;
                }
                if (node.m2chat?.full && node.m2chat.status === "done" && readScript(node).auto?.on) {
                    node.m2chat.status = "idle";
                    setTimeout(() => queueRun(node), 300);
                    continue;
                }
            }
        });
    },
    nodeCreated(node) {
        if ((node.comfyClass ?? node.type) !== "TFTC_MAGI2_Director" || node.tm2) return;
        node.widgets ??= [];
        nodes.add(node);
        build(node, true, true);
        node.tm2.onDispose = () => nodes.delete(node);
        if (node.size[0] < 550 || node.size[1] < 980) {
            node.setSize([Math.max(620,node.size[0]), Math.max(1350,node.size[1])]);
        }
        setTimeout(() => node.tm2?.initialize(), 0);
    },
    loadedGraphNode(node) {
        if (!node.tm2) return;
        for (const name of FULL_HIDDEN) hideWidget(widget(node,name));
        hideWidget(node.m2chat.stateWidget);
        node.tm2.initialize();
    },
});
