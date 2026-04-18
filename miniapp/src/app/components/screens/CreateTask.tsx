import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { motion } from "motion/react";
import { X, ChevronDown, AlertTriangle, ArrowUp, Minus, ArrowDown, Users } from "lucide-react";
import { createTask, createCalendarProject, fetchTeamMembers, uploadAttachment, type MemberData, type ProjectData } from "../../api";
import { useProject } from "../../useProject";
import { useI18n } from "../../i18n/useI18n";
import { t } from "../../i18n";

const PRIORITIES = [
  { id: "urgent", label: t("task_priority.urgent"), Icon: AlertTriangle, color: "#EF4444" },
  { id: "high", label: t("task_priority.high"), Icon: ArrowUp, color: "#F59E0B" },
  { id: "medium", label: t("task_priority.medium"), Icon: Minus, color: "#3B82F6" },
  { id: "low", label: t("task_priority.low"), Icon: ArrowDown, color: "#10B981" },
];

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

export function CreateTaskScreen() {
  useI18n();
  const navigate = useNavigate();
  const { projects: wsProjects, currentProject } = useProject();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("medium");
  const [assigneeId, setAssigneeId] = useState<number | null>(null);
  const [deadline, setDeadline] = useState("");
  const [deadlineTime, setDeadlineTime] = useState("18:00");
  const [projectId, setProjectId] = useState<number | null>(null);
  const [showProjectDD, setShowProjectDD] = useState(false);

  const [createMode, setCreateMode] = useState<'task' | 'project'>('task');
  const [members, setMembers] = useState<MemberData[]>([]);
  const [projects, setProjects] = useState<ProjectData[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [taskSubtasks, setTaskSubtasks] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [pendingFiles, setPendingFiles] = useState<{file: File; preview: string}[]>([]);
  const createFileInputRef = useRef<HTMLInputElement>(null);
  // Project-specific states
  const [startDate, setStartDate] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; });
  const [endDate, setEndDate] = useState(() => { const d = new Date(); d.setDate(d.getDate()+7); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; });
  const [subtasks, setSubtasks] = useState<string[]>(["", ""]);
  const [selectedParticipants, setSelectedParticipants] = useState<Set<number>>(new Set());

  // Handle Ctrl+V / Cmd+V paste for images
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = (ev) => {
              setPendingFiles(prev => [...prev, { file, preview: ev.target?.result as string || "" }]);
            };
            reader.readAsDataURL(file);
          }
        }
      }
    };
    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, []);

  useEffect(() => {
    setProjects(wsProjects);
    if (currentProject?.id) {
      setProjectId(currentProject.id);
      fetchTeamMembers(currentProject.id).then(setMembers);
    } else if (wsProjects.length > 0 && !projectId) {
      setProjectId(wsProjects[0].id);
      fetchTeamMembers(wsProjects[0].id).then(setMembers);
    }
  }, [wsProjects]);

  const handleProjectChange = async (pid: number) => {
    setProjectId(pid);
    setAssigneeId(null);
    const m = await fetchTeamMembers(pid);
    setMembers(m);
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      setError(t("create_task.title_placeholder"));
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      let dl: string | undefined;
      if (deadline) {
        dl = `${deadline}T${deadlineTime}:00`;
      }
      const createdTask = await createTask({
        title: title.trim(),
        description: description.trim() || undefined,
        priority,
        assignee_id: assigneeId || undefined,
        deadline: dl,
        project_id: projectId || undefined,
      });
      // Upload pending files
      if (pendingFiles.length > 0 && createdTask?.id) {
        for (const item of pendingFiles) {
          try { await uploadAttachment(createdTask.id, item.file); } catch {}
        }
      }
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
      navigate("/");
    } catch (e: any) {
      setError(e.message || t("create_task.create_error"));
    } finally {
      setSubmitting(false);
    }
  };



  const handleProjectSubmit = async () => {
    if (!title.trim()) { setError(t("project.enter_name")); return; }
    const validSubs = subtasks.filter(s => s.trim());
    if (validSubs.length < 2) { setError(t("create_task.project_min_subtasks")); return; }
    setSubmitting(true); setError("");
    try {
      await createCalendarProject({
        title: title.trim(),
        description: description.trim() || undefined,
        start_date: startDate,
        end_date: endDate,
        project_id: projectId || undefined,
        assignee_id: assigneeId || undefined,
        participant_ids: Array.from(selectedParticipants),
        subtasks: validSubs.map((s, i) => ({ title: s.trim(), position: i })),
      });
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
      navigate("/");
    } catch (e: any) { setError(e.message || t("create_task.create_error")); }
    setSubmitting(false);
  };

  const addSubtask = () => setSubtasks(prev => [...prev, ""]);
  const updateSubtask = (i: number, val: string) => setSubtasks(prev => prev.map((s, j) => j === i ? val : s));
  const removeSubtask = (i: number) => { if (subtasks.length > 2) setSubtasks(prev => prev.filter((_, j) => j !== i)); };
  const allParticipantsSelected = members.length > 0 && members.every(m => selectedParticipants.has(m.id));

  const selectedAssignee = members.find(m => m.id === assigneeId);
  const addTaskSubtask = () => setTaskSubtasks(prev => [...prev, ""]);
  const updateTaskSubtask = (i: number, val: string) => setTaskSubtasks(prev => prev.map((s, j) => j === i ? val : s));
  const removeTaskSubtask = (i: number) => setTaskSubtasks(prev => prev.filter((_, j) => j !== i));
  const selectedProject = projects.find(p => p.id === projectId);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
        className="w-full max-w-2xl flex flex-col overflow-hidden"
        style={{
          background: "rgba(25, 37, 64, 0.6)",
          backdropFilter: "blur(20px)",
          border: "1px solid rgba(222, 229, 255, 0.1)",
          borderRadius: "2rem",
          boxShadow: "0 0 50px rgba(78,69,228,0.15)",
          maxHeight: "90vh",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 lg:px-8 pt-6 lg:pt-8 pb-4 flex justify-between items-center">
          <h1
            className="text-xl lg:text-2xl font-extrabold tracking-tight"
            style={{
              fontFamily: "'Manrope', sans-serif",
              backgroundImage: createMode === 'task' ? "linear-gradient(to right, #a7a5ff, #645efb)" : "linear-gradient(to right, #F59E0B, #F97316)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            {createMode === 'task' ? t("create_task.new_task") : t("project.new_project")}
          </h1>
          <button
            onClick={() => navigate(-1)}
            className="w-10 h-10 flex items-center justify-center rounded-full transition-colors"
            style={{ background: "transparent" }}
          >
            <X className="w-5 h-5 text-muted-foreground hover:text-foreground" />
          </button>
        </div>


        {/* Mode Toggle */}
        <div className="px-6 lg:px-8">
          <div className="flex rounded-lg overflow-hidden mb-1" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(109,117,140,0.15)" }}>
            <button onClick={() => setCreateMode('task')}
              className="flex-1 px-4 py-2.5 text-sm font-medium transition-all"
              style={createMode === 'task' ? { background: "rgba(167,165,255,0.15)", color: "#a7a5ff" } : { color: "rgba(163,170,196,0.5)" }}>
              {t("create_task.task_tab")}
            </button>
            <button onClick={() => setCreateMode('project')}
              className="flex-1 px-4 py-2.5 text-sm font-medium transition-all"
              style={createMode === 'project' ? { background: "rgba(245,158,11,0.15)", color: "#F59E0B" } : { color: "rgba(163,170,196,0.5)" }}>
              {t("create_task.project_tab")}
            </button>
          </div>
        </div>

        {/* Form Content */}
        <div className="px-6 lg:px-8 pb-6 lg:pb-8 space-y-5 overflow-y-auto flex-1" style={{ WebkitOverflowScrolling: "touch" }}>
          {/* Title */}
          <div className="relative group">
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 ml-1" style={{ color: createMode === "project" ? "#F59E0B" : "var(--color-primary)" }}>
              {createMode === "project" ? t("create_task.project_name") : t("create_task.title_placeholder")}
            </label>
            <input
              value={title}
              onChange={(e) => { setTitle(e.target.value); setError(""); }}
              placeholder={t("create_task.project_name_placeholder")}
              className="w-full text-lg font-bold py-3 px-4 rounded-xl outline-none transition-all"
              style={{
                fontFamily: "'Manrope', sans-serif",
                background: "rgba(0,0,0,0.3)",
                color: "#dee5ff",
                border: "none",
              }}
              autoFocus
            />
            <div className="absolute bottom-0 left-0 h-[2px] w-0 group-focus-within:w-full transition-all duration-300" style={{ background: "linear-gradient(to right, #a7a5ff, #645efb)" }} />
          </div>

          {/* Description */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 ml-1" style={{ color: "rgba(163,170,196,0.8)" }}>
              {t("task.description")}
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("create_task.desc_placeholder")}
              rows={2}
              className="w-full py-3 px-4 rounded-xl resize-none outline-none transition-all text-sm"
              style={{
                background: "rgba(0,0,0,0.3)",
                color: "#dee5ff",
                border: "1px solid rgba(255,255,255,0.06)",
              }}
            />
          </div>

          {createMode === 'task' ? (
          <>
          {/* Bento Grid — 2 columns */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Project Selector — dropdown */}
            {projects.length > 0 && (
              <div className="p-4 rounded-2xl flex flex-col gap-2.5 relative"
                style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
                <label className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.6)" }}>{t("create_task.project_label")}</label>
                <button onClick={() => setShowProjectDD(!showProjectDD)}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition-all active:scale-[0.98]"
                  style={{ background: "rgba(0,0,0,0.25)", color: "#dee5ff", border: "1px solid rgba(255,255,255,0.06)" }}>
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full" style={{ background: selectedProject?.color || "#a7a5ff" }} />
                    <span className="font-medium">{selectedProject?.name || t("create_task.select_project")}</span>
                  </div>
                  <svg className={`w-4 h-4 transition-transform ${showProjectDD ? "rotate-180" : ""}`} style={{ color: "rgba(163,170,196,0.4)" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6"/></svg>
                </button>
                {showProjectDD && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setShowProjectDD(false)} />
                    <div className="absolute left-4 right-4 top-[72px] z-20 rounded-xl py-1 max-h-[200px] overflow-y-auto"
                      style={{ background: "rgba(15,25,48,0.97)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)" }}>
                      {(() => {
                        const childrenOf = (pid: number | null) => projects.filter(p => p.parent_id === pid);
                        const flat: Array<typeof projects[0] & { depth: number }> = [];
                        const visit = (pid: number | null, depth: number) => { childrenOf(pid).forEach(c => { flat.push({ ...c, depth }); visit(c.id, depth + 1); }); };
                        visit(null, 0);
                        const inFlat = new Set(flat.map(f => f.id));
                        projects.filter(p => !inFlat.has(p.id)).forEach(p => flat.push({ ...p, depth: 0 }));
                        return flat;
                      })().map(p => (
                        <button key={p.id}
                          onClick={() => { handleProjectChange(p.id); setShowProjectDD(false); }}
                          className="w-full flex items-center gap-2 py-2 text-sm transition-colors hover:bg-white/5"
                          style={{ paddingLeft: `${12 + p.depth * 16}px`, color: projectId === p.id ? "#a7a5ff" : "#dee5ff" }}>
                          {p.depth > 0 && <span className="text-[10px]" style={{ color: "rgba(255,255,255,0.15)" }}>└</span>}
                          <div className="w-2 h-2 rounded-full" style={{ background: p.color || "#a7a5ff" }} />
                          <span className="truncate">{p.name}</span>
                          {projectId === p.id && <span className="ml-auto mr-3 text-xs" style={{ color: "#a7a5ff" }}>✓</span>}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Deadline + Recurrence — combined block */}
            <div
              className="p-4 rounded-2xl flex flex-col gap-3"
              style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}
            >
              <label className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.6)" }}>
                {t("create_task.deadline_label")}
              </label>

              {/* Date (disabled when recurring) + Time (always) */}
              <div className="flex gap-2">
                {recurrenceType === "none" ? (
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg text-sm outline-none min-w-0"
                    style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }}
                  />
                ) : (
                  <div className="flex-1 px-3 py-2 rounded-lg text-sm flex items-center"
                    style={{ background: "rgba(0,0,0,0.15)", color: "rgba(163,170,196,0.3)" }}>
                    
                  </div>
                )}
                <input
                  type="time"
                  value={deadlineTime}
                  onChange={(e) => setDeadlineTime(e.target.value)}
                  className="w-24 px-3 py-2 rounded-lg text-sm outline-none"
                  style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }}
                />
              </div>

              {/* Recurrence type pills */}
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: "none", label: t("create_task.recurrence_none") },
                  { id: "daily", label: t("create_task.recurrence_daily") },
                  { id: "custom", label: t("create_task.recurrence_custom") },
                  { id: "weekly", label: t("create_task.recurrence_weekly") },
                  { id: "monthly", label: t("calendar.month") },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => { setRecurrenceType(opt.id); if (opt.id !== "custom") setRecurrenceDays([]); if (opt.id !== "none") setDeadline(""); }}
                    className="px-2.5 py-1 rounded-lg text-[11px] transition-all active:scale-95"
                    style={recurrenceType === opt.id
                      ? { background: "linear-gradient(to right, #a7a5ff, #645efb)", color: "#fff" }
                      : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Day selector for t("create_task.recurrence_custom") */}
              {recurrenceType === "custom" && (
                <div className="flex gap-1.5">
                  {([t("calendar.mon"),t("calendar.tue"),t("calendar.wed"),t("calendar.thu"),t("calendar.fri"),t("calendar.sat"),t("calendar.sun")] as const).map((day, idx) => (
                    <button
                      key={idx}
                      onClick={() => setRecurrenceDays(prev => prev.includes(idx) ? prev.filter(d => d !== idx) : [...prev, idx])}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold transition-all active:scale-95"
                      style={recurrenceDays.includes(idx)
                        ? { background: "linear-gradient(135deg, #a7a5ff, #645efb)", color: "#fff", border: "2px solid #a7a5ff" }
                        : { background: "rgba(0,0,0,0.2)", color: "rgba(163,170,196,0.5)", border: "2px solid rgba(255,255,255,0.06)" }}
                    >
                      {day}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Priority Picker — icon cards */}
            <div
              className="p-4 rounded-2xl flex flex-col gap-2.5"
              style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}
            >
              <label className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.6)" }}>
                {t("create_task.priority_label")}
              </label>
              <div className="flex gap-2">
                {PRIORITIES.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setPriority(p.id)}
                    className="flex-1 py-2.5 rounded-lg flex flex-col items-center gap-1 transition-all active:scale-95"
                    style={{
                      background: priority === p.id ? `${p.color}20` : "rgba(0,0,0,0.2)",
                      color: priority === p.id ? p.color : "rgba(163,170,196,0.5)",
                      border: priority === p.id ? `1px solid ${p.color}40` : "1px solid transparent",
                    }}
                  >
                    <p.Icon className="w-4 h-4" />
                    <span className="text-[10px] font-bold">{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Assignee Picker */}
            {members.length > 0 && (
              <div
                className="p-4 rounded-2xl flex flex-col gap-2.5"
                style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}
              >
                <label className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.6)" }}>
                  {t("create_task.assignee_label")}
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {/* No assignee */}
                  <button
                    onClick={() => setAssigneeId(null)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-xs transition-all active:scale-95"
                    style={{
                      background: assigneeId === null ? "rgba(167,165,255,0.2)" : "rgba(255,255,255,0.04)",
                      border: assigneeId === null ? "2px solid #a7a5ff" : "2px dashed rgba(255,255,255,0.1)",
                      color: assigneeId === null ? "#a7a5ff" : "rgba(163,170,196,0.4)",
                    }}
                  >
                    —
                  </button>
                  {members.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setAssigneeId(m.id)}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold transition-all active:scale-95"
                      style={{
                        background: assigneeId === m.id ? "linear-gradient(135deg, #a7a5ff, #645efb)" : "rgba(255,255,255,0.05)",
                        border: assigneeId === m.id ? "2px solid #a7a5ff" : "2px solid rgba(20,31,56,0.7)",
                        color: "#fff",
                      }}
                      title={m.name}
                    >
                      {getInitials(m.name)}
                    </button>
                  ))}
                </div>
                {selectedAssignee && (
                  <span className="text-[11px] ml-1" style={{ color: "rgba(222,229,255,0.6)" }}>{selectedAssignee.name}</span>
                )}
              </div>
            )}
          </div>

          {/* Task Subtasks */}
          <div className="p-4 rounded-2xl" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
            <label className="text-[10px] font-bold uppercase tracking-widest mb-2 block" style={{ color: "rgba(163,170,196,0.6)" }}>{t("task.subtasks")}</label>
            {taskSubtasks.map((s, i) => (
              <div key={i} className="flex items-center gap-2 mb-1.5">
                <div className="w-4 h-4 rounded border flex-shrink-0" style={{ border: "1.5px solid rgba(163,170,196,0.3)" }} />
                <input value={s} onChange={(e) => updateTaskSubtask(i, e.target.value)}
                  placeholder={`${t("create_task.project_subtask_placeholder")} ${i + 1}...`}
                  className="flex-1 bg-transparent text-xs outline-none" style={{ color: "#dee5ff" }} />
                <button onClick={() => removeTaskSubtask(i)} className="text-[10px] px-1.5 py-1 rounded active:scale-95" style={{ color: "rgba(255,110,132,0.6)" }}>✕</button>
              </div>
            ))}
            <button onClick={addTaskSubtask} className="text-[11px] px-2 py-1 rounded-lg active:scale-95 mt-1" style={{ color: "#a7a5ff" }}>+ {t("project.add_subtask")}</button>
          </div>

          {/* Attachments */}
          <div className="p-4 rounded-2xl" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
            <label className="text-[10px] font-bold uppercase tracking-widest mb-2 block" style={{ color: "rgba(163,170,196,0.6)" }}>
              {t("task.attachments")}
            </label>
            <div className="flex flex-wrap gap-2">
              {pendingFiles.map((item, i) => (
                <div key={i} className="relative group">
                  <img src={item.preview} className="w-16 h-16 object-cover rounded-lg" style={{ border: "1px solid rgba(255,255,255,0.1)" }} />
                  <button
                    onClick={() => setPendingFiles(prev => prev.filter((_, j) => j !== i))}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 active:opacity-100 transition-opacity"
                    style={{ background: "rgba(239,68,68,0.9)", color: "#fff" }}
                  >×</button>
                </div>
              ))}
              <div className="relative w-16 h-16">
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  style={{ zIndex: 10 }}
                  onChange={(e) => {
                    const files = e.target.files;
                    if (!files || files.length === 0) return;
                    Array.from(files).forEach(file => {
                      const reader = new FileReader();
                      reader.onload = (ev) => {
                        setPendingFiles(prev => [...prev, { file, preview: ev.target?.result as string || "" }]);
                      };
                      reader.readAsDataURL(file);
                    });
                    e.target.value = "";
                  }}
                />
                <div
                  className="w-16 h-16 rounded-lg flex items-center justify-center text-xl pointer-events-none"
                  style={{ border: "2px dashed rgba(167,165,255,0.3)", color: "rgba(167,165,255,0.5)" }}
                >+</div>
              </div>
            </div>
          </div>

          </>
          ) : (
          <>
          {/* Project Bento Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Project Selector */}
            {projects.length > 0 && (
              <div className="p-4 rounded-2xl flex flex-col gap-2.5" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
                <label className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.6)" }}>{t("profile.workspace")}</label>
                <div className="flex flex-wrap gap-1.5">
                  {projects.map((p) => (
                    <button key={p.id} onClick={() => handleProjectChange(p.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium transition-all active:scale-95"
                      style={{ background: projectId === p.id ? "rgba(245,158,11,0.15)" : "rgba(255,255,255,0.04)", color: projectId === p.id ? "#F59E0B" : "rgba(222,229,255,0.6)", border: projectId === p.id ? "1px solid rgba(245,158,11,0.3)" : "1px solid transparent" }}>
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Dates */}
            <div className="p-4 rounded-2xl flex flex-col gap-2.5" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
              <label className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.6)" }}>{t("project.period")}</label>
              <div className="flex gap-2 items-center">
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg text-sm outline-none min-w-0"
                  style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
                <span style={{ color: "rgba(163,170,196,0.4)" }}>—</span>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg text-sm outline-none min-w-0"
                  style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none", colorScheme: "dark" }} />
              </div>
            </div>

            {/* Assignee */}
            {members.length > 0 && (
              <div className="p-4 rounded-2xl flex flex-col gap-2.5" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
                <label className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.6)" }}>{t("create_task.assignee_label")}</label>
                <div className="flex items-center gap-2 flex-wrap">
                  <button onClick={() => setAssigneeId(null)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-xs active:scale-95"
                    style={{ background: assigneeId === null ? "rgba(245,158,11,0.2)" : "rgba(255,255,255,0.04)", border: assigneeId === null ? "2px solid rgba(245,158,11,0.7)" : "2px dashed rgba(255,255,255,0.1)", color: assigneeId === null ? "rgba(245,158,11,0.7)" : "rgba(163,170,196,0.4)" }}>—</button>
                  {members.map((m) => (
                    <button key={m.id} onClick={() => setAssigneeId(m.id)}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold active:scale-95"
                      style={{ background: assigneeId === m.id ? "rgba(245,158,11,0.7)" : "rgba(255,255,255,0.05)", border: assigneeId === m.id ? "2px solid rgba(245,158,11,0.7)" : "2px solid rgba(20,31,56,0.7)", color: "#fff" }}
                      title={m.name}>{getInitials(m.name)}</button>
                  ))}
                </div>
                {selectedAssignee && <span className="text-[11px] ml-1" style={{ color: "rgba(222,229,255,0.6)" }}>{selectedAssignee.name}</span>}
              </div>
            )}
          </div>

          {/* Subtasks */}
          <div className="p-4 rounded-2xl" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
            <label className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(163,170,196,0.6)" }}>{t("create_task.project_subtasks")}</label>
            <div className="space-y-1.5 mt-2.5">
              {subtasks.map((s, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <div className="w-5 h-5 rounded-md flex-shrink-0" style={{ border: "2px solid rgba(163,170,196,0.2)" }} />
                  <input value={s} onChange={(e) => updateSubtask(i, e.target.value)}
                    placeholder={`${t("create_task.project_subtask_placeholder")} ${i + 1}...`}
                    className="flex-1 rounded-lg px-2.5 py-1.5 text-[13px] outline-none"
                    style={{ background: "rgba(0,0,0,0.3)", color: "#dee5ff", border: "none" }} />
                  {subtasks.length > 2 && (
                    <button onClick={() => removeSubtask(i)} className="text-[10px] px-1.5 py-1 rounded active:scale-95" style={{ color: "rgba(255,110,132,0.6)" }}>✕</button>
                  )}
                </div>
              ))}
            </div>
            <button onClick={addSubtask} className="mt-2 text-[11px] px-2 py-1 rounded-lg active:scale-95" style={{ color: "rgba(245,158,11,0.7)" }}>{`+ ${t("project.add_subtask")}`}</button>
          </div>

          {/* Participants */}
          {members.length > 0 && (
            <div className="p-4 rounded-2xl" style={{ background: "rgba(20,31,56,0.7)", border: "1px solid rgba(255,255,255,0.04)" }}>
              <div className="flex items-center justify-between mb-2.5">
                <label className="text-[10px] font-bold uppercase tracking-widest flex items-center gap-1" style={{ color: "rgba(163,170,196,0.6)" }}><Users className="w-3 h-3" /> {t("project.participants_label")}</label>
                <button onClick={() => { if (allParticipantsSelected) setSelectedParticipants(new Set()); else setSelectedParticipants(new Set(members.map(m => m.id))); }}
                  className="text-[10px] px-2 py-0.5 rounded-lg active:scale-95"
                  style={allParticipantsSelected ? { background: "rgba(245,158,11,0.7)", color: "#fff" } : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}>
                  {allParticipantsSelected ? t("project.remove_all") : t("project.select_all")}
                </button>
              </div>
              <div className="flex gap-2 flex-wrap">
                {members.map((m) => (
                  <button key={m.id}
                    onClick={() => setSelectedParticipants(prev => { const n = new Set(prev); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] active:scale-95"
                    style={selectedParticipants.has(m.id) ? { background: "rgba(245,158,11,0.7)", color: "#fff" } : { background: "rgba(25,37,64,0.4)", color: "rgba(163,170,196,0.6)", border: "1px solid rgba(109,117,140,0.2)" }}>
                    <div className="w-4 h-4 rounded-full flex items-center justify-center text-[7px] text-white" style={{ background: "linear-gradient(135deg, #F59E0B, #F97316)" }}>{getInitials(m.name)}</div>
                    {m.name.split(" ")[0]}
                  </button>
                ))}
              </div>
            </div>
          )}
          </>
          )}

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 text-sm px-1" style={{ color: "#ff6e84" }}>
              <span>⚠</span> {error}
            </div>
          )}

          {/* Action Footer */}
          <div className="flex items-center justify-end gap-3 pt-4">
            <button
              onClick={() => navigate(-1)}
              className="px-6 py-3 text-sm font-bold uppercase tracking-wider transition-colors"
              style={{ color: "rgba(163,170,196,0.6)" }}
            >
              {t("common.cancel").toUpperCase()}
            </button>
            <button
              onClick={createMode === 'task' ? handleSubmit : handleProjectSubmit}
              disabled={submitting || !title.trim()}
              className="px-8 py-3 rounded-xl text-sm font-bold uppercase tracking-wider transition-all active:scale-95 disabled:opacity-40"
              style={createMode === 'task' ? {
                background: "linear-gradient(to right, #a7a5ff, #645efb)",
                color: "#1c00a0",
                boxShadow: "0 4px 15px rgba(100,94,251,0.3)",
              } : {
                background: "rgba(245,158,11,0.7)",
                color: "#fff",
                boxShadow: "0 4px 15px rgba(245,158,11,0.3)",
              }}
            >
              {submitting ? t("common.creating") : (createMode === 'task' ? t("task.create") : t("project.create_project"))}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
