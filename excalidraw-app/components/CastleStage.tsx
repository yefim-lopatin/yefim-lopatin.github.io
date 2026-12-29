import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createPortal } from "react-dom";
import { useExcalidrawAPI } from "@excalidraw/excalidraw";

import { IconButton } from "@excalidraw/excalidraw/components/IconButton";

import type { ExcalidrawImageElement } from "@excalidraw/element/types";

import { roomId } from "./diceHistoryApi";
import "./CastleStage.scss";

type BoardImage = {
  src: string;
  element: ExcalidrawImageElement;
  name: string;
};

const normalizeName = (text: string) =>
  text.toLowerCase().replace(/ё/g, "е").trim().replace(/\s+/g, " ");

function PortraitPicker({
  side,
  busy,
  onPick,
  onClose,
}: {
  side: "left" | "right";
  busy: boolean;
  onPick: (source: File | BoardImage) => void;
  onClose: () => void;
}) {
  const api = useExcalidrawAPI();
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    search.current?.focus();
    return () => node.close();
  }, []);
  const images = useMemo(() => {
    const files = api?.getFiles();
    const elements = api?.getSceneElements() || [];
    const captions = new Map<string, string[]>();
    const entries = new Map<string, BoardImage & { names: string[] }>();
    for (const el of elements) {
      if (el.type === "text" && !el.isDeleted && el.text.trim()) {
        for (const group of el.groupIds) {
          const labels = captions.get(group) || [];
          labels.push(el.text.trim());
          captions.set(group, labels);
        }
      }
    }
    for (const element of elements) {
      if (
        element.type !== "image" ||
        element.isDeleted ||
        !element.fileId ||
        element.opacity === 0
      ) {
        continue;
      }
      const src = files?.[element.fileId]?.dataURL;
      if (!src?.startsWith("data:image/")) {
        continue;
      }
      const key = JSON.stringify([element.fileId, element.crop, element.scale]);
      const labels =
        element.groupIds.map((g) => captions.get(g)).find(Boolean) || [];
      const previous = entries.get(key);
      const names = Array.from(
        new Set([...(previous?.names || []), ...labels]),
      );
      entries.set(key, { src, element, name: names[0] || "", names });
    }
    return Array.from(entries.values());
  }, [api]);
  const term = normalizeName(query);
  const results = term
    ? images.flatMap((image) => {
        const name = image.names.find((label) =>
          normalizeName(label).includes(term),
        );
        return name ? [{ ...image, name }] : [];
      })
    : images;
  return (
    <dialog
      ref={dialog}
      className="castle-picker"
      aria-labelledby="castle-picker-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) {
          onClose();
        }
      }}
    >
      <header>
        <h2 id="castle-picker-title">
          {side === "left" ? "Портрет слева" : "Портрет справа"}
        </h2>
        <button
          disabled={busy}
          onClick={onClose}
          aria-label="Закрыть выбор портрета"
        >
          ×
        </button>
      </header>
      <div className="castle-source">
        <strong aria-live="polite">
          С текущей доски ·{" "}
          {term ? `${results.length} из ${images.length}` : images.length}
        </strong>
        <label>
          С компьютера
          <input
            hidden
            disabled={busy}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onPick(file);
              }
            }}
          />
        </label>
      </div>
      {images.length > 0 && (
        <input
          className="castle-search"
          type="search"
          ref={search}
          aria-label="Поиск по имени персонажа"
          placeholder="Имя или фамилия персонажа"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
        />
      )}
      {images.length === 0 ? (
        <p>
          На доске пока нет загруженных изображений. Добавьте картинку на доску
          или выберите файл с компьютера.
        </p>
      ) : results.length === 0 ? (
        <p>
          Совпадений нет. Проверьте имя или очистите поиск. Поиск работает по
          подписям в группе с портретом.
        </p>
      ) : (
        <div className="castle-gallery" key={term}>
          {results.map(({ src, element, name }, index) => {
            const { crop, scale } = element;
            return (
              <button
                key={element.id}
                disabled={busy}
                onClick={() => onPick({ src, element, name })}
                title={name || undefined}
                aria-label={name || `Изображение ${index + 1}`}
              >
                <span style={{ transform: `scale(${scale[0]},${scale[1]})` }}>
                  <i
                    style={
                      crop
                        ? {
                            width: `min(100cqw, ${
                              (100 * crop.width) / crop.height
                            }cqh)`,
                            aspectRatio: `${crop.width}/${crop.height}`,
                            height: "auto",
                          }
                        : undefined
                    }
                  >
                    <img
                      loading="lazy"
                      decoding="async"
                      src={src}
                      alt=""
                      style={
                        crop
                          ? {
                              objectFit: "fill",
                              width: `${
                                (100 * crop.naturalWidth) / crop.width
                              }%`,
                              height: `${
                                (100 * crop.naturalHeight) / crop.height
                              }%`,
                              left: `${(-100 * crop.x) / crop.width}%`,
                              top: `${(-100 * crop.y) / crop.height}%`,
                            }
                          : undefined
                      }
                    />
                  </i>
                </span>
                {name && <small>{name}</small>}
              </button>
            );
          })}
        </div>
      )}
    </dialog>
  );
}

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
type Slot = { slot: HTMLDivElement | null };
export function CastleStage({ slot }: Slot) {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const timer = setInterval(() => setHash(location.hash), 500);
    return () => clearInterval(timer);
  }, []);
  return <Room key={hash} slot={slot} shared={hash.startsWith("#room=")} />;
}
function Room({ slot, shared }: Slot & { shared: boolean }) {
  const [url, setUrl] = useState("");
  const [broadcast, setScene] = useState<Scene | null>(null);
  const [draft, setDraft] = useState<Scene | null>(null);
  const scene = draft || broadcast;
  const owner = draft?.id || "";
  const showing = !!draft && broadcast?.id === owner;
  const frameRef = useRef<number[] | null>(null);
  const [hasFrame, setHasFrame] = useState(false);
  const [error, setError] = useState("");
  const [login, setLogin] = useState(false);
  const [picker, setPicker] = useState<"left" | "right" | null>(null);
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
    if (!url || !shared) {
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
  }, [url, shared]);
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

    try {
      const response = await fetch("/api/dice-history/owner", {
        method: "POST",
        headers: { "X-Owner-Key": key },
      });
      if (!response.ok) {
        throw new Error("Проверьте ключ ведущего");
      }
      frameRef.current = null;
      setHasFrame(false);
      setDraft({ id: session, left: "", right: "", frame: null });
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
      const result = await fetch(`${url}model`, {
        signal: abort.signal,
        headers: host
          ? { "X-Owner-Key": sessionStorage.getItem(storage) || "" }
          : {},
      });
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
  }, [id, url, host]);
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
    if (showing && frameRef.current) {
      pending = frameRef.current;
      void flush();
    }
    const receive = (e: MessageEvent) => {
      if (
        e.source === iframe.current?.contentWindow &&
        e.data?.castle === "frame"
      ) {
        frameRef.current = e.data.frame;
        setHasFrame(true);
        if (!showing) {
          return;
        }
        pending = e.data.frame;
        void flush();
      }
    };
    window.addEventListener("message", receive);
    const beat = showing
      ? setInterval(() => post("beat").catch(report), 10000)
      : undefined;
    return () => {
      active = false;
      clearInterval(beat);
      window.removeEventListener("message", receive);
    };
  }, [host, post, showing]);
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
  async function portrait(side: string, source: File | BoardImage) {
    if (busy) {
      return;
    }
    setBusy(true);
    setPicker(null);
    try {
      const file = source instanceof File;
      const image = new Image();
      image.src = file ? URL.createObjectURL(source) : source.src;
      try {
        await image.decode();
      } finally {
        if (file) {
          URL.revokeObjectURL(image.src);
        }
      }
      const canvas = document.createElement("canvas");
      const crop = file ? null : source.element.crop;
      const sx = crop ? image.naturalWidth / crop.naturalWidth : 1;
      const sy = crop ? image.naturalHeight / crop.naturalHeight : 1;
      const w = crop ? crop.width * sx : image.naturalWidth;
      const h = crop ? crop.height * sy : image.naturalHeight;
      const scale = Math.min(1, 900 / h, 650 / w);
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext("2d")!;
      const [x, y] = file ? [1, 1] : source.element.scale;
      ctx.translate(x < 0 ? canvas.width : 0, y < 0 ? canvas.height : 0);
      ctx.scale(x, y);
      ctx.drawImage(
        image,
        (crop?.x || 0) * sx,
        (crop?.y || 0) * sy,
        w,
        h,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      await updatePortrait(side, canvas.toDataURL("image/webp", 0.86));
      setError("");
    } catch {
      setError("Не удалось показать портрет. Выберите другое изображение.");
    } finally {
      setBusy(false);
    }
  }
  async function updatePortrait(side: string, image: string) {
    if (showing) {
      await post("portrait", { side, image });
    }
    setDraft((old) => (old ? { ...old, [side]: image } : null));
  }
  async function toggle(close = false) {
    if (!draft || busy) {
      return;
    }
    setBusy(true);
    try {
      if (showing) {
        await post("close");
        setScene(null);
      } else if (!close) {
        await post("open", {
          frame: frameRef.current,
          left: draft.left,
          right: draft.right,
        });
      }
      if (close) {
        setDraft(null);
      }
      setError("");
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  }
  if (!scene) {
    return (
      <>
        {slot &&
          createPortal(
            <IconButton
              type="toggle"
              checked={login}
              aria-label="Сцена"
              className="castle-launch"
              title="Сцена · Хогвартс"
              disabled={!url || busy}
              style={{ pointerEvents: "auto" }}
              onSelect={() =>
                login
                  ? setLogin(false)
                  : void open(sessionStorage.getItem(storage) || "")
              }
              icon={
                <>
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  >
                    <path d="M3 21V8h4v4h3V6l2-4 2 4v6h3V8h4v13H3Zm0-13V5m4 3V5m10 3V5m4 3V5M10 21v-3a2 2 0 0 1 4 0v3" />
                  </svg>
                  <span>Сцена</span>
                </>
              }
            />,
            slot,
          )}
        {login && (
          <div className="castle-start">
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
          </div>
        )}
      </>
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
      {host && picker && (
        <PortraitPicker
          side={picker}
          busy={busy}
          onPick={(source) => void portrait(picker, source)}
          onClose={() => setPicker(null)}
        />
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
              <button disabled={busy} onClick={() => setPicker(side)}>
                {side === "left" ? "Портрет слева" : "Портрет справа"}
              </button>
              {scene[side] && (
                <button
                  disabled={busy}
                  aria-label={
                    side === "left" ? "Убрать слева" : "Убрать справа"
                  }
                  onClick={() => updatePortrait(side, "").catch(report)}
                >
                  ×
                </button>
              )}
            </span>
          ))}
          <strong>{showing ? "Игроки видят сцену" : "Только вы"}</strong>
          {shared ? (
            <button
              className="castle-share"
              disabled={busy || (!showing && (!ready || !hasFrame))}
              onClick={() => toggle()}
            >
              {showing ? "Скрыть от игроков" : "Показать игрокам"}
            </button>
          ) : (
            <span>Для показа откройте общую комнату</span>
          )}
          <button disabled={busy} onClick={() => toggle(true)}>
            Закрыть сцену
          </button>
        </div>
      )}
    </div>
  );
}
