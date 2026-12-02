/* The normal game's front-face markup and artwork, shared with isolated previews. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.ChibattleCardFace=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const artworkNames = Object.freeze({tojirika:'トジリカ',footkiri:'フットキリ',yohabari:'ヨハバリ',habayose:'ハバヨセ!'});
  const defaultArtBase = root.document?.currentScript?.src
    ? new URL('assets/cards/', root.document.currentScript.src).href : 'assets/cards/';
  function artworkHtml(baseId, artBase=defaultArtBase){
    if (!Object.hasOwn(artworkNames, baseId)) return '';
    return `<img class="card-art-image" src="${artBase}${baseId}-symbol.png" alt="${artworkNames[baseId]}のシンボル" draggable="false">`;
  }
  function render({baseId,artBase,nameHtml,typeHtml,costBadge='',attackBadge='',hpBadge='',defenseBadge='',mirrorSurface='',prismSurface='',privateCounter='',status=''}){
    return `
          <div class="card-scale-stage">
            ${mirrorSurface}
            <div class="card-face">
              ${prismSurface}
              <div class="card-header">
                ${costBadge}
                <div class="card-name">${nameHtml}</div>
                ${typeHtml}
              </div>
              <div class="card-art-panel" aria-label="イラスト枠">
                <div class="card-art-name">${artworkHtml(baseId,artBase) || nameHtml}</div>
                ${privateCounter}
                ${status}
              </div>
              <div class="card-effect-panel" aria-hidden="true">
                ${attackBadge}
                ${hpBadge}
                ${defenseBadge}
              </div>
            </div>
            <div class="hand-card-stats" aria-hidden="true">
              ${costBadge}
              ${attackBadge}
              ${hpBadge}
            </div>
          </div>
        `;
  }
  return {render};
});

