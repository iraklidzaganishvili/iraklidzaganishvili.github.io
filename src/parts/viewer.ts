/**
 * The large view of a picture. A picture that can be enlarged is a plain link around an <img>, so without script it
 * still opens the file:
 *
 *   <a data-view="app" href="/img/agenda.webp" data-caption="Everything in these screens is made up."><img ... alt="..."></a>
 *
 * Links with the same data-view belong together: the arrow keys and the two buttons go through them. The browser's own
 * <dialog> keeps the focus inside, closes on Escape and gives the focus back.
 *
 * The picture grows out of the small one and goes back into it, so it is plain which of them this is.
 */
const still = matchMedia('(prefers-reduced-motion: reduce)');
let dialog: HTMLDialogElement | undefined, set: HTMLAnchorElement[] = [], at = 0;

function build(): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.className = 'viewer';
  d.tabIndex = -1;                                        // see open()
  d.innerHTML = `<figure><img alt=""><figcaption></figcaption></figure>
    <div class="tools"><button type="button" data-go="-1">Previous</button><button type="button" data-go="1">Next</button><button type="button" data-go="0">Close</button></div>`;
  d.addEventListener('click', e => {
    const button = (e.target as Element).closest<HTMLElement>('[data-go]');
    if (button && button.dataset.go !== '0') show(at + +button.dataset.go!);
    else if (button || e.target === d) leave();           // a click on the dialog itself is a click beside the picture
  });
  d.addEventListener('cancel', e => { e.preventDefault(); leave(); });     // Escape, or the back gesture of a phone
  d.addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step && set.length > 1) { e.preventDefault(); show(at + step); }
  });
  document.body.append(d);
  return d;
}

function show(n: number) {
  at = (n + set.length) % set.length;
  const link = set[at], small = link.querySelector('img')!, img = dialog!.querySelector('img')!, caption = dialog!.querySelector('figcaption')!;
  img.src = link.href;
  img.alt = small.alt;
  // the shape is known before the file is there; the attributes, because the small picture may be cropped
  for (const side of ['width', 'height']) img.setAttribute(side, small.getAttribute(side)!);
  caption.textContent = link.dataset.caption ?? '';
  caption.hidden = !caption.textContent;
  dialog!.setAttribute('aria-label', small.alt);
}

/** Where the large picture would have to lie to cover the small one exactly: as CSS, or null if that is not in the window. */
function overSmall(small: HTMLImageElement, large: DOMRect): Keyframe | null {
  const box = small.getBoundingClientRect(), w = small.offsetWidth, h = small.offsetHeight, { width, height } = large;
  if (!w || !width || box.bottom < 0 || box.top > innerHeight || box.right < 0 || box.left > innerWidth) return null;
  // the small one shows a part of the picture (object-fit: cover), and a print hangs a little crooked
  const scale = Math.max(w / width, h / height), [px, py] = getComputedStyle(small).objectPosition.split(' ').map(p => parseFloat(p) / 100);
  const left = (width - w / scale) * px, top = (height - h / scale) * py, right = width - w / scale - left, bottom = height - h / scale - top;
  const { a, b } = new DOMMatrix(getComputedStyle(small.closest('a')!).transform), turn = Math.atan2(b, a);
  const x = box.x + box.width / 2 - large.x - width / 2, y = box.y + box.height / 2 - large.y - height / 2;
  return {
    transform: `translate(${x}px,${y}px) rotate(${turn}rad) scale(${scale}) translate(${(right - left) / 2}px,${(bottom - top) / 2}px)`,
    clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px)`,
  };
}
const inPlace: Keyframe = { transform: 'none', clipPath: 'inset(0)' };

/** Moves the picture between its place in the page and the middle of the window. */
function move(out: boolean): Animation | null {
  const img = dialog!.querySelector('img')!, from = still.matches ? null : overSmall(set[at].querySelector('img')!, img.getBoundingClientRect());
  if (!from) return null;
  return img.animate(out ? [from, inPlace] : [inPlace, from], { duration: out ? 260 : 220, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'forwards' });
}

function open(byKeyboard: boolean) {
  dialog!.showModal();
  // Who came with the keyboard starts on a button. After a tap Safari would draw a ring around it, so there it is the dialog.
  (byKeyboard ? dialog!.querySelector<HTMLElement>('[data-go="0"]')! : dialog!).focus();
  const way = move(true);
  if (way) way.onfinish = () => way.cancel();
}

function leave() {
  if (dialog!.classList.contains('leaving')) return;
  const done = () => { way?.cancel(); dialog!.classList.remove('leaving'); dialog!.close(); };
  for (const running of dialog!.querySelector('img')!.getAnimations()) running.cancel();
  const way = move(false);
  if (!way) return done();
  dialog!.classList.add('leaving');
  way.onfinish = done;
}

document.addEventListener('click', e => {
  const link = (e.target as Element).closest?.<HTMLAnchorElement>('a[data-view]');
  if (!link || e.ctrlKey || e.metaKey || e.shiftKey || !('showModal' in HTMLDialogElement.prototype)) return;
  e.preventDefault();
  dialog ??= build();
  set = [...document.querySelectorAll<HTMLAnchorElement>(`a[data-view="${link.dataset.view}"]`)];
  for (const b of dialog.querySelectorAll<HTMLElement>('[data-go="-1"], [data-go="1"]')) b.hidden = set.length < 2;
  show(set.indexOf(link));
  open(e.detail === 0);                                   // a click made with a key has no count of clicks
});
