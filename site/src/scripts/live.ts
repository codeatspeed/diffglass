// What the pages share that show the real app in a frame.
export type Place = [file: number, files: number, line: number, lines: number, edge: number]
export type App = Window & { diffglassPlace?: () => Place | null, WheelEvent: typeof WheelEvent }

/// Narrow screens get the app at the size of a small window, made smaller.
export const fit = (box: HTMLElement, frame: HTMLElement, least = 760) => new ResizeObserver(() => {
  const w = box.clientWidth, scale = Math.min(1, w / least)
  frame.style.width = `${w / scale}px`
  frame.style.height = `${box.clientHeight / scale}px`
  frame.style.transform = scale < 1 ? `scale(${scale})` : ''
}).observe(box)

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

/// Until it is clicked, the wheel scrolls the page and not the diff.
export const cover = (box: HTMLElement, frame: HTMLIFrameElement) => {
  box.querySelector<HTMLButtonElement>('.cover')!.onclick = () => { box.classList.add('using'); frame.contentWindow!.focus() }
  box.addEventListener('pointerleave', () => box.classList.remove('using'))
}
