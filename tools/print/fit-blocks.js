function fitBlocks({ normalText, smallestText, step }) {
  const borders = 5;
  const boxOf = (element) => {
    const [x, y, width, height] = element.dataset.box.split(',').map(Number);
    return { element, x, width, top: y, bottom: y + height, isList: 'list' in element.dataset };
  };

  return [...document.querySelectorAll('.page')].flatMap((page) => {
    const unit = page.getBoundingClientRect().height / Number(page.dataset.height);
    const blocks = [...page.querySelectorAll('.block')].map(boxOf);
    const missing = ({ element, top, bottom }) =>
      (element.firstElementChild.getBoundingClientRect().height + borders) / unit - (bottom - top);
    const neighbors = (block, isBelow) => {
      const beside = blocks.filter(
        (other) =>
          other.x < block.x + block.width &&
          block.x < other.x + other.width &&
          (isBelow ? other.top >= block.bottom : other.bottom <= block.top),
      );
      const edges = beside.map(({ top, bottom }) => (isBelow ? top : -bottom));
      return beside.filter((_, index) => edges[index] === Math.min(...edges));
    };
    const lists = blocks.filter(({ isList }) => isList);

    for (const block of lists) {
      for (const isBelow of [true, false]) {
        const next = neighbors(block, isBelow);
        const empty = next.map((other) => (other.isList ? Math.max(0, -missing(other)) : 0));
        const taken = next.length > 0 ? Math.max(0, Math.min(missing(block), ...empty)) : 0;
        if (isBelow) {
          block.bottom += taken;
          next.forEach((other) => (other.top += taken));
        } else {
          block.top -= taken;
          next.forEach((other) => (other.bottom -= taken));
        }
      }
    }

    const results = lists.map((block) => {
      let size = normalText;
      while (missing(block) > 0 && size > smallestText) {
        size -= step;
        block.element.style.fontSize = `${size}pt`;
      }
      const summaries = [...block.element.querySelectorAll('.summary')].map((element) => ({
        element,
        words: element.textContent.split(' '),
      }));
      let share = 100;
      while (missing(block) > 0 && share > 0 && summaries.length > 0) {
        share -= 2;
        for (const { element, words } of summaries) {
          const kept = words.slice(0, Math.floor((words.length * share) / 100));
          element.textContent = kept.length < words.length ? `${kept.join(' ')} …` : words.join(' ');
        }
      }
      return {
        character: page.dataset.character,
        block: block.element.dataset.id,
        size,
        share,
        isCut: missing(block) > 0,
      };
    });
    for (const { element, top, bottom } of blocks) {
      element.style.top = `${top * unit}px`;
      element.style.height = `${(bottom - top) * unit}px`;
    }
    return results;
  });
}
