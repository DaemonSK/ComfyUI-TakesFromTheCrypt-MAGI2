---
schema: comfyui-compat/1
supported:
  comfyui_min: "0.50.0"
  comfyui_max: ""
  comfy_api: "v0_0_2"
  node_schema: "V3"
  python: [">=3.10", "<3.15"]
  pytorch: ""
verified:
  date: "2026-12-30"
  comfyui_version: "0.50.0"
  comfyui_commit: "b1236404b5548be324833da7504bf4152eface82"
  frontend_version: "1.62.4"
  frontend_pinned_by_backend: "1.62.4"
  python: "3.12.10"
  pytorch: "2.14.1+cu130"
  platform: "Windows x64, CPU-only integration. Ubuntu WSL for portable Python tests."
  method: "integration"
  evidence: "Isolated Classic and Nodes 2.0 imports, timed prompt editing, native preview frames in both views, retakes, selected parent, restart recovery, clean and tagged audio/video assembly. Synthetic sampler and codec fixtures, local provider transport test."
review:
  last_review_date: "2026-12-30"
  reviewed_upstream_to:
    comfyui: "b1236404b5548be324833da7504bf4152eface82"
    frontend: "c99620f38be56dd7654b4c9a54def01d5450fe75"
  next_review_due: ""
upstream_surface:
  comfyui_paths: ["server.py","execution.py","folder_paths.py","comfy_execution/utils.py","comfy_execution/progress.py","comfy_api/v0_0_2","comfy_api/latest/_caching.py"]
  frontend_paths: ["packages/api-client/src/ComfyApi.ts","src/scripts/domWidget.ts","src/scripts/app.ts","src/utils/executionUtil.ts","src/platform/queue/submission/queueSubmission.ts","src/lib/litegraph/src/LGraph.ts","src/lib/litegraph/src/LGraphNode.ts"]
  http_endpoints: ["/api/tftc_magi2/command","/api/tftc_magi2/media/{film}/{take}","/api/directorchat/action","/api/directorchat/state","/api/directorchat/clip_frames","/api/upload/image","/api/prompt","/api/view"]
  ws_messages: ["directorchat.state","tm2.started","tm2.rejoined","tm2.completed","execution_interrupted","execution_error","progress_state","b_preview_with_metadata"]
deprecations: []
---

# Compatibility and verification

## 1.0.0

This release targets the local ComfyUI workflow in [the README](../README.md). Class ID `TFTC_MAGI2_Director`, six outputs in order `scenes`, `name`, `scene`, `references`, `edit_prompt`, `media`. Working film schema 1. The H3 class, routes and archive remain separate.

| Component | Evidence on 30 December 2026 |
| --- | --- |
| ComfyUI | Backend mirror and installed commit `b1236404b`. Reviewed stable tag `v0.50.0`. Frontend source mirror `c99620f38`. The backend pins 1.62.4 and the isolated server ran 1.62.4. |
| Python | Windows 3.12.10, PyTorch 2.14.1+cu130 in CPU mode, PyAV 18.0.0. Portable film, prompt and updater tests also ran on Ubuntu 24.04 under WSL with Python 3.12.3. |
| Mamad | [2.8.2](https://github.com/mamad8c/ComfyUI-MAGI2-Mamad/tree/26f58189c4c45b78bb95310f4912d38d1d080d11), [2.8.3](https://github.com/mamad8c/ComfyUI-MAGI2-Mamad/tree/bfa66398335b69bf1ab8c9739eb56cde03701091) and [2.8.5](https://github.com/mamad8c/ComfyUI-MAGI2-Mamad/tree/28c93533a074bc9b5039bdd48256137a3ac44224). Keep the newer **together** setting at zero. |
| Director Chat | Installed 1.3.0 and [1.4.0](https://github.com/elgalardi/ComfyUI-Director-Chat/tree/4c4af6997e1f888e15beff98af632f2474f2069b), tested in separate copies. |
| Other nodes | [Resolution Selector Live](https://github.com/NikoDemon80/resolution-selector-live/tree/7a6a9a08716077b960258588148238955ddd5bac). H3 console 1.3.0 co-loaded in the isolated profiles. |

### What ran

- Loaded Pine’s graph under Classic LiteGraph and Nodes 2.0. Verified links, widget values, a single local scene, editable timed shots and the exact text at the Text Encode boundary. Tested Focus and workflow switching during native Mamad preview playback.
- Reopened Scene 03 and reconnected explicitly to a waiting chat. Changed the duration, confirmed the old draft became unavailable and rendered the new one. Checked disabled playback, renaming, scene removal and restoration, all three themes, selecting the older take and continuing it.
- Forced Auto Review to request a redo. Both attempts remained accessible. The new scene continued from the accepted replacement. Stopped the waiting session after final review.
- Ran native scene parsing, take selection, continuation, Save Scene and joining against temporary archives. Verified two 5 s takes at 25 fps total 250 frames. A sequence of 5, 5, 10, 15 and 5 s at 12.5 fps contained exactly 502 frames, or 40.16 s. Clean and metadata-bearing exports included audio, remained separate and survived whole-film deletion. Restart recovery matched the pending take only once.
- Checked named picture, video, soundtrack, audio and first-frame guidance. A local test supplied the final HTTP response while the installed Director Chat Ollama provider constructed the real request and Mamad formatted the returned layers.
- Loaded the released JSON unchanged with **Mamad 2.8.5 and Director Chat 1.4.0**. All 16 node types registered before the test substitutes loaded. Made a 125-frame opening and a 188-frame continuation in the browser. The clean MP4 had 313 frames and matching 25.04-second audio and video. Restarted the isolated server, opened the clean graph, chose **Films → Open**, then removed and restored Scene 02. Both selected take IDs, the parent and the exported movie matched the original records.
- Compared decoded frames and timestamps for two linked five-second takes and for two such pairs separated by a cut. At 12.5 fps the exports matched the sources in order at 126 and 252 frames. At 25 fps the exports matched at 250 and 500 frames. Audio and video durations agreed in each case.
- Verified updater discovery, version and identity checks, interrupted writes, rollback and preservation of personal files in temporary installations.

The browser tests used a deterministic writer response, small synthetic latents and stand-ins for unavailable model weights. They exercised the native preview player, WebSocket events and real media files. The test substitutes are absent from the shipped node pack. Pine’s Ollama model, the MAGI-2 weights, GPU sampling quality, continuity on generated footage and an installed Linux Mint desktop were unavailable for a full render. The tested pairs were Mamad 2.8.2 with Director Chat 1.3.0 and Mamad 2.8.3 or 2.8.5 with Director Chat 1.4.0. Other combinations need a separate check.

### Repeating the checks from a source checkout

Use a modern Node.js with ES module detection and Python 3.12. Run the optional integration tests in your ComfyUI environment with the named source checkouts, including Mamad’s tests. The CPU integration scripts work in temporary directories, without downloads or model files.

```sh
python3 -B tests/run_tests.py --final
node --test tests/test_ui.mjs
python3 -B tests/integration_writer.py /path/to/ComfyUI-MAGI2-Mamad /path/to/ComfyUI /path/to/ComfyUI-Director-Chat
python3 -B tests/integration_native.py /path/to/ComfyUI-MAGI2-Mamad /path/to/ComfyUI
```

When updating either dependency, check Director Chat’s session, provider and reference contracts, then check Mamad’s parser, project layout, take numbering, frame calculation, preview metadata and joining. Repeat a real graph import before testing generation. The console updater manages this pack alone.
