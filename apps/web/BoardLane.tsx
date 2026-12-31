import { useDraggable, useDroppable } from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, GripVertical, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Config } from "../../packages/contracts/config.ts";
import type { Task } from "../../packages/contracts/tasks.ts";
import { IconButton } from "./Controls.tsx";
import { stageLabel } from "./labels.ts";

type Status = Task["status"];
export function Lane({
  status,
  stage,
  folded,
  toggle,
  row,
  children,
  count,
  add,
}: {
  status: Status;
  row: string;
  folded: boolean;
  toggle: () => void;
  stage: Config["columns"][number];
  children: ReactNode;
  count: ReactNode;
  add?: () => void;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({
    disabled: folded,
    id: `${row}:${status}`,
    data: { status, row },
  });
  const stageName = stageLabel(stage, t);
  return (
    <div
      ref={setNodeRef}
      data-folded={folded}
      className={`lane ${isOver ? "over" : ""}`}
    >
      <div className="laneTitle">
        <i style={{ background: stage.color }} />
        {stageName}
        <small>{count}</small>
        <IconButton
          aria-expanded={!folded}
          label={t(folded ? "ui.unfold" : "ui.fold", { name: stageName })}
          onClick={toggle}
        >
          {folded ? <ChevronRight /> : <ChevronLeft />}
        </IconButton>
      </div>
      {!folded && children}
      {!folded && add && (
        <button
          type="button"
          className="quick"
          onClick={add}
          aria-label={t("grid.addTo", { stage: stageName })}
        >
          <Plus /> {t("grid.addTask")}
        </button>
      )}
    </div>
  );
}
export function Card({
  task,
  open,
  locked,
  moveKey,
  children,
}: {
  task: Task;
  open: () => void;
  locked: boolean;
  moveKey: (key: string) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const drag = useDraggable({ id: task.num, disabled: locked });
  const drop = useDroppable({ id: task.num, disabled: drag.isDragging });
  return (
    <div ref={drop.setNodeRef} className={`slot ${drop.isOver ? "over" : ""}`}>
      <div
        ref={drag.setNodeRef}
        className="card"
        style={{ opacity: drag.isDragging ? 0.35 : 1 }}
      >
        <button type="button" className="details" onClick={open}>
          {children}
        </button>
        {!locked && (
          <button
            type="button"
            className="grip"
            id={`grip-${task.num}`}
            aria-label={t("grid.move", { title: task.title })}
            title={t("grid.moveHint")}
            aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
            {...drag.attributes}
            {...drag.listeners}
            aria-describedby="move-help"
            onKeyDown={(event) => {
              if (
                ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
                  event.key,
                )
              ) {
                event.preventDefault();
                moveKey(event.key);
              }
            }}
            onClick={(event) => {
              if (event.detail === 0) open();
            }}
          >
            <GripVertical />
          </button>
        )}
      </div>
    </div>
  );
}
