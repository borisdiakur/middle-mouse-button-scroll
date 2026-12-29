const MIDDLE_BUTTON = 1
const MIDDLE_BUTTON_MASK = 4
/** Distance in px from the origin within which nothing scrolls. */
const DEAD_ZONE = 10
/** Scroll speed in px per second for each px of distance beyond the dead zone. */
const SPEED = 10
/** Upper limit for the time between two frames, so that a stalled page doesn't jump. */
const MAX_FRAME_MS = 100
/** Time in seconds in which the speed drops to about a third after the release. */
const GLIDE_DECAY = 0.1
/** Upper limit in px for the distance scrolled after the release. */
const MAX_GLIDE = 150
/** Speed in px per second below which the glide ends. */
const MIN_GLIDE_SPEED = 20

const isLinux = navigator.platform.startsWith('Linux')

let enabled = true
let session = null
let glide = null
let swallowedButton = null

function swallow(event) {
  event.preventDefault()
  event.stopImmediatePropagation()
}

function canScroll(element, axis) {
  const overflows =
    axis === 'x'
      ? element.scrollWidth > element.clientWidth
      : element.scrollHeight > element.clientHeight
  if (!overflows) return false

  const getOverflow = (el) => getComputedStyle(el)[axis === 'x' ? 'overflowX' : 'overflowY']
  // The browser applies the overflow of the body to the viewport if the root element has none.
  const bodyControlsViewport = document.body && getOverflow(document.documentElement) === 'visible'

  if (element === document.scrollingElement) {
    const overflow = getOverflow(bodyControlsViewport ? document.body : document.documentElement)
    return !['hidden', 'clip'].includes(overflow)
  }
  if (element === document.body && bodyControlsViewport) return false
  return ['auto', 'scroll'].includes(getOverflow(element))
}

function createOverlay(x, y, scrollsX, scrollsY) {
  const overlay = document.createElement('div')
  // The overlay keeps iframes from receiving the mouse events.
  overlay.style.cssText = `
    all: initial !important;
    display: block !important;
    position: fixed !important;
    inset: 0 !important;
    width: 100vw !important;
    height: 100vh !important;
    z-index: 2147483647 !important;
    cursor: ${
      scrollsX && scrollsY ? 'all-scroll' : scrollsX ? 'ew-resize' : 'ns-resize'
    } !important;
  `

  const svgNamespace = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(svgNamespace, 'svg')
  svg.setAttribute('viewBox', '-16 -16 32 32')
  svg.style.cssText = `
    position: absolute !important;
    left: ${x - 16}px !important;
    top: ${y - 16}px !important;
    width: 32px !important;
    height: 32px !important;
    pointer-events: none !important;
  `
  const addShape = (name, attributes) => {
    const shape = document.createElementNS(svgNamespace, name)
    for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value)
    svg.appendChild(shape)
  }
  addShape('circle', { r: '15', fill: '#eceff4', stroke: '#2e3440', 'fill-opacity': '0.9' })
  addShape('circle', { r: '2', fill: '#2e3440' })
  const angles = [...(scrollsY ? [0, 180] : []), ...(scrollsX ? [90, 270] : [])]
  for (const angle of angles) {
    addShape('path', { d: 'M0-12 4-7H-4Z', fill: '#2e3440', transform: `rotate(${angle})` })
  }

  overlay.appendChild(svg)
  document.documentElement.appendChild(overlay)
  // Without the popover the overlay would be hidden behind modal dialogs and fullscreen elements.
  if ('showPopover' in overlay) {
    overlay.setAttribute('popover', 'manual')
    Object(overlay).showPopover()
  }
  return overlay
}

/** Scroll snapping would pull the element back to a snap point on every frame. */
function disableScrollSnap(element) {
  const property = 'scroll-snap-type'
  const value = element.style.getPropertyValue(property)
  const priority = element.style.getPropertyPriority(property)
  element.style.setProperty(property, 'none', 'important')
  return () => element.style.setProperty(property, value, priority)
}

function getVelocity(distance) {
  return Math.sign(distance) * Math.max(0, Math.abs(distance) - DEAD_ZONE) * SPEED
}

function scrollAxis(axis, distance) {
  // Browsers may drop fractions of a pixel, so they are carried over to the next frame.
  const total = distance === 0 ? 0 : axis.remainder + distance
  const pixels = Math.trunc(total)
  axis.remainder = total - pixels
  if (pixels !== 0) {
    axis.element.scrollBy(
      Object({ [axis.name === 'x' ? 'left' : 'top']: pixels, behavior: 'instant' })
    )
  }
}

/** Returns the time since the previous frame in seconds. */
function advanceTime(state, time) {
  const seconds = Math.max(0, Math.min(time - state.time, MAX_FRAME_MS)) / 1000
  state.time = time
  return seconds
}

function onFrame(time) {
  if (!session) return
  const seconds = advanceTime(session, time)
  for (const axis of session.axes) {
    scrollAxis(axis, getVelocity(axis.current - axis.origin) * seconds)
  }
  session.frame = requestAnimationFrame(onFrame)
}

function onGlideFrame(time) {
  if (!glide) return
  const remaining = Math.exp(-advanceTime(glide, time) / glide.decay)
  for (const axis of glide.axes) {
    scrollAxis(axis, axis.velocity * glide.decay * (1 - remaining))
    axis.velocity *= remaining
  }
  if (glide.axes.every((axis) => Math.abs(axis.velocity) < MIN_GLIDE_SPEED)) {
    stopScroll()
  } else {
    glide.frame = requestAnimationFrame(onGlideFrame)
  }
}

function startScroll(event, elementX, elementY) {
  const axes = []
  if (elementX) {
    axes.push({ name: 'x', element: elementX, origin: event.clientX, current: event.clientX })
  }
  if (elementY) {
    axes.push({ name: 'y', element: elementY, origin: event.clientY, current: event.clientY })
  }
  session = {
    axes: axes.map((axis) => ({ ...axis, remainder: 0 })),
    x: event.clientX,
    y: event.clientY,
    moved: false,
    locked: false,
    time: performance.now(),
    frame: 0,
    restoreScrollSnap: Array.from(new Set(axes.map((axis) => axis.element))).map(disableScrollSnap),
    overlay: createOverlay(event.clientX, event.clientY, !!elementX, !!elementY),
  }
  session.frame = requestAnimationFrame(onFrame)
}

function stopScroll() {
  const state = session || glide
  if (!state) return
  cancelAnimationFrame(state.frame)
  state.overlay.remove()
  state.restoreScrollSnap.forEach((restore) => restore())
  session = null
  glide = null
}

function releaseScroll() {
  cancelAnimationFrame(session.frame)
  session.overlay.remove()
  const axes = session.axes.map((axis) => ({
    ...axis,
    velocity: getVelocity(axis.current - axis.origin),
  }))
  const speed = Math.hypot(...axes.map((axis) => axis.velocity))
  glide = { ...session, axes, decay: Math.min(GLIDE_DECAY, MAX_GLIDE / speed) }
  session = null
  glide.frame = requestAnimationFrame(onGlideFrame)
}

function onMouseDown(event) {
  swallowedButton = null
  if (session) {
    releaseScroll()
    swallowedButton = event.button
    swallow(event)
    return
  }
  stopScroll()
  if (!enabled || event.button !== MIDDLE_BUTTON) return
  if (!(document.documentElement instanceof HTMLElement)) return

  const path = event.composedPath().filter((target) => target instanceof Element)
  if (path.some((element) => element.matches(':any-link'))) return
  // On Linux a middle click pastes the current selection into text fields.
  if (isLinux && path.some((el) => el.matches('input, textarea') || el.isContentEditable)) return

  const candidates = [...path, document.scrollingElement].filter(Boolean)
  const elementX = candidates.find((element) => canScroll(element, 'x'))
  const elementY = candidates.find((element) => canScroll(element, 'y'))
  if (!elementX && !elementY) return

  swallowedButton = MIDDLE_BUTTON
  swallow(event)
  startScroll(event, elementX, elementY)
}

function onMouseMove(event) {
  if (!session) return
  if (!session.locked && !(event.buttons & MIDDLE_BUTTON_MASK)) {
    // The button was released where the page couldn't notice it.
    stopScroll()
    return
  }
  swallow(event)
  for (const axis of session.axes) {
    axis.current = axis.name === 'x' ? event.clientX : event.clientY
  }
  const distance = Math.hypot(event.clientX - session.x, event.clientY - session.y)
  if (distance > DEAD_ZONE) session.moved = true
}

function onMouseUp(event) {
  if (event.button !== swallowedButton) return
  swallow(event)
  if (!session || session.locked) return
  if (session.moved) {
    releaseScroll()
  } else {
    session.locked = true
  }
}

function onClick(event) {
  if (event.button === swallowedButton) swallow(event)
}

function onMouseOut(event) {
  // Outside of an iframe its script can neither track the mouse nor notice the stopping click.
  if (session && session.locked && window !== window.top && !event.relatedTarget) stopScroll()
}

function onKeyDown(event) {
  if (session && event.key === 'Escape') swallow(event)
  stopScroll()
}

async function updateStatus() {
  try {
    const status = await chrome.runtime.sendMessage({ action: 'get-status' })
    enabled = status.enabled
    if (!enabled) stopScroll()
  } catch (err) {
    console.trace(err)
  }
}

window.addEventListener('mousedown', onMouseDown, true)
window.addEventListener('mousemove', onMouseMove, true)
window.addEventListener('mouseup', onMouseUp, true)
window.addEventListener('click', onClick, true)
window.addEventListener('auxclick', onClick, true)
window.addEventListener('mouseout', onMouseOut, true)
window.addEventListener('keydown', onKeyDown, true)
window.addEventListener('wheel', stopScroll, { capture: true, passive: true })
window.addEventListener('blur', (event) => {
  if (event.target === window) stopScroll()
})
window.addEventListener('pagehide', stopScroll)
window.addEventListener('pageshow', (event) => {
  // Pages restored from the back/forward cache may have missed a status change.
  if (event.persisted) updateStatus()
})
chrome.storage.onChanged.addListener(updateStatus)

updateStatus()
