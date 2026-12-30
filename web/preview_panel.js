/** This switch affects this console only. Mamad owns the sampler preview. */
export function previewPanel({node, root, modal, panel, close, warn, locked}) {
    const trigger = root.querySelector(".tm2-preview-toggle");
    const enabled = () => node.properties.tm2_preview?.enabled !== false;
    function refresh() {
        trigger.dataset.mode = enabled() ? "on" : "off";
        trigger.title = "Live preview in the main player · " + (enabled() ? "On" : "Off");
        trigger.querySelector("span").textContent = enabled() ? "Live preview" : "Preview off";
    }
    function open() {
        if (locked()) return warn("Change the player after the current job finishes.");
        panel("Live preview", '<div class="cardx stack"><label><input name="live" type="checkbox" ' +
            (enabled() ? "checked" : "") + '> Show Mamad’s live frames in the main player</label>' +
            '<small>Works here and in Focus. The finished take replaces the silent preview. ' +
            'Turn off VideoHelperSuite latent previews for this workflow if another player takes over. ' +
            'Your global ComfyUI settings stay unchanged.</small>' +
            '<div class="row"><button data-do="close">Cancel</button><button class="go" data-do="apply-preview">Apply</button></div></div>');
    }
    function apply() {
        node.properties.tm2_preview = {enabled:modal.querySelector('[name="live"]').checked};
        node.graph?.setDirtyCanvas?.(true, true);
        refresh();
        close();
    }
    return {open, apply, refresh, reset() {}};
}
