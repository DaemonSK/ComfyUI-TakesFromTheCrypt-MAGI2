export const style = `
.tm2{width:100%;height:100%;display:flex;flex-direction:column;container-type:inline-size;--ink:#f2e7d8;--dim:#b9afb0;--gold:#e7bc85;--base:#181719;--pane:#232124;--line:#443c3e;--key:#882f3b;--active:#392b29;--font:'Segoe UI',sans-serif;--round:7px;--pad:13px;font:14px/1.43 var(--font);color:var(--ink);background:var(--base);border-radius:11px;box-shadow:0 6px 16px #0003;overflow:hidden;color-scheme:dark}
.tm2.tape{--ink:#f6edce;--dim:#c7beb0;--base:#151820;--pane:#232834;--line:#444957;--gold:#ffbf60;--key:#893b25;--active:#39312d;--font:Consolas,monospace;--round:2px}
.tm2.noir{--ink:#f6f5f2;--dim:#b6b6bd;--base:#101113;--pane:#1c1d20;--line:#353539;--gold:#ff9999;--key:#a62e39;--active:#321f23;--round:10px;--pad:16px}
.tm2 *{box-sizing:border-box;min-width:0}
.tm2 :is(button,input,textarea,select){font:inherit;color:inherit;background:var(--pane);border:1px solid var(--line);border-radius:var(--round);padding:7px 10px;max-width:100%;margin:0}
.tm2 button{font-size:13px;font-weight:600;cursor:pointer}
.tm2 button:hover{border-color:var(--gold);filter:brightness(1.16)}
.tm2 button[aria-pressed=true]{color:var(--gold);border-color:var(--gold);background:var(--active)}
.tm2 .go{background:var(--key);border-color:transparent;color:#fff4e6}
.tm2 :focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.tm2 input[type=checkbox]{accent-color:var(--gold);width:16px;height:16px;vertical-align:middle}
.tm2 input[type=number]{width:70px}
.tm2 textarea{width:100%;resize:vertical;display:block;line-height:1.55;background:#101014}
.tm2 .row{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.tm2 .flex{display:block;flex:1 1 110px;overflow-wrap:anywhere}
.tm2 .scene-frame{width:88px;flex-shrink:0;pointer-events:none}
.tm2 .tm2-modal .scene-frame video{aspect-ratio:16/9;object-fit:cover}
.tm2 .tm2-modal .compare .cardx{align-content:start;grid-template-rows:auto auto 1fr auto}
.tm2 .bar{background:#353237;font-weight:600;padding:7px 13px}
.tm2 .bar:before{content:'';border-radius:50%;background:#c95248;width:10px;height:10px}
.tm2 small{font-size:12px;color:var(--dim)}
.tm2 .logo{text-align:center;padding:14px 0;background:repeating-linear-gradient(0deg,#0002 0 1px,transparent 1px 4px),radial-gradient(ellipse at bottom,#581e26,#180e15 85%);border-bottom:1px solid #814840}
.tm2 .title{font:normal min(7.7cqw,42px)/1.07 Impact,'Arial Narrow',sans-serif;letter-spacing:.025em;color:#ffe7b8;text-shadow:1px 2px #ad302a,2px 3px #520e16;text-transform:uppercase;white-space:nowrap;transform:scaleX(.88)}
.tm2 em{font:italic 600 .65em Georgia,serif;text-transform:lowercase;letter-spacing:-.04em}
.tm2 .sub{display:flex;align-items:center;justify-content:center;gap:10px;color:#edbca1;font:600 clamp(11px,2.7cqw,13px) 'Segoe UI',sans-serif;text-transform:uppercase;letter-spacing:.16em;margin-top:6px}
.tm2 .sub:before,.tm2 .sub:after{content:'';width:7%;height:1px;background:#b07358}
.tm2.tape .logo{background:linear-gradient(100deg,#d9cda6,#f3e7c7);margin:10px 12px 0;padding:10px 0 16px;position:relative;transform:rotate(-.5deg)}
.tm2.tape .logo:after{content:'';position:absolute;bottom:0;left:0;right:0;height:9px;background:linear-gradient(115deg,#c0322b 0 35%,#e85a24 35% 50%,#e6a336 50% 65%,#337c86 65% 80%,#29354e 80%)}
.tm2.tape .title{color:#211f25;transform:skew(-10deg) scaleX(.88);text-shadow:2px 1px #de5030,-2px -1px #66b9c9}
.tm2.tape .sub{color:#332821;font-family:Consolas,monospace}
.tm2.noir .logo{text-align:left;padding:17px;border:none;background:linear-gradient(95deg,#35171c,#151519 68%);border-left:4px solid #b33848}
.tm2.noir .title{font:500 min(7.5cqw,33px)/1.12 Georgia,serif;transform:none;text-transform:none;text-shadow:none;color:#f5ece7;letter-spacing:-.03em}
.tm2.noir .title em{font-size:.87em;font-weight:400}
.tm2.noir .sub{justify-content:start;font-size:11px;color:#d7adad}
.tm2.noir .sub:before,.tm2.noir .sub:after{display:none}
.tm2 .block{padding:var(--pad);border-bottom:1px solid var(--line)}
.tm2 .ports{display:flex;justify-content:space-between;font:12px/1.56 Consolas,monospace;color:#d0cbd0;padding:6px 8px;background:#202025}
.tm2 .ports div+div{text-align:right}
.tm2 i{color:var(--gold);font-style:normal}
.tm2 .stack{display:grid;gap:10px}
.tm2 .cap{font:600 11px/1.5 var(--font);letter-spacing:.12em;text-transform:uppercase;color:var(--gold)}
.tm2 strong{font-size:17px;font-weight:600}
.tm2 .strip{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(88px,29%),1fr));gap:6px}
.tm2 .scene{padding:0 0 6px;text-align:left;overflow:hidden}
.tm2 .scene span{display:block;font:12px/1.4 var(--font);padding:4px 5px 0}
.tm2 svg{width:100%;height:auto;display:block}
.tm2 .monitor{background:#101012;border-radius:var(--round);overflow:hidden;position:relative}
.tm2 .monitor svg{aspect-ratio:3.3;object-fit:cover}
.tm2 .stamp{position:absolute;bottom:6px;left:9px;color:#fff;font:12px Consolas,monospace;text-shadow:1px 1px 3px #000}
.tm2.tape .monitor:after{content:'';position:absolute;inset:0;background:repeating-linear-gradient(#0000 0 2px,#0003 2px 3px);pointer-events:none}
.tm2 .tabs{display:flex;flex-wrap:wrap;padding:6px;gap:3px;background:var(--pane)}
.tm2 .tabs button{flex:auto;border-color:transparent}
.tm2 .tabs button[aria-pressed=true]{border-bottom:2px solid var(--gold)}
.tm2 .cardx{background:var(--pane);padding:12px;border:1px solid var(--line);border-radius:var(--round)}
.tm2 .speech{background:var(--active);padding:9px 13px;border-radius:12px 12px 2px 12px;max-width:90%;justify-self:end}
.tm2 .hint{color:var(--dim);font-size:13px}
.tm2 .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(152px,100%),1fr));gap:8px}
.tm2 .notice{font-size:13px;border-left:3px solid var(--gold);padding:8px 10px;background:var(--active);overflow-wrap:anywhere}
.tm2 .foot{font:12px/1.4 Consolas,monospace;color:var(--dim);padding:10px 13px}
.tm2 .foot:before{content:'●';color:#97c6ac}
.tm2 .two{display:grid;grid-template-columns:1.15fr 1fr;gap:10px;align-items:center}
.tm2.tape .two .monitor svg{aspect-ratio:1.6}
.tm2 .two .strip{grid-template-columns:repeat(2,1fr)}
.tm2 .two .scene svg{display:none}
.tm2 .two .scene{text-align:center}
.tm2 .two .scene span{padding-top:7px}
.tm2 .storage{display:flex;height:8px;background:var(--line);border-radius:4px;overflow:hidden}
.tm2 .storage span{background:var(--gold)}
.tm2 .storage span+span{background:#a15b67}
.tm2 .storage span+span+span{background:#8aa394}
@container(max-width:455px){.tm2 .two{grid-template-columns:1fr}.tm2 .two .strip{grid-template-columns:repeat(3,1fr)}.tm2 .block{padding:9px}.tm2 .monitor svg{aspect-ratio:2.2}.tm2 button{padding:8px}.tm2 .sub{letter-spacing:.1em}.tm2 .title{font-size:7.3cqw}}
@media(pointer:coarse){.tm2 button{min-height:44px}}
.tm2 .danger{color:#ffb6ae}
.tm2 .bar label{font-size:12px}
.tm2 .bar select{padding:5px 7px;font-size:13px}
.tm2 .bar span{flex-basis:145px}

.tm2{--comfy-menu-bg:var(--pane);--comfy-input-bg:var(--base);--input-text:var(--ink);--border-color:var(--line);--comfy-widget-min-height:780px;text-align:left;overflow-y:auto;overscroll-behavior:contain}
.tm2 .tm2-main,.tm2 .tm2-modal,.tm2 .tm2-status{flex:none}
.tm2 .tm2-status:empty,.tm2 [hidden]{display:none!important}
.tm2 .tm2-status{color:var(--gold);font-size:13px;padding:7px 12px;overflow-wrap:anywhere}
.tm2 .tm2-modal{background:var(--base);padding:12px;flex:1 0 auto}
.tm2 .m2chat{padding:10px;flex:1 0 596px;height:auto;min-height:535px;font:14px/1.45 var(--font);background:var(--base)}
.tm2 .m2chat-log{min-height:170px;max-height:510px;overflow:auto;background:var(--base)}
.tm2 .m2chat-tab{font:600 14px var(--font);padding:8px 14px}
.tm2 .m2chat-tab.on,.tm2 .m2chat-card-bar{background:var(--active);color:var(--gold)}
.tm2 .m2chat-input{min-height:82px;padding:8px}
.tm2 .m2chat .m2chat-row{flex-wrap:wrap}
.tm2 .m2chat button{padding:4px 7px;font-size:12px}
.tm2 .m2chat .use.main,.tm2 .m2chat .use:not(.cont){background:var(--key)}
.tm2 .m2chat .m2chat-msg.user{background:var(--active)}
.tm2 .m2chat .m2chat-card{border-color:var(--line)}
.tm2 .m2chat .m2chat-card.chosen{border-color:var(--gold)}
.tm2 .m2chat .m2chat-tools select{min-width:80px}
.tm2 .m2chat .m2chat-refs button,.tm2 .m2chat .m2chat-videos button,.tm2 .m2chat .m2chat-audios button{padding:1px 3px;min-height:0}
.tm2 .m2chat .m2chat-card-text{white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow-y:auto}
.tm2 .m2chat .m2chat-settings,.tm2 .m2chat .m2chat-pane{overflow:auto}
.tm2 video{display:block;width:100%;max-height:295px;aspect-ratio:16/9;object-fit:contain;background:#09090b;border-radius:var(--round)}
.tm2 .main-player:has(>.tm2-live)>:not(.tm2-live){display:none}
.tm2 .tm2-live{position:relative;background:#09090b}
.tm2 .tm2-live img{display:block;width:100%;object-fit:contain}
.tm2 .tm2-live-badge{position:absolute;z-index:1;top:10px;left:10px;display:flex;align-items:center;gap:7px;pointer-events:none;background:#120d10eb;color:#fff4ea;border:1px solid #ffffff3d;border-radius:var(--round);box-shadow:0 2px 6px #0006;padding:5px 8px;font:700 11px/1.2 ui-monospace,monospace;letter-spacing:.07em}
.tm2 .tm2-live-badge:before{content:'';width:7px;height:7px;background:#ff514d;border-radius:50%;box-shadow:0 0 7px #ff473f99}
.tm2 .scene video{aspect-ratio:16/9;object-fit:cover;pointer-events:none}
.tm2 .scene .empty{background:var(--line);aspect-ratio:16/9;display:grid;place-items:center}
.tm2 .strip{max-height:166px;overflow:auto;padding:2px}
.tm2 .strip .scene{display:flex;flex-direction:column}
.tm2 .tm2-top{display:contents}
.tm2 .tm2-head{position:sticky;top:0;z-index:12;display:flex;flex:none;align-items:center;gap:8px;padding:8px 12px;background:var(--pane);border-bottom:1px solid var(--line);user-select:none}
.tm2 .tm2-preview-toggle{margin-right:auto}
.tm2 .tm2-head .tm2-preview-toggle[data-mode=migrate]{border-color:var(--gold);color:var(--gold);background:var(--active)}
.tm2 .tm2-preview-toggle[data-mode=off] .tm2-icon{color:var(--dim)}
.tm2 .tm2-preview-panel{max-width:820px;width:100%;margin:0 auto;gap:14px}
.tm2 .tm2-preview-card{display:flex;align-items:center;gap:16px;padding:18px;background:linear-gradient(115deg,var(--active),var(--pane));border:1px solid var(--line);border-radius:var(--round)}
.tm2 .tm2-preview-card svg{flex:none;width:42px;color:var(--gold)}
.tm2 .tm2-preview-panel p{margin:4px 0 0;line-height:1.55}
.tm2 .tm2-preview-panel :is(section,.tm2-preview-controls label){padding:14px;background:var(--pane);border:1px solid var(--line);border-radius:var(--round);display:grid;align-content:start;gap:9px}
.tm2 .tm2-preview-panel dl{margin:0}
.tm2 .tm2-preview-panel dl div{display:flex;align-items:baseline;gap:12px;padding:9px 0;border-bottom:1px solid var(--line)}
.tm2 .tm2-preview-panel dl div:last-child{padding-bottom:0;border:0}
.tm2 .tm2-preview-panel dt{color:var(--dim)}
.tm2 .tm2-preview-panel dd{margin:0 0 0 auto;text-align:right;font-weight:600;overflow-wrap:anywhere}
.tm2 .tm2-preview-grid,.tm2 .tm2-preview-controls{display:grid;gap:10px;grid-template-columns:repeat(2,minmax(0,1fr))}
.tm2 .tm2-preview-panel .tm2-preview-controls label{grid-template-columns:1fr 84px;align-items:center;gap:6px}
.tm2 .tm2-preview-controls small{grid-column:1/-1}
.tm2 .tm2-modal .tm2-preview-controls input{font-variant-numeric:tabular-nums;background:var(--base);font-weight:600}
.tm2 .tm2-decoder{display:grid;gap:6px}
.tm2 .tm2-decoder select{width:100%;background:var(--base);padding:9px;overflow:hidden;text-overflow:ellipsis}
.tm2 .tm2-switch{display:flex;gap:9px;align-items:center;cursor:pointer}
.tm2 .tm2-switch input{flex:none}
@container(max-width:680px){.tm2 .tm2-preview-grid{grid-template-columns:1fr}}
@container(max-width:570px){.tm2 .tm2-head .tm2-theme{min-width:0}.tm2 .tm2-head .tm2-focus-toggle{min-width:0}.tm2 .tm2-focus-toggle .tm2-extra{display:none}}
@container(max-width:510px){.tm2 .tm2-head .tm2-choice span{display:none}.tm2 .tm2-preview-controls{grid-template-columns:1fr}}
@container(max-width:365px){.tm2 .tm2-head .tm2-preview-toggle span{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}}
.tm2 .tm2-picker{position:relative}
.tm2 .tm2-icon{width:16px;height:16px;flex-shrink:0;color:var(--gold)}
.tm2 .tm2-head button,.tm2 .tm2-choice{display:flex;align-items:center;gap:8px;white-space:nowrap}
.tm2 .tm2-head button{min-height:34px;background:var(--base);padding:5px 10px;font:600 13px/1.3 var(--font);letter-spacing:normal}
.tm2 .tm2-head button:hover{filter:none;background:var(--active);color:var(--gold)}
.tm2 .tm2-head .tm2-theme{padding-left:6px;min-width:174px;justify-content:space-between}
.tm2 .tm2-sample{width:27px;height:18px;flex:none;border-radius:3px;box-shadow:0 0 0 1px #ffffff20}
.tm2 .tm2-theme[aria-expanded=true]{border-color:var(--gold);background:var(--active)}
.tm2 .tm2-theme[aria-expanded=true] .tm2-icon{transform:rotate(180deg)}
.tm2 .tm2-themes{position:absolute;top:calc(100% + 6px);right:0;width:min(254px,calc(100cqw - 24px));display:grid;gap:3px;padding:5px;background:var(--pane);border:1px solid var(--line);border-radius:calc(var(--round) + 4px);box-shadow:0 14px 35px #0009,0 1px 3px #0006}
.tm2 .tm2-themes[popover]{position:fixed;inset:auto;margin:0;width:min(254px,calc(100vw - 12px));max-height:calc(100dvh - 12px);overflow:auto;overscroll-behavior:contain;color:var(--ink)}
.tm2 .tm2-themes button{width:100%;padding:8px;gap:12px;background:transparent;border:1px solid transparent;text-align:left}
.tm2 .tm2-themes .tm2-sample{width:45px;height:30px}
.tm2 .tm2-themes button[data-theme=studio]{font:700 15px Georgia,serif}
.tm2 .tm2-themes button[data-theme=tape]{font:700 14px Consolas,monospace;text-transform:uppercase;letter-spacing:.04em}
.tm2 .tm2-themes button[data-theme=noir]{font:15px Georgia,serif;letter-spacing:-.02em}
.tm2 .tm2-themes .tm2-icon{margin-left:auto;visibility:hidden}
.tm2 .tm2-themes [aria-selected=true]{background:var(--active);color:var(--gold)}
.tm2 .tm2-themes [aria-selected=true] .tm2-icon{visibility:visible}
.tm2 .tm2-themes button:focus-visible{outline-offset:-2px}
.tm2 .tm2-head .tm2-focus-toggle{color:var(--gold);justify-content:center;min-width:146px}
.tm2 .tm2-head .tm2-focus-toggle:hover{border-color:var(--gold)}
.tm2{scroll-padding-top:56px;scrollbar-color:var(--line) var(--base);scrollbar-width:thin}
/* Classic uses v-show to cull off-canvas widgets after a viewport resize.
   Keep only this host mounted while its console is in the top layer. */
.dom-widget:has(> .tm2:popover-open){display:block!important}
.tm2[popover]::backdrop{background:radial-gradient(ellipse at 50% 20%,#2c2528,#0e0e10 75%);pointer-events:auto}
.tm2[popover]{position:fixed!important;inset:0!important;transform:none!important;translate:none!important;scale:none!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important;display:flex!important;box-sizing:border-box!important;margin:auto!important;padding:0!important;color:var(--ink);border:1px solid var(--line);width:min(842px,calc(100vw - 24px))!important;height:calc(100dvh - 24px)!important;max-width:none!important;max-height:none!important;overflow-x:hidden!important;overflow-y:auto!important;box-shadow:0 18px 70px #0009}
.tm2[popover] .tm2-focus-toggle{background:var(--active)}
.m2chat-viewer[popover]{box-sizing:border-box;width:100%;height:100%;padding:0;margin:0;border:0}
@media(min-width:1120px) and (min-height:720px){
  .tm2[popover]{width:min(1490px,calc(100vw - 40px))!important;height:calc(100dvh - 40px)!important;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto auto auto minmax(0,1fr)}
  .tm2[popover] .tm2-head,.tm2[popover] .logo,.tm2[popover] .tm2-status{grid-column:1/-1}
  .tm2[popover] .tm2-main,.tm2[popover] .tm2-modal,.tm2[popover] .m2chat{grid-row:4;overflow:auto;min-height:0;overscroll-behavior:contain}
  .tm2[popover] .tm2-main{grid-column:1}
  .tm2[popover] .tm2-modal{grid-column:1/-1}
  .tm2[popover] .m2chat{grid-column:2;border-left:1px solid var(--line);padding:var(--pad)}
  .tm2[popover] .m2chat .m2chat-log{max-height:none}
  .tm2[popover] .main-player :is(video,img),.tm2.tape[popover] .tm2-shots .main-player :is(video,img){aspect-ratio:16/9;max-height:clamp(185px,calc(100dvh - 476px),440px)}
  .tm2.tape[popover] .tm2-shots{display:flex;align-items:stretch}
  .tm2.tape[popover] .tm2-shots .strip{grid-template-columns:repeat(auto-fill,minmax(102px,1fr))}
  .tm2[popover] .tm2-modal>.stack{max-width:1070px;margin:0 auto}
  .tm2[popover] .tm2-main .block{border:0}
}
@media(max-width:650px){.tm2[popover]{border:0;border-radius:0;width:100vw!important;height:100dvh!important}}
@container(max-width:480px){
  .tm2 .tm2-head{padding:7px 8px;gap:6px;justify-content:space-between}
  .tm2 .tm2-head .tm2-theme,.tm2 .tm2-head .tm2-focus-toggle{min-width:0;padding:6px 8px;gap:5px}
  .tm2 .tm2-themes{right:auto;left:0}
}
@container(max-width:355px){
  .tm2 .tm2-focus-toggle .tm2-extra{display:none}
  .tm2 .tm2-focus-toggle>span::first-letter{text-transform:uppercase}
}
@container(max-width:295px){
  .tm2 .tm2-focus-toggle>span{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
  .tm2 .tm2-head .tm2-focus-toggle{min-width:38px}
}
@media(prefers-reduced-motion:no-preference){
  .tm2 .tm2-themes,.tm2[popover]::backdrop{animation:tm2-arrive 110ms ease-out}
  .tm2 .tm2-theme .tm2-icon{transition:transform 110ms ease-out}
}
@keyframes tm2-arrive{from{opacity:.55}to{opacity:1}}
.tm2 .tm2-modal .stack{overflow-wrap:anywhere}
.tm2 .tm2-modal button[disabled],.tm2 button[disabled]{opacity:.5;cursor:default}
.tm2 .danger{color:#ffb6ae}
.tm2 .tm2-takes{max-height:120px;overflow:auto}
.tm2 .compare video{max-height:265px}
.tm2 .main-player :is(video,img){max-height:220px;aspect-ratio:2.7}
.tm2.tape .two .main-player video{aspect-ratio:1.55}
.tm2 .logo{cursor:default;user-select:none}
.tm2 .tm2-top .title{overflow:visible}
.tm2 .tm2-buttons{display:flex;gap:5px;flex-wrap:wrap}
.tm2 .tm2-buttons button{flex:auto}
.tm2 .tm2-pair{display:inline-flex;gap:7px;align-items:center}
.tm2 .tm2-main .row>small.flex{flex-basis:76px}
@container(max-width:480px){
  .tm2 .tm2-main .row>strong.flex,.tm2 .tm2-main .row>b.flex{flex-basis:100%}
  .tm2 .tm2-main .row{gap:6px}
  .tm2 .tm2-main .row button{font-size:12px;padding:7px 8px}
  .tm2 .tm2-main .row>.tm2-pair{gap:6px}
  .tm2 .tm2-main .row>button{flex:auto}
}
.tm2 .m2chat .m2chat-status{font-size:12px}
.tm2 .m2chat .tm2-composer{flex:0 0 auto;align-items:stretch;flex-direction:column;flex-wrap:nowrap}
.tm2 .m2chat .tm2-composer .m2chat-input{flex:0 0 auto;min-height:68px;height:68px;font-size:14px}
.tm2 .m2chat .tm2-actions{display:flex;flex-direction:row;align-items:center;gap:6px;flex-wrap:wrap}
.tm2 .m2chat .tm2-actions button{flex:1 0 auto;padding:6px 9px}
.tm2 .m2chat .tm2-actions button:first-child{flex:0 0 34px}
.tm2 .m2chat .tm2-actions .m2chat-auto-row{gap:4px;padding:0 2px;font-size:12px}
.tm2 .m2chat .tm2-actions .m2chat-auto{width:44px}
.tm2 .m2chat-pane:has(.tm2-composer)>:not(.m2chat-log){flex-shrink:0}
.tm2 .m2chat-pane:has(.tm2-composer){scrollbar-width:thin}
.tm2 .m2chat .m2chat-refbar{flex-wrap:wrap}
.tm2 .m2chat .m2chat-log{min-height:144px}
.tm2 .tm2-actions .cont{background:var(--active);color:var(--gold);border:1px solid var(--gold)}
.tm2 .m2chat-status.live{color:#8fdbb1}
.tm2 .m2chat .m2chat-ref.full,.tm2 .m2chat .m2chat-ref.next{border-color:var(--gold)}
.tm2 .m2chat .m2chat-ref.next{color:var(--gold)}
.tm2 .m2chat .m2chat-auto{padding:3px}
.tm2 .m2chat .m2chat-tools input{padding:4px}
.tm2 .tm2-modal input:not([type=checkbox]){width:100%}
.tm2 .tm2-modal .cardx{overflow-wrap:anywhere}
@container(max-width:440px){.tm2 .m2chat .m2chat-refs{grid-template-columns:repeat(5,minmax(0,1fr))}.tm2 .m2chat .m2chat-audios{grid-template-columns:1fr}.tm2 .m2chat .m2chat-videos{grid-template-columns:1fr}.tm2 .m2chat-tab{padding:5px}.tm2 .main-player :is(video,img){aspect-ratio:16/9}}
.tm2 .tm2-shots{display:flex;flex-direction:column;gap:8px}
.tm2.tape .tm2-shots{display:grid;grid-template-columns:1.15fr 1fr;align-items:center}
.tm2.tape .tm2-shots .strip{grid-template-columns:repeat(2,1fr)}
.tm2.tape .tm2-shots .main-player :is(video,img){aspect-ratio:1.5}
.tm2.tape .tm2-shots .scene{display:block;text-align:center;padding:6px}
.tm2.tape .tm2-shots .scene :is(video,.empty){display:none}
.tm2 .tm2-shots .empty-preview{display:grid;place-content:center;gap:6px;min-height:110px;text-align:center;font-size:19px;color:var(--gold)}
.tm2 .tm2-shots .strip{position:relative;grid-template-columns:repeat(auto-fill,minmax(min(88px,29%),1fr));max-height:169px}
.tm2 .tm2-shots .scene{min-height:60px}
.tm2 .tm2-shots .scene .empty{width:100%;aspect-ratio:2}
.tm2 .tm2-shots .scene video{width:100%;flex-shrink:0}
.tm2 .tm2-modal a{color:var(--gold);text-decoration:underline}
.tm2 .tm2-modal .stack{grid-template-columns:minmax(0,1fr)}
.tm2[data-transition=continue] .m2chat .use.cont,.tm2[data-transition=cut] .m2chat .use:not(.cont){border-color:var(--gold);background:var(--key)}
.tm2[data-transition=continue] .m2chat .use:not(.cont){background:var(--pane)}
@container(max-width:455px){.tm2.tape .tm2-shots{grid-template-columns:1fr}.tm2.tape .tm2-shots .strip{grid-template-columns:repeat(3,1fr)}}
.tm2 .tm2-duration{display:flex;align-items:center;gap:8px 15px;flex-wrap:wrap;padding:9px 10px;border:1px solid var(--line);border-radius:var(--round);background:var(--base)}
.tm2 .tm2-duration>label{display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px;font-weight:600;white-space:nowrap}
.tm2 .tm2-duration input[type=number]{width:72px;margin:0;padding:5px 7px;font:inherit;color:var(--ink);font-variant-numeric:tabular-nums}
.tm2 .tm2-duration input::placeholder{color:var(--ink);opacity:.85}
.tm2 .tm2-duration input[type=checkbox]{accent-color:var(--key);height:16px;width:16px;margin:0}
.tm2 .tm2-duration>button{margin-left:auto}
.tm2 .tm2-duration>small{width:100%;font-variant-numeric:tabular-nums;letter-spacing:.04em}
.tm2 .tm2-sampling{position:absolute;inset:auto 0 0;width:100%;height:4px;accent-color:var(--gold);z-index:4;border:none}
.tm2 .m2chat .m2chat-msg.assistant:has(.tm2-caption-top){width:100%;max-width:100%;box-sizing:border-box}
.tm2 .tm2-caption-top{display:flex;align-items:center;justify-content:space-between;gap:5px;flex-wrap:wrap;padding:8px 10px;color:var(--gold);font-weight:600}
.tm2 .tm2-timeline{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding:3px 11px 10px;overflow-wrap:anywhere;white-space:normal;text-align:left}
.tm2 .tm2-timeline p{margin:0;color:var(--ink)}
.tm2 .tm2-cue{display:grid;grid-template-columns:minmax(55px,auto) minmax(0,1fr);gap:13px;line-height:1.43;padding:7px 0 0;border-top:1px solid var(--line)}
.tm2 .tm2-cue b{color:var(--gold);font:600 12px/1.6 var(--font);font-variant-numeric:tabular-nums}
.tm2 .tm2-cue small,.tm2 .tm2-cue q{display:block;color:var(--dim);margin-top:4px}
.tm2 .tm2-cue q{color:var(--gold);font-style:italic}
.tm2 .tm2-caution{color:var(--gold);font-size:12px}
.tm2 .m2chat .m2chat-card textarea.m2chat-card-text{display:block;width:100%;box-sizing:border-box;resize:vertical;min-height:122px;max-height:52vh;background:var(--base);line-height:1.45;border:1px solid var(--line);font-size:13px;padding:10px;color:var(--ink);user-select:text}
.tm2 .m2chat .m2chat-card textarea.m2chat-card-text:focus{border-color:var(--gold);outline:none}
.tm2 .m2chat-card-bar{flex-wrap:wrap;gap:6px}
.tm2 .m2chat .m2chat-card button:disabled{opacity:.42}
.tm2 .m2chat .m2chat-card .tm2-full[aria-expanded=true]{color:var(--gold);border-color:var(--gold)}
.tm2.tape .tm2-duration{border-style:dashed}
@container(max-width:440px){.tm2 .tm2-duration>button{margin-left:0}.tm2 .tm2-cue{grid-template-columns:1fr;gap:2px}}
`;
