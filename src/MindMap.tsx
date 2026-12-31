
import { useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import {
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  Move,
  ZoomIn,
  ZoomOut,
  Crosshair,
  Maximize2,
  Minimize2,
  Save,
  FolderOpen,
  FilePlus2,
  Download,
  ChevronDown,
  Scan,
  RotateCcw,
} from "lucide-react";

type Direction = "left" | "right" | "up" | "down";
type WritingStyle = "body" | "title" | "heading" | "quote" | "list";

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
  "#e9e7ff",
  "#dff4ec",
  "#fff0d9",
  "#ffe3e8",
  "#dff0ff",
  "#f2e5ff",
  "#f0f1f4",
  "#fff8c9",
];

const makeId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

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
  },
];

function normalizeNode(n: Partial<MapNode>, i: number): MapNode {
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
        updatedAt: m.updatedAt || Date.now(),
      }));
    }

    const old = JSON.parse(localStorage.getItem(OLD_KEY) || "null");

    if (Array.isArray(old) && old.length) {
      return [
        {
          id: "map-main",
          name: "My first mind map",
          nodes: old.map(normalizeNode),
          updatedAt: Date.now(),
        },
      ];
    }

    const legacy = JSON.parse(
      localStorage.getItem("notedesk-ideas") || "[]"
    );

    return [
      {
        id: "map-main",
        name: "My first mind map",
        nodes: legacy.length
          ? [
              ...freshNodes(),
              ...legacy.map((text: string, i: number) =>
                normalizeNode(
                  {
                    text,
                    parentId: "root",
                    x: 4650 + (i % 3) * 300,
                    y: 3700 + Math.floor(i / 3) * 230,
                  },
                  i
                )
              ),
            ]
          : freshNodes(),
        updatedAt: Date.now(),
      },
    ];
  } catch {
    return [
      {
        id: "map-main",
        name: "My first mind map",
        nodes: freshNodes(),
        updatedAt: Date.now(),
      },
    ];
  }
}

export default function MindMap() {
  const [library, setLibrary] = useState<SavedMap[]>(readLibrary);

  const [mapId, setMapId] = useState(
    () => readLibrary()[0]?.id || "map-main"
  );

  const active =
    library.find((m) => m.id === mapId) || library[0];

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
  const toolbarArea = useRef<HTMLDivElement>(null);
  const loadedMapId = useRef(mapId);
  const fileInput = useRef<HTMLInputElement>(null);

  const byId = useMemo(
    () => new Map(nodes.map((n) => [n.id, n] as const)),
    [nodes]
  );

  // Save the complete mind map library locally.
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(library));
    } catch (error) {
      console.error("Could not save mind map library:", error);
    }
  }, [library]);

  // Load a different saved map when selected.
  useEffect(() => {
    if (active) {
      loadedMapId.current = mapId;

      setNodes(
        active.nodes.map((n, i) => normalizeNode(n, i))
      );

      setMapName(active.name);
      setSelected([]);

      requestAnimationFrame(() => {
        centerRoot(active.nodes);
      });
    }
  }, [mapId]);

  useEffect(() => {
    requestAnimationFrame(() => {
      centerRoot(active?.nodes || nodes);
    });
  }, []);

  // Automatically save changes to the active map.
  useEffect(() => {
    if (!active || loadedMapId.current !== mapId) return;

    setLibrary((v) =>
      v.map((m) =>
        m.id === mapId
          ? {
              ...m,
              name: mapName,
              nodes,
              updatedAt: Date.now(),
            }
          : m
      )
    );
  }, [nodes, mapName]);

  // Close the tools dropdown when clicking outside it.
  useEffect(() => {
    function handleOutsideClick(e: PointerEvent) {
      if (
        toolbarArea.current &&
        !toolbarArea.current.contains(e.target as Node)
      ) {
        setPaneOpen(false);
      }
    }

    document.addEventListener("pointerdown", handleOutsideClick);

    return () => {
      document.removeEventListener(
        "pointerdown",
        handleOutsideClick
      );
    };
  }, []);

  function centerRoot(list: MapNode[] = nodes) {
    const el = viewport.current;
    const root = list.find((n) => n.id === "root");

    if (!el || !root) return;

    el.scrollTo({
      left:
        (root.x + root.width / 2) * scale -
        el.clientWidth / 2,
      top:
        (root.y + root.height / 2) * scale -
        el.clientHeight / 2,
      behavior: "smooth",
    });
  }

  function changeZoom(next: number) {
    const safeZoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, next)
    );

    setScale(Number(safeZoom.toFixed(2)));
  }

  function fitAll() {
    const el = viewport.current;

    if (!el || !nodes.length) return;

    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));

    const maxX = Math.max(
      ...nodes.map((n) => n.x + n.width)
    );

    const maxY = Math.max(
      ...nodes.map((n) => n.y + n.height)
    );

    const contentWidth = Math.max(1, maxX - minX);
    const contentHeight = Math.max(1, maxY - minY);

    const padding = 100;

    const availableWidth = Math.max(
      100,
      el.clientWidth - padding * 2
    );

    const availableHeight = Math.max(
      100,
      el.clientHeight - padding * 2
    );

    const nextZoom = Math.max(
      MIN_ZOOM,
      Math.min(
        MAX_ZOOM,
        availableWidth / contentWidth,
        availableHeight / contentHeight
      )
    );

    setScale(Number(nextZoom.toFixed(2)));

    requestAnimationFrame(() => {
      el.scrollTo({
        left: Math.max(0, minX * nextZoom - padding),
        top: Math.max(0, minY * nextZoom - padding),
        behavior: "smooth",
      });
    });

    setPaneOpen(false);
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
      down: [0, 270],
    };

    const [dx, dy] = delta[direction];
    const id = makeId();

    setNodes((v) => [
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
      },
    ]);

    setSelected([id]);
    setDraft("");
    setPaneOpen(false);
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

    setNodes((v) => v.filter((n) => !doomed.has(n.id)));
    setSelected([]);
    setPaneOpen(false);
  }

  function updateSelected(patch: Partial<MapNode>) {
    setNodes((v) =>
      v.map((n) =>
        selected.includes(n.id) ? { ...n, ...patch } : n
      )
    );

    setPaneOpen(false);
  }

  function moveNode(e: React.PointerEvent) {
    if (!drag || !canvas.current) return;

    const r = canvas.current.getBoundingClientRect();

    const x =
      (e.clientX - r.left) / scale - drag.dx;

    const y =
      (e.clientY - r.top) / scale - drag.dy;

    setNodes((v) =>
      v.map((n) =>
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
      nodes: nodes.map((n) => ({ ...n })),
      updatedAt: Date.now(),
    };

    setLibrary((v) => [...v, next]);
    setMapId(id);
  }

  function createBlank() {
    const name = window.prompt(
      "Name the new mind map",
      "New mind map"
    );

    if (!name?.trim()) return;

    const id = makeId();

    setLibrary((v) => [
      ...v,
      {
        id,
        name: name.trim(),
        nodes: freshNodes(),
        updatedAt: Date.now(),
      },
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

    const next = library.filter((m) => m.id !== mapId);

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
            nodes,
          },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = `${
      mapName.trim().replace(/[^a-z0-9-_]+/gi, "-") ||
      "mind-map"
    }.json`;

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
          throw new Error(
            "This file is not a valid NoteDesk mind map."
          );
        }

        const id = makeId();
        const next = data.nodes.map(normalizeNode);

        const importedName = String(
          data.name || file.name.replace(/\.json$/i, "")
        );

        setLibrary((v) => [
          ...v,
          {
            id,
            name: importedName,
            nodes: next,
            updatedAt: Date.now(),
          },
        ]);

        setMapId(id);
        setNodes(next);
        setMapName(importedName);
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
      setPaneOpen(false);
    }
  }

  return (
    <section
      className={`panel mindmap-panel ${
        full ? "mindmap-fullscreen" : ""
      }`}
    >
      {/* MAP HEADER */}
      <div className="mindmap-topbar">
        <div className="mindmap-map-name">
          <label>MAP</label>

          <input
            value={mapName}
            onChange={(e) => setMapName(e.target.value)}
            aria-label="Mind map name"
          />
        </div>

        <div className="mindmap-top-actions">
          <select
            value={mapId}
            onChange={(e) => setMapId(e.target.value)}
            aria-label="Open saved mind map"
          >
            {library.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <button
            className="secondary-btn"
            title="Create a separate mind map"
            onClick={createBlank}
          >
            <FilePlus2 size={15} /> New
          </button>

          <button
            className="secondary-btn"
            title="Save a separate copy in NoteDesk"
            onClick={saveAsNew}
          >
            <Save size={15} /> Save as
          </button>

          <button
            className="secondary-btn"
            title="Export this map as a JSON file"
            onClick={exportMapFile}
          >
            <Download size={15} /> Export file
          </button>

          <button
            className="secondary-btn"
            title="Open a mind map JSON file"
            onClick={() => fileInput.current?.click()}
          >
            <FolderOpen size={15} /> Open file
          </button>

          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              importMapFile(e.target.files?.[0]);
              e.currentTarget.value = "";
            }}
          />

          <button
            className="secondary-btn"
            title="Delete this mind map"
            onClick={deleteMap}
          >
            <Trash2 size={15} />
          </button>

          <button
            className="secondary-btn"
            title={full ? "Exit full screen" : "Full screen"}
            onClick={() => setFull((v) => !v)}
          >
            {full ? (
              <Minimize2 size={15} />
            ) : (
              <Maximize2 size={15} />
            )}
          </button>
        </div>
      </div>

      {/* TOOLBAR AND DROPDOWN */}
      <div
        className="mindmap-toolbar"
        ref={toolbarArea}
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
          zIndex: 20,
        }}
      >
        <button
          className="secondary-btn"
          onClick={() => setPaneOpen((v) => !v)}
          aria-expanded={paneOpen}
          aria-label="Toggle mind map tools"
        >
          <ChevronDown
            size={15}
            style={{
              transform: paneOpen
                ? "rotate(180deg)"
                : "rotate(0deg)",
              transition: "transform 0.2s",
            }}
          />
          Tools
        </button>

        <button
          className="secondary-btn"
          onClick={() => centerRoot()}
          title="Centre the main idea"
        >
          <Crosshair size={15} />
          Centre main idea
        </button>

        <button
          className="secondary-btn"
          onClick={fitAll}
          title="Fit all cards inside the visible area"
        >
          <Scan size={15} />
          Fit all cards
        </button>

        <div
          className="mindmap-zoom-controls"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "7px",
            flexWrap: "wrap",
          }}
        >
          <button
            className="secondary-btn"
            onClick={() => changeZoom(scale - ZOOM_STEP)}
            disabled={scale <= MIN_ZOOM}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut size={15} />
          </button>

          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={scale}
            onChange={(e) =>
              changeZoom(Number(e.target.value))
            }
            aria-label="Mind map zoom level"
            title="Adjust zoom level"
            style={{
              width: "110px",
              cursor: "pointer",
              accentColor: "var(--accent, #7165d8)",
            }}
          />

          <span
            style={{
              minWidth: "45px",
              textAlign: "center",
              fontVariantNumeric: "tabular-nums",
              fontSize: "12px",
            }}
          >
            {Math.round(scale * 100)}%
          </span>

          <button
            className="secondary-btn"
            onClick={() => changeZoom(scale + ZOOM_STEP)}
            disabled={scale >= MAX_ZOOM}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn size={15} />
          </button>

          <button
            className="secondary-btn"
            onClick={() => {
              changeZoom(1);
              requestAnimationFrame(() => centerRoot());
            }}
            title="Reset zoom to 100%"
            aria-label="Reset zoom"
          >
            <RotateCcw size={14} />
            Reset
          </button>
        </div>

        <span className="mindmap-selected-count">
          {selected.length} selected
        </span>

        {/* DROPDOWN CONTENT */}
        {paneOpen && (
          <div
            className="mindmap-tools-pane"
            style={{
              position: "absolute",
              top: "calc(100% + 8px)",
              left: 0,
              width: "min(420px, calc(100vw - 40px))",
              maxHeight: "min(70vh, 600px)",
              overflowY: "auto",
              zIndex: 100,
              padding: "16px",
              borderRadius: "12px",
              background: "var(--panel, #ffffff)",
              border: "1px solid var(--border, #dedee7)",
              boxShadow: "0 12px 35px rgba(0,0,0,0.18)",
            }}
          >
            <form
              className="mindmap-add-form"
              onSubmit={(e) => {
                e.preventDefault();
                add("root", "right");
              }}
            >
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write a new idea or longer note…"
                rows={2}
              />

              <button
                type="submit"
                className="primary-btn"
                disabled={!draft.trim()}
              >
                <Plus size={15} /> Add idea
              </button>
            </form>

            <div className="mindmap-tool-group">
              <label>Apply to selected cards</label>

              <div className="mindmap-colors">
                {PALETTE.map((c) => (
                  <button
                    type="button"
                    key={c}
                    title={`Set selected cards to ${c}`}
                    aria-label={`Set selected cards to ${c}`}
                    style={{ background: c }}
                    onClick={() =>
                      updateSelected({ color: c })
                    }
                  />
                ))}
              </div>

              <select
                aria-label="Selected card writing style"
                defaultValue="body"
                onChange={(e) =>
                  updateSelected({
                    writingStyle: e.target.value as WritingStyle,
                  })
                }
              >
                <option value="body">Body text</option>
                <option value="title">Title</option>
                <option value="heading">Heading</option>
                <option value="quote">Quote</option>
                <option value="list">Bullet list</option>
              </select>

              <div className="mindmap-size-tools">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() =>
                    updateSelected({
                      width: 220,
                      height: 140,
                    })
                  }
                >
                  Small
                </button>

                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() =>
                    updateSelected({
                      width: 280,
                      height: 180,
                    })
                  }
                >
                  Medium
                </button>

                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() =>
                    updateSelected({
                      width: 360,
                      height: 230,
                    })
                  }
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
                <Pencil size={14} />
                Edit selected text
              </button>

              <label>Branch from selected card</label>

              <div className="mindmap-direction-tools">
                {(
                  ["left", "right", "up", "down"] as Direction[]
                ).map((d) => (
                  <button
                    type="button"
                    className="secondary-btn"
                    key={d}
                    disabled={selected.length !== 1}
                    onClick={() => {
                      const t = window.prompt("New idea:");

                      if (t) {
                        add(selected[0], d, t);
                      }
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
                disabled={
                  !selected.length || selected.includes("root")
                }
                onClick={removeSelected}
              >
                <Trash2 size={14} />
                Delete selected
              </button>
            </div>
          </div>
        )}
      </div>

      {/* HELP */}
      <div className="mindmap-help">
        <Move size={14} />
        Drag cards to move them; drag empty canvas to pan.
        Select one or more cards to apply toolbar options.
        Double-click a card to edit.
      </div>

      {/* MIND MAP CANVAS */}
      <div
        className="mindmap-viewport"
        ref={viewport}
        onPointerDown={(e) => {
          if (
            !(e.target as HTMLElement).closest(".mindmap-node")
          ) {
            setPan({
              x: e.clientX,
              y: e.clientY,
              scrollLeft: e.currentTarget.scrollLeft,
              scrollTop: e.currentTarget.scrollTop,
            });

            e.currentTarget.classList.add("is-panning");
          }
        }}
        onPointerMove={(e) => {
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
          if (pan || drag) {
            setPan(null);
            setDrag(null);
            viewport.current?.classList.remove("is-panning");
          }
        }}
      >
        {/* This wrapper gives the viewport the correct scaled dimensions. */}
        <div
          className="mindmap-stage"
          style={{
            position: "relative",
            width: WORLD_W * scale,
            height: WORLD_H * scale,
            flex: "none",
          }}
        >
          <div
            className="mindmap-canvas"
            ref={canvas}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: WORLD_W,
              height: WORLD_H,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
          >
            <svg
              className="mindmap-lines"
              width={WORLD_W}
              height={WORLD_H}
            >
              {nodes
                .filter((n) => n.parentId)
                .map((n) => {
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

            {nodes.map((n) => (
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
                  background: n.color,
                }}
                onMouseUp={(e) => {
                  const el = e.currentTarget;

                  setNodes((v) =>
                    v.map((x) =>
                      x.id === n.id
                        ? {
                            ...x,
                            width: el.offsetWidth,
                            height: el.offsetHeight,
                          }
                        : x
                    )
                  );
                }}
                onPointerDown={(e) => {
                  if (
                    (e.target as HTMLElement).closest(
                      "button,input,textarea,select"
                    )
                  ) {
                    return;
                  }

                  const bounds =
                    e.currentTarget.getBoundingClientRect();

                  if (
                    bounds.right - e.clientX < 22 &&
                    bounds.bottom - e.clientY < 22
                  ) {
                    e.stopPropagation();
                    return;
                  }

                  if (
                    e.shiftKey ||
                    e.ctrlKey ||
                    e.metaKey
                  ) {
                    setSelected((v) =>
                      v.includes(n.id)
                        ? v.filter((id) => id !== n.id)
                        : [...v, n.id]
                    );

                    e.stopPropagation();
                    return;
                  }

                  setSelected([n.id]);

                  const r =
                    canvas.current!.getBoundingClientRect();

                  setDrag({
                    id: n.id,
                    dx: (e.clientX - r.left) / scale - n.x,
                    dy: (e.clientY - r.top) / scale - n.y,
                  });

                  e.stopPropagation();
                }}
              >
                <div className="mindmap-node-head">
                  <span>
                    {n.id === "root"
                      ? "CENTRAL IDEA"
                      : "IDEA"}
                  </span>
                </div>

                {editing === n.id ? (
                  <div className="mindmap-edit">
                    <textarea
                      autoFocus
                      value={editText}
                      onChange={(e) =>
                        setEditText(e.target.value)
                      }
                      rows={5}
                    />

                    <div>
                      <button
                        className="icon-btn"
                        title="Save"
                        onClick={() => {
                          setNodes((v) =>
                            v.map((x) =>
                              x.id === n.id
                                ? {
                                    ...x,
                                    text:
                                      editText.trim() || x.text,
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
        Mind maps save automatically on this device. Use
        “Save as” to keep a separate named copy. Hold Shift or
        Ctrl/Cmd while selecting to select multiple cards.
      </p>
    </section>
  );
}
