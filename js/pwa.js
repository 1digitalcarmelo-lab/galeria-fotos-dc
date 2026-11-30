// El panel se instala como ventana propia; las páginas de las familias no ofrecen instalarlo.
(() => {
  const path = location.pathname.replace(/\/$/, '') || '/';
  const query = new URLSearchParams(location.search);
  if (!['/', '/index.html', '/panel'].includes(path) || query.has('e') || query.has('p')) return;
  const buttons = [...document.querySelectorAll('[data-install]')];
  const dialog = document.getElementById('installHelp');
  const message = document.getElementById('installMessage');
  const media = window.matchMedia('(display-mode: standalone)');
  let prompt;
  let installed = media.matches || navigator.standalone === true;
  const render = () => {
    buttons.forEach(button => { button.hidden = installed; });
    document.querySelectorAll('[data-install-note]').forEach(note => { note.hidden = installed; });
  };
  render();
  media.addEventListener?.('change', event => { installed = event.matches; render(); });
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); prompt = event; render();
  });
  window.addEventListener('appinstalled', () => {
    installed = true; prompt = null; render(); dialog?.close();
  });
  buttons.forEach(button => button.addEventListener('click', async () => {
    if (installed) return;
    if (!prompt) { if (message) message.textContent = ''; dialog?.showModal(); return; }
    const current = prompt;
    prompt = null;
    buttons.forEach(item => { item.disabled = true; });
    try {
      await current.prompt();
      const choice = await current.userChoice;
      if (choice.outcome === 'accepted') { installed = true; render(); }
    } catch (error) {
      console.warn('El navegador no pudo abrir la instalación.', error);
      if (message) message.textContent = 'No pudimos abrir la instalación. Podés intentar desde el menú del navegador.';
      dialog?.showModal();
    } finally { buttons.forEach(item => { item.disabled = false; }); }
  }));
  dialog?.querySelector('[data-install-close]')?.addEventListener('click', () => dialog.close());
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(error => console.warn('Galería no pudo preparar la instalación.', error));
  }
})();
