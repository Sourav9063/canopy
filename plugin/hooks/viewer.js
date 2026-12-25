const ACTIVE_MS = 16;
const IDLE_MS = 120;
function Viewer(props, surface) {
  const { Box, Text } = surface.elements;
  const pace = props.isBusy ? ACTIVE_MS : IDLE_MS;
  const state = surface.state ?? { pace: 0, stop: () => {
  }, points: [], lastId: Date.now() };
  state.points = state.points.filter((point) => point.id > props.handled);
  const post = () => surface.post({ pull: true, points: state.points });
  if (surface.state === void 0) {
    let isHeld = false;
    surface.onPointer((e) => {
      if (e.type === "down" && e.button === "left") isHeld = true;
      if (e.type === "up") isHeld = false;
      if (!isHeld || e.type !== "down" && e.type !== "move") return;
      state.points = [...state.points, { id: ++state.lastId, isDrag: e.type === "move", x: e.x, y: e.y }].slice(-50);
      post();
    });
  }
  if (state.pace !== pace) {
    state.stop();
    state.pace = pace;
    state.stop = surface.every(pace, post);
    surface.setState(state);
  }
  return Box({
    flexDirection: "column",
    width: props.width,
    height: props.height,
    backgroundColor: "#000000",
    children: props.rows.map((row) => {
      const runs = [];
      let at = 0;
      for (let n = 0; n < row.r.length; n += 4) {
        const text = row.t.slice(at, at + row.r[n]);
        at += row.r[n];
        runs.push(Text({ color: props.palette[row.r[n + 1]], backgroundColor: props.palette[row.r[n + 2]], ...row.r[n + 3] === 1 ? { bold: true } : {}, children: [text] }));
      }
      return Text({ wrap: "truncate-end", children: runs });
    })
  });
}
export {
  Viewer as default
};
