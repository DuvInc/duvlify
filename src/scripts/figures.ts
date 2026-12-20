/**
 * The figures a reader acts on: a tour, an annotated prompt, a quiz, a choice.
 * Fetched only by a page that has one (see docs.ts).
 *
 * The first step is already marked `on` in the HTML, and styles/figures.css
 * hides the others, so this changes nothing on arrival. The steps of a tour, a
 * prompt or a quiz share one grid cell: moving between them does not move the
 * page. A quiz grows once per answer, when the reason appears: reserving that
 * room left a hole under every question.
 */
import { $, $$ } from './dom';

const only = (items: Element[], index: number) => items.forEach((item, i) => item.classList.toggle('on', i === index));

/** <PromptNotes>: one reason at a time, for the part pointed at, tabbed to or tapped. */
function initPromptNotes() {
  $$('[data-prompt-notes]').forEach(figure => {
    const parts = $$('.prompt-part-text > span', figure);
    const reasons = $$('.prompt-part-why', figure);
    const list = $('.prompt-reasons', figure);
    if (!list || parts.length !== reasons.length) return;
    const show = (index: number) => {
      only(parts, index);
      only(reasons, index);
    };
    parts.forEach((part, index) => {
      part.tabIndex = 0;
      part.setAttribute('role', 'button');
      (['pointerenter', 'focus', 'click'] as const).forEach(event => part.addEventListener(event, () => show(index)));
    });
    list.setAttribute('aria-live', 'polite');
  });
}

function initQuizzes() {
  $$('[data-quiz]').forEach(figure => {
    const list = $('.quiz', figure);
    const questions = $$('.quiz-question', figure);
    const end = $('.quiz-end', figure);
    if (!list || !end) return;
    const cards = [...questions, end];
    let score = 0;

    const show = (index: number) => {
      only(cards, index);
      ($('.quiz-ask', cards[index]) ?? cards[index]).focus({ preventScroll: true });
    };
    const reset = () => {
      score = 0;
      questions.forEach(question => {
        question.classList.remove('done');
        $$<HTMLButtonElement>('.quiz-option', question).forEach(option => {
          option.disabled = false;
          option.classList.remove('picked');
        });
      });
    };

    questions.forEach((question, index) => {
      const options = $$<HTMLButtonElement>('.quiz-option', question);
      const next = $('[data-quiz-next]', question);
      const verdict = $('[data-quiz-verdict]', question);
      if (next && index === questions.length - 1) next.firstChild!.textContent = 'See the score';
      options.forEach(option =>
        option.addEventListener('click', () => {
          const right = option.hasAttribute('data-right');
          if (right) score += 1;
          options.forEach(other => (other.disabled = true));
          option.classList.add('picked');
          question.classList.add('done');
          if (verdict) verdict.textContent = right ? 'Right.' : 'Not quite.';
          next?.focus({ preventScroll: true });
        }),
      );
      next?.addEventListener('click', () => {
        const total = $('[data-quiz-score]', end);
        if (total) total.textContent = String(score);
        show(index + 1);
      });
    });
    $('[data-quiz-again]', end)?.addEventListener('click', () => {
      reset();
      show(0);
    });

    reset();
  });
}

function initDeciders() {
  $$('[data-decide]').forEach(figure => {
    const box = $('.decide', figure);
    const path = $('[data-decide-path]', figure);
    const steps = $$('[data-decide-id]', figure);
    if (!box || !path) return;
    const go = (id: string) => {
      const index = steps.findIndex(step => step.dataset.decideId === id);
      only(steps, index);
      ($('.quiz-option', steps[index]) ?? steps[index]).focus({ preventScroll: true });
    };
    $$('[data-decide-to]', box).forEach(answer =>
      answer.addEventListener('click', () => {
        const step = answer.closest<HTMLElement>('[data-decide-id]');
        if (!step) return;
        const ask = $('.decide-title', step)?.textContent ?? '';
        const back = document.createElement('button');
        back.type = 'button';
        const chosen = document.createElement('b');
        chosen.textContent = $('.quiz-label', answer)?.textContent ?? '';
        back.append(`${ask} `, chosen);
        back.setAttribute('aria-label', `Change the answer to: ${ask}`);
        back.addEventListener('click', () => {
          while (back.nextSibling) back.nextSibling.remove();
          back.remove();
          go(step.dataset.decideId!);
        });
        path.append(back);
        go(answer.dataset.decideTo!);
      }),
    );
  });
}

/** <Tour>: the camera goes to the part a step is about. The arrow keys work once a button has the focus. */
function initTours() {
  $$('[data-tour]').forEach(figure => {
    const nav = $('.tour-nav', figure);
    const screens = $$('.tour-screen', figure);
    const stops = $$('.tour-stop', figure);
    const zones = $$('[data-stop]', figure);
    const marks = $$('[data-tour-to]', figure);
    const arrows = $$('[data-tour-go]', figure);
    if (!nav) return;
    let at = 0;
    const go = (index: number) => {
      if (index < 0 || index >= stops.length) return;
      at = index;
      only(stops, index);
      marks.forEach((mark, i) => {
        mark.classList.toggle('past', i <= index);
        if (i === index) mark.setAttribute('aria-current', 'step');
        else mark.removeAttribute('aria-current');
      });
      /* `aria-disabled`, not `disabled`: at the last step the button would drop
         the focus, and the arrow keys with it. */
      arrows.forEach(arrow => {
        const next = index + Number(arrow.dataset.tourGo);
        arrow.setAttribute('aria-disabled', String(next < 0 || next >= stops.length));
      });
      const screen = screens[Number(marks[index].dataset.screen)];
      screen.style.cssText = marks[index].dataset.camera ?? '';
      only(screens, screens.indexOf(screen));
      zones.forEach(zone => zone.classList.toggle('on', zone.dataset.stop === String(index)));
    };
    arrows.forEach(arrow => arrow.addEventListener('click', () => go(at + Number(arrow.dataset.tourGo))));
    marks.forEach((mark, index) => mark.addEventListener('click', () => go(index)));
    nav.addEventListener('keydown', event => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[(event as KeyboardEvent).key];
      if (!step) return;
      event.preventDefault();
      go(at + step);
    });
    /* The other images start loading as a hand or the focus comes near, so they
       are there for the click, and cost nothing to a reader who scrolls past. */
    const ready = () => figure.classList.add('ready');
    (['pointerenter', 'focusin', 'touchstart'] as const).forEach(event => nav.addEventListener(event, ready, { once: true, passive: true }));
    $('.tour-stops', figure)?.setAttribute('aria-live', 'polite');
  });
}

export function initFigures() {
  initTours();
  initPromptNotes();
  initQuizzes();
  initDeciders();
}
