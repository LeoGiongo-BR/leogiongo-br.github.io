const stage = document.querySelector('.stage');
const caseLink = stage.querySelector('.case-link');
const label = stage.querySelector('.active-title');
const title = stage.querySelector('.display-title');
const client = stage.querySelector('.client-name');
const contact = document.querySelector('.contact');
const logo = document.querySelector('.wordmark');
const worksToggle = document.querySelector('.works-toggle');
const worksList = document.querySelector('.works-list');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const projects = [...stage.querySelectorAll('.project')].map(element => ({
  element,
  href: `./${element.id}.html?home=3`,
  image: element.querySelector('img'),
  reveal: element.querySelector('.reveal'),
  cover: element.querySelector('.cover'),
  video: element.querySelector('.reveal > video'),
}));
const transitionMs = 600;
// Fração do movimento da seção compensada pela camada de fundo.
const parallax = 0.65;
let current = 0;
let moving = false;
logo.hash = projects[0].element.id;

// A lista acompanha a ordem e os títulos que o editor grava nas capas.
const workLinks = projects.map(({ element, href }) => {
  const item = document.createElement('li');
  const link = document.createElement('a');
  link.href = href;
  link.textContent = element.dataset.title;
  item.append(link);
  worksList.append(item);
  return link;
});

function toggleWorks(open) {
  worksToggle.setAttribute('aria-expanded', String(open));
  worksList.hidden = !open;
  if (open) worksList.scrollTop = 0;
}

worksToggle.addEventListener('click', () => toggleWorks(worksList.hidden));
function dismissWorks(event) {
  if (worksList.hidden || worksToggle.contains(event.target) || worksList.contains(event.target)) return;
  toggleWorks(false);
}
document.addEventListener('click', dismissWorks);
document.addEventListener('focusin', dismissWorks);
window.addEventListener('pagehide', () => toggleWorks(false));

// Esta camada permanece fora dos recortes animados e dos players.
function setBackup({ image, preview }) {
  const url = preview?.naturalWidth ? preview.src : image?.src;
  if (url) stage.style.setProperty('--backup', 'url("' + url + '")');
}

// Mantém uma versão leve da própria capa sob a imagem principal.
// Mesmo com falha de rede ou descarte de uma textura, o fundo não some.
for (const project of projects) {
  const { image } = project;
  if (!image) continue;
  const hideBroken = () => { image.hidden = true; };
  image.addEventListener('error', hideBroken);
  image.addEventListener('load', () => { image.hidden = false; });
  if (image.complete && !image.naturalWidth) hideBroken();
  if (image.dataset.preview) {
    const preview = new Image();
    preview.alt = '';
    preview.draggable = false;
    preview.addEventListener('error', () => preview.remove());
    preview.src = image.dataset.preview;
    image.before(preview);
    project.preview = preview;
  }
  image.decode?.().catch(() => {});
}

async function prepareImage({ image, preview }) {
  if (!image?.decode) return;
  const ready = [image.decode()];
  if (preview) ready.push(preview.decode());
  // Uma requisição travada não pode bloquear o carrossel.
  let timeout;
  try {
    await Promise.race([
      Promise.any(ready),
      new Promise(resolve => { timeout = setTimeout(resolve, 1200); })
    ]);
  } catch {
    // Em caso de erro nas duas versões, tenta recarregar a capa original.
    image.src = image.getAttribute('src');
  } finally {
    clearTimeout(timeout);
  }
}

function canPlay() {
  return !document.hidden && !reducedMotion.matches;
}

function stopFilm(project) {
  const { video, cover, player } = project;
  clearTimeout(project.loopTimer);
  clearTimeout(project.stallTimer);
  project.requested = false;
  project.element.classList.remove('is-priming');
  project.release?.();
  // Em pausa o MP4 conserva o último quadro, inclusive entre duas visitas.
  video?.pause();
  cover?.classList.remove('is-playing');
  player?.pause().catch(() => {});
}

function prepareFilms() {
  if (!window.Vimeo?.Player || !canPlay()) return;
  for (const project of projects) {
    const { cover, element } = project;
    if (!cover?.dataset.film || project.player || project.failed) continue;
    const frame = document.createElement('iframe');
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    frame.allow = 'autoplay';
    frame.src = `https://player.vimeo.com/video/${cover.dataset.film}?background=1&muted=1&autoplay=1&autopause=0&loop=1&playsinline=1&controls=0&dnt=1`;
    element.classList.add('is-priming');
    cover.append(frame);

    function fail() {
      project.failed = true;
      element.classList.remove('is-priming');
      stopFilm(project);
    }
    try {
      const player = project.player = new Vimeo.Player(frame);
      const hide = () => {
        clearTimeout(project.loopTimer);
        clearTimeout(project.stallTimer);
        cover.classList.remove('is-playing');
      };
      player.on('error', fail);
      player.on('pause', hide);
      player.on('bufferstart', hide);
      player.on('timeupdate', ({ seconds }) => {
        if (seconds <= 0 || project.failed) return;
        element.classList.remove('is-priming');
        if (!canPlay() || !project.requested) {
          if (!project.primed) player.pause().catch(() => {});
          project.primed = true;
          return;
        }

        // O primeiro quadro de uma visita anterior não garante que o
        // iframe já voltou a desenhar. Aguarda progresso nesta reprodução.
        cover.classList.add('is-playing');
        project.release?.();
        clearTimeout(project.stallTimer);
        project.stallTimer = setTimeout(hide, 1600);

        clearTimeout(project.loopTimer);
        if (seconds < 9 || project.seeking) return;
        project.loopTimer = setTimeout(async () => {
          if (!project.requested || !canPlay()) return;
          project.seeking = true;
          try {
            await player.setCurrentTime(0);
          } catch {
            fail();
          } finally {
            project.seeking = false;
          }
        }, Math.max(0, (10 - seconds) * 1000));
      });
      if (project === projects[current] || project === destination) startFilm(project);
      else player.play().catch(fail);
    } catch {
      fail();
    }
  }
}

function startLocalFilm(project) {
  const { video } = project;
  video.muted = true;
  const hasFrame = video.classList.contains('is-playing') && video.readyState >= 2;
  project.pending = new Promise(resolve => {
    let frame;
    const timer = setTimeout(resolve, hasFrame ? 200 : 3500);
    function release() {
      clearTimeout(timer);
      if (frame != null) video.cancelVideoFrameCallback(frame);
      video.removeEventListener('playing', ready);
      project.release = null;
      resolve();
    }
    function ready() {
      if (project.requested && canPlay()) video.classList.add('is-playing');
      release();
    }
    project.release = release;
    if (video.error) return release();
    // play() pode resolver antes da entrega do quadro ao compositor.
    if (video.requestVideoFrameCallback) frame = video.requestVideoFrameCallback(ready);
    else video.addEventListener('playing', ready, { once: true });
    video.play().catch(() => {
      if (project.release === release) release();
    });
  });
  return project.pending;
}

function startFilm(project) {
  const { video, player } = project;
  if (!canPlay() || project.failed || (!video && !player)) return;
  if (project.requested) return project.pending;
  project.requested = true;
  if (video) return startLocalFilm(project);

  // Limita a espera em conexões lentas. A foto local permanece visível
  // até o vídeo realmente começar, mesmo se ele demorar mais que o limite.
  project.element.classList.add('is-priming');
  project.pending = new Promise(resolve => {
    project.release = () => {
      clearTimeout(timer);
      project.release = null;
      resolve();
    };
    const timer = setTimeout(project.release, 450);
  });
  player.play().catch(() => stopFilm(project));
  return project.pending;
}

for (const project of projects) {
  const { video } = project;
  if (!video) continue;
  for (const event of ['emptied', 'error']) {
    video.addEventListener(event, () => {
      video.classList.remove('is-playing');
      project.release?.();
    });
  }
}

let destination = null;
function syncFilms() {
  prepareFilms();
  projects.forEach((project, index) => {
    if ((index === current || project === destination) && canPlay()) startFilm(project);
    else if (project.requested || !canPlay()) stopFilm(project);
  });
}

// Só busca o player externo se um link do Vimeo for inserido pelo editor.
if (projects.some(project => project.cover?.dataset.film)) {
  const sdk = document.createElement('script');
  sdk.src = 'https://player.vimeo.com/api/player.js';
  sdk.addEventListener('load', prepareFilms);
  document.head.append(sdk);
}
document.addEventListener('visibilitychange', syncFilms);
window.addEventListener('pageshow', syncFilms);
reducedMotion.addEventListener('change', syncFilms);

const previousLink = stage.querySelector('[data-direction="-1"]');
const nextLink = stage.querySelector('[data-direction="1"]');
let typingFrame;
let hoverFrame;
let glyphs = [];
let pointer;

// Uma mesma curva desloca as duas bordas de cada letra. Assim vizinhas
// compartilham a borda, sem se sobrepor ou mudar o tamanho da linha.
function updateWidths() {
  hoverFrame = null;
  const boxes = glyphs.map(glyph => glyph.parentNode.getBoundingClientRect());
  glyphs.forEach((glyph, i) => {
    const { left, right, width, top, bottom, height } = boxes[i];
    if (!pointer || !width || pointer.y < top || pointer.y > bottom) {
      glyph.style.removeProperty('transform');
      return;
    }
    const radius = Math.max(32, height * .92);
    const offset = edge => {
      const d = edge - pointer.x;
      return .24 * d * Math.exp(-((d / radius) ** 2));
    };
    const start = offset(left);
    const end = offset(right);
    glyph.style.transform = Math.abs(start) + Math.abs(end) < .025
      ? '' : `translateX(${start}px) scaleX(${1 + (end - start) / width})`;
  });
}

function pointAt(position) {
  if (!pointer && !position) return;
  pointer = position;
  if (!hoverFrame) hoverFrame = requestAnimationFrame(updateWidths);
}

stage.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || reducedMotion.matches || moving || event.buttons) return;
  const { clientX: x, clientY: y } = event;
  const overText = [title, client].some(node => {
    const rect = node.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  });
  pointAt(overText ? { x, y } : null);
});
stage.addEventListener('pointerleave', () => pointAt(null));
window.addEventListener('blur', () => pointAt(null));
window.addEventListener('resize', () => pointAt(null));

function setLetters(node, text, pending = false) {
  const line = document.createDocumentFragment();
  const slots = [];
  for (const word of text.split(' ')) {
    if (slots.length) line.append(' ');
    const group = document.createElement('span');
    group.className = 'type-word';
    for (const char of word) {
      const slot = document.createElement('span');
      if (pending) slot.className = 'pending';
      const glyph = document.createElement('span');
      glyph.className = 'glyph';
      glyph.textContent = char;
      slot.append(glyph);
      group.append(slot);
      slots.push(slot);
      glyphs.push(glyph);
    }
    line.append(group);
  }
  node.replaceChildren(line);
  return slots;
}

function adjacentIndex(direction) {
  return (current + direction + projects.length) % projects.length;
}

function showCaption(project, delay = 0) {
  cancelAnimationFrame(typingFrame);
  pointAt(null);
  glyphs = [];
  const { title: name, client: company } = project.element.dataset;
  caseLink.href = project.href;
  contact.hash = project.element.id;
  label.textContent = `${name} — ${company}`;
  previousLink.hash = projects[adjacentIndex(-1)].element.id;
  nextLink.hash = projects[adjacentIndex(1)].element.id;
  client.getAnimations().forEach(animation => animation.cancel());
  if (reducedMotion.matches) {
    title.textContent = name;
    client.textContent = company;
    return;
  }

  const letters = setLetters(title, name, true);
  setLetters(client, company);
  const interval = Math.min(46, 670 / name.length);
  const start = performance.now() + delay;
  let visible = 0;
  function type(time) {
    const end = Math.floor((time - start) / interval) + 1;
    while (visible < end && visible < letters.length) {
      letters[visible++].classList.remove('pending');
    }
    if (visible < letters.length) typingFrame = requestAnimationFrame(type);
  }
  typingFrame = requestAnimationFrame(type);
  client.animate([{ opacity: 0 }, { opacity: 1 }], {
    delay: delay + 125, duration: 280, fill: 'backwards'
  });
}
reducedMotion.addEventListener('change', () => showCaption(projects[current]));

let navigationId = 0;
let returnToFirst = false;
function finishNavigation() {
  destination = null;
  moving = false;
  syncFilms();
  if (returnToFirst) {
    returnToFirst = false;
    navigate(0, -1);
  }
}

async function navigate(to, direction) {
  if (moving || to === current) return;
  moving = true;
  pointAt(null);
  const id = ++navigationId;
  const outgoing = projects[current];
  const incoming = projects[to];
  destination = incoming;
  const animations = [];
  try {
    await Promise.all([prepareImage(incoming), startFilm(incoming)]);
    if (navigationId !== id) return;
    current = to;
    setBackup(incoming);
    incoming.element.classList.add('is-current');
    showCaption(incoming, transitionMs * .4);

    if (!reducedMotion.matches) {
      // Os dois recortes se movem juntos. Segura o quadro final até
      // remover o anterior, inclusive quando o navegador perde frames.
      const options = { duration: transitionMs, easing: 'cubic-bezier(.333,.1,.667,.9)', fill: 'both' };
      function slide(element, from, to) {
        animations.push(element.animate({
          transform: [from, to].map(offset => `translateY(${offset * direction * 100}%)`)
        }, options));
      }
      slide(outgoing.element, 0, -1);
      slide(outgoing.reveal, 0, parallax);
      slide(incoming.element, 1, 0);
      slide(incoming.reveal, -parallax, 0);
      await Promise.allSettled(animations.map(animation => animation.finished));
    }
  } finally {
    animations.forEach(animation => animation.cancel());
    if (navigationId === id) {
      projects.forEach(({ element }, i) => element.classList.toggle('is-current', i === current));
      finishNavigation();
    }
  }
}

function step(direction) {
  if (!worksList.hidden) return;
  navigate(adjacentIndex(direction), direction);
}

async function openFromHash() {
  const id = ++navigationId;
  returnToFirst = false;
  destination = null;
  moving = true;
  const index = projects.findIndex(({ element }) => element.id === location.hash.slice(1));
  current = Math.max(0, index);
  projects.forEach(({ element, reveal }, i) => {
    element.getAnimations().forEach(a => a.cancel());
    reveal.getAnimations().forEach(a => a.cancel());
    element.classList.toggle('is-current', i === current);
  });
  const project = projects[current];
  setBackup(project);
  syncFilms();
  if (document.documentElement.classList.contains('is-loading')) {
    stage.inert = true;
    await Promise.all([prepareImage(project), project.pending]);
    if (id !== navigationId) return;
    stage.inert = false;
    document.documentElement.classList.remove('is-loading');
  }
  showCaption(project);
  finishNavigation();
}
openFromHash();
window.addEventListener('hashchange', openFromHash);

logo.addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (location.hash && location.hash !== logo.hash) history.replaceState(null, '', logo.hash);
  if (moving) returnToFirst = true;
  else navigate(0, -1);
});

for (const link of [previousLink, nextLink]) {
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    step(Number(link.dataset.direction));
  });
}

document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  if (!worksList.hidden) {
    if (event.key === 'Escape') {
      toggleWorks(false);
      worksToggle.focus({ preventScroll: true });
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const index = workLinks.indexOf(document.activeElement);
      const last = workLinks.length - 1;
      if (event.key === 'Home') workLinks[0].focus();
      if (event.key === 'End') workLinks[last].focus();
      if (event.key === 'ArrowDown') workLinks[Math.min(index + 1, last)].focus();
      if (event.key === 'ArrowUp') workLinks[index < 0 ? last : Math.max(0, index - 1)].focus();
    }
    return;
  }
  const next = ['ArrowDown', 'ArrowRight', 'PageDown'].includes(event.key);
  const previous = ['ArrowUp', 'ArrowLeft', 'PageUp'].includes(event.key);
  if (!next && !previous) return;
  event.preventDefault();
  if (!event.repeat) step(next ? 1 : -1);
});

// Um gesto do trackpad pode continuar enviando eventos após a transição.
let lastWheel = 0;
let distance = 0;
let consumed = false;
window.addEventListener('wheel', event => {
  if (event.ctrlKey || !event.deltaY) return;
  if (worksList.contains(event.target)) return;
  event.preventDefault();
  if (!worksList.hidden) return;
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
  const delta = event.deltaY * unit;
  if (event.timeStamp - lastWheel > 150 || distance * delta < 0) {
    distance = 0;
    consumed = false;
  }
  lastWheel = event.timeStamp;
  distance += delta;
  if (consumed || Math.abs(distance) < 10) return;
  consumed = true;
  step(Math.sign(distance));
}, { passive: false });

let drag = null;
let swiped = false;
stage.addEventListener('click', event => {
  if (moving || (event.detail && swiped)) {
    event.preventDefault();
    event.stopPropagation();
  }
}, true);

stage.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  swiped = moving;
  if (!moving) drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
});

window.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const dy = drag.y - event.clientY;
  const dx = drag.x - event.clientX;
  if (Math.abs(dy) < 20 || Math.abs(dy) <= Math.abs(dx)) return;
  drag = null;
  swiped = true;
  stage.setPointerCapture(event.pointerId);
  step(Math.sign(dy));
});

function endDrag(event) {
  if (drag?.id === event.pointerId) drag = null;
}
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);
stage.addEventListener('lostpointercapture', endDrag);
window.addEventListener('blur', () => { drag = null; });
