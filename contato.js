// O nome no cabeçalho retorna ao projeto que estava em destaque na home.
document.querySelector('.wordmark').hash = location.hash;

function typeBiography() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.matches || !CSS.highlights || !Intl.Segmenter) return;

  // Revela o texto original sem alterar as quebras de linha ou os negritos.
  const segmenter = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
  const letters = [];
  let time = 120;
  for (const paragraph of document.querySelectorAll('.bio p')) {
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const { index } of segmenter.segment(node.data)) {
        letters.push({ node, index, time });
        time += 6;
      }
    }
    time += 100;
  }
  if (!letters.length) return;

  const pending = document.createRange();
  pending.setStart(letters[0].node, 0);
  pending.setEndAfter(letters.at(-1).node);
  CSS.highlights.set('por-digitar', new Highlight(pending));

  const start = performance.now();
  let i = 0;
  function type(now) {
    while (i < letters.length && letters[i].time <= now - start) i++;
    if (i === letters.length || reduced.matches) {
      CSS.highlights.delete('por-digitar');
      return;
    }
    pending.setStart(letters[i].node, letters[i].index);
    requestAnimationFrame(type);
  }
  requestAnimationFrame(type);
}

typeBiography();
