import { useCallback, useEffect, useRef, useState } from "react";

import { roomId } from "./diceHistoryApi";
import "./CastleStage.scss";

type Scene = {
  id: string;
  left: string;
  right: string;
  frame: number[] | null;
};
const views =
  "Чёрное озеро|Лодочная|Большой зал снаружи|Входной двор|Парадная лестница|Виадук|Колокольни|Теплицы|Астрономическая башня|Часовая башня|Деревянный мост|Совиная башня|Западный склон|Внутри Большого зала|На мосту|С высоты|Обсерватория|Кабинет директора|Мраморная лестница|Разрез зала|Разрез башни|Путь по виадуку".split(
    "|",
  );
const storage = "dice-history-owner-key";
export function CastleStage() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const timer = setInterval(() => setHash(location.hash), 500);
    return () => clearInterval(timer);
  }, []);
  return hash.startsWith("#room=") ? <Room key={hash} /> : null;
}
function Room() {
  const [url, setUrl] = useState("");
  const [scene, setScene] = useState<Scene | null>(null);
  const [owner, setOwner] = useState("");
  const [error, setError] = useState("");
  const [login, setLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [html, setHtml] = useState("");
  const iframe = useRef<HTMLIFrameElement>(null);
  const id = scene?.id;
  const host = !!id && id === owner;
  const command = (data: object) =>
    iframe.current?.contentWindow?.postMessage(data, "*");
  useEffect(() => {
    void roomId().then((r) => setUrl(`/api/dice-history/stage/${r}/`));
  }, []);
  useEffect(() => {
    if (!url) {
      return;
    }
    const events = new EventSource(`${url}events`);
    events.onmessage = (e) => {
      const data = JSON.parse(e.data);
      setScene((old) =>
        data && old?.id === data.id ? { ...old, ...data } : data,
      );
      if (!data) {
        setError("");
      }
    };
    events.onopen = () => setError("");
    events.onerror = () => setError("Связь со сценой прервана. Подключаемся…");
    return () => events.close();
  }, [url]);
  const post = useCallback(
    async (
      action: string,
      data: object = {},
      session = owner,
      key = sessionStorage.getItem(storage) || "",
    ) => {
      const response = await fetch(url + action, {
        method: "POST",
        headers: { "X-Owner-Key": key, "Content-Type": "application/json" },
        body: JSON.stringify({ id: session, ...data }),
      });
      if (!response.ok) {
        throw new Error(
          response.status === 403
            ? "Проверьте ключ ведущего"
            : response.status === 409
            ? "Сеанс уже изменился"
            : "Не удалось обновить сцену",
        );
      }
    },
    [url, owner],
  );
  const report = (e: unknown) =>
    setError(e instanceof Error ? e.message : "Нет связи со сценой");
  async function open(key: string) {
    if (!key) {
      setLogin(true);
      return;
    }
    setBusy(true);
    const session = crypto.randomUUID();
    setOwner(session);
    try {
      await post("open", {}, session, key);
      sessionStorage.setItem(storage, key);
      setLogin(false);
      setError("");
    } catch (e) {
      setLogin(true);
      report(e);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!id) {
      return;
    }
    const abort = new AbortController();
    const load = async () => {
      const result = await fetch(`${url}model`, { signal: abort.signal });
      if (!result.ok) {
        throw new Error();
      }
      const text = await result.text();
      if (!abort.signal.aborted) {
        setHtml(
          text.replace(
            "</body>",
            '<script src="/castle-camera.js"></script></body>',
          ),
        );
      }
    };
    void load().catch(() => {
      if (!abort.signal.aborted) {
        setError("Не удалось загрузить модель. Обновите страницу.");
      }
    });
    return () => {
      abort.abort();
      setHtml("");
      setReady(false);
    };
  }, [id, url]);
  useEffect(() => {
    if (!host) {
      return;
    }
    let pending: number[] | undefined;
    let sending = false;
    let active = true;
    async function flush() {
      if (sending || !pending || !active) {
        return;
      }
      sending = true;
      const frame = pending;
      pending = undefined;
      try {
        await post("frame", { frame });
      } catch (e) {
        report(e);
        if (!pending) {
          pending = frame;
        }
      } finally {
        sending = false;
        if (pending && active) {
          setTimeout(flush, pending === frame ? 1000 : 10);
        }
      }
    }
    const receive = (e: MessageEvent) => {
      if (
        e.source === iframe.current?.contentWindow &&
        e.data?.castle === "frame"
      ) {
        pending = e.data.frame;
        void flush();
      }
    };
    window.addEventListener("message", receive);
    const beat = setInterval(() => post("beat").catch(report), 10000);
    return () => {
      active = false;
      clearInterval(beat);
      window.removeEventListener("message", receive);
    };
  }, [host, post]);
  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (e.source !== iframe.current?.contentWindow) {
        return;
      }
      if (e.data?.castle === "ready") {
        setReady(true);
        command({ host });
      }
      if (e.data?.castle === "failed") {
        setError("Не удалось открыть замок. Проверьте поддержку WebGL 2.");
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [host]);
  useEffect(() => {
    if (ready && !host && scene?.frame) {
      command({ frame: scene.frame });
    }
  }, [ready, host, scene?.frame]);
  async function portrait(side: string, file: File) {
    setBusy(true);
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 900 / bitmap.height, 650 / bitmap.width);
      canvas.width = bitmap.width * scale;
      canvas.height = bitmap.height * scale;
      canvas
        .getContext("2d")!
        .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      await post("portrait", {
        side,
        image: canvas.toDataURL("image/webp", 0.86),
      });
      setError("");
    } catch {
      setError("Не удалось показать портрет. Выберите другое изображение.");
    } finally {
      setBusy(false);
    }
  }
  if (!url) {
    return null;
  }
  if (!scene) {
    return (
      <div className="castle-start">
        {login ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void open(
                String(new FormData(e.currentTarget).get("key")).trim(),
              );
            }}
          >
            <input
              type="password"
              name="key"
              placeholder="Ключ ведущего"
              required
            />
            <button disabled={busy}>Открыть сцену</button>
            <button type="button" onClick={() => setLogin(false)}>
              Отмена
            </button>
            {error && <div>{error}</div>}
          </form>
        ) : (
          <button
            disabled={busy}
            onClick={() => open(sessionStorage.getItem(storage) || "")}
          >
            🏰 Сцена
          </button>
        )}
      </div>
    );
  }
  const ratio = !host && scene.frame?.[17];
  return (
    <div className="castle-stage" onKeyDown={(e) => e.stopPropagation()}>
      {html && (
        <iframe
          ref={iframe}
          title="Хогвартс"
          sandbox="allow-scripts"
          srcDoc={html}
          tabIndex={host ? 0 : -1}
          style={{
            pointerEvents: host ? "auto" : "none",
            ...(ratio
              ? {
                  width: `min(100vw, ${100 * ratio}vh)`,
                  height: `min(100vh, ${100 / ratio}vw)`,
                }
              : {}),
          }}
        />
      )}
      {(!ready || error) && (
        <div className="castle-status">{error || "Открываем Хогвартс…"}</div>
      )}
      {(["left", "right"] as const).map(
        (side) =>
          scene[side] && (
            <img key={side} className={side} src={scene[side]} alt="" />
          ),
      )}
      {host && (
        <div className="castle-tools">
          <select
            aria-label="Ракурс"
            disabled={!ready}
            onChange={(e) => command({ view: Number(e.target.value) })}
          >
            {views.map((v, i) => (
              <option value={i} key={v}>
                {v}
              </option>
            ))}
          </select>
          <select
            aria-label="Свет"
            disabled={!ready}
            onChange={(e) => command({ light: Number(e.target.value) })}
          >
            {["Закат", "Ночь", "День"].map((v, i) => (
              <option key={v} value={i}>
                {v}
              </option>
            ))}
          </select>
          {(["left", "right"] as const).map((side) => (
            <span key={side}>
              <label>
                {side === "left" ? "Портрет слева" : "Портрет справа"}
                <input
                  hidden
                  disabled={busy}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      void portrait(side, f);
                    }
                    e.target.value = "";
                  }}
                />
              </label>
              {scene[side] && (
                <button
                  disabled={busy}
                  aria-label={
                    side === "left" ? "Убрать слева" : "Убрать справа"
                  }
                  onClick={() =>
                    post("portrait", { side, image: "" }).catch(report)
                  }
                >
                  ×
                </button>
              )}
            </span>
          ))}
          <button onClick={() => post("close").catch(report)}>
            Завершить показ
          </button>
        </div>
      )}
    </div>
  );
}
