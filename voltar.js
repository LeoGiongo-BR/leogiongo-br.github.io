// A home original mantém os links padrão das páginas internas.
(() => {
  const query = new URLSearchParams(location.search);
  const version = query.get('home');
  if (!['2', '3', '4'].includes(version)) return;
  const mode = { 2: 'list', 4: 'index' }[version];
  const view = mode && query.get('view') === mode ? mode : '';
  const path = `./home-v${version}.html`;
  const home = path + (view ? '?view=' + view : '');
  document.querySelectorAll('a[href^="./index.html"]').forEach(link => {
    link.href = home + link.hash;
  });
  const form = document.querySelector('form[action="./index.html"]');
  if (form) {
    form.action = path;
    if (view) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'view';
      input.value = view;
      form.append(input);
    }
  }
})();
