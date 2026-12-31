/** Styles of the background and the greeting line. They are added as a constructed sheet, so a strict content policy does not block them. */
export const CSS = `
.evt-page{position:absolute;inset:0;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .9s ease;contain:strict}
.evt-page.on{opacity:1}
.evt-page>canvas{position:absolute;inset:0;width:100%;height:100%}
.evt-page>.evt-air{will-change:contents}
.evt-light{position:absolute;width:110vmax;height:110vmax;left:50%;top:50%;margin:-55vmax;border-radius:50%;background:radial-gradient(closest-side,var(--evt-c),transparent);transition:transform 1.4s cubic-bezier(.2,.8,.2,1)}
.evt-light[data-at="0"]{transform:translate(38vw,-34vh)}
.evt-light[data-at="1"]{transform:translate(-36vw,-24vh)}
.evt-light[data-at="2"]{transform:translate(30vw,36vh)}
.evt-light[data-at="3"]{transform:translate(-30vw,30vh)}
.evt-art span{--z:clamp(96px,calc(17vw * var(--s) + 34px),270px);position:absolute;width:var(--z);height:var(--z);left:calc((100% - var(--z)) * var(--x) / 100);top:calc((100% - var(--z)) * var(--y) / 100);opacity:.62;transform-origin:50% 96%;animation-delay:var(--d);will-change:transform}
.evt-art span>*{display:block;width:100%;height:100%;object-fit:contain}
.evt-art .evt-sway{animation:evt-sway 7s ease-in-out infinite;animation-delay:var(--d)}
.evt-art .evt-float{animation:evt-float 9s ease-in-out infinite;animation-delay:var(--d)}
.evt{position:relative;display:flex;align-items:center;gap:16px;min-height:104px;margin:0 0 18px;padding:8px 8px 8px 0;box-sizing:border-box;color:var(--evt-ink);font-family:inherit;text-align:left;animation:evt-in .7s cubic-bezier(.2,.8,.2,1) both}
.evt>canvas{flex:none;width:170px;height:104px;cursor:pointer}
.evt-text{flex:1 1 auto;min-width:0;text-shadow:0 0 12px var(--evt-halo),0 0 4px var(--evt-halo);display:flex;flex-direction:column;gap:5px}
.evt-eye{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12.5px;font-weight:700;line-height:1.3}
.evt-eye span{text-shadow:none;background:var(--evt-chip);color:#fff;border-radius:99px;padding:4px 11px}
.evt-eye .evt-when{background:var(--evt-glow);color:#1b1408;font-variant-numeric:tabular-nums}
.evt h2{margin:0;color:var(--evt-ink)!important;font:inherit;font-size:clamp(20px,2.1vw,29px);font-weight:800;line-height:1.16;letter-spacing:-.015em;text-wrap:balance;overflow-wrap:anywhere}
.evt h2::before{content:none!important}
.evt p{margin:0;color:var(--evt-ink);font-size:14.5px;line-height:1.45;text-wrap:pretty}
.evt-also{font-size:12.5px;color:var(--evt-mute);display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}
.evt-also i{font-style:normal;display:inline-flex;gap:5px;align-items:center}
.evt-tools{flex:none;display:flex;gap:6px;align-self:center}
.evt-tools button{all:unset;box-sizing:border-box;cursor:pointer;display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:var(--evt-chip);color:#fff}
.evt-tools button:hover{filter:brightness(1.18)}
.evt button:focus-visible{outline:3px solid var(--evt-ink);outline-offset:2px}
.evt-menu{position:absolute;right:8px;top:calc(50% + 26px);z-index:30;background:#fff;color:#1f2430;border-radius:14px;padding:6px;box-shadow:0 14px 34px rgba(0,0,0,.34);display:grid;width:min(280px,calc(100% - 16px));box-sizing:border-box}
.evt-menu[hidden]{display:none}
.evt:has(.evt-menu:not([hidden])){z-index:30}
.evt-menu button{all:unset;box-sizing:border-box;cursor:pointer;padding:9px 11px;border-radius:9px;font-size:13.5px;line-height:1.35}
.evt-menu button:hover,.evt-menu button:focus-visible{background:#eef1f7}
@keyframes evt-in{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}
@keyframes evt-sway{0%,100%{transform:rotate(-2.4deg)}50%{transform:rotate(2.4deg)}}
@keyframes evt-float{0%,100%{transform:translate3d(0,-7px,0) rotate(-4deg)}50%{transform:translate3d(0,9px,0) rotate(4deg)}}
@media (max-width:640px){
 .evt{display:grid;grid-template-columns:84px minmax(0,1fr);gap:0 10px;align-items:start;min-height:0;padding:4px 0 0}
 .evt>canvas{width:84px;height:84px}
 .evt-text{grid-column:2;grid-row:1/span 2}
 .evt p{font-size:14px}
 .evt-tools{grid-column:1;grid-row:2;justify-self:center}
 .evt-tools button{width:34px;height:34px}
 .evt-menu{top:100%}
 .evt-art span{--z:clamp(64px,calc(34vw * var(--s)),150px);opacity:.42}
}
[data-still] .evt-art span,.evt[data-still]{animation:none}
@media (prefers-reduced-motion:reduce){.evt,.evt-art span{animation:none!important}.evt-page,.evt-light{transition:none}}
@media (prefers-contrast:more){.evt-page{opacity:.35!important}}
@media print{.evt-page,.evt{display:none!important}}
`;
let sheet: CSSStyleSheet | undefined;
export function addStyles() {
  if (sheet) return;
  sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}
