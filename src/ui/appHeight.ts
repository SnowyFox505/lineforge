/**
 * An app installed on the iPhone's home screen sometimes gets a page that is too short by exactly the height of the
 * status bar (a known fault of iOS), which leaves a dark strip at the bottom. Returns the height to use then, else null.
 */
export function fullHeight(screenW: number, screenH: number, innerW: number, innerH: number, safeTop: number): number | null {
  const missing = screenH - innerH
  // only upright and over the full width: turned, or beside another app on an iPad, the page is shorter for a reason
  return innerW === screenW && safeTop > 0 && missing > 0 && missing <= safeTop + 6 ? screenH : null
}

/** Sets `--app-h` while the page is too short; `index.css` then stretches every full-screen layer (only in the installed app on iOS) */
export function watchAppHeight() {
  if (!(navigator as { standalone?: boolean }).standalone) return
  const root = document.documentElement
  const update = () => {
    const safeTop = parseFloat(getComputedStyle(probe).paddingTop) || 0
    const h = fullHeight(screen.width, screen.height, innerWidth, innerHeight, safeTop)
    if (h) root.style.setProperty('--app-h', `${h}px`)
    else root.style.removeProperty('--app-h')
  }
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px)'
  document.body.append(probe)
  update()
  addEventListener('resize', update)
  addEventListener('pageshow', update)
}
