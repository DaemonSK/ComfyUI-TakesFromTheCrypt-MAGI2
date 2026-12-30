// Presentation only. The DOM widget remains owned by ComfyUI in either view.
const themes = [
    {key:"studio", label:"Vintage studio", art:
        '<rect width="48" height="32" fill="#581b26"/><path fill="#8e3038" d="M0 0h9l-3 32H0zm48 0h-9l3 32h6z"/>' +
        '<path fill="none" stroke="#e6af70" d="M5 10 24 4l19 6v12l-19 6-19-6Z"/>' +
        '<path fill="#ffe2a9" d="m24 7 2 7 8 2-8 2-2 7-2-7-8-2 8-2zM9 15h4v2H9zm26 0h4v2h-4z"/>'},
    {key:"tape", label:"VHS horror", art:
        '<rect width="48" height="32" fill="#eddfb9"/><rect x="5" y="5" width="38" height="14" rx="2" fill="#252532"/>' +
        '<path fill="#f3e7c7" d="M12 8a4 4 0 1 0 .1 0zm24 0a4 4 0 1 0 .1 0zM19 11h10v2H19z"/>' +
        '<path fill="#bc312b" d="M0 23h18l-5 9H0Z"/><path fill="#e36125" d="M18 23h9l-5 9h-9Z"/>' +
        '<path fill="#dfa438" d="M27 23h9l-5 9h-9Z"/><path fill="#337c86" d="M36 23h9l-5 9h-9Z"/><path fill="#29354e" d="M45 23h3v9h-8Z"/>'},
    {key:"noir", label:"Premium cinema", art:
        '<rect width="48" height="32" fill="#17161a"/><path fill="#541c28" d="M0 0h31L11 32H0Z"/>' +
        '<path fill="#b33344" d="M24 0h7L11 32H4Z"/><path fill="none" stroke="#f1ccc7" stroke-width="1.5" d="M30 7a9 9 0 1 0 6 15M27 11a5 5 0 1 0 5 9"/>'},
];
const art = t => '<svg class="tm2-sample" viewBox="0 0 48 32" aria-hidden="true">' + t.art + '</svg>';
const icon = d => '<svg class="tm2-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
const check = icon("M4 10l4 4 8-9");
const expand = icon("M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5");
const graph = icon("M2 7h5v6H2zM13 2h5v5h-5zm0 11h5v5h-5zM7 10h3M13 4.5h-3v11h3");
const focusLabel = expand + '<span>Focus<span class="tm2-extra"> console</span></span>';
const returnLabel = graph + '<span><span class="tm2-extra">Show </span>workflow</span>';
let nextId = 0;

export function toolbar() {
    const id = "tm2-themes-" + (++nextId);
    return '<div class="tm2-head"><button type="button" class="tm2-preview-toggle" data-do="preview">' +
        icon("M2 3h16v11H2zM7 17h6M10 14v3M8 6l5 2.5L8 11z") + '<span>Live Preview</span></button>' +
        '<div class="tm2-picker"><button type="button" class="tm2-theme" aria-haspopup="listbox" aria-expanded="false" aria-controls="' + id + '" title="Choose theme">' +
        '<span class="tm2-choice"></span>' + icon("M5 8l5 5 5-5") + '</button>' +
        '<div class="tm2-themes" id="' + id + '" role="listbox" aria-label="Theme" hidden>' +
        themes.map(t => '<button type="button" role="option" data-theme="' + t.key + '" tabindex="-1">' +
            art(t) + '<span>' + t.label + '</span>' + check + '</button>').join("") + '</div></div>' +
        '<button type="button" class="tm2-focus-toggle" title="Focus console">' + focusLabel + '</button></div>';
}

export function themeIndex(value) {
    return Math.max(0, themes.findIndex(t => t.key === value));
}

export function navigateTheme(index, key) {
    if (key === "Home") return 0;
    if (key === "End") return themes.length - 1;
    if (key === "ArrowDown") return Math.min(themes.length - 1, index + 1);
    if (key === "ArrowUp") return Math.max(0, index - 1);
    for (let step = 1; step <= themes.length; step++) {
        const next = (index + step) % themes.length;
        if (themes[next].label[0].toLowerCase() === key.toLowerCase()) return next;
    }
    return -1;
}

// An embedded widget can end below the viewport or be cropped by a zoomed
// canvas. Lift only a clipped menu into the top layer and size it in screen pixels.
export function menuPosition(button, width, height, vw, vh) {
    const clamp = (n, max) => Math.max(6, Math.min(n, max - 6));
    const top = button.bottom + height + 12 <= vh ? button.bottom + 6 : button.top - height - 6;
    return {left:clamp(button.right - width, vw - width), top:clamp(top, vh - height)};
}

function bindPicker(root, onChange, signal) {
    const picker = root.querySelector(".tm2-picker");
    const trigger = picker.querySelector(".tm2-theme");
    const menu = picker.querySelector(".tm2-themes");
    const options = [...menu.querySelectorAll('[role="option"]')];
    let active = 0;
    function select(value) {
        active = themeIndex(value);
        const t = themes[active];
        themes.forEach(({key}, i) => {
            root.classList.toggle(key, i === active);
            options[i].setAttribute("aria-selected", String(i === active));
        });
        trigger.querySelector(".tm2-choice").innerHTML = art(t) + "<span>" + t.label + "</span>";
        trigger.setAttribute("aria-label", "Theme, " + t.label);
    }
    function close(refocus = false) {
        if (menu.hidden) return;
        if (menu.hasAttribute("popover")) {
            if (menu.matches(":popover-open")) menu.hidePopover();
            menu.removeAttribute("popover");
            menu.style.removeProperty("left");
            menu.style.removeProperty("top");
            window.removeEventListener("resize", dismiss);
            document.removeEventListener("wheel", outside, true);
        }
        menu.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
        document.removeEventListener("pointerdown", outside, true);
        if (refocus) trigger.focus({preventScroll:true});
    }
    function outside(e) {
        if (!picker.contains(e.target)) close();
    }
    function dismiss() { close(); }
    function open() {
        trigger.setAttribute("aria-expanded", "true");
        menu.hidden = false;
        const rect = menu.getBoundingClientRect();
        if (menu.showPopover && (rect.left < 0 || rect.right > innerWidth || rect.bottom > innerHeight || rect.top < 0)) {
            menu.setAttribute("popover", "manual");
            menu.showPopover();
            const pos = menuPosition(trigger.getBoundingClientRect(), menu.offsetWidth, menu.offsetHeight, innerWidth, innerHeight);
            menu.style.left = pos.left + "px";
            menu.style.top = pos.top + "px";
            window.addEventListener("resize", dismiss);
            document.addEventListener("wheel", outside, {capture:true, passive:true});
        }
        options[active].focus({preventScroll:true});
        document.addEventListener("pointerdown", outside, true);
    }
    trigger.addEventListener("click", () => menu.hidden ? open() : close(), {signal});
    picker.addEventListener("focusout", e => {
        if (e.relatedTarget && !picker.contains(e.relatedTarget)) close();
    }, {signal});
    picker.addEventListener("keydown", e => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
        if (e.key === "Escape" && !menu.hidden) {
            e.preventDefault();
            e.stopPropagation();
            close(true);
            return;
        }
        if (e.key === "Tab" && !menu.hidden) { close(true); return; }
        const index = navigateTheme(options.indexOf(e.target), e.key);
        if (index < 0) return; // Native button activation handles Enter and Space.
        e.preventDefault();
        e.stopPropagation();
        if (menu.hidden) {
            open();
            if (e.key.startsWith("Arrow")) return;
        }
        options[index].focus({preventScroll:true});
    }, {signal});
    options.forEach((option, i) => option.addEventListener("click", () => {
        close(true);
        if (active === i) return;
        select(themes[i].key);
        onChange(themes[i].key);
    }, {signal}));
    signal.addEventListener("abort", () => close(), {once:true});
    return {select, close, isOpen: () => !menu.hidden};
}

let activeView, closeViewer;

// The original media viewers are body-level overlays. Keep them above a focused
// console, including when a reference opens from the chat or the input library.
export function presentViewer(box, cleanup) {
    closeViewer?.();
    document.body.appendChild(box);
    if (activeView) {
        box.setAttribute("popover", "manual");
        box.showPopover();
    }
    const dismiss = () => {
        if (closeViewer !== dismiss) return;
        closeViewer = undefined;
        cleanup();
        box.remove();
    };
    closeViewer = dismiss;
    return dismiss;
}

function cycleTab(root, e) {
    const targets = [...root.querySelectorAll("button,input,textarea,select,a[href],video[controls],[tabindex]")].filter(
        el => el.tabIndex >= 0 && !el.disabled && !el.closest("[inert]") && el.getClientRects().length);
    const first = targets[0], last = targets.at(-1);
    if (first && (e.shiftKey ? e.target === first : e.target === last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus({preventScroll:false});
    }
}

export function bindToolbar(root, onChange, closePanel) {
    const events = new AbortController();
    const picker = bindPicker(root, onChange, events.signal);
    const toggle = root.querySelector(".tm2-focus-toggle");
    const modal = root.querySelector(".tm2-modal");
    let embeddedScroll = 0;
    let focused = false;
    function keys(e) {
        if (e.isComposing || e.defaultPrevented || document.fullscreenElement || closeViewer || picker.isOpen()) return;
        if (e.key === "Tab") {
            if (root.contains(e.target)) cycleTab(root, e);
            return;
        }
        if (e.key !== "Escape" || (e.target !== document.body && !root.contains(e.target))) return;
        // Nested chat editors, search and native selects have their own Escape handling.
        if (e.target.matches("select,input,.m2chat textarea:not(.m2chat-input)") && modal.hidden) return;
        e.preventDefault();
        e.stopPropagation();
        if (!modal.hidden) closePanel();
        else leave();
    }
    function leave(restore = true) {
        if (!focused) return;
        focused = false;
        activeView = undefined;
        closeViewer?.();
        picker.close();
        document.removeEventListener("keydown", keys, true);
        if (root.matches(":popover-open")) root.hidePopover();
        root.removeAttribute("popover");
        root.removeAttribute("role");
        root.removeAttribute("aria-label");
        toggle.innerHTML = focusLabel;
        toggle.title = "Focus console";
        if (restore && root.isConnected) {
            root.scrollTop = embeddedScroll;
            toggle.focus({preventScroll:true});
        }
    }
    function enter() {
        if (!root.isConnected) return;
        activeView?.(false);
        picker.close();
        embeddedScroll = root.scrollTop;
        // The browser's top layer escapes LiteGraph transforms without moving the
        // widget. Detaching even briefly can interrupt a playing take.
        root.setAttribute("popover", "manual");
        root.setAttribute("role", "dialog");
        root.setAttribute("aria-label", "The Pines Director Console");
        activeView = leave;
        focused = true;
        try {
            root.showPopover();
            if (!root.matches(":popover-open")) return leave();
        } catch {
            leave();
            return;
        }
        toggle.title = "Show workflow (Esc)";
        toggle.innerHTML = returnLabel;
        toggle.focus({preventScroll:true});
        document.addEventListener("keydown", keys, true);
    }
    toggle.hidden = typeof root.showPopover !== "function";
    toggle.addEventListener("click", () => focused ? leave() : enter(), {signal:events.signal});
    root.addEventListener("toggle", () => {
        if (focused && !root.matches(":popover-open")) leave(false);
    }, {signal:events.signal});
    root.addEventListener("wheel", e => {
        if (focused) e.stopPropagation();
    }, {passive:true, signal:events.signal});
    return {
        themeTo: picker.select,
        dispose() { leave(false); events.abort(); },
    };
}
