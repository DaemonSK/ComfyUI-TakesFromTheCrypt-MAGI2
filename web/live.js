// Mamad streams many independent images at one sampling step. Keep the
// client-owned job and the exact sampler identity, never an unscoped preview.
export function watchPreviews(api, graph, run, show, disconnect, sampler, progress = () => {}) {
    if (!run || sampler == null) return () => {};
    const target = String(sampler);
    const nodes = graph?.nodes ?? [];
    if (!nodes.some(n => String(n.id) === target && (n.mode ?? 0) === 0 &&
        ["MAGI2HomeKSampler","MAGI2HomeKSamplerAdvanced"].includes(n.type ?? n.comfyClass))) return () => {};
    const events = new AbortController();
    const options = {signal:events.signal};
    let active = null;
    api.addEventListener("progress_state", ({detail:d}) => {
        if (d?.prompt_id !== run) return;
        active = Object.values(d.nodes ?? {}).find(n => n.state === "running" &&
            n.prompt_id === run && String(n.node_id) === target);
        if (active) progress(active.value, active.max);
    }, options);
    api.addEventListener("b_preview_with_metadata", ({detail:d}) => {
        if (!active || d?.jobId !== run || String(d.nodeId) !== target ||
            !(d.blob instanceof Blob) || !["image/jpeg","image/png","image/webp"].includes(d.blob.type)) return;
        show(d.blob, active.value, active.max);
    }, options);
    api.addEventListener("reconnecting", () => { events.abort(); disconnect(); }, options);
    return () => events.abort();
}

// Keep the selected take mounted. Decode offscreen and swap only when a
// complete frame is available, so an MP4 load never blanks the monitor.
export function livePlayer(main, onAir) {
    let current, pending, next, stop, progressBar;
    function progress(step, total) {
        const monitor = main.querySelector(".main-player");
        if (!monitor || !total) return;
        if (!progressBar) {
            progressBar = document.createElement("progress");
            progressBar.className = "tm2-sampling";
            progressBar.setAttribute("aria-label", "MAGI-2 sampling progress");
        }
        progressBar.max = total;
        progressBar.value = step;
        progressBar.title = "Sampling " + step + " / " + total;
        if (progressBar.parentNode !== monitor) monitor.append(progressBar);
    }
    function drain() {
        const frame = next;
        next = null;
        if (frame) show(...frame);
    }
    const layer = document.createElement("div");
    layer.className = "tm2-live";
    const badge = document.createElement("span");
    badge.className = "tm2-live-badge";
    layer.append(badge);

    function release(media) {
        if (!media) return;
        media.onload = media.onloadeddata = media.onerror = null;
        media.pause?.();
        media.remove();
        URL.revokeObjectURL(media.src);
        media.removeAttribute("src");
        media.load?.();
    }
    function show(blob, step, total) {
        if (pending) { next = [blob,step,total]; return; }
        const video = blob.type === "video/mp4";
        const media = pending = document.createElement(video ? "video" : "img");
        if (video) {
            media.muted = media.loop = media.playsInline = true;
            media.preload = "auto";
        } else media.alt = "Live preview";
        media.onerror = () => {
            if (pending === media) {
                release(pending);
                pending = null;
                drain();
            }
        };
        media[video ? "onloadeddata" : "onload"] = () => {
            if (pending !== media) return;
            const monitor = main.querySelector(".main-player");
            if (!monitor) {
                release(media);
                pending = null;
                return;
            }
            pending = null;
            release(current);
            current = media;
            monitor.querySelector(":scope > video")?.pause();
            badge.textContent = total > 0 ? "LIVE  ·  " + step + " / " + total : "LIVE";
            layer.append(media);
            if (layer.parentNode !== monitor) {
                monitor.append(layer);
                onAir(true);
            }
            if (video) media.play().catch(() => {});
            drain();
        };
        media.src = URL.createObjectURL(blob);
    }
    function finish() {
        stop?.();
        progressBar?.remove();
        progressBar = next = null;
        release(pending);
        pending = stop = null;
    }
    function end() {
        finish();
        if (!current) return;
        release(current);
        current = null;
        layer.remove();
        onAir(false);
    }
    return {
        start(api, graph, run, integratedId, enabled = true) {
            end();
            stop = watchPreviews(api, graph, run, enabled ? show : () => {}, end, integratedId, progress);
        },
        finish, end,
    };
}
