const miniParams = new URLSearchParams(location.search);
const miniMode = miniParams.get('mode') === 'quiz' ? 'quiz' : 'match';
const miniEmbedded = window.parent !== window && miniParams.get('embedded') === '1';

function miniPage(view, mode = miniMode) {
  const url = new URL(view + '.html', location.href);
  url.searchParams.set('mode', mode);
  for (const key of ['embedded', 'ws']) {
    if (miniParams.has(key)) url.searchParams.set(key, miniParams.get(key));
  }
  return url.href;
}

function miniServer() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const fallback = local ? 'ws://localhost:8787' : 'wss://chibatoru-online.onrender.com';
  try {
    const endpoint = new URL(miniParams.get('ws') || fallback);
    if (endpoint.protocol === 'ws:' || endpoint.protocol === 'wss:') return endpoint;
  } catch {}
  return new URL(fallback);
}

function miniSocketUrl() {
  const server = miniServer();
  return new URL('/mini-room', server.origin).href;
}

function miniQuestionsUrl() {
  const server = miniServer();
  server.protocol = server.protocol === 'wss:' ? 'https:' : 'http:';
  return new URL('/minigames/' + miniMode + '.json', server.origin).href;
}

function configureMiniBack(link) {
  if (!miniEmbedded) return;
  link.addEventListener('click', event => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    window.parent.postMessage({ type: 'chibatoru-minigame-close' }, location.origin);
  });
}
