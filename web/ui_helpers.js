/**
 * Pure, side-effect-free UI helpers compatible with both Classic LiteGraph and Nodes 2.0 (Vue).
 * Safe to import directly in browser extensions and Node.js unit tests.
 */

export function ensureUniqueWidgetName(node, preferredName) {
    const existing = new Set((node.widgets ?? []).map((w) => w?.name).filter(Boolean));
    if (!existing.has(preferredName)) {
        return preferredName;
    }
    let idx = 1;
    while (existing.has(`${preferredName}_${idx}`)) {
        idx += 1;
    }
    return `${preferredName}_${idx}`;
}

export function isolateCanvasPointerEvents(element, { isolateWheel = true } = {}) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const opts = controller ? { signal: controller.signal } : undefined;

    const stopPointer = (ev) => {
        ev.stopPropagation();
    };

    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick"]) {
        element.addEventListener(type, stopPointer, opts);
    }

    if (isolateWheel) {
        element.addEventListener(
            "wheel",
            (ev) => {
                const canScrollY = element.scrollHeight > element.clientHeight;
                const canScrollX = element.scrollWidth > element.clientWidth;
                if (canScrollY || canScrollX) {
                    ev.stopPropagation();
                }
            },
            { passive: true, ...(opts ?? {}) }
        );
    }

    return () => controller?.abort();
}

export function createSyncSafeDomBinding(initialValue, applyDomValue) {
    let currentValue = initialValue;
    return {
        getValue() {
            return currentValue;
        },
        setValue(nextValue) {
            currentValue = nextValue ?? "";
            applyDomValue(currentValue);
        },
    };
}
