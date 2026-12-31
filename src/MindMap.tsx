
import { useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import {
  Plus, Trash2, Pencil, Check, X, Move, ZoomIn, ZoomOut,
  Crosshair, Maximize2, Minimize2, Save, FolderOpen, FilePlus2,
  Download, Upload, ChevronDown, Scan, RotateCcw,
  AlignLeft, AlignCenter, AlignRight
} from "lucide-react";

type Direction = "left" | "right" | "up" | "down";
type WritingStyle = "body" | "title" | "heading" | "quote" | "list";
type TextAlign = "left" | "center" | "right";

type MapNode = {
  id: string;
  text: string;
  parentId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  writingStyle: WritingStyle;
  textAlign: TextAlign;
  fontSize: number;
};

type SavedMap = {
  id: string;
  name: string;
  nodes: MapNode[];
  updatedAt: number;
};

const KEY = "notedesk-mindmap-library-v4";
const OLD_KEY = "notedesk-mindmap-v3";
const WORLD_W = 10000;
const WORLD_H = 8000;

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 1.8;
const ZOOM_STEP = 0.1;

const PALETTE = [
  "#e9e7ff", "#dff4ec", "#fff0d9", "#ffe3e8",
  "#dff0ff", "#f2e5ff", "#f0f1f4", "#fff8c9"
];

const makeId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random()}`;

const freshNodes = (): MapNode[] => [
  {
    id: "root",
    text: "Central idea / topic",
    parentId: null,
    x: 4900,
    y: 3900,
    width: 280,
    height: 180,
    color: PALETTE[0],
    writingStyle: "title",
    textAlign: "center",
    fontSize: 20
  }
];

function normalizeNode(n: Partial<MapNode>, i: number): MapNode {
  const validAlign: TextAlign =
    n.textAlign === "center" || n.textAlign === "right"
      ? n.textAlign
      : "left";

  return {
    id: n.id || makeId(),
    text: n.text || "New idea",
    parentId: n.parentId === undefined ? "root" : n.parentId,
    x: Number(n.x ?? 4700 + (i % 4) * 280),
    y: Number(n.y ?? 3700 + Math.floor(i / 4) * 210),
    width: Number(n.width ?? 250),
    height: Number(n.height ?? 165),
    color: n.color || PALETTE[i % PALETTE.length],
    writingStyle: n.writingStyle || "body",
    textAlign: validAlign,
    fontSize: Math.min(72, Math.max(8, Number(n.fontSize ?? 16)))
  };
}

function readLibrary(): SavedMap[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");

    if (Array.isArray(raw) && raw.length) {
      return raw.map((m: any, i: number) => ({
        id: m.id || `map-${i}`,
        name: m.name || `Mind map ${i + 1}`,
        nodes: Array.isArray(m.nodes)
          ? m.nodes.map(normalizeNode)
          : freshNodes(),
        updatedAt: m.updatedAt || Date.now()
      }));
    }

    const old = JSON.parse(localStorage.getItem(OLD_KEY) || "null");

    if (Array.isArray(old) && old.length) {
      return [{
        id: "map-main",
        name: "My first mind map",
        nodes: old.map(normalizeNode),
        updatedAt: Date.now()
      }];
    }

    const legacy = JSON.parse(
      localStorage.getItem("notedesk-ideas") || "[]"
    );

    return [{
      id: "map-main",
      name: "My first mind map",
      nodes: legacy.length
        ? [
            ...freshNodes(),
            ...legacy.map((text: string, i: number) =>
              normalizeNode({
                text,
                parentId: "root",
                x: 4650 + (i % 3) * 300,
                y: 3700 + Math.floor(i / 3) * 230
              }, i)
            )
          ]
        : freshNodes(),
      updatedAt: Date.now()
    }];
  } catch {
    return [{
      id: "map-main",
      name: "My first mind map",
      nodes: freshNodes(),
      updatedAt: Date.now()
    }];
  }
}

export default function MindMap() {
  const [library, setLibrary] = useState<SavedMap[]>(readLibrary);
  const [mapId, setMapId] = useState(
    () => readLibrary()[0]?.id || "map-main"
  );

  const active = library.find(m => m.id === mapId) || library[0];

  const [nodes, setNodes] = useState<MapNode[]>(
    () => active?.nodes || freshNodes()
  );

  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [scale, setScale] = useState(1);

  const [drag, setDrag] = useState<{
    id: string;
    dx: number;
    dy: number;
  } | null>(null);

  const [pan, setPan] = useState<{
    x: number;
    y: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  const [paneOpen, setPaneOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [mapName, setMapName] = useState(
    active?.name || "My first mind map"
  );

  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const loadedMapId = useRef(mapId);
  const fileInput = useRef<HTMLInputElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);

  const byId = useMemo(
    () => new Map(nodes.map(n => [n.id, n] as const)),
    [nodes]
  );

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(library));
  }, [library]);

  useEffect(() => {
    if (!active) return;

    loadedMapId.current = mapId;
    setNodes(active.nodes.map(normalizeNode));
    setMapName(active.name);
    setSelected([]);

    requestAnimationFrame(() => centerRoot(active.nodes));
  }, [mapId]);

  useEffect(() => {
    requestAnimationFrame(() => centerRoot(active?.nodes || nodes));
  }, []);

  useEffect(() => {
    if (!active || loadedMapId.current !== mapId) return;

    setLibrary(v =>
      v.map(m =>
        m.id === mapId
          ? {
              ...m,
              name: mapName,
              nodes,
              updatedAt: Date.now()
            }
          : m
      )
    );
  }, [nodes, mapName]);

  useEffect(() => {
    if (!paneOpen) return;

    const close = (e: PointerEvent) => {
      if (
        toolsRef.current &&
        !toolsRef.current.contains(e.target as Node)
      ) {
        setPaneOpen(false);
      }
    };

    document.addEventListener("pointerdown", close);

    return () =>
      document.removeEventListener("pointerdown", close);
  }, [paneOpen]);

  function centerRoot(list: MapNode[] = nodes) {
    const el = viewport.current;
    const root = list.find(n => n.id === "root");

    if (!el || !root) return;

    el.scrollTo({
      left:
        (root.x + root.width / 2) * scale -
        el.clientWidth / 2,
      top:
        (root.y + root.height / 2) * scale -
        el.clientHeight / 2,
      behavior: "smooth"
    });
  }

  function changeZoom(next: number) {
    const value = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    setScale(value);
  }

  function fitAll() {
    const el = viewport.current;
    if (!el || !nodes.length) return;

    const minX = Math.min(...nodes.map(n => n.x));
    const minY = Math.min(...nodes.map(n => n.y));
    const maxX = Math.max(...nodes.map(n => n.x + n.width));
    const maxY = Math.max(...nodes.map(n => n.y + n.height));

    const padding = 120;
    const contentW = Math.max(1, maxX - minX + padding * 2);
    const contentH = Math.max(1, maxY - minY + padding * 2);

    const nextScale = Math.min(
      MAX_ZOOM,
      Math.max(
        MIN_ZOOM,
        Math.min(
          el.clientWidth / contentW,
          el.clientHeight / contentH
        )
      )
    );

    setScale(nextScale);

    requestAnimationFrame(() => {
      el.scrollTo({
        left: (minX - padding) * nextScale,
        top: (minY - padding) * nextScale,
        behavior: "smooth"
      });
    });
  }

  function add(
    parentId: string,
    direction: Direction,
    text = draft
  ) {
    if (!text.trim()) return;

    const p = byId.get(parentId);
    if (!p) return;

    const delta: Record<Direction, [number, number]> = {
      left: [-340, 0],
      right: [340, 0],
      up: [0, -270],
      down: [0, 270]
    };

    const [dx, dy] = delta[direction];
    const id = makeId();

    setNodes(v => [
      ...v,
      {
        id,
        text: text.trim(),
        parentId,
        x: p.x + dx,
        y: p.y + dy,
        width: 260,
        height: 170,
        color: PALETTE[v.length % PALETTE.length],
        writingStyle: "body",
        textAlign: "left",
        fontSize: 16
      }
    ]);

    setSelected([id]);
    setDraft("");
  }

  function removeSelected() {
    if (selected.includes("root")) return;

    const doomed = new Set(selected);
    let changed = true;

    while (changed) {
      changed = false;

      for (const n of nodes) {
        if (
          n.parentId &&
          doomed.has(n.parentId) &&
          !doomed.has(n.id)
        ) {
          doomed.add(n.id);
          changed = true;
        }
      }
    }

    setNodes(v => v.filter(n => !doomed.has(n.id)));
    setSelected([]);
  }

  function updateSelected(patch: Partial<MapNode>) {
    setNodes(v =>
      v.map(n =>
        selected.includes(n.id)
          ? { ...n, ...patch }
          : n
      )
    );
  }

  function moveNode(e: React.PointerEvent) {
    if (!drag || !canvas.current) return;

    const r = canvas.current.getBoundingClientRect();

    const x = (e.clientX - r.left) / scale - drag.dx;
    const y = (e.clientY - r.top) / scale - drag.dy;

    setNodes(v =>
      v.map(n =>
        n.id === drag.id ? { ...n, x, y } : n
      )
    );
  }

  function saveAsNew() {
    const name = window.prompt(
      "Name this mind map",
      `Mind map ${library.length + 1}`
    );

    if (!name?.trim()) return;

    const id = makeId();

    const next = {
      id,
      name: name.trim(),
      nodes: nodes.map(n => ({ ...n })),
      updatedAt: Date.now()
    };

    setLibrary(v => [...v, next]);
    setMapId(id);
  }

  function createBlank() {
    const name = window.prompt(
      "Name the new mind map",
      "New mind map"
    );

    if (!name?.trim()) return;

    const id = makeId();

    setLibrary(v => [
      ...v,
      {
        id,
        name: name.trim(),
        nodes: freshNodes(),
        updatedAt: Date.now()
      }
    ]);

    setMapId(id);
    setNodes(freshNodes());
  }

  function deleteMap() {
    if (library.length < 2) {
      alert("Keep at least one mind map.");
      return;
    }

    if (!confirm(`Delete “${active.name}”?`)) return;

    const next = library.filter(m => m.id !== mapId);

    setLibrary(next);
    setMapId(next[0].id);
    setNodes(next[0].nodes);
  }

  function exportMapFile() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            format: "notedesk-mindmap",
            version: 1,
            name: mapName,
            nodes
          },
          null,
          2
        )
      ],
      { type: "application/json" }
    );

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download =
      `${mapName.trim().replace(/[^a-z0-9-_]+/gi, "-") || "mind-map"}.json`;

    a.click();
    URL.revokeObjectURL(url);
  }

  function importMapFile(file?: File) {
    if (!file) return;

    const reader = new FileReader();

    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));

        if (
          !Array.isArray(data.nodes) ||
          !data.nodes.some((n: any) => n.id === "root")
        ) {
          throw new Error("Invalid mind map");
        }

        const id = makeId();
        const next = data.nodes.map(normalizeNode);
        const name = String(
          data.name || file.name.replace(/\.json$/i, "")
        );

        setLibrary(v => [
          ...v,
          {
            id,
            name,
            nodes: next,
            updatedAt: Date.now()
          }
        ]);

        setMapId(id);
        setNodes(next);
        setMapName(name);
      } catch {
        alert(
          "Could not open this file. Choose a NoteDesk mind map JSON file."
        );
      }
    };

    reader.readAsText(file);
  }

  function editSelected() {
    if (selected.length !== 1) return;

    const n = byId.get(selected[0]);

    if (n) {
      setEditing(n.id);
      setEditText(n.text);
    }
  }

  return (
    <section className={`panel mindmap-panel ${full ? "mindmap-fullscreen" : ""}`}>
      <div className="mindmap-topbar">
        <div className="mindmap-map-name">
          <label>MAP</label>
          <input
            value={mapName}
            onChange={e => setMapName(e.target.value)}
            aria-label="Mind map name"
          />
        </div>

        <div className="mindmap-top-actions">
          <select
            value={mapId}
            onChange={e => setMapId(e.target.value)}
            aria-label="Open saved mind map"
          >
            {library.map(m => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <button className="secondary-btn" title="Create a separate mind map" onClick={createBlank}>
            <FilePlus2 size={15} /> New
          </button>

          <button className="secondary-btn" title="Save a separate copy" onClick={saveAsNew}>
            <Save size={15} /> Save as
          </button>

          <button className="secondary-btn" title="Export this map" onClick={exportMapFile}>
            <Download size={15} /> Export
          </button>

          <button className="secondary-btn" title="Open a mind map JSON file" onClick={() => fileInput.current?.click()}>
            <FolderOpen size={15} /> Open
          </button>

          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={e => {
              importMapFile(e.target.files?.[0]);
              e.currentTarget.value = "";
            }}
          />

          <button className="secondary-btn" title="Delete this mind map" onClick={deleteMap}>
            <Trash2 size={15} />
          </button>

          <button
            className="secondary-btn"
            title={full ? "Exit full screen" : "Full screen"}
            onClick={() => setFull(v => !v)}
          >
            {full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </div>

      <div className="mindmap-toolbar">
        <div ref={toolsRef} style={{ position: "relative" }}>
          <button
            className="secondary-btn"
            onClick={() => setPaneOpen(v => !v)}
          >
            <PanelToolsIcon />
            Tools
            <ChevronDown size={14} />
          </button>

          {paneOpen && (
            <div
              className="mindmap-tools-pane"
              style={{
                position: "absolute",
                top: "calc(100% + 8px)",
                left: 0,
                zIndex: 100,
                width: 290,
                maxWidth: "85vw",
                maxHeight: "70vh",
                overflowY: "auto",
                boxShadow: "0 8px 28px rgba(0,0,0,.18)",
                background: "var(--panel, white)",
                border: "1px solid var(--border, #ddd)",
                borderRadius: 12,
                padding: 12
              }}
            >
              <form
                className="mindmap-add-form"
                onSubmit={e => {
                  e.preventDefault();
                  add("root", "right");
                }}
              >
                <textarea
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  placeholder="Write a new idea or longer note…"
                  rows={2}
                />
                <button className="primary-btn">
                  <Plus size={15} /> Add idea
                </button>
              </form>

              <div className="mindmap-tool-group">
                <label>Card colour</label>

                <div className="mindmap-colors">
                  {PALETTE.map(c => (
                    <button
                      key={c}
                      title={`Set selected cards to ${c}`}
                      aria-label={`Set selected cards to ${c}`}
                      style={{ background: c }}
                      onClick={() => updateSelected({ color: c })}
                    />
                  ))}
                </div>

                <label>Writing style</label>

                <select
                  aria-label="Selected card writing style"
                  value={byId.get(selected[0])?.writingStyle || "body"}
                  onChange={e =>
                    updateSelected({
                      writingStyle: e.target.value as WritingStyle
                    })
                  }
                >
                  <option value="body">Body text</option>
                  <option value="title">Title</option>
                  <option value="heading">Heading</option>
                  <option value="quote">Quote</option>
                  <option value="list">Bullet list</option>
                </select>

                <label>Text alignment</label>

                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="secondary-btn"
                    title="Align left"
                    onClick={() => updateSelected({ textAlign: "left" })}
                  >
                    <AlignLeft size={16} />
                  </button>

                  <button
                    type="button"
                    className="secondary-btn"
                    title="Align centre"
                    onClick={() => updateSelected({ textAlign: "center" })}
                  >
                    <AlignCenter size={16} />
                  </button>

                  <button
                    type="button"
                    className="secondary-btn"
                    title="Align right"
                    onClick={() => updateSelected({ textAlign: "right" })}
                  >
                    <AlignRight size={16} />
                  </button>
                </div>

                <label>Font size</label>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {[12, 14, 16, 18, 20, 24, 28, 32, 36].map(size => (
                    <button
                      key={size}
                      type="button"
                      className="secondary-btn"
                      style={{
                        padding: "5px 8px",
                        fontWeight:
                          byId.get(selected[0])?.fontSize === size
                            ? 700
                            : 400
                      }}
                      onClick={() => updateSelected({ fontSize: size })}
                    >
                      {size}
                    </button>
                  ))}
                </div>

                <label>Card size</label>

                <div className="mindmap-size-tools">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => updateSelected({ width: 220, height: 140 })}
                  >
                    Small
                  </button>

                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => updateSelected({ width: 280, height: 180 })}
                  >
                    Medium
                  </button>

                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => updateSelected({ width: 360, height: 230 })}
                  >
                    Large
                  </button>
                </div>
              </div>

              <div className="mindmap-tool-group">
                <label>Selected cards</label>

                <button
                  type="button"
                  className="secondary-btn"
                  disabled={selected.length !== 1}
                  onClick={editSelected}
                >
                  <Pencil size={14} /> Edit selected text
                </button>

                <label>Branch from selected card</label>

                <div className="mindmap-direction-tools">
                  {(["left", "right", "up", "down"] as Direction[]).map(d => (
                    <button
                      type="button"
                      className="secondary-btn"
                      key={d}
                      disabled={selected.length !== 1}
                      onClick={() => {
                        const t = window.prompt("New idea:");
                        if (t) add(selected[0], d, t);
                      }}
                    >
                      {d === "left"
                        ? "← Left"
                        : d === "right"
                        ? "Right →"
                        : d === "up"
                        ? "↑ Up"
                        : "↓ Down"}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className="secondary-btn danger"
                  disabled={!selected.length || selected.includes("root")}
                  onClick={removeSelected}
                >
                  <Trash2 size={14} /> Delete selected
                </button>
              </div>
            </div>
          )}
        </div>

        <button className="secondary-btn" onClick={() => centerRoot()}>
          <Crosshair size={15} /> Centre main idea
        </button>

        <button
          className="secondary-btn"
          title="Zoom out"
          onClick={() => changeZoom(scale - ZOOM_STEP)}
        >
          <ZoomOut size={15} />
        </button>

        <span style={{ minWidth: 45, textAlign: "center" }}>
          {Math.round(scale * 100)}%
        </span>

        <button
          className="secondary-btn"
          title="Zoom in"
          onClick={() => changeZoom(scale + ZOOM_STEP)}
        >
          <ZoomIn size={15} />
        </button>

        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={scale}
          aria-label="Zoom level"
          onChange={e => changeZoom(Number(e.target.value))}
          style={{ width: 110 }}
        />

        <button
          className="secondary-btn"
          title="Fit all cards on screen"
          onClick={fitAll}
        >
          <Scan size={15} /> Fit all
        </button>

        <button
          className="secondary-btn"
          title="Reset zoom to 100%"
          onClick={() => changeZoom(1)}
        >
          <RotateCcw size={15} /> Reset
        </button>

        <span className="mindmap-selected-count">
          {selected.length} selected
        </span>
      </div>

      <div className="mindmap-help">
        <Move size={14} />
        Drag cards to move them; drag empty canvas to pan.
        Select cards to apply toolbar options. Double-click a card to edit.
      </div>

      <div
        className="mindmap-viewport"
        ref={viewport}
        onPointerDown={e => {
          if (!(e.target as HTMLElement).closest(".mindmap-node")) {
            setPan({
              x: e.clientX,
              y: e.clientY,
              scrollLeft: e.currentTarget.scrollLeft,
              scrollTop: e.currentTarget.scrollTop
            });

            e.currentTarget.classList.add("is-panning");
          }
        }}
        onPointerMove={e => {
          if (pan && viewport.current) {
            viewport.current.scrollLeft =
              pan.scrollLeft - (e.clientX - pan.x);

            viewport.current.scrollTop =
              pan.scrollTop - (e.clientY - pan.y);
          } else {
            moveNode(e);
          }
        }}
        onPointerUp={() => {
          setPan(null);
          setDrag(null);
          viewport.current?.classList.remove("is-panning");
        }}
        onPointerCancel={() => {
          setPan(null);
          setDrag(null);
          viewport.current?.classList.remove("is-panning");
        }}
        onPointerLeave={() => {
          // Keep an active drag or pan until pointer is released.
        }}
      >
        <div
          className="mindmap-stage"
          style={{
            width: WORLD_W * scale,
            height: WORLD_H * scale,
            position: "relative",
            flex: "none"
          }}
        >
          <div
            className="mindmap-canvas"
            ref={canvas}
            style={{
              width: WORLD_W,
              height: WORLD_H,
              position: "absolute",
              left: 0,
              top: 0,
              transform: `scale(${scale})`,
              transformOrigin: "top left"
            }}
          >
            <svg
              className="mindmap-lines"
              width={WORLD_W}
              height={WORLD_H}
            >
              {nodes
                .filter(n => n.parentId)
                .map(n => {
                  const p = byId.get(n.parentId!);
                  if (!p) return null;

                  return (
                    <line
                      key={n.id}
                      x1={p.x + p.width / 2}
                      y1={p.y + p.height / 2}
                      x2={n.x + n.width / 2}
                      y2={n.y + n.height / 2}
                    />
                  );
                })}
            </svg>

            {nodes.map(n => (
              <div
                key={n.id}
                className={`mindmap-node ${
                  n.id === "root" ? "root-node" : ""
                } ${
                  selected.includes(n.id) ? "selected-node" : ""
                }`}
                style={{
                  left: n.x,
                  top: n.y,
                  width: n.width,
                  height: n.height,
                  background: n.color
                }}
                onMouseUp={e => {
                  const el = e.currentTarget;

                  setNodes(v =>
                    v.map(x =>
                      x.id === n.id
                        ? {
                            ...x,
                            width: el.offsetWidth,
                            height: el.offsetHeight
                          }
                        : x
                    )
                  );
                }}
                onPointerDown={e => {
                  if (
                    (e.target as HTMLElement).closest(
                      "button,input,textarea,select"
                    )
                  ) return;

                  const bounds = e.currentTarget.getBoundingClientRect();

                  if (
                    bounds.right - e.clientX < 22 &&
                    bounds.bottom - e.clientY < 22
                  ) {
                    e.stopPropagation();
                    return;
                  }

                  if (e.shiftKey || e.ctrlKey || e.metaKey) {
                    setSelected(v =>
                      v.includes(n.id)
                        ? v.filter(id => id !== n.id)
                        : [...v, n.id]
                    );

                    e.stopPropagation();
                    return;
                  }

                  setSelected([n.id]);

                  const r = canvas.current!.getBoundingClientRect();

                  setDrag({
                    id: n.id,
                    dx: (e.clientX - r.left) / scale - n.x,
                    dy: (e.clientY - r.top) / scale - n.y
                  });

                  e.stopPropagation();
                }}
              >
                <div className="mindmap-node-head">
                  <span>
                    {n.id === "root" ? "CENTRAL IDEA" : "IDEA"}
                  </span>
                </div>

                {editing === n.id ? (
                  <div className="mindmap-edit">
                    <textarea
                      autoFocus
                      value={editText}
                      onChange={e => setEditText(e.target.value)}
                      rows={5}
                    />

                    <div>
                      <button
                        className="icon-btn"
                        title="Save"
                        onClick={() => {
                          setNodes(v =>
                            v.map(x =>
                              x.id === n.id
                                ? {
                                    ...x,
                                    text: editText.trim() || x.text
                                  }
                                : x
                            )
                          );

                          setEditing(null);
                        }}
                      >
                        <Check size={13} />
                      </button>

                      <button
                        className="icon-btn"
                        title="Cancel"
                        onClick={() => setEditing(null)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`mindmap-node-text style-${n.writingStyle}`}
                    style={{
                      textAlign: n.textAlign || "left",
                      fontSize: `${n.fontSize || 16}px`
                    }}
                    onDoubleClick={() => {
                      setEditing(n.id);
                      setEditText(n.text);
                    }}
                  >
                    {n.text}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <p className="tiny muted">
        Mind maps save automatically on this device. Use “Save as” to keep
        a separate named copy. Hold Shift or Ctrl/Cmd while selecting to
        select multiple cards.
      </p>
    </section>
  );
}

function PanelToolsIcon() {
  return <Move size={15} />;
}
