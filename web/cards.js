import { active, scenes, selected, pad } from "./model.js";

// Director Chat rebuilds the list on every update and only preserves its own
// fields. Keep the local link on the requesting turn, including in saved chats.
export function mergeTurns(previous, incoming, pending) {
    let sameChat = true;
    return incoming.map((message, at) => {
        const old = previous[at];
        if (old && (old.role !== message.role || old.text !== message.text || old.mode !== message.mode)) sameChat = false;
        if (!sameChat) return message;
        // A waiting session still holds the original draft. Its final "done"
        // event must not undo the operator's edits to the chosen card.
        if (message.role === "assistant" && old?.tm2Edited && previous[at-1]?.tm2Scene &&
            old.prompts?.length === message.prompts?.length) {
            return {...message, prompts:old.prompts, tm2Edited:true};
        }
        if (message.role !== "user" || (!old?.tm2Scene && !["prompt","continue"].includes(message.mode))) return message;
        const sent = !old && pending?.at === at && pending.text === message.text;
        const origin = old?.tm2Scene ?? (sent ? pending.origin : null);
        return origin ? {...message, tm2Scene: origin} : message;
    });
}

export function rememberCard(messages, card, take) {
    const origin = messages.find(m => m.tm2Scene?.turn === card.turn)?.tm2Scene;
    if (!origin) return;
    origin.picks ??= {};
    origin.picks[take] = card.option;
}

// An Auto scene only receives its permanent ID after Save Scene finishes.
export function rememberAuto(messages, origin, take) {
    for (let i=messages.length-1;i>0;i--) {
        const answer = messages[i], request = messages[i-1];
        if (!answer.prompts?.length) continue;
        if (request.role !== "user" || request.tm2Scene) return;
        request.tm2Scene = {...origin,picks:{[take]:0}};
        return;
    }
}

export function referenceKey(values, pins = {}) {
    return JSON.stringify(values.map(group => group.map(row => {
        if (!row?.name) return null;
        const path = [row.subfolder,row.name].filter(Boolean).join("/").replaceAll("\\","/");
        const id = pins[path] || (/^director_chat_kept\/TM2-/.test(path) ? row.name : path);
        return [id,row.label ?? "",row.start ?? 0,row.end ?? 0,row.mute ?? false,row.sound !== false,row.length ?? 0,
            row.start_time ?? 0,row.end_time ?? 0,row.trim_start ?? 0,row.trim_end ?? 0];
    })));
}

// Resolve labels from stable IDs, never from a title or a prompt string.
export function cardView(film, state) {
    const visible = scenes(film);
    const scene = active(film);
    const take = selected(scene);
    const labels = new Map(visible.map((z, i) => [z.id, "Scene " + pad(i + 1)]));
    const cards = new Map();
    const matches = [];
    let chosen;
    state.messages.forEach((reply, at) => {
        if (reply.role !== "assistant" || !reply.prompts?.length) return;
        const request = state.messages[at - 1];
        const origin = request?.tm2Scene;
        const local = origin && film && origin.film === film.id;
        let label = local && labels.get(origin.scene);
        if (local && !label && film.scenes.some(z => z.id === origin.scene && z.removed)) label = "Removed scene";
        const options = reply.prompts.map((prompt, option) => {
            const clip = Number(reply.clips?.[option] || 0);
            const legacy = (clip ? `Clip ${clip} · ` : "") + `Prompt ${option + 1}`;
            const card = {label: label ? label + (reply.prompts.length > 1 ? ` · Option ${option + 1}` : "") : legacy};
            if (label) card.turn = origin.turn;
            card.origin = origin;
            card.stale = Boolean(origin && (!local || origin.scene !== scene?.id));
            if (!film) {
                if (prompt === state.chosen) card.selected = state.cont ? "continued" : "chosen";
            } else if (take && local && origin.picks?.[take.id] === option) {
                chosen = card;
            } else if (take && (!origin || (local && origin.scene === scene.id)) && prompt.trim() === take.prompt) {
                matches.push(card);
            }
            return card;
        });
        cards.set(reply, options);
    });
    if (!chosen && matches.length === 1) chosen = matches[0];
    if (chosen) chosen.selected = take.source ? "continued" : "chosen";
    return cards;
}
