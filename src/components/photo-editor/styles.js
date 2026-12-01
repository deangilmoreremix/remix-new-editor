/** Scoped stylesheet for the photo editor overlay (class prefix `pe-`). Injected once. */
export const CSS = `
.pe-root{--pe-bg:#050505;--pe-panel:#0f0f10;--pe-card:#17171a;--pe-line:rgba(255,255,255,.1);--pe-text:#e8e8ea;--pe-dim:#a1a1aa;--pe-primary:#d9ff00;--pe-primary-d:#0a0a0a;
position:fixed;inset:0;z-index:100000;background:var(--pe-bg);color:var(--pe-text);font:12px/1.35 Inter,system-ui,-apple-system,sans-serif;display:grid;grid-template-columns:48px minmax(0,1fr) 330px;grid-template-rows:auto auto minmax(0,1fr);grid-template-areas:"top top top" "tools opts opts" "tools stage panel";user-select:none;-webkit-user-select:none;overscroll-behavior:contain}
.pe-root *{box-sizing:border-box}
.pe-root [hidden]{display:none!important}
.pe-top{grid-area:top;display:flex;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--pe-line);background:var(--pe-panel);flex-wrap:wrap}
.pe-top .pe-title{font-weight:600;font-size:13px;margin:0 8px 0 2px;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pe-sp{flex:1}
.pe-sep{width:1px;height:20px;background:var(--pe-line);margin:0 4px}
.pe-btn{background:rgba(255,255,255,.06);border:1px solid var(--pe-line);color:var(--pe-text);border-radius:8px;padding:5px 10px;font:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;line-height:1.2}
.pe-btn:hover:not(:disabled){background:rgba(255,255,255,.12)}
.pe-btn:disabled{opacity:.4;cursor:default}
.pe-btn.pe-on{border-color:rgba(217,255,0,.6);color:var(--pe-primary)}
.pe-btn.pe-primary{color:var(--pe-primary);border-color:rgba(217,255,0,.6);font-weight:700}
.pe-btn.pe-primary:hover:not(:disabled){border-color:var(--pe-primary)}
.pe-btn svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.pe-btn.pe-danger:hover:not(:disabled){border-color:rgba(239,68,68,.8);color:#fecaca}
.pe-btn.pe-sm{padding:3px 7px;font-size:11px}
.pe-btn.pe-icon{padding:5px 7px}
.pe-zoom{min-width:44px;text-align:center;color:var(--pe-dim)}
.pe-tools{grid-area:tools;display:flex;flex-direction:column;gap:3px;padding:6px 5px;border-right:1px solid var(--pe-line);background:var(--pe-panel);overflow-y:auto}
.pe-tool{width:38px;height:38px;border-radius:9px;border:1px solid transparent;background:transparent;color:var(--pe-dim);display:grid;place-items:center;cursor:pointer;flex:none;padding:0}
.pe-tool:hover{background:rgba(255,255,255,.08);color:#fff}
.pe-tool.pe-on{background:rgba(217,255,0,.15);border-color:rgba(217,255,0,.5);color:var(--pe-primary)}
.pe-tool svg{width:19px;height:19px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.pe-opts{grid-area:opts;display:flex;align-items:center;gap:12px;padding:6px 10px;border-bottom:1px solid var(--pe-line);background:var(--pe-panel);min-height:42px;flex-wrap:wrap}
.pe-opts .pe-field{flex-direction:row;align-items:center;gap:6px;min-width:130px}
.pe-opts .pe-field .pe-lbl{white-space:nowrap}
.pe-opts .pe-field input[type=range]{width:90px}
.pe-opts .pe-hint{flex:1 1 220px}
.pe-hint{color:var(--pe-dim)}
.pe-stage{grid-area:stage;position:relative;background:#101012;overflow:hidden;touch-action:none;min-width:0;min-height:0}
.pe-stage canvas.pe-view{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none}
.pe-busy{position:absolute;left:10px;bottom:10px;background:rgba(0,0,0,.7);border:1px solid var(--pe-line);border-radius:999px;padding:4px 10px;color:var(--pe-primary);font-size:11px;pointer-events:none}
.pe-toast{position:absolute;left:50%;top:10px;transform:translateX(-50%);background:#1c1c20;border:1px solid var(--pe-line);border-radius:10px;padding:8px 14px;max-width:80%;box-shadow:0 8px 30px rgba(0,0,0,.5);z-index:5;pointer-events:none}
.pe-toast.pe-error{border-color:rgba(239,68,68,.7);color:#fecaca}
.pe-empty{position:absolute;inset:0;display:grid;place-items:center;padding:16px;z-index:3;background:#101012}
.pe-empty .pe-card{width:min(520px,100%);background:var(--pe-card);border:1px dashed rgba(255,255,255,.25);border-radius:16px;padding:22px;display:flex;flex-direction:column;gap:12px;text-align:center}
.pe-empty.pe-drag .pe-card{border-color:var(--pe-primary);background:#1d2105}
.pe-empty h2{margin:0;font-size:16px}
.pe-row{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;align-items:center}
.pe-panel{grid-area:panel;border-left:1px solid var(--pe-line);background:var(--pe-panel);display:flex;flex-direction:column;min-height:0;min-width:0}
.pe-tabs{display:flex;border-bottom:1px solid var(--pe-line);overflow-x:auto;flex:none}
.pe-tab{flex:1;padding:9px 4px;font-size:11.5px;background:none;border:0;border-bottom:2px solid transparent;color:var(--pe-dim);cursor:pointer;font:inherit;white-space:nowrap}
.pe-tab:hover{color:#fff}
.pe-tab.pe-on{color:var(--pe-primary);border-bottom-color:var(--pe-primary)}
.pe-body{flex:1;overflow-y:auto;padding:10px;min-height:0;user-select:text;-webkit-user-select:text}
.pe-section{border:1px solid var(--pe-line);border-radius:12px;padding:9px 10px;margin-bottom:10px;background:rgba(255,255,255,.025)}
.pe-section h3{margin:0 0 8px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--pe-dim);font-weight:600;display:flex;align-items:center;justify-content:space-between;gap:6px}
.pe-field{display:flex;flex-direction:column;gap:3px;margin:0 0 8px}
.pe-field:last-child{margin-bottom:0}
.pe-lbl{display:flex;justify-content:space-between;gap:8px;color:var(--pe-dim)}
.pe-val{color:var(--pe-text);font-variant-numeric:tabular-nums}
.pe-field input[type=range]{width:100%;accent-color:var(--pe-primary);height:18px;margin:0}
.pe-input{width:100%;background:rgba(255,255,255,.06);border:1px solid var(--pe-line);border-radius:8px;color:var(--pe-text);padding:5px 8px;font:inherit;min-width:0}
.pe-input:focus{outline:1px solid var(--pe-primary)}
.pe-input option{background:#17171a}
textarea.pe-input{resize:vertical}
.pe-check{flex-direction:row;align-items:center;gap:7px;cursor:pointer}
.pe-check input{accent-color:var(--pe-primary);width:15px;height:15px;margin:0}
.pe-color{flex-direction:row;align-items:center;justify-content:space-between}
.pe-color input{width:42px;height:26px;border:1px solid var(--pe-line);border-radius:6px;background:none;padding:0;cursor:pointer}
.pe-grid2{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.pe-actions{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px}
.pe-layers{display:flex;flex-direction:column;gap:3px;margin-bottom:10px}
.pe-layer{display:flex;align-items:center;gap:6px;padding:4px 6px;border:1px solid var(--pe-line);border-radius:9px;background:rgba(255,255,255,.03);cursor:pointer}
.pe-layer.pe-sel{border-color:rgba(217,255,0,.6);background:rgba(217,255,0,.08)}
.pe-layer.pe-over{border-color:#fff;border-style:dashed}
.pe-layer.pe-over-top{box-shadow:0 -2px 0 #d9ff00}
.pe-layer.pe-over-bottom{box-shadow:0 2px 0 #d9ff00}
.pe-layer.pe-multi{border-color:rgba(217,255,0,.35);background:rgba(217,255,0,.05)}
.pe-layer.pe-group{background:rgba(255,255,255,.06)}
.pe-layer.pe-dim .pe-name{opacity:.45}
.pe-layer .pe-thumb{width:34px;height:34px;border-radius:6px;background:repeating-conic-gradient(#2a2a2e 0 25%,#1d1d20 0 50%) 0 0/10px 10px;flex:none;overflow:hidden;display:grid;place-items:center;color:var(--pe-dim);font-weight:700;font-size:13px}
.pe-layer .pe-thumb canvas{width:100%;height:100%;object-fit:contain}
.pe-layer .pe-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pe-layer .pe-tag{font-size:10px;color:var(--pe-dim);border:1px solid var(--pe-line);border-radius:5px;padding:0 4px}
.pe-mini{background:none;border:0;color:var(--pe-dim);cursor:pointer;padding:3px;border-radius:5px;display:grid;place-items:center}
.pe-mini:hover{color:#fff;background:rgba(255,255,255,.1)}
.pe-mini.pe-on{color:var(--pe-primary)}
.pe-mini svg{width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.pe-fx{border:1px solid var(--pe-line);border-radius:12px;margin-bottom:8px;background:rgba(255,255,255,.03)}
.pe-fx>header{display:flex;align-items:center;gap:4px;padding:6px 8px;cursor:pointer}
.pe-fx>header b{flex:1;font-weight:600}
.pe-fx .pe-fxbody{padding:4px 10px 10px;border-top:1px solid var(--pe-line)}
.pe-fx.pe-off>header b{opacity:.45;text-decoration:line-through}
.pe-templates{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:10px}
.pe-tpl{aspect-ratio:1;border:1px solid var(--pe-line);border-radius:8px;background:rgba(255,255,255,.04);padding:4px;cursor:pointer;position:relative;color:var(--pe-dim);font-size:9px}
.pe-tpl.pe-on{border-color:var(--pe-primary);background:rgba(217,255,0,.1)}
.pe-tpl i{position:absolute;background:rgba(255,255,255,.4);border-radius:1px}
.pe-tpl.pe-on i{background:var(--pe-primary)}
.pe-tpl span{position:absolute;left:0;right:0;bottom:-1px;text-align:center;font-size:9px;transform:translateY(100%);display:none}
.pe-stops{display:flex;flex-direction:column;gap:5px}
.pe-stop{display:grid;grid-template-columns:34px 1fr 52px 24px;gap:6px;align-items:center}
.pe-stop input[type=color]{width:34px;height:24px;border:1px solid var(--pe-line);border-radius:5px;padding:0;background:none}
.pe-stop input[type=range]{width:100%;accent-color:var(--pe-primary)}
.pe-bar{height:18px;border-radius:6px;border:1px solid var(--pe-line);margin-bottom:6px}
.pe-note{color:var(--pe-dim);font-size:11px;margin:4px 0}
.pe-anchors{display:grid;grid-template-columns:repeat(3,26px);gap:3px}
.pe-anchors button{height:22px;border:1px solid var(--pe-line);border-radius:5px;background:rgba(255,255,255,.05);cursor:pointer;padding:0;color:var(--pe-dim)}
.pe-anchors button:hover{border-color:var(--pe-primary);color:var(--pe-primary)}
.pe-result{margin-top:8px;padding:8px;border-radius:10px;background:rgba(217,255,0,.07);border:1px solid rgba(217,255,0,.25)}
@media (max-width:820px){
.pe-root{grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto auto minmax(150px,1fr) minmax(190px,44vh);grid-template-areas:"top" "tools" "opts" "stage" "panel"}
.pe-tools{flex-direction:row;overflow-x:auto;overflow-y:hidden;border-right:0;border-bottom:1px solid var(--pe-line);padding:4px 6px}
.pe-tool{width:36px;height:36px}
.pe-panel{border-left:0;border-top:1px solid var(--pe-line)}
.pe-top .pe-title{display:none}
.pe-opts{gap:8px;padding:5px 8px}
.pe-opts .pe-field{min-width:110px;flex:1}
.pe-btn.pe-hide-sm{display:none}
.pe-opts .pe-hint{display:none}
.pe-opts{min-height:0}
.pe-root{grid-template-rows:auto auto auto minmax(150px,1fr) minmax(190px,40vh)}
.pe-empty{overflow:auto;place-items:start center}
.pe-top{padding:4px 8px;gap:4px}
}
`;

let injected = false;
export function injectStyles() {
  if (injected && document.getElementById('pe-styles')) return;
  const s = document.createElement('style');
  s.id = 'pe-styles';
  s.textContent = CSS;
  document.head.append(s);
  injected = true;
}
