// What the pages share that show the real app in a frame.
export type Place = [file: number, files: number, line: number, lines: number, edge: number]
export type App = Window & { diffglassPlace?: () => Place | null, WheelEvent: typeof WheelEvent }

export const press = (frame: HTMLIFrameElement, key: string, more: KeyboardEventInit = {}) =>
  frame.contentDocument?.body?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }))

/// Loads the app into its frame shortly before it can be seen. It stores nothing there.
export const soon = (box: HTMLElement, frame: HTMLIFrameElement, what: string) => {
  const near = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return
    near.disconnect()
    frame.contentWindow!.location.replace(`${frame.dataset.app}?forget&${what}`)
  }, { rootMargin: '60% 0px' })
  near.observe(box)
}

/// Until it is clicked, scrolling passes through to the page and not the diff.
export const cover = (box: HTMLElement, frame: HTMLIFrameElement) => {
  const btn = box.querySelector<HTMLButtonElement>('.cover')!
  const done = document.createElement('button')
  done.type = 'button'
  done.className = 'release key'
  done.textContent = 'Done'
  box.append(done)
  const stop = () => box.classList.remove('using')
  btn.onclick = () => { box.classList.add('using'); frame.contentWindow!.focus() }
  done.onclick = stop
  box.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') stop() })
  document.addEventListener('pointerdown', e => { if (box.classList.contains('using') && !box.contains(e.target as Node)) stop() })
  new IntersectionObserver(([e]) => { if (!e.isIntersecting) stop() }).observe(box)
}
