(() => {
  'use strict';
  const opener = document.getElementById('onlineFourMatchButton');
  const mainApp = document.getElementById('appRoot');
  let screen = null, frame = null;
  let previousInert = false;
  let launcher = null;
  let closeMessage = '';
  function closeNarabe() {
    if (!screen) return;
    screen.remove(); screen = null; frame = null;
    document.documentElement.classList.remove('narabe-embedded-open');
    document.body.classList.remove('narabe-embedded-open');
    if (mainApp) mainApp.inert = previousInert;
    launcher?.focus({ preventScroll: true });
    launcher = null;
    closeMessage = '';
  }
  function openGame(button, mode) {
    if (screen) return;
    const isNarabe = mode === 'narabe';
    const title = button.querySelector('.online-match-main').textContent;
    const destination = new URL(isNarabe ? 'narabe/index.html' : 'minigames/index.html', location.href);
    const playerName = window.__chibattle?.state?.profile?.username || 'チバトル学生';
    try { sessionStorage.setItem(isNarabe ? 'chibatoru-narabe-name' : 'chibatoru-minigame-name', playerName); } catch {}
    destination.searchParams.set('embedded', '1');
    if (!isNarabe) destination.searchParams.set('mode', mode);
    destination.searchParams.set('v', isNarabe ? '0.32.0-room-3' : '0.51.0-quiz-review');
    const customServer = isNarabe ? new URLSearchParams(location.search).get('ws') : getOnlineServerUrl();
    if (customServer) destination.searchParams.set('ws', customServer);
    launcher = button;
    closeMessage = isNarabe ? 'chibatoru-narabe-close' : 'chibatoru-minigame-close';
    screen = document.createElement('section');
    screen.id = 'narabeEmbeddedScreen'; screen.className = 'narabe-embedded-screen';
    screen.setAttribute('aria-label', title); screen.setAttribute('aria-busy', 'true');
    const loading = document.createElement('div'); loading.className = 'narabe-mode-loading';
    const message = document.createElement('p'); message.textContent = title + 'を読み込んでいます…';
    message.setAttribute('role', 'status');
    const cancel = document.createElement('button'); cancel.type = 'button';
    cancel.className = 'button secondary'; cancel.textContent = '戻る'; cancel.addEventListener('click', closeNarabe);
    loading.append(message, cancel);
    frame = document.createElement('iframe'); frame.id = 'narabeEmbeddedFrame';
    frame.className = 'narabe-embedded-frame'; frame.title = title; frame.hidden = true;
    const currentFrame = frame, currentScreen = screen;
    frame.addEventListener('load', () => {
      if (frame !== currentFrame) return;
      loading.hidden = true; currentFrame.hidden = false;
      currentScreen.setAttribute('aria-busy', 'false'); currentFrame.focus();
    });
    frame.addEventListener('error', () => {
      if (frame === currentFrame) message.textContent = '読み込めませんでした。戻ってからもう一度お試しください。';
    });
    frame.src = destination.href;
    screen.append(frame, loading); document.body.append(screen);
    if (mainApp) { previousInert = mainApp.inert; mainApp.inert = true; }
    document.documentElement.classList.add('narabe-embedded-open');
    document.body.classList.add('narabe-embedded-open');
    cancel.focus();
  }

  opener?.addEventListener('click', () => openGame(opener, 'narabe'));
  for (const button of document.querySelectorAll('[data-minigame]')) {
    button.addEventListener('click', () => openGame(button, button.dataset.minigame));
  }
  window.addEventListener('message', event => {
    if (frame && event.source === frame.contentWindow && event.origin === location.origin
      && event.data?.type === closeMessage) closeNarabe();
  });
})();
