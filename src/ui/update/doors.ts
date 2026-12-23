import { openingSound } from './sound'

/**
 * The train doors that hide the reload. They are plain HTML with their own styles: the old version of the app closes them and leaves
 * the markup in the session storage, `index.html` of the new version puts it on the screen before anything else is loaded, and the
 * new app opens them (class `open`). So the picture is the same before and after the reload, there is no cut.
 */
export const DOORS_ID = 'lf-doors'
export const DOORS_KEY = 'lineforge-doors'
export const SHUT_MS = 720
const OPEN_MS = 1500

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

const CSS = `
#lf-doors{position:fixed;inset:0;z-index:2147483000;overflow:hidden;pointer-events:auto;transform-origin:50% 46%;color:#fff;-webkit-user-select:none;user-select:none}
#lf-doors *{box-sizing:border-box}
#lf-doors .leaf{position:absolute;top:0;bottom:0;width:calc(50% + 1px);will-change:transform;transition:transform ${SHUT_MS}ms cubic-bezier(.62,0,.24,1)}
#lf-doors .skin{position:absolute;inset:0;clip-path:polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,13% 21%,83% 21%,83% 73%,13% 73%,13% 21%);background:repeating-linear-gradient(90deg,rgba(255,255,255,.014) 0 1px,transparent 1px 3px),linear-gradient(180deg,rgba(0,0,0,.42),transparent 18%,transparent 74%,rgba(0,0,0,.5)),linear-gradient(90deg,#1a2029,#2c3542 22%,#252d39 60%,#1b222c)}
#lf-doors .l{left:0;transform:translateX(-103%)}
#lf-doors .r{right:0;transform:translateX(103%)}
#lf-doors .r .face{transform:scaleX(-1)}
#lf-doors .face{position:absolute;inset:0}
#lf-doors.shut .leaf{transform:none}
#lf-doors .seal{position:absolute;top:0;bottom:0;right:0;width:11px;background:linear-gradient(90deg,#05070a,#2b323c 45%,#0a0d12 80%,#000)}
#lf-doors .trim{position:absolute;top:0;bottom:0;right:11px;width:7px;background:var(--lfd);box-shadow:0 0 18px -2px var(--lfd)}
#lf-doors .win{position:absolute;left:13%;right:17%;top:21%;bottom:27%;border-radius:clamp(22px,4vmin,44px);box-shadow:0 0 0 15px #0b0e13,0 0 0 16.5px rgba(255,255,255,.16),0 3px 0 18px rgba(0,0,0,.35);overflow:hidden}
#lf-doors .pane{position:absolute;inset:0;background:linear-gradient(180deg,#0b1220,#121b2e 55%,#0a0f1a);opacity:0;transition:opacity .4s ease-in .3s}
#lf-doors.shut .pane{opacity:1}
#lf-doors .shine{position:absolute;inset:0;background:linear-gradient(112deg,transparent 30%,rgba(255,255,255,.1) 31%,rgba(255,255,255,.03) 44%,transparent 45%,transparent 52%,rgba(255,255,255,.06) 53%,transparent 60%)}
#lf-doors .pass{position:absolute;top:-10%;bottom:-10%;width:55%;left:-80%;background:linear-gradient(90deg,transparent,rgba(255,214,150,.75) 45%,rgba(255,240,214,.95) 55%,transparent);transform:skewX(-9deg)}
#lf-doors.shut .pass{animation:lfd-pass 1.5s linear ${SHUT_MS}ms infinite}
#lf-doors .l .pass{animation-delay:${SHUT_MS - 120}ms!important}
#lf-doors .r .face .pass{animation-direction:reverse!important}
#lf-doors .kick{position:absolute;left:13%;right:17%;bottom:7%;height:9%;border-radius:10px;background:repeating-linear-gradient(180deg,rgba(255,255,255,.09) 0 2px,transparent 2px 9px)}
#lf-doors .knob{position:absolute;right:clamp(24px,5.2%,48px);top:52%;width:clamp(26px,5vmin,46px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 38% 32%,#4b5766,#151a21 70%);box-shadow:0 0 0 4px #0c1015,0 0 0 7px #ff5a4a,0 0 22px 2px rgba(255,90,74,.55);transition:box-shadow .2s}
#lf-doors .head{position:absolute;left:0;right:0;top:0;height:calc(clamp(62px,12vh,108px) + env(safe-area-inset-top,0px));padding-top:env(safe-area-inset-top,0px);display:grid;place-items:center;background:linear-gradient(180deg,#343e4c,#1d242e 82%,#0d1116);box-shadow:0 12px 30px rgba(0,0,0,.6),inset 0 -2px 0 rgba(255,255,255,.07);transform:translateY(-110%);transition:transform ${SHUT_MS}ms cubic-bezier(.62,0,.24,1)}
#lf-doors .foot{position:absolute;left:0;right:0;bottom:0;height:clamp(26px,5vh,46px);background:repeating-linear-gradient(90deg,#c9ccd0 0 3px,#8b9198 3px 9px);box-shadow:0 -10px 24px rgba(0,0,0,.55),inset 0 3px 0 #f2c230;transform:translateY(110%);transition:transform ${SHUT_MS}ms cubic-bezier(.62,0,.24,1)}
#lf-doors.shut .head,#lf-doors.shut .foot{transform:none}
#lf-doors .led{width:min(78vw,560px);height:62%;display:grid;place-items:center;border-radius:9px;background:#07090c;box-shadow:inset 0 0 0 2px #000,inset 0 0 18px rgba(0,0,0,.9),0 1px 0 rgba(255,255,255,.12);overflow:hidden;font:700 clamp(15px,3.5vmin,27px)/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.06em;color:var(--lfd);text-shadow:0 0 12px var(--lfd);white-space:nowrap}
#lf-doors .led span{grid-area:1/1;transition:transform .32s cubic-bezier(.3,0,.2,1)}
#lf-doors .led .b{transform:translateY(260%)}
#lf-doors.ready .led .a{transform:translateY(-260%)}
#lf-doors.ready .led .b{transform:none}
#lf-doors.ready .knob{box-shadow:0 0 0 4px #0c1015,0 0 0 7px #58e07a,0 0 26px 4px rgba(88,224,122,.7)}
#lf-doors.ready .pass{animation:none;opacity:0}
#lf-doors.ready .pane{opacity:0;transition:opacity .5s ease-out}
#lf-doors.open{animation:lfd-through ${OPEN_MS}ms cubic-bezier(.5,0,.35,1) forwards}
#lf-doors.open .l{transform:translateX(-104%);transition:transform 1s cubic-bezier(.55,0,.2,1)}
#lf-doors.open .r{transform:translateX(104%);transition:transform 1s cubic-bezier(.55,0,.2,1)}
@keyframes lfd-pass{0%{left:-80%}46%,100%{left:130%}}
@keyframes lfd-through{0%,30%{transform:none}100%{transform:scale(1.75)}}
@media (prefers-reduced-motion:reduce){#lf-doors .pass{display:none}#lf-doors.open{animation:none;opacity:0;transition:opacity .3s}#lf-doors .leaf,#lf-doors .head,#lf-doors .foot{transition:none}}
`

function markup(version: string, accent: string) {
  const face = '<div class="face"><div class="skin"></div><div class="win"><div class="pane"></div><div class="pass"></div><div class="shine"></div></div><div class="kick"></div><div class="trim"></div><div class="seal"></div></div>'
  return (
    `<div id="${DOORS_ID}" class="shut" role="status" style="--lfd:${esc(accent)}"><style>${CSS}</style>` +
    `<div class="leaf l">${face}</div><div class="leaf r">${face}<div class="knob" style="right:auto;left:clamp(24px,5.2%,48px)"></div></div>` +
    `<div class="foot"></div><div class="head"><div class="led"><span class="a">Nächster Halt: ${esc(version)}</span><span class="b">Willkommen in ${esc(version)}</span></div></div></div>`
  )
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Shuts the doors over whatever is on the screen and leaves them for the next start of the app. */
export async function shutDoors(version: string, accent: string) {
  const html = markup(version, accent)
  document.body.insertAdjacentHTML('beforeend', html)
  const el = document.getElementById(DOORS_ID)
  if (!el) return
  el.classList.remove('shut')
  void el.offsetWidth // the open doors have to be a state of their own, or there is nothing to move from
  el.classList.add('shut')
  await wait(SHUT_MS + 60)
  try {
    sessionStorage.setItem(DOORS_KEY, html)
  } catch {
    // storage blocked: the app simply starts without the doors
  }
}

let arrival: Promise<void> | null = null

/** Opens the doors of the last update once the app behind them is painted. Resolves when they are gone (at once when there are none). */
export function openDoors(): Promise<void> {
  return (arrival ??= open())
}

async function open() {
  const el = document.getElementById(DOORS_ID)
  if (!el) return
  const app = document.getElementById('root')?.firstElementChild as HTMLElement | null
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  // seen through the windows of the doors, the menu is still a step away
  if (app && !still) app.style.transform = 'scale(0.82)'
  const [play] = await Promise.all([Promise.race([openingSound(), wait(1200).then(() => null)]), Promise.race([document.fonts?.ready ?? Promise.resolve(), wait(1500)])])
  // `ready` belongs to 0.65 s of the sound
  play?.()
  // the menu lets its parts fly in when it starts: give it a moment, and the eye one to read the display
  await wait(650)
  el.classList.add('ready')
  await wait(700)
  // the camera walks out of the train: the frame passes by, the menu comes closer
  if (app && !still) {
    app.style.transform = ''
    app.animate([{ transform: 'scale(0.82)' }, { transform: 'scale(0.84)', offset: 0.25 }, { transform: 'none' }], { duration: OPEN_MS + 150, easing: 'cubic-bezier(.4,0,.2,1)' })
  }
  el.classList.add('open')
  await wait(OPEN_MS)
  el.remove()
}
