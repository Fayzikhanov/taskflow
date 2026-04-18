import { useI18n } from "../../i18n/useI18n";
/**
 * TaskCard — Stitch glass-panel style.
 * Glass background + blur, priority tag, progress bar with gradient, meta icons.
 */
import { useNavigate } from "react-router";
import { Calendar, MessageSquare, GripVertical, MoreVertical, CheckCircle } from "lucide-react";
import type { TaskData } from "../../api";
import { useProject } from "../../useProject";
import { t } from "../../i18n";

const PRIORITY_COLORS: Record<string, string> = {
  urgent: "#EF4444", high: "#F59E0B", medium: "#3B82F6", low: "#10B981",
};
// Priority labels via t()

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

function getRelativeDeadline(deadline: string | null | undefined): { text: string; isOverdue: boolean } {
  if (!deadline) return { text: "", isOverdue: false };
  const dl = new Date(deadline);
  const now = new Date();
  const diff = Math.ceil((dl.getTime() - now.getTime()) / 86400000);
  if (diff < 0) return { text: `${Math.abs(diff)} ${t("common.days_overdue")}`, isOverdue: true };
  if (diff === 0) return { text: t("common.today"), isOverdue: false };
  if (diff === 1) return { text: t("common.tomorrow"), isOverdue: false };
  return { text: new Date(deadline).toLocaleDateString("ru-RU", { day: "numeric", month: "short" }), isOverdue: false };
}

interface TaskCardProps {
  task: TaskData;
  isDragging: boolean;
  isOverCurrent: boolean;
  columnColor: string;
  menuOpen: boolean;
  onMenuToggle: (id: number | null) => void;
  onDelete: (id: number) => void;
}

export function TaskCardStitch({ task, isDragging, isOverCurrent, columnColor, menuOpen, onMenuToggle, onDelete }: TaskCardProps) {
  useI18n();
  const navigate = useNavigate();
  const { currentProject } = useProject();
  const showProject = !currentProject;
  const isDone = task.status === "done";
  const prioColor = PRIORITY_COLORS[task.priority] || PRIORITY_COLORS.medium;
  const prioLabel = t("task_priority." + task.priority).toUpperCase();
  const assigneeName = task.assignee?.name || "";
  const { text: deadlineText, isOverdue } = getRelativeDeadline(task.deadline);

  return (
    <>
      {isOverCurrent && (
        <div className="absolute -top-1.5 left-0 right-0 h-[3px] rounded-full z-10" style={{ background: columnColor }} />
      )}

      <div
        onClick={() => !isDragging && navigate(`/task/${task.id}`)}
        className={`rounded-xl p-5 transition-all relative select-none group ${isDone ? "opacity-50" : ""}`}
        style={{
          background: "rgba(25, 37, 64, 0.55)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          border: isDone ? "1px solid rgba(64,72,93,0.15)" : "1px solid rgba(64,72,93,0.25)",
        }}
        onMouseEnter={(e) => { if (!isDone) e.currentTarget.style.borderColor = "rgba(167,165,255,0.3)"; }}
        onMouseLeave={(e) => { e.currentTarget.style.borderColor = isDone ? "rgba(64,72,93,0.15)" : "rgba(64,72,93,0.25)"; }}
      >
        {/* Row 1: Priority tag + open icon + menu */}
        <div className="flex items-center justify-between mb-3">
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest"
            style={{ background: `${prioColor}20`, color: prioColor }}
          >
            {prioLabel}
          </span>
          <div className="flex items-center gap-1.5">
            {isOverdue && <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: "#EF4444" }} />}
            <button
              onClick={(e) => { e.stopPropagation(); onMenuToggle(menuOpen ? null : task.id); }}
              className="p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
              style={{ color: "rgba(163,170,196,0.5)" }}
              data-menu-trigger={task.id}
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Project tag — only in all-workspace view */}
        {showProject && task.project_name && (
          <div className="mb-2">
            <span className="text-[9px] px-1.5 py-0.5 rounded font-medium" style={{ background: "rgba(167,165,255,0.1)", color: "#a7a5ff" }}>
              {task.project_name}
            </span>
          </div>
        )}

        {/* Title */}
        <h4 className={`text-[14px] font-bold leading-tight mb-4 line-clamp-2 ${isDone ? "line-through" : ""}`}
          style={{ color: isDone ? "rgba(163,170,196,0.5)" : "#dee5ff" }}
        >
          {task.title}
        </h4>

        {/* Progress bar for subtasks — gradient style */}
        {task.subtask_total > 0 && (
          <div className="flex items-center gap-2 mb-4">
            <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(0,0,0,0.3)" }}>
              <div className="h-full rounded-full transition-all" style={{
                width: `${(task.subtask_done / task.subtask_total) * 100}%`,
                background: task.subtask_done === task.subtask_total
                  ? "#10B981"
                  : "linear-gradient(to right, #a7a5ff, #af88ff)",
              }} />
            </div>
            <span className="text-[10px] font-medium" style={{ color: "rgba(163,170,196,0.6)" }}>
              {task.subtask_done}/{task.subtask_total}
            </span>
          </div>
        )}

        {/* Meta row */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {task.comment_count > 0 && (
              <div className="flex items-center gap-1" style={{ color: "rgba(163,170,196,0.5)" }}>
                <MessageSquare className="w-3 h-3" />
                <span className="text-[11px]">{task.comment_count}</span>
              </div>
            )}
            {task.deadline && (
              <div className="flex items-center gap-1" style={{ color: isOverdue ? "#ff6e84" : "rgba(163,170,196,0.5)" }}>
                <Calendar className="w-3 h-3" />
                <span className="text-[11px]">{isDone ? t("task_status.done") : deadlineText}</span>
              </div>
            )}
          </div>

          {/* Assignee avatar */}
          {assigneeName ? (
            <div
              className="w-6 h-6 rounded-full flex items-center justify-center text-[8px] text-white font-bold overflow-hidden"
              style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)", border: "1px solid rgba(167,165,255,0.2)" }}
              title={assigneeName}
            >
              {task.assignee?.avatar_url ? <img src={task.assignee.avatar_url} className="w-full h-full object-cover" /> : getInitials(assigneeName)}
            </div>
          ) : (
            <GripVertical className="w-3.5 h-3.5" style={{ color: "rgba(163,170,196,0.15)" }} />
          )}
        </div>

        {/* Done checkmark */}
        {isDone && (
          <div className="absolute top-3 right-3" style={{ color: "#a7a5ff" }}>
            <CheckCircle className="w-4 h-4" />
          </div>
        )}
      </div>
    </>
  );
}
