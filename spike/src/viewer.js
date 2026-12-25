// Client module: draws rows it is handed and pulls the next frame
export default function Viewer(props, surface) {
  const { Box, Text } = surface.elements
  if (surface.state === undefined) {
    surface.setState({ n: 0 })
    surface.every(16, () => surface.post({ pull: true }))
  }
  return Box({
    flexDirection: 'column', width: props.width, height: props.height, backgroundColor: '#000000',
    children: (props.rows ?? []).map((runs) =>
      Text({ wrap: 'truncate-end', children: runs.map(([text, color, bg]) =>
        Text({ color, ...(bg ? { backgroundColor: bg } : {}), children: [text] })) })),
  })
}
