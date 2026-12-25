import type { ClientSurface, JsonValue, RenderElement } from 'claude-code'
import type { PackedFrame } from './paint.ts'

type FrameProps = PackedFrame & { width: number; height: number; isBusy: boolean; /** Id of the last pointer event the mod has handled. */ handled: number }
type Point = { id: number; isDrag: boolean; x: number; y: number }
type State = { pace: number; stop: () => void; points: Point[]; lastId: number }

const ACTIVE_MS = 16
const IDLE_MS = 120

/** Draws the rows it is handed and asks for the next frame: often while in use, seldom otherwise. */
export default function Viewer(props: FrameProps, surface: ClientSurface<State>): RenderElement {
  const { Box, Text } = surface.elements
  const pace = props.isBusy ? ACTIVE_MS : IDLE_MS
  const state: State = surface.state ?? { pace: 0, stop: () => {}, points: [], lastId: Date.now() }
  state.points = state.points.filter((point) => point.id > props.handled)
  // One message per frame arrives and a later one replaces it, so each repeats the points still unanswered
  const post = () => surface.post({ pull: true, points: state.points } satisfies JsonValue)
  if (surface.state === undefined) {
    let isHeld = false
    surface.onPointer((e) => {
      if (e.type === 'down' && e.button === 'left') isHeld = true
      if (e.type === 'up') isHeld = false
      if (!isHeld || (e.type !== 'down' && e.type !== 'move')) return
      state.points = [...state.points, { id: ++state.lastId, isDrag: e.type === 'move', x: e.x, y: e.y }].slice(-50)
      post()
    })
  }
  if (state.pace !== pace) {
    state.stop()
    state.pace = pace
    state.stop = surface.every(pace, post)
    surface.setState(state)
  }
  return Box({
    flexDirection: 'column', width: props.width, height: props.height, backgroundColor: '#000000',
    children: props.rows.map((row) => {
      const runs: RenderElement[] = []
      let at = 0
      for (let n = 0; n < row.r.length; n += 4) {
        const text = row.t.slice(at, at + row.r[n]!)
        at += row.r[n]!
        runs.push(Text({ color: props.palette[row.r[n + 1]!]!, backgroundColor: props.palette[row.r[n + 2]!]!, ...(row.r[n + 3] === 1 ? { bold: true } : {}), children: [text] }))
      }
      return Text({ wrap: 'truncate-end', children: runs })
    }),
  })
}
