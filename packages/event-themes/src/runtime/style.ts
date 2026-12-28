/** Styles of the event card. They are added as a constructed sheet, so a strict content policy does not block them. */
export const CSS = `
.evt-page{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;opacity:0;transition:opacity 1.2s ease}
.evt-page.on{opacity:1}
.evt{position:relative;isolation:isolate;overflow:hidden;border-radius:22px;min-height:var(--evt-h,232px);display:flex;color:#fff;
 box-shadow:0 18px 40px -18px var(--evt-shade),0 0 0 1px rgba(255,255,255,.16) inset;contain:layout paint;margin:0 0 20px;
 animation:evt-in .7s cubic-bezier(.2,.8,.2,1) both;font-family:inherit;text-align:left}
.evt.leaving{animation:evt-out .4s ease both}
.evt[data-size=small]{--evt-h:188px}
.evt>canvas{position:absolute;inset:0;width:100%;height:100%;z-index:-2}
.evt::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,var(--evt-scrim) 0,var(--evt-scrim) 34%,transparent 64%)}
.evt-text{position:relative;width:min(56%,560px);padding:46px 0 22px 28px;display:flex;flex-direction:column;justify-content:center;gap:8px;box-sizing:border-box}
.evt-eye{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12.5px;font-weight:700;line-height:1.3}
.evt-eye span{background:rgba(255,255,255,.18);border-radius:99px;padding:4px 11px}
.evt-eye .evt-when{background:var(--evt-glow);color:#1b1408;font-variant-numeric:tabular-nums}
.evt h2{margin:0;color:#fff!important;font:inherit;font-size:clamp(20px,2.5vw,32px);font-weight:800;line-height:1.16;letter-spacing:-.015em;text-wrap:balance;overflow-wrap:anywhere}
.evt p{margin:0;color:rgba(255,255,255,.94);font-size:14.5px;line-height:1.5;text-wrap:pretty}
.evt-also{font-size:12.5px;color:rgba(255,255,255,.9);display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}
.evt-also i{font-style:normal;display:inline-flex;gap:5px;align-items:center}
.evt-tools{position:absolute;right:12px;bottom:12px;display:flex;gap:6px;z-index:2}
.evt-tools button{all:unset;box-sizing:border-box;cursor:pointer;display:grid;place-items:center;width:36px;height:36px;border-radius:11px;background:rgba(11,16,32,.62);color:#fff}
.evt-tools button:hover{background:rgba(11,16,32,.82)}
.evt button:focus-visible{outline:3px solid #fff;outline-offset:2px}
.evt-menu{position:absolute;right:12px;bottom:56px;z-index:3;background:#fff;color:#1f2430;border-radius:14px;padding:6px;box-shadow:0 14px 34px rgba(0,0,0,.34);display:grid;width:min(270px,calc(100% - 24px));max-height:calc(100% - 64px);overflow:auto;box-sizing:border-box}
.evt-menu[hidden]{display:none}
.evt-menu button{all:unset;box-sizing:border-box;cursor:pointer;padding:9px 11px;border-radius:9px;font-size:13.5px;line-height:1.35}
.evt-menu button:hover,.evt-menu button:focus-visible{background:#eef1f7}
@keyframes evt-in{from{opacity:0;transform:translateY(-10px) scale(.985)}to{opacity:1;transform:none}}
@keyframes evt-out{to{opacity:0;transform:translateY(-8px)}}
@media (max-width:640px){
 .evt,.evt[data-size=small]{--evt-h:286px;border-radius:18px}
 .evt::before{background:linear-gradient(180deg,var(--evt-scrim) 0,var(--evt-scrim) 42%,transparent 70%)}
 .evt-text{width:100%;padding:44px 18px 118px;justify-content:flex-start}
 .evt p{font-size:14px}
}
@media (prefers-reduced-motion:reduce){.evt,.evt.leaving{animation:none}.evt-page{transition:none}}
`;
let sheet: CSSStyleSheet | undefined;
export function addStyles() {
  if (sheet) return;
  sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}
