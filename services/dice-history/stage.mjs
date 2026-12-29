import { createReadStream, existsSync } from "node:fs";
const validFrame = (frame) =>
  Array.isArray(frame) && frame.length === 18 && frame.every(Number.isFinite);
const validImage = (image) =>
  !(
    typeof image !== "string" ||
    (image && !/^data:image\/webp;base64,[a-zA-Z0-9+/=]+$/.test(image))
  );
const live = new Map(),
  listeners = new Map();
const event = (res, data) =>
  res.write("data: " + JSON.stringify(data) + "\n\n");
function publish(room, data) {
  for (const res of listeners.get(room) || []) event(res, data);
}
function close(room) {
  const scene = live.get(room);
  if (scene) {
    clearTimeout(scene.timer);
    live.delete(room);
    publish(room, null);
  }
}
export async function stageRequest(req, res, send, authorized) {
  const match =
    /^\/api\/dice-history\/stage\/([a-f0-9]{64})\/(events|model|open|frame|portrait|beat|close)$/.exec(
      req.url,
    );
  if (!match) return send(404, {});
  const [, room, action] = match;
  if (req.method === "GET" && action === "events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "X-Accel-Buffering": "no",
    });
    if (!listeners.has(room)) listeners.set(room, new Set());
    const group = listeners.get(room);
    group.add(res);
    event(res, live.get(room)?.state || null);
    const ping = setInterval(() => res.write(": ping\n\n"), 15000);
    res.on("close", () => {
      clearInterval(ping);
      group.delete(res);
      if (!group.size) listeners.delete(room);
    });
    return;
  }
  if (req.method === "GET" && action === "model") {
    if ((!live.has(room) && !authorized(req)) || !existsSync("Hogwarts.html"))
      return send(404, {});
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    const stream = createReadStream("Hogwarts.html");
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
    return;
  }
  if (req.method !== "POST" || !authorized(req)) return send(403, {});
  let body = "";
  try {
    for await (const part of req) {
      body += part;
      if (body.length > 1048576) return send(413, {});
    }
    const { id, frame, side, image, left = "", right = "" } = JSON.parse(body);
    if (typeof id !== "string" || !/^[-a-f0-9]{36}$/.test(id))
      return send(400, {});
    let scene = live.get(room);
    if (action === "open" && !scene) {
      if (!existsSync("Hogwarts.html")) return send(503, {});
      if (
        !validImage(left) ||
        !validImage(right) ||
        (frame != null && !validFrame(frame))
      )
        return send(400, {});
      scene = { state: { id, left, right, frame: frame ?? null } };
      live.set(room, scene);
      publish(room, scene.state);
    }
    if (!scene || scene.state.id !== id) return send(409, {});
    if (action === "close") {
      close(room);
      return send(200, {});
    }
    if (action === "frame") {
      if (!validFrame(frame)) return send(400, {});
      scene.state.frame = frame;
      publish(room, { id, frame });
    } else if (action === "portrait") {
      if (!["left", "right"].includes(side) || !validImage(image))
        return send(400, {});
      scene.state[side] = image;
      publish(room, { id, [side]: image });
    } else if (!["open", "beat"].includes(action)) return send(400, {});
    clearTimeout(scene.timer);
    scene.timer = setTimeout(() => close(room), 45000);
    return send(200, {});
  } catch {
    return send(400, {});
  }
}
