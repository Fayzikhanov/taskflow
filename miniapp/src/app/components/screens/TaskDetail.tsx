import { useState, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router";
import { motion } from "motion/react";
import { X, Check, Trash2, Loader2, Plus, Send, AlertTriangle, ArrowUp, Minus, ArrowDown } from "lucide-react";
import { fetchTasks, updateTask, deleteTask, fetchProjects, fetchTeamMembers, fetchSubtasks, createSubtask, updateSubtask, deleteSubtask, fetchComments, createComment, fetchUserRole, fetchMe, fetchAttachments, uploadAttachment, deleteAttachment, type TaskData, type MemberData, type SubtaskData, type CommentData, type AttachmentData } from "../../api";
import { useI18n } from "../../i18n/useI18n";
import { t } from "../../i18n";

const statusOptions = [
  { id: "todo", label: t("task_status.todo"), color: "#6B7280" },
  { id: "in_progress", label: t("task_status.in_progress"), color: "#af88ff" },
  { id: "review", label: t("task_status.review"), color: "#F59E0B" },
  { id: "done", label: t("task_status.done"), color: "#10B981" },
];

const priorityOptions = [
  { id: "urgent", label: t("task_priority.urgent"), color: "#EF4444", Icon: AlertTriangle },
  { id: "high", label: t("task_priority.high"), color: "#F59E0B", Icon: ArrowUp },
  { id: "medium", label: t("task_priority.medium"), color: "#3B82F6", Icon: Minus },
  { id: "low", label: t("task_priority.low"), color: "#10B981", Icon: ArrowDown },
];

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

function TaskDetailContent({ task: initialTask, onClose, onUpdated }: {
  task: TaskData;
  onClose: () => void;
  onUpdated?: () => void;
}) {
  const [task, setTask] = useState<TaskData>(initialTask);
  const [saving, setSaving] = useState(false);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [crModal, setCrModal] = useState(false);
  const [crReason, setCrReason] = useState("");
  const [crSending, setCrSending] = useState(false);
  const [crSuccess, setCrSuccess] = useState("");
  const isAdmin = userRole === "director" || userRole === "admin" || userRole === "owner" || userRole === "leader";
  const isCreator = currentUserId !== null && currentUserId === task.creator_id;
  const canEdit = true;  // All members can edit tasks freely
  const cannotEdit = false;  // Disabled — all can edit

  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description || "");
  const [deadlineDate, setDeadlineDate] = useState(() => {
    if (!task.deadline) return "";
    return new Date(task.deadline).toISOString().split("T")[0];
  });
  const [deadlineTime, setDeadlineTime] = useState(() => {
    if (!task.deadline) return "18:00";
    return new Date(task.deadline).toTimeString().slice(0, 5);
  });

  const titleRef = useRef<HTMLInputElement>(null);
  const saveTimeout = useRef<ReturnType<typeof setTimeout>>();

  const [members, setMembers] = useState<MemberData[]>([]);
  const [showAssigneePicker, setShowAssigneePicker] = useState(false);
  const [showStatusPicker, setShowStatusPicker] = useState(false);
  const [showPriorityPicker, setShowPriorityPicker] = useState(false);

  const [subtasks, setSubtasks] = useState<SubtaskData[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [addingSubtask, setAddingSubtask] = useState(false);

  const [comments, setComments] = useState<CommentData[]>([]);
  const [newComment, setNewComment] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [showCommentsMobile, setShowCommentsMobile] = useState(false);
  const [attachments, setAttachments] = useState<AttachmentData[]>([]);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const commentsEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchProjects().then((projects) => {
      if (projects.length > 0) {
        fetchTeamMembers(initialTask.project_id || projects[0].id).then(setMembers);
      }
    });
    if (initialTask.project_id) {
      fetchUserRole(initialTask.project_id).then(setUserRole).catch(() => setUserRole("member"));
    } else {
      setUserRole("member");
    }
    fetchMe().then(u => setCurrentUserId(u.id)).catch(() => setCurrentUserId(-1));
    fetchSubtasks(initialTask.id).then(setSubtasks).catch(() => {});
    fetchComments(initialTask.id).then(setComments).catch(() => {});
    fetchAttachments(initialTask.id).then(setAttachments).catch(() => {});
    
    // Handle Ctrl+V / Cmd+V paste for images
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            try {
              const att = await uploadAttachment(task.id, file);
              setAttachments(prev => [...prev, att]);
              window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
            } catch {}
          }
        }
      }
    };
    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [initialTask.id]);

  useEffect(() => {
    commentsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [comments.length]);

  const [pendingUpdates, setPendingUpdates] = useState<Record<string, any>>({});
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const isDirty = Object.keys(pendingUpdates).length > 0;

  const handleUpdate = (updates: Record<string, any>) => {
    // Accumulate changes locally, don't send to server yet
    setTask(prev => ({ ...prev, ...updates }));
    setPendingUpdates(prev => ({ ...prev, ...updates }));
    window.Telegram?.WebApp?.HapticFeedback?.impactOccurred("light");
  };

  const handleSaveAndClose = async () => {
    if (!isDirty) { onClose(); return; }
    setSaving(true);
    try {
      const updated = await updateTask(task.id, pendingUpdates);
      setTask(prev => {
        if (!prev) return updated;
        return { ...updated, assignee: updated.assignee || prev.assignee, assignee_id: updated.assignee_id ?? prev.assignee_id };
      });
      setPendingUpdates({});
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
      onUpdated?.();
      onClose();
    } catch {}
    setSaving(false);
  };

  const handleDiscardAndClose = () => {
    setPendingUpdates({});
    onClose();
  };

  const handleCloseAttempt = () => {
    if (isDirty) {
      setShowUnsavedModal(true);
    } else {
      onClose();
    }
  };

  // Track if member has unsaved local changes
  const localChanges: { field: string; oldVal: string; newVal: string; label: string }[] = [];
  if (cannotEdit) {
    if (task.priority !== initialTask.priority) {
      const pLabels: Record<string, string> = { low: t("task_priority.low"), medium: t("task_priority.medium"), high: t("task_priority.high"), urgent: t("task_priority.urgent") };
      localChanges.push({ field: "priority", oldVal: pLabels[initialTask.priority] || initialTask.priority, newVal: pLabels[task.priority] || task.priority, label: t("task.priority") });
    }
    if (task.status !== initialTask.status) {
      const sLabels: Record<string, string> = { todo: t("task_status.todo"), in_progress: t("task_status.in_progress"), review: t("task_status.review"), done: t("task_status.done") };
      localChanges.push({ field: "status", oldVal: sLabels[initialTask.status] || initialTask.status, newVal: sLabels[task.status] || task.status, label: t("task.status") });
    }
    const oldDl = initialTask.deadline ? new Date(initialTask.deadline).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
    const newDl = task.deadline ? new Date(task.deadline).toLocaleDateString("ru-RU") : "—";
    if (oldDl !== newDl) {
      localChanges.push({ field: "deadline", oldVal: oldDl, newVal: newDl, label: t("task.deadline") });
    }
  }
  const hasLocalChanges = localChanges.length > 0;

  const handleSendChangeRequest = async () => {
    // Capture changes at this moment (before any re-renders)
    const changesToSend = [...localChanges];
    if (changesToSend.length === 0) return;
    setCrSending(true);
    try {
      const requests = changesToSend.map(ch => {
        const rawNewVal = ch.field === "priority" ? task.priority
          : ch.field === "deadline" ? (task.deadline || "")
          : ch.field === "status" ? task.status : ch.newVal;
        return createChangeRequest(task.id, {
          field: ch.field,
          new_value: rawNewVal,
          reason: crReason.trim() || undefined,
        });
      });
      await Promise.allSettled(requests);
      // Reset to original
      setTask(prev => ({ ...prev, priority: initialTask.priority, deadline: initialTask.deadline, status: initialTask.status }));
      setCrModal(false);
      setCrReason("");
      setCrSuccess(t("task_detail.request_sent") + " (" + changesToSend.length + ")");
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
      setTimeout(() => setCrSuccess(""), 4000);
    } catch (e: any) {
      setCrSuccess(e.message || t("common.error"));
      setTimeout(() => setCrSuccess(""), 3000);
    }
    setCrSending(false);
  };

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    saveTimeout.current = setTimeout(() => {
      if (val.trim() && val.trim() !== initialTask.title) {
        setPendingUpdates(prev => ({ ...prev, title: val.trim() }));
      }
    }, 300);
  };

  const handleDescChange = (val: string) => {
    setDescription(val);
    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    saveTimeout.current = setTimeout(() => {
      setPendingUpdates(prev => ({ ...prev, description: val.trim() }));
    }, 300);
  };

  const handleDeadlineSave = () => {
    const dl = deadlineDate ? `${deadlineDate}T${deadlineTime || "18:00"}:00` : "";
    handleUpdate({ deadline: dl });
  };

  const handleFinishTask = async () => {
    // t("task_detail.finish_task") — save all pending + status=done immediately
    setSaving(true);
    try {
      const allUpdates = { ...pendingUpdates, status: "done" };
      const updated = await updateTask(task.id, allUpdates);
      setTask(prev => {
        if (!prev) return updated;
        return { ...updated, assignee: updated.assignee || prev.assignee, assignee_id: updated.assignee_id ?? prev.assignee_id };
      });
      setPendingUpdates({});
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
      onUpdated?.();
      onClose();
    } catch {}
    setSaving(false);
  };

  const handleDelete = async () => {
    try {
      await deleteTask(task.id);
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("warning");
      onClose();
    } catch { }
  };

  const handleSendComment = async () => {
    if (!newComment.trim() || sendingComment) return;
    setSendingComment(true);
    try {
      const created = await createComment(task.id, newComment.trim());
      setComments((prev) => [...prev, created]);
      setNewComment("");
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred("light");
    } catch {}
    setSendingComment(false);
  };

  const assigneeName = task.assignee?.name || "";
  const assigneeUsername = task.assignee?.username || "";
  const currentStatus = statusOptions.find(s => s.id === task.status) || statusOptions[0];
  const currentPriority = priorityOptions.find(p => p.id === task.priority) || priorityOptions[2];
  const subtaskProgress = subtasks.length > 0 ? Math.round((subtasks.filter(s => s.completed).length / subtasks.length) * 100) : 0;

  // Chat-style comment panel — render function (NOT a component, to preserve input focus)
  const renderCommentPanel = (className = "") => (
    <div className={`flex flex-col ${className}`}>
      {/* Header */}
      <div className="px-6 py-4 flex items-center justify-between" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <span className="text-sm font-bold flex items-center gap-2" style={{ color: "#dee5ff" }}>
          {t("task.comments")}
        </span>
        {comments.length > 0 && (
          <span className="text-[10px] px-2 py-0.5 rounded-full" style={{ background: "rgba(167,165,255,0.15)", color: "#a7a5ff" }}>
            {comments.length}
          </span>
        )}
      </div>

      {/* Chat history */}
      <div className="flex-1 overflow-y-auto p-6 space-y-5" style={{ WebkitOverflowScrolling: "touch" }}>
        {comments.map((c) => {
          const tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
          const isMe = tgUser && c.user?.telegram_id === tgUser.id;
          return (
            <div key={c.id} className={`flex gap-3 ${isMe ? "flex-row-reverse" : ""}`}>
              {!isMe && (
                <div className="w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center text-[9px] text-white font-bold overflow-hidden" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}>
                  {c.user.avatar_url ? <img src={c.user.avatar_url} className="w-full h-full object-cover" /> : getInitials(c.user.name)}
                </div>
              )}
              <div className={`flex-1 space-y-1 ${isMe ? "text-right" : ""}`}>
                <div className={`flex items-baseline gap-2 ${isMe ? "justify-end" : ""}`}>
                  <span className="text-xs font-bold" style={{ color: isMe ? "#a7a5ff" : "#dee5ff" }}>
                    {isMe ? t("profile.member_you") : c.user.name.split(" ")[0]}
                  </span>
                  <span className="text-[10px]" style={{ color: "rgba(163,170,196,0.5)" }}>
                    {c.created_at && new Date(c.created_at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
                <div
                  className="inline-block text-sm text-left px-4 py-2.5"
                  style={{
                    background: isMe ? "rgba(167,165,255,0.12)" : "rgba(20,31,56,0.8)",
                    border: isMe ? "1px solid rgba(167,165,255,0.2)" : "1px solid rgba(255,255,255,0.05)",
                    borderRadius: isMe ? "1rem 1rem 0 1rem" : "1rem 1rem 1rem 0",
                    color: "#dee5ff",
                    maxWidth: "85%",
                  }}
                >
                  {c.text}
                </div>
              </div>
            </div>
          );
        })}
        {comments.length === 0 && (
          <p className="text-xs text-center py-8" style={{ color: "rgba(163,170,196,0.3)" }}>{t("common.no_data")}</p>
        )}
        <div ref={commentsEndRef} />
      </div>

      {/* Input area */}
      <div className="p-6" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="relative">
          <textarea
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSendComment(); } }}
            placeholder={t("task_detail.write_comment")}
            rows={2}
            className="w-full rounded-2xl p-4 pr-14 text-sm outline-none resize-none"
            style={{ background: "rgba(20,31,56,0.8)", color: "#dee5ff", border: "none" }}
          />
          <button
            onClick={handleSendComment}
            disabled={!newComment.trim() || sendingComment}
            className="absolute right-3 bottom-3 w-8 h-8 rounded-xl flex items-center justify-center transition-all active:scale-95 disabled:opacity-30"
            style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)", color: "#1c00a0" }}
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col lg:h-full lg:max-h-[85vh]">
      {/* Top Toolbar — spans full width */}
      <div className="flex items-center justify-between px-6 lg:px-8 py-5 flex-shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "rgba(167,165,255,0.1)" }}>
            <span className="text-sm" style={{ color: "#a7a5ff" }}>#</span>
          </div>
          <div>
            <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "rgba(163,170,196,0.6)" }}>
              {`#${task.id}`}
            </span>
            {task.creator?.name && (
              <span className="text-[10px] ml-2" style={{ color: "rgba(163,170,196,0.35)" }}>
                Создал: {task.creator.name}{task.created_at ? ` · ${new Date(task.created_at).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}` : ""}
              </span>
            )}
          </div>
          {saving && <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: "#a7a5ff" }} />}
        </div>
        <button onClick={onClose} className="p-2 rounded-full transition-colors" style={{ color: "rgba(163,170,196,0.6)" }}>
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex flex-col lg:flex-row flex-1 min-h-0 overflow-hidden">
      {/* LEFT SIDE — Task details */}
      <div className="flex-1 flex flex-col min-w-0 lg:overflow-hidden" style={{ borderRight: "1px solid rgba(255,255,255,0.06)" }}>

        <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto px-6 lg:px-8 py-6 space-y-6" style={{ WebkitOverflowScrolling: "touch" }}>
          {/* Editable Title — huge Stitch style */}
          <input
            ref={titleRef}
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            className="w-full bg-transparent border-none p-0 text-2xl lg:text-3xl font-extrabold outline-none"
            style={{ fontFamily: "'Manrope', sans-serif", color: "#dee5ff" }}
            placeholder={t("task_detail.title_placeholder")}
          />

          {/* Inline row: Status | Priority | Assignees — Stitch style */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-2">
            {/* Status dropdown */}
            <div className="space-y-1.5 relative">
              <label className="text-xs font-medium uppercase tracking-wider" style={{ color: "rgba(163,170,196,0.5)" }}>{t("task.status")}</label>
              <button
                onClick={() => setShowStatusPicker(!showStatusPicker)}
                className="w-full flex items-center gap-2 px-4 py-3 rounded-xl transition-colors active:scale-[0.98]"
                style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.06)" }}
              >
                <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: currentStatus.color, boxShadow: `0 0 6px ${currentStatus.color}60` }} />
                <span className="text-sm font-medium whitespace-nowrap" style={{ color: "#dee5ff" }}>{currentStatus.label}</span>
                <svg className="w-3.5 h-3.5 ml-auto flex-shrink-0" style={{ color: "rgba(163,170,196,0.4)" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6"/></svg>
              </button>
              {showStatusPicker && (
                <div className="absolute top-full left-0 right-0 mt-1 z-20 rounded-xl py-1 overflow-hidden" style={{ background: "rgba(15,25,48,0.95)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)" }}>
                  {statusOptions.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => { handleUpdate({ status: s.id }); setShowStatusPicker(false); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left transition-colors"
                      style={{ background: task.status === s.id ? "rgba(167,165,255,0.1)" : "transparent" }}
                    >
                      <div className="w-2.5 h-2.5 rounded-full" style={{ background: s.color }} />
                      <span className="text-sm" style={{ color: "#dee5ff" }}>{s.label}</span>
                      {task.status === s.id && <Check className="w-3.5 h-3.5 ml-auto" style={{ color: "#a7a5ff" }} />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Priority dropdown */}
            <div className="space-y-1.5 relative">
              <label className="text-xs font-medium uppercase tracking-wider" style={{ color: "rgba(163,170,196,0.5)" }}>{t("task.priority")}</label>
              <button
                onClick={() => setShowPriorityPicker(!showPriorityPicker)}
                className="w-full flex items-center gap-2 px-4 py-3 rounded-xl transition-colors active:scale-[0.98]"
                style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.06)" }}
              >
                <currentPriority.Icon className="w-4 h-4 flex-shrink-0" style={{ color: currentPriority.color }} />
                <span className="text-sm font-medium whitespace-nowrap" style={{ color: currentPriority.color }}>{currentPriority.label}</span>
                <svg className="w-3.5 h-3.5 ml-auto flex-shrink-0" style={{ color: "rgba(163,170,196,0.4)" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6"/></svg>
              </button>
              {showPriorityPicker && (
                <div className="absolute top-full left-0 right-0 mt-1 z-20 rounded-xl py-1 overflow-hidden" style={{ background: "rgba(15,25,48,0.95)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)" }}>
                  {priorityOptions.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => { handleUpdate({ priority: p.id }); setShowPriorityPicker(false); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left transition-colors"
                      style={{ background: task.priority === p.id ? `${p.color}10` : "transparent" }}
                    >
                      <p.Icon className="w-4 h-4" style={{ color: p.color }} />
                      <span className="text-sm" style={{ color: p.color }}>{p.label}</span>
                      {task.priority === p.id && <Check className="w-3.5 h-3.5 ml-auto" style={{ color: p.color }} />}

                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Assignees — avatar cluster */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium uppercase tracking-wider" style={{ color: "rgba(163,170,196,0.5)" }}>{t("task.assignee")}</label>
              <div className="flex items-center -space-x-2">
                {assigneeName && (
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[10px] text-white font-bold cursor-pointer overflow-hidden"
                    style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)", border: "2px solid rgba(6,14,32,0.8)" }}
                    onClick={() => setShowAssigneePicker(!showAssigneePicker)}
                    title={assigneeName}
                  >
                    {task.assignee?.avatar_url ? <img src={task.assignee.avatar_url} className="w-full h-full object-cover" /> : getInitials(assigneeName)}
                  </div>
                )}
                <button
                  onClick={() => setShowAssigneePicker(!showAssigneePicker)}
                  className="w-9 h-9 rounded-full flex items-center justify-center transition-colors active:scale-95"
                  style={{ background: "rgba(25,37,64,0.8)", border: "2px solid rgba(6,14,32,0.8)", color: "rgba(163,170,196,0.4)" }}
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Assignee picker */}
          {showAssigneePicker && (
            <div className="rounded-xl p-3 space-y-1.5" style={{ background: "rgba(15,25,48,0.9)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <button
                onClick={() => {
                  handleUpdate({ assignee_id: null });
                  setShowAssigneePicker(false);
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-xl transition-all active:scale-[0.98]"
                style={{ background: !task.assignee_id ? "rgba(167,165,255,0.1)" : "transparent" }}
              >
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs" style={{ background: "rgba(255,255,255,0.05)", color: "rgba(163,170,196,0.4)" }}>—</div>
                <span className="text-sm" style={{ color: "rgba(163,170,196,0.6)" }}>{t("create_task.no_one")}</span>
              </button>
              {members.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    setTask((prev) => prev ? { ...prev, assignee_id: m.id, assignee: { id: m.id, name: m.name, username: m.username || "", telegram_id: m.telegram_id } } : prev);
                    handleUpdate({ assignee_id: m.id });
                    setShowAssigneePicker(false);
                  }}
                  className="w-full flex items-center gap-3 p-2.5 rounded-xl transition-all active:scale-[0.98]"
                  style={{ background: task.assignee_id === m.id ? "rgba(167,165,255,0.1)" : "transparent" }}
                >
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-[10px] text-white font-bold overflow-hidden" style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}>
                    {(m as any).avatar_url ? <img src={(m as any).avatar_url} className="w-full h-full object-cover" /> : getInitials(m.name)}
                  </div>
                  <div className="text-left">
                    <div className="text-sm" style={{ color: "#dee5ff" }}>{m.name}</div>
                    {m.username && <div className="text-[10px]" style={{ color: "rgba(163,170,196,0.5)" }}>@{m.username}</div>}
                  </div>
                  {task.assignee_id === m.id && <Check className="w-4 h-4 ml-auto" style={{ color: "#a7a5ff" }} />}
                </button>
              ))}
            </div>
          )}

          {/* Description */}
          <div className="space-y-2">
            <label className="text-xs font-medium uppercase flex items-center gap-2" style={{ color: "rgba(163,170,196,0.6)" }}>
              <span style={{ fontSize: "14px" }}>≡</span> {t("task.description")}
            </label>
            <textarea
              value={description}
              onChange={(e) => handleDescChange(e.target.value)}
              placeholder={t("task_detail.desc_placeholder")}
              rows={3}
              className="w-full rounded-2xl p-4 text-sm leading-relaxed outline-none resize-none"
              style={{ background: "rgba(0,0,0,0.2)", color: "#dee5ff", border: "1px solid rgba(255,255,255,0.06)" }}
            />
          </div>

                    {/* Attachments */}
          <div className="space-y-2">
            <label className="text-xs font-medium uppercase flex items-center gap-2" style={{ color: "rgba(163,170,196,0.6)" }}>
              <span style={{ fontSize: "14px" }}>&#x1F4CE;</span> {t("task.attachments")}
            </label>
            <div className="flex flex-wrap gap-2">
              {attachments.map(att => (
                <div key={att.id} className="relative group">
                  <button onClick={() => setLightboxUrl(att.file_url)} className="cursor-pointer">
                    <img src={att.file_url} alt={att.original_name || att.filename} className="w-20 h-20 object-cover rounded-lg" style={{ border: "1px solid rgba(255,255,255,0.1)" }} />
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        await deleteAttachment(att.id);
                        setAttachments(prev => prev.filter(a => a.id !== att.id));
                        window.Telegram?.WebApp?.HapticFeedback?.impactOccurred("light");
                      } catch {}
                    }}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 active:opacity-100 transition-opacity"
                    style={{ background: "rgba(239,68,68,0.9)", color: "#fff" }}
                  >×</button>
                </div>
              ))}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-20 h-20 rounded-lg flex items-center justify-center text-2xl transition-colors active:scale-95"
                style={{ border: "2px dashed rgba(167,165,255,0.3)", color: "rgba(167,165,255,0.5)" }}
              >+</button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={async (e) => {
                  const files = e.target.files;
                  if (!files) return;
                  for (const file of Array.from(files)) {
                    try {
                      const att = await uploadAttachment(task.id, file);
                      setAttachments(prev => [...prev, att]);
                      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred("light");
                    } catch {}
                  }
                  e.target.value = "";
                }}
              />
            </div>
          </div>
          {/* Checklist — Stitch style */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium uppercase flex items-center gap-2" style={{ color: "rgba(163,170,196,0.6)" }}>
                <span style={{ fontSize: "14px" }}>☑</span> {t("task.subtasks")}
              </label>
              {subtasks.length > 0 && (
                <span className="text-xs font-bold" style={{ color: "#a7a5ff" }}>{subtaskProgress}% {t("task_status.done")}</span>
              )}
            </div>

            {/* Progress bar */}
            {subtasks.length > 0 && (
              <div className="h-2 w-full rounded-full overflow-hidden" style={{ background: "rgba(20,31,56,0.8)" }}>
                <div className="h-full rounded-full transition-all duration-300" style={{
                  width: `${subtaskProgress}%`,
                  background: subtaskProgress === 100 ? "#10B981" : "linear-gradient(to right, #a7a5ff, #645efb)",
                }} />
              </div>
            )}

            {/* Subtask items */}
            <div className="space-y-2">
              {subtasks.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-start gap-3 p-3 rounded-xl group transition-colors"
                  style={{
                    background: sub.completed ? "rgba(255,255,255,0.02)" : "rgba(9,19,40,0.5)",
                    border: sub.completed ? "1px solid rgba(255,255,255,0.03)" : "1px solid rgba(167,165,255,0.1)",
                  }}
                >
                  <button
                    onClick={async () => {
                      const newCompleted = !sub.completed;
                      setSubtasks(prev => prev.map(s => s.id === sub.id ? { ...s, completed: newCompleted } : s));
                      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred("light");
                      await updateSubtask(task.id, sub.id, { completed: newCompleted });
                    }}
                    className="flex-shrink-0 w-5 h-5 rounded mt-0.5 flex items-center justify-center transition-all active:scale-90"
                    style={{
                      border: `2px solid ${sub.completed ? "#10B981" : "rgba(255,255,255,0.15)"}`,
                      background: sub.completed ? "#10B981" : "transparent",
                    }}
                  >
                    {sub.completed && <Check className="w-3 h-3 text-white" />}
                  </button>
                  <span className={`text-sm flex-1 ${sub.completed ? "line-through" : ""}`} style={{ color: sub.completed ? "rgba(163,170,196,0.4)" : "#dee5ff" }}>
                    {sub.title}
                  </span>
                  <button
                    onClick={async () => {
                      setSubtasks(prev => prev.filter(s => s.id !== sub.id));
                      await deleteSubtask(task.id, sub.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 transition-all active:scale-90"
                    style={{ color: "rgba(255,110,132,0.5)" }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            {/* Add subtask */}
            {addingSubtask ? (
              <div className="flex items-center gap-2">
                <input
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === "Enter" && newSubtaskTitle.trim()) {
                      const created = await createSubtask(task.id, newSubtaskTitle.trim());
                      setSubtasks(prev => [...prev, created]);
                      setNewSubtaskTitle("");
                    }
                    if (e.key === "Escape") { setAddingSubtask(false); setNewSubtaskTitle(""); }
                  }}
                  placeholder={t("task_detail.add_subtask")}
                  className="flex-1 px-3 py-2 rounded-lg text-sm outline-none"
                  style={{ background: "rgba(20,31,56,0.8)", color: "#dee5ff", border: "none" }}
                  autoFocus
                />
                <button
                  onClick={async () => {
                    if (!newSubtaskTitle.trim()) return;
                    const created = await createSubtask(task.id, newSubtaskTitle.trim());
                    setSubtasks(prev => [...prev, created]);
                    setNewSubtaskTitle("");
                  }}
                  className="px-3 py-2 rounded-lg text-xs text-white active:scale-95"
                  style={{ background: "linear-gradient(135deg, #a7a5ff, #645efb)" }}
                >
                  +
                </button>
                <button onClick={() => { setAddingSubtask(false); setNewSubtaskTitle(""); }} className="p-1.5 active:scale-95" style={{ color: "rgba(163,170,196,0.5)" }}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setAddingSubtask(true)}
                className="flex items-center gap-2 text-xs font-bold px-3 py-2 rounded-lg transition-colors active:scale-95"
                style={{ color: "#a7a5ff" }}
              >
                <Plus className="w-3.5 h-3.5" /> {t("common.add")}
              </button>
            )}
          </div>

          {/* Deadline */}
          <div className="space-y-2">
            <label className="text-xs font-medium uppercase" style={{ color: "rgba(163,170,196,0.6)" }}>{t("task.deadline")}</label>
            <div className="flex gap-2">
              <input
                type="date"
                value={deadlineDate}
                onChange={(e) => setDeadlineDate(e.target.value)}
                onBlur={handleDeadlineSave}
                className="flex-1 px-3 py-2 rounded-xl text-sm outline-none min-w-0"
                style={{ background: "rgba(20,31,56,0.7)", color: "#dee5ff", border: "1px solid rgba(255,255,255,0.06)", colorScheme: "dark" }}
              />
              <input
                type="time"
                value={deadlineTime}
                onChange={(e) => setDeadlineTime(e.target.value)}
                onBlur={handleDeadlineSave}
                className="w-24 px-3 py-2 rounded-xl text-sm outline-none"
                style={{ background: "rgba(20,31,56,0.7)", color: "#dee5ff", border: "1px solid rgba(255,255,255,0.06)", colorScheme: "dark" }}
              />
            </div>
            {deadlineDate && (
              <button
                onClick={() => { setDeadlineDate(""); setDeadlineTime("18:00"); handleUpdate({ deadline: "" }); }}
                className="text-[10px] ml-1 active:scale-97"
                style={{ color: "rgba(255,110,132,0.6)" }}
              >
                {t("common.delete")}
              </button>
            )}
          </div>






          {/* Mobile: comments toggle */}
          <div className="lg:hidden">
            <button
              onClick={() => setShowCommentsMobile(!showCommentsMobile)}
              className="w-full p-3.5 rounded-xl flex items-center justify-between active:scale-[0.98] transition-all"
              style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.06)" }}
            >
              <div className="flex items-center gap-2">
                <span className="text-sm" style={{ color: "#dee5ff" }}>{t("task.comments")}</span>
                {comments.length > 0 && <span className="text-xs" style={{ color: "rgba(163,170,196,0.5)" }}>({comments.length})</span>}
              </div>
              <span className="text-xs" style={{ color: "#a7a5ff" }}>{showCommentsMobile ? t("common.close") : t("common.open")}</span>
            </button>
            {showCommentsMobile && (
              <div className="mt-2 rounded-xl overflow-hidden" style={{ background: "rgba(9,19,40,0.5)", border: "1px solid rgba(255,255,255,0.06)", maxHeight: "50vh" }}>
                {renderCommentPanel()}
              </div>
            )}
          </div>
        </div>

      </div>

      {/* RIGHT SIDE — Comments panel (desktop) */}
      {renderCommentPanel("hidden lg:flex w-[380px] flex-shrink-0")}
      </div>

      {/* Footer — full width, Stitch style */}
      <div className="flex items-center justify-between px-6 lg:px-8 py-5 flex-shrink-0" style={{ borderTop: "1px solid rgba(255,255,255,0.06)", background: "rgba(0,0,0,0.1)" }}>
        {(isCreator || isAdmin) && (
          <>
          <button onClick={handleDelete} className="flex items-center gap-2 text-sm font-bold px-4 py-2 rounded-xl transition-colors active:scale-95" style={{ color: "rgba(255,110,132,0.7)" }}>
            <Trash2 className="w-4 h-4" /> {t("common.delete")}
          </button>

          </>
        )}
        <div className="flex items-center gap-3">
          <button onClick={handleCloseAttempt} className="px-6 py-2.5 rounded-xl text-sm font-bold transition-colors" style={{ border: "1px solid rgba(255,255,255,0.08)", color: "#dee5ff" }}>
            {t("common.cancel")}
          </button>
          {isDirty ? (
            <button
              onClick={() => setShowUnsavedModal(true)}
              className="px-6 py-2.5 rounded-xl text-sm font-bold transition-all active:scale-95"
              style={{ background: "linear-gradient(to right, #10B981, #059669)", color: "#fff", boxShadow: "0 4px 15px rgba(16,185,129,0.3)" }}
            >
              {t("task_detail.save_and_exit")}
            </button>
          ) : task.status !== "done" ? (
            <button
              onClick={handleFinishTask}
              disabled={saving}
              className="px-6 py-2.5 rounded-xl text-sm font-bold transition-all active:scale-95 disabled:opacity-50"
              style={{ background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#1c00a0", boxShadow: "0 4px 15px rgba(100,94,251,0.3)" }}
            >
              {t("task_detail.finish_task")}
            </button>
          ) : null}
        </div>
      </div>


      {/* Changes confirmation modal */}
      {showUnsavedModal && (() => {
        const statusLabels: Record<string, string> = { todo: t("task_status.todo"), in_progress: t("task_status.in_progress"), review: t("task_status.review"), done: t("task_status.done") };
        const prioLabels: Record<string, string> = { low: t("task_priority.low"), medium: t("task_priority.medium"), high: t("task_priority.high"), urgent: t("task_priority.urgent") };
        const changeItems: { label: string; from: string; to: string }[] = [];
        if (pendingUpdates.title && pendingUpdates.title !== initialTask.title)
          changeItems.push({ label: t("task.title"), from: initialTask.title, to: pendingUpdates.title });
        if (pendingUpdates.description !== undefined && pendingUpdates.description !== (initialTask.description || ""))
          changeItems.push({ label: t("task.description"), from: (initialTask.description || "").slice(0, 30) || "—", to: (pendingUpdates.description || "").slice(0, 30) || "—" });
        if (pendingUpdates.status && pendingUpdates.status !== initialTask.status)
          changeItems.push({ label: t("task.status"), from: statusLabels[initialTask.status] || initialTask.status, to: statusLabels[pendingUpdates.status] || pendingUpdates.status });
        if (pendingUpdates.priority && pendingUpdates.priority !== initialTask.priority)
          changeItems.push({ label: t("task.priority"), from: prioLabels[initialTask.priority] || initialTask.priority, to: prioLabels[pendingUpdates.priority] || pendingUpdates.priority });
        if (pendingUpdates.deadline !== undefined) {
          const oldDl = initialTask.deadline ? new Date(initialTask.deadline).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
          const newDl = pendingUpdates.deadline ? new Date(pendingUpdates.deadline).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
          if (oldDl !== newDl) changeItems.push({ label: t("task.deadline"), from: oldDl, to: newDl });
        }
        if (pendingUpdates.assignee_id !== undefined && pendingUpdates.assignee_id !== initialTask.assignee_id) {
          const oldName = initialTask.assignee?.name || "—";
          const newMember = members.find(m => m.id === pendingUpdates.assignee_id);
          changeItems.push({ label: t("task.assignee"), from: oldName, to: newMember?.name || "—" });
        }
        return (
        <div className="fixed inset-0 z-[80] flex items-center justify-center px-4" style={{ background: "rgba(0,0,0,0.8)", backdropFilter: "blur(4px)" }} onClick={() => setShowUnsavedModal(false)}>
          <div className="w-full max-w-sm p-5 space-y-4 rounded-2xl" onClick={e => e.stopPropagation()}
            style={{ background: "rgba(9,19,40,0.98)", border: "1px solid rgba(16,185,129,0.3)" }}>
            <h3 className="font-semibold text-sm" style={{ color: "#dee5ff" }}>{t("task_detail.save_changes_question")}</h3>
            {changeItems.length > 0 ? (
              <div className="space-y-2">
                {changeItems.map((ch, i) => (
                  <div key={i} className="rounded-xl p-3" style={{ background: "rgba(0,0,0,0.3)" }}>
                    <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: "rgba(163,170,196,0.5)" }}>{ch.label}</div>
                    <div className="flex items-center gap-2 text-sm">
                      <span className="truncate" style={{ color: "rgba(163,170,196,0.5)", maxWidth: "40%" }}>{ch.from}</span>
                      <span style={{ color: "rgba(163,170,196,0.3)" }}>{String.fromCharCode(8594)}</span>
                      <span className="font-medium truncate" style={{ color: "#10B981", maxWidth: "40%" }}>{ch.to}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs" style={{ color: "rgba(163,170,196,0.7)" }}>{t("task_detail.save_changes_question")}</p>
            )}
            <div className="flex gap-2">
              <button onClick={() => { setShowUnsavedModal(false); handleDiscardAndClose(); }}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium"
                style={{ background: "rgba(239,68,68,0.15)", color: "#ff6e84", border: "1px solid rgba(239,68,68,0.2)" }}>
                {t("common.cancel")}
              </button>
              <button onClick={() => { setShowUnsavedModal(false); handleSaveAndClose(); }}
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium disabled:opacity-50"
                style={{ background: "linear-gradient(to right, #10B981, #059669)", color: "#fff" }}>
                {saving ? "..." : t("common.save")}
              </button>
            </div>
          </div>
        </div>
        );
      })()}
      {/* Image lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.9)" }}
          onClick={() => setLightboxUrl(null)}
        >
          <button
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center text-xl"
            style={{ background: "rgba(255,255,255,0.1)", color: "#fff" }}
          >×</button>
          <img
            src={lightboxUrl}
            className="max-w-full max-h-[85vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Success toast */}
      {crSuccess && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] px-5 py-3 rounded-xl text-sm font-medium"
          style={{ background: "rgba(16,185,129,0.9)", color: "#fff", backdropFilter: "blur(8px)", boxShadow: "0 4px 20px rgba(0,0,0,0.3)" }}>
          {crSuccess}
        </div>
      )}

      {/* Change Request Modal */}
      {crModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center px-4" style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }} onClick={() => setCrModal(false)}>
          <div className="w-full max-w-sm p-5 space-y-4 rounded-2xl" style={{ background: "rgba(9,19,40,0.95)", border: "1px solid rgba(245,158,11,0.3)" }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <span className="text-lg">{String.fromCodePoint(0x1F4CB)}</span>
              <h3 className="font-semibold text-sm" style={{ color: "#dee5ff" }}>{t("task_detail.completion_request")}</h3>
            </div>
            {localChanges.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs" style={{ color: "rgba(163,170,196,0.7)" }}>{t("task_detail.completion_request")}</p>
                {localChanges.map((ch, i) => (
                  <div key={i} className="rounded-xl p-3" style={{ background: "rgba(0,0,0,0.3)" }}>
                    <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: "rgba(163,170,196,0.5)" }}>{ch.label}</div>
                    <div className="flex items-center gap-2 text-sm">
                      <span style={{ color: "rgba(163,170,196,0.5)" }}>{ch.oldVal}</span>
                      <span style={{ color: "rgba(163,170,196,0.3)" }}>{String.fromCodePoint(0x2192)}</span>
                      <span className="font-medium" style={{ color: "#F59E0B" }}>{ch.newVal}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs" style={{ color: "rgba(163,170,196,0.7)" }}>{t("task_detail.completion_reason")}</p>
            )}
            <textarea
              value={crReason}
              onChange={(e) => setCrReason(e.target.value)}
              placeholder={t("task_detail.completion_reason")}
              rows={2}
              className="w-full rounded-xl px-3 py-2.5 text-sm outline-none resize-none"
              style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "1px solid rgba(255,255,255,0.08)" }}
            />
            <div className="flex gap-2">
              <button onClick={() => { setCrModal(false); setTask(prev => ({ ...prev, priority: initialTask.priority, deadline: initialTask.deadline, status: initialTask.status })); }}
                className="flex-1 py-2.5 rounded-xl text-sm"
                style={{ background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)" }}>{t("common.cancel")}</button>
              <button onClick={handleSendChangeRequest} disabled={crSending || localChanges.length === 0}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium disabled:opacity-50"
                style={{ background: "linear-gradient(to right, #F59E0B, #F97316)", color: "#fff" }}>
                {crSending ? t("common.saving") : t("task_detail.send_request")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Wrapper — modal on desktop, full page on mobile
export function TaskDetail() {
  useI18n();
  const navigate = useNavigate();
  const { id } = useParams();
  const [task, setTask] = useState<TaskData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    fetchTasks().then((tasks) => {
      const found = tasks.find((t) => t.id === Number(id));
      setTask(found || null);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [id]);

  const handleClose = () => navigate(-1);

  if (loading) {
    return <div className="h-full flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin" style={{ color: "#a7a5ff" }} /></div>;
  }

  if (!task) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4">
        <p style={{ color: "rgba(163,170,196,0.5)" }}>{t("common.no_data")}</p>
        <button onClick={handleClose} className="text-sm" style={{ color: "#a7a5ff" }}>{t("common.back")}</button>
      </div>
    );
  }

  return (
    <>
      {/* Desktop: modal overlay */}
      <div className="hidden lg:block fixed inset-0 z-50">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleClose}
          className="absolute inset-0"
          style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }}
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ type: "spring", stiffness: 400, damping: 30 }}
          className="absolute top-[3%] left-1/2 -translate-x-1/2 w-[1100px] max-w-[92vw] max-h-[90vh] overflow-hidden"
          style={{
            background: "rgba(9, 19, 40, 0.6)",
            backdropFilter: "blur(24px)",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: "2rem",
            boxShadow: "0 25px 50px rgba(0,0,0,0.5), 0 0 30px rgba(78,69,228,0.12)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <TaskDetailContent task={task} onClose={handleClose} />
        </motion.div>
      </div>

      {/* Mobile: fixed full screen overlay */}
      <div className="lg:hidden fixed inset-0 z-50 overflow-y-auto" style={{ background: "#060e20", WebkitOverflowScrolling: "touch" }}>
        <TaskDetailContent task={task} onClose={handleClose} />
      </div>
    </>
  );
}
