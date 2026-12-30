# Takes from the Crypt · MAGI-2

**The Pines Director Console** brings a local writer, a shot timeline and a library of takes into Mamad’s ComfyUI workflow. Write the scene, read the card and choose which take to keep on screen. Switch to **Focus console** for a larger player or **Show workflow** to reach the graph. The same player stays mounted as you switch.

[Download the node pack](https://github.com/DaemonSK/ComfyUI-TakesFromTheCrypt-MAGI2/releases/latest/download/ComfyUI-TakesFromTheCrypt-MAGI2.zip) · [Pine’s Linux Mint workflow](example_workflows/Takes%20from%20the%20Crypt%20-%20MAGI2%20-%20Pine%20-%20Linux%20Mint.json) · [Updater](https://github.com/DaemonSK/ComfyUI-TakesFromTheCrypt-MAGI2/releases/latest/download/Update-TakesFromTheCrypt-MAGI2.py) · [What was tested](docs/COMPATIBILITY.md)

![A ten-second scene with three timed shots in the MAGI-2 Director Console](docs/console.png)

The screenshot shows a test card in the Premium cinema theme. The theme picker also offers Vintage studio and VHS horror.

## Get started on Linux Mint

**Check Mamad before you open this workflow.** It uses **MAGI-2 Home Scenes** and **MAGI-2 Home Save Scene**. Both arrived in [Mamad 2.8.0](https://github.com/mamad8c/ComfyUI-MAGI2-Mamad/commit/7736865474ec2e67a15241d75b6765f92361a742). We tested 2.8.2, 2.8.3 and [2.8.5](https://github.com/mamad8c/ComfyUI-MAGI2-Mamad/tree/28c93533a074bc9b5039bdd48256137a3ac44224).

1. Install [ComfyUI](https://github.com/Comfy-Org/ComfyUI) 0.50.0 or a compatible build. Install [MAGI-2 Mamad](https://github.com/mamad8c/ComfyUI-MAGI2-Mamad), [Director Chat](https://github.com/elgalardi/ComfyUI-Director-Chat) and [Resolution Selector Live](https://github.com/NikoDemon80/resolution-selector-live). Use the installation instructions for each dependency. Director Chat uses FFmpeg for clip frames and video references.
2. Extract the **release ZIP** into your ComfyUI `custom_nodes` folder. Check that the path ends in `custom_nodes/ComfyUI-TakesFromTheCrypt-MAGI2/__init__.py`. Keep that folder name for updates. No extra pip packages are needed for this console.
3. Check the local files below. The pack contains code and one clean workflow. It does not contain model weights or install the dependencies for you.
4. Start or restart ComfyUI and refresh the browser. Drag **Takes from the Crypt - MAGI2 - Pine - Linux Mint.json** from the pack’s `example_workflows` folder onto the canvas. Open **Focus console** on the burgundy Director node.
5. Choose **New film**, enter a name and leave **Auto** at **0** for your first scene. For an exact caption you already have, use **Paste prompt**. Otherwise start the local writer and press **Prompt**.

### When ComfyUI reports two missing Mamad nodes

If **Missing Node Packs** lists only `MAGI2HomeScenes` and `MAGI2HomeSaveScene`, update the existing **ComfyUI-MAGI2-Mamad** pack in the ComfyUI installation you run. Restart that instance, hard-refresh the browser with **Ctrl+Shift+R** and reopen the same JSON. Keep the existing models. The Crypt updater only updates this console.

If the pair is still missing, search the node menu for **MAGI-2 Home Scenes**. Check the ComfyUI startup log for the loaded `ComfyUI-MAGI2-Mamad` version and a warning that ComfyUI’s own KSampler nodes are unavailable. [Mamad loads the scene module separately](https://github.com/mamad8c/ComfyUI-MAGI2-Mamad/blob/28c93533a074bc9b5039bdd48256137a3ac44224/__init__.py#L10-L15), so its model loader can appear even if the scene module fails. Include that warning and the version when reporting a problem.

### Pine’s setup

The graph keeps the writer, filenames, model controls and sampler settings from Pine’s setup. Model names are case-sensitive on Linux. Use your existing ComfyUI model directories, including configured extra paths. See [Mamad’s model files](https://github.com/mamad8c/ComfyUI-MAGI2-Mamad/blob/main/docs/weights.md) for the full installation guide.

| Control | Value in the workflow |
| --- | --- |
| Local writer | Ollama on `http://127.0.0.1:11434` with `MobiusDevelopment/Gemma4-12B-Uncensored-A8F4-256K:latest`, context 32768, thinking and keep-alive off, 1200 s timeout |
| MAGI-2 | `diffusion_models/magi2_1-2-4bit.safetensors` |
| Text encoder | `text_encoders/qwen3.5_27b_w4a8_int.safetensors` |
| Video VAE | `vae/Wan2.2_VAE.pth` |
| Audio VAE | Mamad resolves `magi2/ear_vae.pyt` |
| LoRA | `magi2_dmd2_v3_4-6step_WIP_g0042.safetensors` at 1.0, skip layers `0,1` |
| Sampling | 6 steps, Euler, simple schedule, denoise 1, balanced quality |
| Canvas | 16:9, 0.5 megapixels, multiple of 32 |
| Duration | 15 seconds per scene, 12.5 fps |
| First seed | 4210700959, randomize after each run |

The writer uses a local model. MAGI-2’s Qwen text encoder has a separate job. If using another local writer, select an installed model in the Ollama node or connect Director Chat’s local Qwen node. Use a vision-capable writer for review. Set the context high enough for your references and long captions. **Paste prompt** skips inference by the writer. Disconnect the writer if the model loader itself is unavailable.

The workflow starts with empty chat and reference slots. It replaces the H3 loop, Clip Bin and mixed reference branch with **Home Scenes**, **Home Save Scene** and Mamad’s shared **Encode References** path. Pictures, videos with their own sound and separate audio references reach both MAGI-2 encoders in consistent order. No H3 pack, KJ preview override or separate W4A8 reference pack is required. You can keep the H3 edition installed alongside this one.

## Direct a scene

**A scene is one clip. A shot is one camera view within it. A take is one attempt.**

| What you want | What to do |
| --- | --- |
| Discuss the scene | Type an idea and press **Enter** for Chat. |
| One uninterrupted shot | Set **Seconds**, leave **Add timed shots** off and press **Prompt** or **Ctrl+Enter**. |
| Three camera angles in ten seconds | Set **Seconds** to 10, enable **Add timed shots** and request three shots. One card covers the ten seconds. |
| Three ten-second clips | Create three scenes and set each to 10 seconds. Choose a transition for each. |
| Change the words | Click **Full prompt**, edit the text and check the updated timeline. The reviewed caption goes to Text Encode without another writing pass. |
| Use an existing caption | **Paste prompt** accepts plain text, an enhanced MAGI-2 caption or a JSON caption with MAGI-2 layers. Press **Create card** and check it before rendering. |
| Cut to a new setup | Choose **Cut**, then **Use** on the card. This starts a new chain in the selected scene. |
| Carry on from a take | Select the earlier take, open the following scene and choose **Continue**. The bottom **Continue** asks the writer to look at the source. **Continue** on a card renders from it. |
| Try again | **Retake** opens the selected prompt and settings. The new take plays automatically. **Compare** plays both versions and lets you select either. |
| Work hands-free | Set **Auto** to the number of clips. **Prompt** opens a sequence, **Continue** carries an existing one forward. **Review** can request up to two corrections. Every take is kept. |

For a first test, set ten seconds, enable timed shots and try this direction.

> Three shots. A red bead rolls across a pale tabletop. Cut in close as it taps a brass key. End overhead as the bead comes to rest in the shadow. One quiet click, no dialogue.

The writer builds the stable scene description and the timed action, camera, contact, speech and sound cues. Mamad’s formatter turns them into the final caption. The structure follows [Sand AI’s prompting guide](https://sand.ai/resource/magi-2-prompt-guide/) and [MAGI-2’s local enhancement format](https://github.com/SandAI-org/MAGI-2/tree/main/inference/prompt_enhancement/prompts). Timing describes the intended action. The video model can still interpret the cuts or dialogue differently.

### Duration and previews

- The scene meter shows the saved frame count and duration. Mamad rounds up each take to a whole frame. At **12.5 fps**, 15 seconds becomes 188 frames or 15.04 seconds. A 10-second scene is exactly 125 frames. Two 5-second scenes are 63 frames each, or 10.08 seconds combined.
- For exactly 5 + 5 = 10 seconds, set **fps** on Home Scenes to **25** before starting the film. That gives two 125-frame takes. Keep a single resolution and frame rate across cuts for assembly. A continuation uses the source chain’s dimensions and rate.
- Leave Home Scenes on **scene again** with **every_scene** empty and **together** at 0 where available. Leave **drop_last_frames** on. The Director chooses the native slot and pins the exact take chain. **Auto 0** controls manual drafting separately.
- Mamad’s native preview plays in the main monitor during sampling in both views. The finished take replaces it with sound. Keep the workflow’s VideoHelperSuite latent preview switch off. The console’s **Live preview** switch affects this player alone. Without preview frames the selected take stays visible and progress continues.
- A waiting chat occupies the local ComfyUI queue. Use **Stop** to leave it before changing films. Reopen a running film and choose **Reconnect to job** if the old tab closed. A reload does not silently restart an Auto batch.

## Films, The Crypt and assembly

**New film** creates a project on disk. To resume after a restart, open the MAGI-2 workflow, click **Films**, then **Open** beside the project. Its chat, scene settings and selected takes return. Use **The Crypt → Rename** to change its name. H3 and MAGI-2 have separate film libraries.

**Remove scene** hides a scene and all its takes. **The Crypt** restores it in place and shows disk usage. Changing a parent flags dependent continuations through the next cut. Select the original take again or render the affected scenes before assembling.

Choose **Assemble** to join the selected takes with sound. The default export is a clean MP4. Workflow metadata from the last selected take and a separate prompts file are opt-in. Review metadata before sharing as it can include private settings, captions, names and media paths. Existing filenames are preserved.

| Content | Location relative to ComfyUI’s configured folders |
| --- | --- |
| Native clips, WAVs, end context, latents and working movies | `output/magi2_scenes/tm2_<film-id>/` |
| Film, chat, scene and take settings | `output/TakesFromTheCryptMAGI2/films/<film-id>/` |
| Film-owned reference copies | `input/director_chat_kept/TM2-<film-id>/` |
| Exported movies by default | `output/Films/Clip_Bin/` |

Only **Delete film** with the exact film name removes its working files. Exported movies, original input files and shared assets stay in place. Keep a backup of all three working folders when moving a film. A workflow JSON alone does not carry a film library.

## Updating

Keep one copy of **Update-TakesFromTheCrypt-MAGI2.py** wherever convenient. After the pack has loaded once, the updater can discover its folder. With ComfyUI closed, run the following command from the directory containing the updater.

```sh
python3 Update-TakesFromTheCrypt-MAGI2.py
```

Check the proposed folder and confirm. Use `--check` to check only, `--target "/path/to/ComfyUI"` to select an installation, or `--rollback` to restore the previous pack offline. The updater verifies the release digest, pack name and node ID. It updates this edition’s managed files, including its bundled example. Save any personal workflow changes in your ComfyUI workflows folder. It leaves saved workflows, films, models, the H3 edition and upstream packs alone. Review [compatibility](docs/COMPATIBILITY.md) before updating the dependencies independently.

## Credits

The console adapts [Takes from the Crypt for H3](https://github.com/DaemonSK/ComfyUI-TakesFromTheCrypt) and David Galardi’s [Director Chat](https://github.com/elgalardi/ComfyUI-Director-Chat). See [MIT license](LICENSE) and [Director Chat’s license](LICENSE-Director-Chat.txt). [Mamad’s MAGI-2 nodes](https://github.com/mamad8c/ComfyUI-MAGI2-Mamad) supply the model integration, live preview, scene storage, continuation, codecs and joining. Dependencies and model weights retain their own licenses.
