// Runs inside the isolated model document. Only the board can send commands.
window.addEventListener("load", () => {
  const s = window.study;
  const send = (data) => parent.postMessage(data, "*");
  if (!s) {
    send({ castle: "failed" });
    return;
  }
  const { camera: c, travel: t } = s;
  const rooms = ["", "hall", "stairs", "bridge", "observatory"];
  document.querySelector("#ui").hidden = true;
  let host = false,
    last = "",
    light = 0;
  const step = t.step;
  let target;
  t.step = () => {
    if (host) {
      const wasFlying = t.flight;
      const result = step();
      if (wasFlying && !t.flight) publish();
      return result;
    }
    if (target) {
      const a = target;
      c.position.fromArray(a);
      c.quaternion.fromArray(a, 3);
      c.fov = a[7];
      c.near = a[8];
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
      Object.assign(t.pose, {
        room: rooms[a[9]],
        cut: a[10],
        amount: a[11],
        door: a[12],
        port: a[13],
        opening: a[14],
        depth: a[15],
      });
      document.querySelector("#depth").value = a[15] * 1000;
      if (light !== a[16]) s.setLight((light = a[16]));
    }
    return true;
  };
  window.addEventListener("message", (e) => {
    if (e.source !== parent) return;
    const m = e.data;
    if (m.host) host = true;
    if (host) {
      if (Number.isInteger(m.view)) s.setView(m.view);
      if (Number.isInteger(m.light)) s.setLight(m.light);
    } else if (m.frame) {
      target = m.frame;
      t.step();
      s.request();
    }
  });
  function publish() {
    if (!host) return;
    const p = t.pose;
    const lighting = Array.from(
      document.querySelectorAll("#times button"),
    ).findIndex((b) => b.getAttribute("aria-current") === "true");
    const frame = [
      ...c.position.toArray(),
      ...c.quaternion.toArray(),
      c.fov,
      c.near,
      Math.max(0, rooms.indexOf(p.room)),
      p.cut || 0,
      p.amount || 0,
      p.door || 0,
      p.port || 0,
      p.opening || 0,
      t.depth || 0,
      Math.max(0, lighting),
      c.aspect,
    ];
    const key = JSON.stringify(frame);
    if (key !== last) {
      last = key;
      send({ castle: "frame", frame });
    }
  }
  setInterval(publish, 60);
  send({ castle: "ready" });
});
