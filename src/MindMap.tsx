
import React, { useEffect, useRef, useState } from "react";

type Direction = "left" | "right" | "up" | "down";

type Idea = {
  id: string;
  text: string;
  parentId: string | null;
  x: number;
  y: number;
};

const STORAGE_KEY = "notedesk-mindmap-v1";

const initialIdeas: Idea[] = [
  {
    id: "root",
    text: "Main Idea",
    parentId: null,
    x: 520,
    y: 300,
  },
];

const offsets: Record<Direction, { x: number; y: number }> = {
  left: { x: -260, y: 0 },
  right: { x: 260, y: 0 },
  up: { x: 0, y: -170 },
  down: { x: 0, y: 170 },
};

export default function MindMap() {
  const [ideas, setIdeas] = useState<Idea[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : initialIdeas;
    } catch {
      return initialIdeas;
    }
  });

  const [selectedId, setSelectedId] = useState("root");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [direction, setDirection] = useState<Direction>("right");

  const canvasRef = useRef<HTMLDivElement>(null);
  const dragOffset = useRef({ x: 0, y: 0 });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ideas));
  }, [ideas]);

  const addIdea = (parentId: string, dir: Direction) => {
    const parent = ideas.find((idea) => idea.id === parentId);
    if (!parent) return;

    const offset = offsets[dir];

    const newIdea: Idea = {
      id: crypto.randomUUID(),
      text: "New idea",
      parentId,
      x: parent.x + offset.x,
      y: parent.y + offset.y,
    };

    setIdeas((previous) => [...previous, newIdea]);
    setSelectedId(newIdea.id);
  };

  const updateIdea = (id: string, text: string) => {
    setIdeas((previous) =>
      previous.map((idea) =>
        idea.id === id ? { ...idea, text } : idea
      )
    );
  };

  const deleteIdea = (id: string) => {
    if (id === "root") return;

    const removeIds = new Set([id]);

    let changed = true;
    while (changed) {
      changed = false;
      ideas.forEach((idea) => {
        if (
          idea.parentId &&
          removeIds.has(idea.parentId) &&
          !removeIds.has(idea.id)
        ) {
          removeIds.add(idea.id);
          changed = true;
        }
      });
    }

    setIdeas((previous) =>
      previous.filter((idea) => !removeIds.has(idea.id))
    );

    setSelectedId("root");
  };

  const startDrag = (
    event: React.PointerEvent,
    idea: Idea
  ) => {
    if ((event.target as HTMLElement).tagName === "INPUT") return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = 1200 / rect.width;
    const scaleY = 760 / rect.height;

    dragOffset.current = {
      x: event.clientX * scaleX - idea.x,
      y: event.clientY * scaleY - idea.y,
    };

    setDraggingId(idea.id);
    setSelectedId(idea.id);

    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: React.PointerEvent) => {
    if (!draggingId || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = 1200 / rect.width;
    const scaleY = 760 / rect.height;

    const x = event.clientX * scaleX - dragOffset.current.x;
    const y = event.clientY * scaleY - dragOffset.current.y;

    setIdeas((previous) =>
      previous.map((idea) =>
        idea.id === draggingId
          ? {
              ...idea,
              x: Math.max(0, Math.min(1080, x)),
              y: Math.max(0, Math.min(700, y)),
            }
          : idea
      )
    );
  };

  const stopDrag = () => {
    setDraggingId(null);
  };

  const selected = ideas.find((idea) => idea.id === selectedId);

  return (
    <section className="mindmap-page">
      <div className="mindmap-header">
        <div>
          <h2>Mind Map</h2>
          <p>Build your ideas in every direction.</p>
        </div>

        <div className="mindmap-actions">
          <select
            value={direction}
            onChange={(e) =>
              setDirection(e.target.value as Direction)
            }
          >
            <option value="right">Right</option>
            <option value="left">Left</option>
            <option value="up">Up</option>
            <option value="down">Down</option>
          </select>

          <button
            onClick={() => addIdea(selectedId, direction)}
            disabled={!selected}
          >
            + Add branch
          </button>

          <button
            className="mindmap-reset"
            onClick={() => {
              if (window.confirm("Reset the entire mind map?")) {
                setIdeas(initialIdeas);
                setSelectedId("root");
              }
            }}
          >
            Reset
          </button>
        </div>
      </div>

      <div className="mindmap-help">
        Drag cards to move them. Select a card to add ideas around it.
      </div>

      <div className="mindmap-canvas" ref={canvasRef}>
        <svg
          className="mindmap-lines"
          viewBox="0 0 1200 760"
          preserveAspectRatio="none"
        >
          {ideas
            .filter((idea) => idea.parentId)
            .map((idea) => {
              const parent = ideas.find(
                (item) => item.id === idea.parentId
              );

              if (!parent) return null;

              return (
                <line
                  key={idea.id}
                  x1={parent.x + 65}
                  y1={parent.y + 38}
                  x2={idea.x + 65}
                  y2={idea.y + 38}
                  stroke="#8b91a5"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              );
            })}
        </svg>

        {ideas.map((idea) => (
          <div
            key={idea.id}
            className={`mindmap-card ${
              idea.id === selectedId ? "selected" : ""
            } ${idea.id === "root" ? "root-card" : ""}`}
            style={{
              left: `${(idea.x / 1200) * 100}%`,
              top: `${(idea.y / 760) * 100}%`,
            }}
            onPointerDown={(e) => startDrag(e, idea)}
            onPointerMove={moveDrag}
            onPointerUp={stopDrag}
            onPointerCancel={stopDrag}
            onClick={() => setSelectedId(idea.id)}
          >
            <input
              value={idea.text}
              onChange={(e) =>
                updateIdea(idea.id, e.target.value)
              }
              onPointerDown={(e) => e.stopPropagation()}
              onFocus={() => setSelectedId(idea.id)}
              aria-label="Idea title"
            />

            <div className="mindmap-card-controls">
              <button
                title="Add left branch"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => addIdea(idea.id, "left")}
              >
                ←
              </button>

              <button
                title="Add right branch"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => addIdea(idea.id, "right")}
              >
                →
              </button>

              <button
                title="Add upward branch"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => addIdea(idea.id, "up")}
              >
                ↑
              </button>

              <button
                title="Add downward branch"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => addIdea(idea.id, "down")}
              >
                ↓
              </button>

              {idea.id !== "root" && (
                <button
                  className="delete-idea"
                  title="Delete idea and its children"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => deleteIdea(idea.id)}
                >
                  ×
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {selected && (
        <div className="mindmap-selection">
          Selected idea: <strong>{selected.text || "Untitled"}</strong>
        </div>
      )}
    </section>
  );
}
