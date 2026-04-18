import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";
import { motion, AnimatePresence } from "motion/react";
import { Plus, Loader2, RefreshCw, GripVertical, Calendar, CheckSquare, MessageSquare, MoreVertical, Check, X, Archive, LayoutGrid, List } from "lucide-react";
import { DndProvider, useDrag, useDrop, useDragLayer } from "react-dnd";
import { TouchBackend } from "react-dnd-touch-backend";
import { fetchTasks, updateTask, updateTaskPosition, deleteTask, archiveTask, fetchTeamMembers, fetchUserRole, fetchMe, type TaskData, type MemberData } from "../../api";
import { useProject } from "../../useProject";
import { TaskCardStitch } from "./TaskCardStitch";
import { useI18n } from "../../i18n/useI18n";
import { getFakeTasks, isOnboardingActive } from "../../onboardingData";
import { t } from "../../i18n";


interface Column {
  id: string;
  title: string;
  icon: string;
  cardBg: string;
  cardBorder: string;
  headerBg: string;
  headerText: string;
}

const COLUMNS: Column[] = [
  {
    id: "todo",
    title: "todo",
    icon: "",
    cardBg: "rgba(107, 114, 128, 0.08)",
    cardBorder: "rgba(107, 114, 128, 0.2)",
    headerBg: "rgba(25, 37, 64, 0.5)",
    headerText: "#9CA3AF",
  },
  {
    id: "in_progress",
    title: "in_progress",
    icon: "",
    cardBg: "rgba(59, 130, 246, 0.08)",
    cardBorder: "rgba(59, 130, 246, 0.2)",
    headerBg: "rgba(25, 37, 64, 0.5)",
    headerText: "#60A5FA",
  },
  {
    id: "review",
    title: "review",
    icon: "",
    cardBg: "rgba(245, 158, 11, 0.08)",
    cardBorder: "rgba(245, 158, 11, 0.2)",
    headerBg: "rgba(25, 37, 64, 0.5)",
    headerText: "#FBBF24",
  },
  {
    id: "done",
    title: "done",
    icon: "",
    cardBg: "rgba(16, 185, 129, 0.1)",
    cardBorder: "rgba(16, 185, 129, 0.25)",
    headerBg: "rgba(25, 37, 64, 0.5)",
    headerText: "#34D399",
  },
];

const PRIORITY_COLORS: Record<string, string> = {
  urgent: "#EF4444",
  high: "#F59E0B",
  medium: "#3B82F6",
  low: "#71717A",
};

// Priority labels via t()

function getRelativeDeadline(deadline: string | null | undefined): { text: string; isOverdue: boolean } {
  if (!deadline) return { text: "", isOverdue: false };
  const dl = new Date(deadline);
  const now = new Date();
  const diffMs = dl.getTime() - now.getTime();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return { text: `${Math.abs(diffDays)} ${t("common.days_overdue")}`, isOverdue: true };
  if (diffDays === 0) return { text: t("common.today"), isOverdue: false };
  if (diffDays === 1) return { text: t("common.tomorrow"), isOverdue: false };
  return { text: `${diffDays} ${t("common.days_left")}`, isOverdue: false };
}

function formatDeadlineDate(deadline: string | null | undefined): string {
  if (!deadline) return "";
  const dl = new Date(deadline);
  return dl.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

const TASK_DND_TYPE = "TASK";

interface DragItem {
  id: number;
  status: string;
  index: number;
}

// ========== TaskCard with drag source ==========
function TaskCard({ task, column, index, moveCard, onDelete, menuOpen, onMenuToggle }: {
  task: TaskData;
  column: Column;
  index: number;
  moveCard: (dragId: number, dragStatus: string, hoverStatus: string, hoverIndex: number) => void;
  onDelete: (taskId: number) => void;
  menuOpen: boolean;
  onMenuToggle: (taskId: number | null) => void;
}) {
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const isDone = task.status === "done";
  const { text: deadlineText, isOverdue } = getRelativeDeadline(task.deadline);
  const deadlineDate = formatDeadlineDate(task.deadline);
  const assigneeName = task.assignee?.name || "";
  const prioColor = PRIORITY_COLORS[task.priority] || PRIORITY_COLORS.medium;
  const prioLabel = t("task_priority." + task.priority);

  const [{ isDragging }, drag, preview] = useDrag(() => ({
    type: TASK_DND_TYPE,
    item: (): DragItem => ({ id: task.id, status: task.status, index }),
    collect: (monitor) => ({ isDragging: !!monitor.isDragging() }),
  }), [task.id, task.status, index]);

  // Drop target on each card for reordering
  const [{ isOverCurrent }, drop] = useDrop(() => ({
    accept: TASK_DND_TYPE,
    hover: (item: DragItem, monitor) => {
      if (!ref.current) return;
      const dragId = item.id;
      const dragStatus = item.status;
      const hoverStatus = task.status;
      const hoverIndex = index;

      if (dragId === task.id) return;

      // Get rectangle on screen
      const hoverRect = ref.current.getBoundingClientRect();
      const hoverMiddleY = (hoverRect.bottom - hoverRect.top) / 2;
      const clientOffset = monitor.getClientOffset();
      if (!clientOffset) return;
      const hoverClientY = clientOffset.y - hoverRect.top;

      // Moving within same column
      if (dragStatus === hoverStatus) {
        if (item.index < hoverIndex && hoverClientY < hoverMiddleY) return;
        if (item.index > hoverIndex && hoverClientY > hoverMiddleY) return;
      }

      moveCard(dragId, dragStatus, hoverStatus, hoverIndex);
      item.index = hoverIndex;
      item.status = hoverStatus;
    },
    collect: (monitor) => ({
      isOverCurrent: monitor.isOver({ shallow: true }),
    }),
  }), [task.id, task.status, index, moveCard]);

  drag(drop(ref));

  return (
    <div
      ref={ref}
      className={`relative transition-all cursor-grab active:cursor-grabbing ${isDragging ? "opacity-20 scale-95" : ""}`}
      style={{ WebkitTouchCallout: "none" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <TaskCardStitch
        task={task}
        isDragging={isDragging}
        isOverCurrent={isOverCurrent}
        columnColor={column.headerText}
        menuOpen={menuOpen}
        onMenuToggle={onMenuToggle}
        onDelete={onDelete}
      />
    </div>
  );
}

// ========== Column with drop zone ==========
function ColumnComponent({ column, tasks, moveCard, onAddTask, onDelete, openMenuId, onMenuToggle }: {
  column: Column;
  tasks: TaskData[];
  moveCard: (dragId: number, dragStatus: string, hoverStatus: string, hoverIndex: number) => void;
  onAddTask: (status: string) => void;
  onDelete: (taskId: number) => void;
  openMenuId: number | null;
  onMenuToggle: (taskId: number | null) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const [{ isOver, canDrop }, drop] = useDrop(() => ({
    accept: TASK_DND_TYPE,
    drop: (item: DragItem) => {
      if (item.status !== column.id) {
        moveCard(item.id, item.status, column.id, tasks.length);
        item.status = column.id;
        item.index = tasks.length;
      }
    },
    canDrop: (item: DragItem) => item.status !== column.id || true,
    collect: (monitor) => ({
      isOver: !!monitor.isOver({ shallow: true }),
      canDrop: !!monitor.canDrop(),
    }),
  }), [column.id, tasks.length, moveCard]);

  drop(ref);

  return (
    <div
      className="flex-shrink-0 w-80 flex flex-col rounded-2xl overflow-hidden"
      style={{ maxHeight: "100%", background: "rgba(15,22,40,0.5)", border: "1px solid rgba(255,255,255,0.04)" }}
    >
      {/* Colored header bar */}
      <div className="px-4 py-3" style={{ background: `${column.headerText}18` }}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-1.5 h-5 rounded-full flex-shrink-0" style={{ background: column.headerText }} />
            <h3 className="text-sm font-bold tracking-wide" style={{ fontFamily: "'Manrope', sans-serif", color: column.headerText }}>
              {t("board." + column.id)}
            </h3>
          </div>
          <span
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold"
            style={{ background: `${column.headerText}20`, color: column.headerText }}
          >
            {tasks.length}
          </span>
        </div>
      </div>

      {/* Cards — scrollable area */}
      <div ref={ref} className="flex-1 overflow-y-auto flex flex-col gap-3 p-3 min-h-[60px]">
        {tasks.map((task, idx) => (
          <TaskCard key={task.id} task={task} column={column} index={idx} moveCard={moveCard} onDelete={onDelete} menuOpen={openMenuId === task.id} onMenuToggle={onMenuToggle} useStitch={true} />
        ))}

        {tasks.length === 0 && (
          <div
            className="border-2 border-dashed rounded-xl p-6 flex items-center justify-center transition-colors"
            style={{
              borderColor: isOver && canDrop ? column.headerText : "rgba(64,72,93,0.2)",
              background: isOver && canDrop ? `${column.headerBg}` : "transparent",
            }}
          >
            <p className="text-xs" style={{ color: "rgba(163,170,196,0.5)" }}>
              {isOver && canDrop ? t("board.drop_here") : t("board.no_tasks")}
            </p>
          </div>
        )}

        {/* Add card — right after cards */}
        <button
          onClick={() => onAddTask(column.id)}
          className="w-full flex items-center justify-center gap-2 py-3 border-2 border-dashed rounded-xl transition-all active:scale-[0.98]"
          style={{ borderColor: "rgba(64,72,93,0.2)", color: "rgba(163,170,196,0.5)" }}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = "rgba(167,165,255,0.4)"; e.currentTarget.style.color = "#a7a5ff"; e.currentTarget.style.background = "rgba(167,165,255,0.05)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = "rgba(64,72,93,0.2)"; e.currentTarget.style.color = "rgba(163,170,196,0.5)"; e.currentTarget.style.background = "transparent"; }}
        >
          <Plus className="w-4 h-4" />
          <span className="text-xs font-bold uppercase tracking-wider">{t("board.add_card")}</span>
        </button>
      </div>
    </div>
  );
}

// ========== Custom Drag Preview Layer ==========
function CustomDragLayer({ tasks }: { tasks: TaskData[] }) {
  const { isDragging, item, currentOffset } = useDragLayer((monitor) => ({
    isDragging: monitor.isDragging(),
    item: monitor.getItem() as DragItem | null,
    currentOffset: monitor.getClientOffset(),
  }));

  if (!isDragging || !item || !currentOffset) return null;

  const task = tasks.find((t) => t.id === item.id);
  if (!task) return null;

  const prioColor = PRIORITY_COLORS[task.priority] || PRIORITY_COLORS.medium;
  const prioLabel = t("task_priority." + task.priority);
  const assigneeName = task.assignee?.name || "";
  const col = COLUMNS.find((c) => c.id === item.status) || COLUMNS[0];

  return (
    <div
      style={{
        position: "fixed",
        pointerEvents: "none",
        zIndex: 9999,
        left: 0,
        top: 0,
        width: "100%",
        height: "100%",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: currentOffset.x - 140,
          top: currentOffset.y - 30,
          width: Math.min(280, window.innerWidth * 0.6),
          transform: "rotate(2deg) scale(1.03)",
          opacity: 0.92,
        }}
      >
        <div
          className="rounded-xl p-3.5 relative overflow-hidden shadow-2xl"
          style={{
            background: col.cardBg,
            border: `2px solid var(--color-primary)`,
            backdropFilter: "blur(24px)",
            WebkitBackdropFilter: "blur(24px)",
            boxShadow: "0 20px 40px rgba(0,0,0,0.5), 0 0 20px rgba(99, 102, 241, 0.3)",
          }}
        >
          <div
            className="absolute left-0 top-0 bottom-0 w-1"
            style={{ background: `linear-gradient(to bottom, ${prioColor}, transparent)` }}
          />
          <div className="pl-2 mb-1.5">
            <h3 className="text-sm text-foreground line-clamp-2 leading-snug">{task.title}</h3>
          </div>
          {task.deadline && (
            <div className="pl-2 mb-1.5 flex items-center gap-1 text-xs text-muted-foreground">
              <Calendar className="w-3 h-3" />
              <span>{new Date(task.deadline).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}</span>
            </div>
          )}
          <div className="flex items-center gap-2 pl-2">
            {assigneeName && (
              <div className="flex items-center gap-1">
                <div className="w-5 h-5 rounded-full bg-gradient-primary flex items-center justify-center text-[8px] text-white">
                  {getInitials(assigneeName)}
                </div>
                <span className="text-[10px] text-muted-foreground">{assigneeName}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ========== Board ==========
export function Board() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { currentProject, currentWorkspace, projects } = useProject();
  const isAllView = !currentProject;
  const [tasks, setTasks] = useState<TaskData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const [boardViewMode, setBoardViewMode] = useState<'kanban' | 'list'>('kanban');
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());
  const [userRole, setUserRole] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);

  // Filters
  const [filterAssignees, setFilterAssignees] = useState<Set<number>>(new Set());
  const [filterPriority, setFilterPriority] = useState<string | null>(null);
  const [filterDeadline, setFilterDeadline] = useState<string | null>(null);
  const [showStatusDD, setShowStatusDD] = useState(false);
  const [showPriorityDD, setShowPriorityDD] = useState(false);
  const [showAssigneeDD, setShowAssigneeDD] = useState(false);
  const [filterStatusBoard, setFilterStatusBoard] = useState<string | null>(null);
  const [boardMembers, setBoardMembers] = useState<MemberData[]>([]);

  const toggleAssigneeFilter = (id: number) => {
    setFilterAssignees(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const isAdmin = userRole === "director" || userRole === "admin" || userRole === "owner" || userRole === "leader";
  const canDeleteTask = (task: TaskData) => isAdmin || (currentUserId !== null && currentUserId === task.creator_id);

  const loadTasks = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      if (isOnboardingActive()) {
        setTasks(getFakeTasks() as any[]);
        setLoading(false);
        return;
      }
      if (currentProject?.id) {
        const data = await fetchTasks(currentProject.id);
        setTasks(data);
      } else if (projects.length > 0) {
        // No project selected — load all tasks, filter by current workspace projects
        const data = await fetchTasks();
        const wsProjectIds = new Set(projects.map(p => p.id));
        setTasks(data.filter(tk => tk.project_id && wsProjectIds.has(tk.project_id)));
      } else {
        // Empty workspace
        setTasks([]);
      }
    } catch (e: any) {
      setError(e.message || t("common.error"));
    } finally {
      setLoading(false);
    }
  }, [currentProject?.id, projects]);

  useEffect(() => { loadTasks(); }, [loadTasks]);
  useEffect(() => {
    if (currentProject?.id) fetchUserRole(currentProject.id).then(setUserRole).catch(() => {});
    fetchMe().then(u => setCurrentUserId(u.id)).catch(() => {});
  }, [currentProject?.id]);
  useEffect(() => {
    if (currentProject?.id) {
      fetchTeamMembers(currentProject.id).then(setBoardMembers).catch(() => {});
    } else if (projects.length > 0) {
      // No project selected (workspace view) — load members from all projects, deduplicate
      Promise.all(projects.map(p => fetchTeamMembers(p.id).catch(() => []))).then(results => {
        const map = new Map<number, MemberData>();
        results.flat().forEach(m => { if (!map.has(m.id)) map.set(m.id, m); });
        setBoardMembers(Array.from(map.values()));
      });
    }
  }, [currentProject?.id, projects.length]);

  // Move card between columns and reorder
  const handleDelete = useCallback(async (taskId: number) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("warning");
    try { await deleteTask(taskId); } catch { loadTasks(); }
  }, [loadTasks]);

  const handleArchive = useCallback(async (taskId: number) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
    try { await archiveTask(taskId); } catch { loadTasks(); }
  }, [loadTasks]);

  const moveCard = useCallback((dragId: number, fromStatus: string, toStatus: string, toIndex: number) => {
    setTasks((prev) => {
      const updated = [...prev];
      const dragIdx = updated.findIndex((t) => t.id === dragId);
      if (dragIdx === -1) return prev;

      const [dragged] = updated.splice(dragIdx, 1);
      dragged.status = toStatus;
      if (toStatus === "done") {
        dragged.completed_at = new Date().toISOString();
      } else {
        dragged.completed_at = null;
      }

      // Find the correct insert position among tasks of toStatus
      const tasksInTarget = updated.filter((t) => t.status === toStatus);
      const tasksNotTarget = updated.filter((t) => t.status !== toStatus);

      const clampedIndex = Math.min(toIndex, tasksInTarget.length);
      tasksInTarget.splice(clampedIndex, 0, dragged);

      // Update positions
      tasksInTarget.forEach((t, i) => { t.position = i; });

      return [...tasksNotTarget, ...tasksInTarget];
    });

    window.Telegram?.WebApp?.HapticFeedback?.selectionChanged();
  }, []);

  // Save to server after drag ends (debounced)
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout>>();
  const lastSavedRef = useRef<string>("");

  useEffect(() => {
    const snapshot = JSON.stringify(tasks.map(t => ({ id: t.id, status: t.status, position: t.position })));
    if (snapshot === lastSavedRef.current || tasks.length === 0) return;

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(async () => {
      lastSavedRef.current = snapshot;
      // Save changed tasks
      for (const task of tasks) {
        try {
          await updateTaskPosition(task.id, task.status, task.position);
        } catch { /* retry on next save */ }
      }
    }, 800);
  }, [tasks]);

  // Apply filters
  const filteredTasks = tasks.filter((t) => {
    if (filterStatusBoard && t.status !== filterStatusBoard) return false;
    if (filterAssignees.size > 0 && (!t.assignee_id || !filterAssignees.has(t.assignee_id))) return false;
    if (filterPriority && t.priority !== filterPriority) return false;
    if (filterDeadline === "overdue" && !(t.deadline && new Date(t.deadline) < new Date() && t.status !== "done")) return false;
    if (filterDeadline === "week") {
      if (!t.deadline) return false;
      const dl = new Date(t.deadline);
      const now = new Date();
      const weekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      if (dl > weekEnd || dl < now) return false;
    }
    if (filterDeadline === "today") {
      if (!t.deadline) return false;
      const dl = new Date(t.deadline);
      const now = new Date();
      if (dl.toDateString() !== now.toDateString()) return false;
    }
    return true;
  });

  const hasActiveFilters = filterAssignees.size > 0 || filterPriority !== null || filterDeadline !== null || filterStatusBoard !== null;

  const getTasksByStatus = (status: string) => {
    return filteredTasks.filter((t) => t.status === status).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  };

  // Get unique team members (from tasks + API)
  const teamMembers = new Map<number, { name: string }>();
  tasks.forEach((t) => {
    if (t.assignee) teamMembers.set(t.assignee.id, { name: t.assignee.name });
    if (t.creator) teamMembers.set(t.creator.id, { name: t.creator.name });
  });

  // Also load project members for filter
  const [projectMembers, setProjectMembers] = useState<Array<{id: number; name: string}>>([]);
  useEffect(() => {
    if (!currentProject?.id) return;
    import("../../api").then(({ fetchTeamMembers }) => {
      fetchTeamMembers(currentProject.id).then((members) => {
        setProjectMembers(members.map(m => ({ id: m.id, name: m.name })));
        members.forEach(m => teamMembers.set(m.id, { name: m.name }));
      });
    });
  }, [currentProject?.id]);

  // Merge project members into teamMembers
  projectMembers.forEach(m => { if (!teamMembers.has(m.id)) teamMembers.set(m.id, { name: m.name }); });

  return (
    <DndProvider backend={TouchBackend} options={{ enableMouseEvents: true, delayTouchStart: 150 }}>
      <CustomDragLayer tasks={tasks} />

      {/* Context menu portal */}
      {openMenuId !== null && createPortal(
        <>
          <div className="fixed inset-0 z-[9998]" onClick={() => setOpenMenuId(null)} />
          <div
            className="fixed z-[9999] rounded-xl py-1.5 min-w-[150px]"
            style={{
              background: "#1a1a2e",
              border: "1px solid rgba(255,255,255,0.15)",
              boxShadow: "0 10px 40px rgba(0,0,0,0.9)",
              ...((() => {
                const btn = document.querySelector(`[data-menu-trigger="${openMenuId}"]`);
                if (!btn) return { top: 100, right: 20 };
                const rect = btn.getBoundingClientRect();
                return { top: rect.bottom + 4, left: Math.min(rect.left, window.innerWidth - 160) };
              })()),
            }}
          >
            <button
              onClick={() => { navigate(`/task/${openMenuId}`); setOpenMenuId(null); }}
              className="w-full text-left px-4 py-2.5 text-xs text-white hover:bg-white/10 transition-colors rounded-t-xl"
            >
              {t("common.open")}
            </button>
            {openMenuId && canDeleteTask(tasks.find(t => t.id === openMenuId) || { creator_id: -1 } as TaskData) && (
              <>
                <div className="mx-3 border-t border-white/10" />
                <button
                  onClick={() => { handleArchive(openMenuId); setOpenMenuId(null); }}
                  className="w-full text-left px-4 py-2.5 text-xs hover:bg-white/10 transition-colors flex items-center gap-2"
                  style={{ color: "#a7a5ff" }}
                >
                  <Archive className="w-3.5 h-3.5" />
                  {t("common.archive")}
                </button>
                <div className="mx-3 border-t border-white/10" />
                <button
                  onClick={() => { handleDelete(openMenuId); setOpenMenuId(null); }}
                  className="w-full text-left px-4 py-2.5 text-xs text-red-400 hover:bg-white/10 transition-colors rounded-b-xl"
                >
                  {t("common.delete")}
                </button>
              </>
            )}
          </div>
        </>,
        document.body
      )}

      <div data-tour="page-content" className="h-full flex flex-col">
        <header className="flex-shrink-0 px-4 lg:px-6 pt-4 pb-3">
          {/* Title row */}
          <div className="flex justify-between items-end mb-4">
            <div>
              <h1 className="text-2xl lg:text-3xl font-extrabold" style={{ fontFamily: "'Manrope', sans-serif" }}>
                {currentProject?.name || currentWorkspace?.name || t("board.all_tasks")}
              </h1>
              <p className="text-muted-foreground text-sm mt-0.5">
{(() => {
                  const todo = getTasksByStatus("todo").length;
                  const inProgress = getTasksByStatus("in_progress").length;
                  const review = getTasksByStatus("review").length;
                  const done = getTasksByStatus("done").length;
                  const total = todo + inProgress + review + done;
                  return `${total} ${t("common.tasks")}`;
                })()} · <span className="text-success">{getTasksByStatus("done").length} {t("common.done")}</span>
              </p>
              <div className="h-0.5 w-16 rounded-full mt-2" style={{ background: "linear-gradient(to right, #a7a5ff, #645efb)" }} />
            </div>
            <div className="flex items-center gap-2">
              {/* Kanban / List toggle */}
              <div className="flex rounded-lg overflow-hidden" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(109,117,140,0.15)" }}>
                <button onClick={() => setBoardViewMode('kanban')}
                  className="px-3 py-1.5 text-[11px] font-medium flex items-center gap-1.5 transition-all"
                  style={boardViewMode === 'kanban' ? { background: "rgba(167,165,255,0.15)", color: "#a7a5ff" } : { color: "rgba(163,170,196,0.5)" }}>
                  <LayoutGrid className="w-3.5 h-3.5" /> {t("board.kanban")}
                </button>
                <button onClick={() => setBoardViewMode('list')}
                  className="px-3 py-1.5 text-[11px] font-medium flex items-center gap-1.5 transition-all"
                  style={boardViewMode === 'list' ? { background: "rgba(167,165,255,0.15)", color: "#a7a5ff" } : { color: "rgba(163,170,196,0.5)" }}>
                  <List className="w-3.5 h-3.5" /> {t("board.list")}
                </button>
              </div>
              <button onClick={loadTasks} className="p-2 rounded-lg hover:bg-white/5 text-muted-foreground active:scale-95 transition-all" style={{ background: "rgba(25,37,64,0.5)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            </div>
          </div>

          {/* Filter bar — dropdown pills like ListView */}
          <div data-tour="board-filters" className="flex items-center gap-3 relative flex-wrap">
            {/* Status dropdown */}
            <div className="relative">
              <button
                data-filter="status"
                onClick={() => { setShowStatusDD(!showStatusDD); setShowPriorityDD(false); setShowAssigneeDD(false); }}
                className="flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium flex-shrink-0 transition-all active:scale-95"
                style={{ background: filterStatusBoard ? "rgba(167,165,255,0.12)" : "rgba(20,31,56,0.7)", border: filterStatusBoard ? "1px solid rgba(167,165,255,0.25)" : "1px solid rgba(109,117,140,0.2)" }}
              >
                <span style={{ color: "rgba(163,170,196,0.6)" }}>{t("board.filter_status")}:</span>
                <span className="font-bold" style={{ color: "#a7a5ff" }}>{filterStatusBoard ? COLUMNS.find(c => c.id === filterStatusBoard)?.title || filterStatusBoard : t("common.all")}</span>
                <svg className="w-3 h-3" style={{ color: "rgba(163,170,196,0.4)" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6"/></svg>
              </button>
              {showStatusDD && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowStatusDD(false)} />
                  <div className="fixed left-4 z-[9999] min-w-[180px] rounded-xl py-1 overflow-hidden" style={{ top: (() => { const el = document.querySelector('[data-filter="status"]'); return el ? el.getBoundingClientRect().bottom + 8 : 100; })(), background: "rgba(15,25,48,0.95)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)" }}>
                    <button onClick={() => { setFilterStatusBoard(null); setShowStatusDD(false); }} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-sm" style={{ background: !filterStatusBoard ? "rgba(167,165,255,0.1)" : "transparent", color: "#dee5ff" }}>
                      {t("common.all")} {!filterStatusBoard && <Check className="w-3.5 h-3.5 ml-auto" style={{ color: "#a7a5ff" }} />}
                    </button>
                    {COLUMNS.map((c) => (
                      <button key={c.id} onClick={() => { setFilterStatusBoard(c.id); setShowStatusDD(false); }} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-sm" style={{ background: filterStatusBoard === c.id ? "rgba(167,165,255,0.1)" : "transparent", color: "#dee5ff" }}>
                        <div className="w-2.5 h-2.5 rounded-full" style={{ background: c.headerText }} />
                        {c.title} {filterStatusBoard === c.id && <Check className="w-3.5 h-3.5 ml-auto" style={{ color: "#a7a5ff" }} />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Priority dropdown */}
            <div className="relative">
              <button
                data-filter="priority"
                onClick={() => { setShowPriorityDD(!showPriorityDD); setShowStatusDD(false); setShowAssigneeDD(false); }}
                className="flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium flex-shrink-0 transition-all active:scale-95"
                style={{ background: filterPriority ? "rgba(167,165,255,0.12)" : "rgba(20,31,56,0.7)", border: filterPriority ? "1px solid rgba(167,165,255,0.25)" : "1px solid rgba(109,117,140,0.2)" }}
              >
                <span style={{ color: "rgba(163,170,196,0.6)" }}>{t("board.filter_priority")}:</span>
                <span className="font-bold" style={{ color: filterPriority ? PRIORITY_COLORS[filterPriority] : "#a7a5ff" }}>{filterPriority ? t("task_priority." + filterPriority) : t("common.all")}</span>
                <svg className="w-3 h-3" style={{ color: "rgba(163,170,196,0.4)" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6"/></svg>
              </button>
              {showPriorityDD && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowPriorityDD(false)} />
                  <div className="absolute top-full left-0 mt-2 z-20 min-w-[170px] rounded-xl py-1 overflow-hidden" style={{ background: "rgba(15,25,48,0.95)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)" }}>
                    <button onClick={() => { setFilterPriority(null); setShowPriorityDD(false); }} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-sm" style={{ background: !filterPriority ? "rgba(167,165,255,0.1)" : "transparent", color: "#dee5ff" }}>
                      {t("common.all")} {!filterPriority && <Check className="w-3.5 h-3.5 ml-auto" style={{ color: "#a7a5ff" }} />}
                    </button>
                    {Object.entries(PRIORITY_COLORS).map(([key]) => (
                      <button key={key} onClick={() => { setFilterPriority(key); setShowPriorityDD(false); }} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-sm" style={{ background: filterPriority === key ? `${PRIORITY_COLORS[key]}15` : "transparent", color: "#dee5ff" }}>
                        <div className="w-2.5 h-2.5 rounded-full" style={{ background: PRIORITY_COLORS[key] }} />
                        {t("task_priority." + key)} {filterPriority === key && <Check className="w-3.5 h-3.5 ml-auto" style={{ color: PRIORITY_COLORS[key] }} />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Assignee dropdown */}
            <div className="relative">
              <button
                data-filter="assignee"
                onClick={() => { setShowAssigneeDD(!showAssigneeDD); setShowStatusDD(false); setShowPriorityDD(false); }}
                className="flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium flex-shrink-0 transition-all active:scale-95"
                style={{ background: filterAssignees.size > 0 ? "rgba(167,165,255,0.12)" : "rgba(20,31,56,0.7)", border: filterAssignees.size > 0 ? "1px solid rgba(167,165,255,0.25)" : "1px solid rgba(109,117,140,0.2)" }}
              >
                <span style={{ color: "rgba(163,170,196,0.6)" }}>{t("board.filter_assignee")}:</span>
                <span className="font-bold" style={{ color: "#a7a5ff" }}>
                  {filterAssignees.size > 0 ? (filterAssignees.size === 1 ? (boardMembers.find(m => filterAssignees.has(m.id))?.name.split(" ")[0] || t("board.selected")) : `${filterAssignees.size} ${t("board.people")}`) : t("common.all")}
                </span>
                <svg className="w-3 h-3" style={{ color: "rgba(163,170,196,0.4)" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6"/></svg>
              </button>
              {showAssigneeDD && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowAssigneeDD(false)} />
                  <div className="absolute top-full left-0 mt-2 z-20 min-w-[200px] rounded-xl py-1 overflow-hidden" style={{ background: "rgba(15,25,48,0.95)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)" }}>
                    <button onClick={() => { setFilterAssignees(new Set()); setShowAssigneeDD(false); }} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-sm" style={{ background: filterAssignees.size === 0 ? "rgba(167,165,255,0.1)" : "transparent", color: "#dee5ff" }}>
                      {t("common.all")} {filterAssignees.size === 0 && <Check className="w-3.5 h-3.5 ml-auto" style={{ color: "#a7a5ff" }} />}
                    </button>
                    {boardMembers.map((m) => (
                      <button key={m.id} onClick={() => { toggleAssigneeFilter(m.id); }} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-sm" style={{ background: filterAssignees.has(m.id) ? "rgba(167,165,255,0.1)" : "transparent", color: "#dee5ff" }}>
                        <div className="w-5 h-5 rounded-full flex items-center justify-center text-[8px] text-white font-bold" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}>
                          {getInitials(m.name)}
                        </div>
                        {m.name}
                        {filterAssignees.has(m.id) && <Check className="w-3.5 h-3.5 ml-auto" style={{ color: "#a7a5ff" }} />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Clear */}
            {hasActiveFilters && (
              <button
                onClick={() => { setFilterAssignees(new Set()); setFilterPriority(null); setFilterDeadline(null); setFilterStatusBoard(null); }}
                className="text-xs font-bold active:scale-95"
                style={{ color: "#a7a5ff" }}
              >
                {t("common.reset")}
              </button>
            )}
          </div>
        </header>

        {loading && tasks.length === 0 && (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
          </div>
        )}

        {error && (
          <div className="mx-4 p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-center">
            <p className="text-sm text-destructive mb-2">{error}</p>
            <button onClick={loadTasks} className="text-xs text-primary">{t("common.retry")}</button>
          </div>
        )}

        {(!loading || tasks.length > 0) && boardViewMode === 'kanban' && (
          <div className="flex-1 overflow-x-auto overflow-y-hidden px-4 lg:px-8 pb-4">
            <div data-tour="board-columns" className="flex gap-6 h-full">
              {COLUMNS.map((column) => (
                <ColumnComponent
                  key={column.id}
                  column={column}
                  tasks={getTasksByStatus(column.id)}
                  moveCard={moveCard}
                  onAddTask={(status) => navigate(`/create?status=${status}`)}
                  onDelete={handleDelete}
                  openMenuId={openMenuId}
                  onMenuToggle={setOpenMenuId}
                />
              ))}
            </div>
          </div>
        )}

        {/* List view */}
        {(!loading || tasks.length > 0) && boardViewMode === 'list' && (() => {
          const listTasks = [...filteredTasks];

          const statusSections = [
            { id: "in_progress", label: "in_progress", color: "#60A5FA" },
            { id: "todo", label: "todo", color: "#9CA3AF" },
            { id: "review", label: "review", color: "#FBBF24" },
            { id: "done", label: "done", color: "#34D399" },
          ];
          const prioLabels: Record<string, string> = { urgent: t("task_priority.urgent"), high: t("task_priority.high"), medium: t("task_priority.medium"), low: t("task_priority.low") };
          const prioColors: Record<string, string> = { urgent: "#EF4444", high: "#F59E0B", medium: "#3B82F6", low: "#71717A" };

          const getRelativeDate = (dl: string) => {
            const d = new Date(dl);
            const now = new Date();
            const diffDays = Math.round((d.getTime() - now.getTime()) / 86400000);
            if (diffDays === 0) return { text: t("common.today") + ", " + d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }), overdue: false };
            if (diffDays === 1) return { text: t("common.tomorrow"), overdue: false };
            if (diffDays === -1) return { text: t("common.yesterday"), overdue: true };
            if (diffDays < -1) return { text: Math.abs(diffDays) + " " + t("common.days_ago"), overdue: true };
            return { text: d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" }), overdue: false };
          };

          return (
            <div className="flex-1 overflow-y-auto px-4 lg:px-8 pb-4">
              {statusSections.map((section) => {
                const sectionTasks = listTasks.filter(t => t.status === section.id);
                if (sectionTasks.length === 0) return null;
                const isCollapsed = collapsedSections.has(section.id);
                return (
                  <div key={section.id} className="mb-4">
                    <button
                      onClick={() => setCollapsedSections(prev => { const n = new Set(prev); if (n.has(section.id)) n.delete(section.id); else n.add(section.id); return n; })}
                      className="flex items-center gap-2.5 mb-2 px-1 py-1 transition-all active:scale-[0.98]">
                      <svg className={`w-4 h-4 transition-transform ${isCollapsed ? "-rotate-90" : ""}`} style={{ color: "rgba(163,170,196,0.4)" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6"/></svg>
                      <span className="text-sm font-bold" style={{ color: section.color }}>{t("board_list." + section.id)}</span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg" style={{ background: `${section.color}20`, color: section.color }}>{sectionTasks.length}</span>
                    </button>
                    {!isCollapsed && (
                      <div className="space-y-1.5 ml-1">
                        {sectionTasks.map((task) => {
                          const dl = task.deadline ? getRelativeDate(task.deadline) : null;
                          return (
                            <div key={task.id} onClick={() => navigate(`/task/${task.id}`)}
                              className="flex items-center gap-3 px-4 py-3.5 rounded-xl cursor-pointer transition-all hover:brightness-110 active:scale-[0.99]"
                              style={{ background: "rgba(15,22,40,0.5)", border: "1px solid rgba(255,255,255,0.04)" }}>
                              <div className="w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center"
                                style={{ border: task.status === "done" ? "none" : `2px solid ${section.color}40`, background: task.status === "done" ? section.color : "transparent" }}>
                                {task.status === "done" && <Check className="w-3 h-3 text-white" />}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium truncate" style={{ color: task.status === "done" ? "rgba(163,170,196,0.5)" : "#dee5ff", textDecoration: task.status === "done" ? "line-through" : "none" }}>{task.title}</p>
                                <div className="flex items-center gap-2 mt-0.5">
                                  {dl && <span className="text-[11px] flex items-center gap-1" style={{ color: dl.overdue ? "#EF4444" : "rgba(163,170,196,0.5)" }}><Calendar className="w-3 h-3" />{dl.text}</span>}
                                  {task.comment_count > 0 && <span className="text-[11px] flex items-center gap-0.5" style={{ color: "rgba(163,170,196,0.4)" }}><MessageSquare className="w-3 h-3" />{task.comment_count}</span>}
                                  {task.subtask_total > 0 && <span className="text-[11px] flex items-center gap-0.5" style={{ color: "rgba(163,170,196,0.4)" }}><CheckSquare className="w-3 h-3" />{task.subtask_done}/{task.subtask_total}</span>}
                                </div>
                              </div>
                              {task.assignee?.avatar_url ? (
                                <div className="w-7 h-7 rounded-full overflow-hidden flex-shrink-0"><img src={task.assignee.avatar_url} className="w-full h-full object-cover" /></div>
                              ) : task.assignee ? (
                                <div className="w-7 h-7 rounded-full flex items-center justify-center text-[9px] font-bold flex-shrink-0" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)", color: "#fff" }}>{task.assignee.name.split(" ").map((w: string) => w[0]).join("").slice(0,2)}</div>
                              ) : null}
                              <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg flex-shrink-0" style={{ background: `${prioColors[task.priority]}15`, color: prioColors[task.priority], border: `1px solid ${prioColors[task.priority]}30` }}>{prioLabels[task.priority] || task.priority}</span>
                              <button className="p-1 flex-shrink-0" style={{ color: "rgba(163,170,196,0.3)" }} onClick={(e) => e.stopPropagation()}>
                                <MoreVertical className="w-4 h-4" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}

        <motion.button
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => navigate("/create")}
          data-tour="board-fab" className="fixed bottom-20 right-4 w-14 h-14 rounded-full flex items-center justify-center z-50 active:scale-90 transition-transform"
          style={{
            background: "linear-gradient(135deg, #a7a5ff 0%, #645efb 100%)",
            boxShadow: "0 8px 30px rgba(100,94,251,0.4)",
          }}
        >
          <Plus className="w-6 h-6 text-white" />
        </motion.button>
      </div>



    </DndProvider>
  );
}
