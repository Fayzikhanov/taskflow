/**
 * API client for TaskFlow backend.
 * Sends Telegram initData for auth and user identification.
 */

const API_BASE = "/taskflow/api";

function getTelegramUser() {
  const tg = window.Telegram?.WebApp;
  return tg?.initDataUnsafe?.user;
}

function getInitData(): string {
  return window.Telegram?.WebApp?.initData || "";
}

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const user = getTelegramUser();
  const separator = path.includes("?") ? "&" : "?";
  const url = user
    ? `${API_BASE}${path}${separator}telegram_id=${user.id}`
    : `${API_BASE}${path}`;

  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Init-Data": getInitData(),
      ...options?.headers,
    },
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }

  return res.json();
}

// === Tasks ===

export interface TaskData {
  id: number;
  title: string;
  description?: string;
  status: string;
  priority: string;
  creator_id: number;
  assignee_id?: number;
  assignee?: {
    id: number;
    name: string;
    username?: string;
    telegram_id: number;
  avatar_url?: string;
  };
  creator?: {
    id: number;
    name: string;
    username?: string;
    avatar_url?: string;
  };
  deadline?: string;
  completed_at?: string;
  position: number;
  project_id: number;
  project_name?: string;
  tags: string[];
  subtask_total: number;
  subtask_done: number;
  comment_count: number;
  created_at: string;
  onboarding_completed?: boolean;
  updated_at?: string;
  deleted_at?: string;
  archived_at?: string;
  bin_status?: string;
}

export async function fetchTasks(projectId?: number, status?: string): Promise<TaskData[]> {
  let path = "/tasks";
  const params: string[] = [];
  if (projectId) params.push(`project_id=${projectId}`);
  if (status) params.push(`status=${status}`);
  if (params.length) path += `?${params.join("&")}`;

  const data = await apiFetch<{ tasks: TaskData[] }>(path);
  return data.tasks;
}

export async function createTask(task: {
  title: string;
  description?: string;
  priority?: string;
  assignee_id?: number;
  deadline?: string;
  project_id?: number;
}): Promise<TaskData> {
  return apiFetch<TaskData>("/tasks", {
    method: "POST",
    body: JSON.stringify(task),
  });
}

export async function updateTask(
  taskId: number,
  updates: {
    title?: string;
    description?: string;
    status?: string;
    priority?: string;
    assignee_id?: number;
    deadline?: string;
  }
): Promise<TaskData> {
  return apiFetch<TaskData>(`/tasks/${taskId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export async function updateTaskPosition(
  taskId: number,
  status: string,
  position: number
): Promise<void> {
  await apiFetch(`/tasks/${taskId}/position`, {
    method: "PATCH",
    body: JSON.stringify({ status, position }),
  });
}

export async function deleteTask(taskId: number): Promise<void> {
  await apiFetch(`/tasks/${taskId}`, { method: "DELETE" });
}

// === Projects ===

export interface ProjectData {
  id: number;
  name: string;
  color: string;
  parent_id: number | null;
  task_count: number;
  done_count: number;
  member_count: number;
  workspace_id: number | null;
}

export async function fetchProjects(): Promise<ProjectData[]> {
  const data = await apiFetch<{ projects: ProjectData[] }>("/projects");
  return data.projects;
}


export interface ProjectTreeNode {
  id: number;
  name: string;
  color: string;
  parent_id: number | null;
  task_count: number;
  done_count: number;
  member_count: number;
  workspace_id: number | null;
  children: ProjectTreeNode[];
}

export async function fetchProjectTree(): Promise<ProjectTreeNode[]> {
  const data = await apiFetch<{ tree: ProjectTreeNode[] }>("/projects/tree");
  return data.tree;
}


export async function createProject(data: { name: string; parent_id?: number | null; color?: string; workspace_id?: number }): Promise<ProjectData> {
  return apiFetch<ProjectData>('/projects', { method: 'POST', body: JSON.stringify(data) });
}
export async function fetchProjectStats(projectId: number) {
  return apiFetch<{
    total: number;
    todo: number;
    in_progress: number;
    review: number;
    done: number;
    overdue: number;
  }>(`/projects/${projectId}/stats`);
}

// === Team ===

export interface MemberData {
  id: number;
  telegram_id: number;
  avatar_url?: string;
  name: string;
  username?: string;
  role: string;
  effective_role?: string;
  is_workspace_owner?: boolean;
  tasks_assigned: number;
  tasks_completed: number;
  tasks_in_progress: number;
  tasks_review: number;
  tasks_overdue: number;
}

export async function fetchTeamMembers(projectId: number): Promise<MemberData[]> {
  const data = await apiFetch<{ members: MemberData[] }>(`/projects/${projectId}/members`);
  return data.members;
}

// === Analytics ===

export interface MemberStats {
  id: number;
  name: string;
  username?: string;
  assigned: number;
  completed: number;
  overdue: number;
  rate: number;
}

export interface AnalyticsData {
  total: number;
  completed: number;
  in_progress: number;
  overdue: number;
  status_counts: Record<string, number>;
  members: MemberStats[];
}

export async function fetchAnalytics(projectId?: number): Promise<AnalyticsData> {
  let path = "/analytics";
  if (projectId) path += `?project_id=${projectId}`;
  return apiFetch<AnalyticsData>(path);
}

export interface WorkspaceAnalytics {
  workspace_name: string;
  project_count: number;
  total_tasks: number;
  completed_tasks: number;
  overdue_tasks: number;
  overall_rate: number;
  projects: {
    id: number;
    name: string;
    color: string;
    total: number;
    completed: number;
    overdue: number;
    rate: number;
    member_count: number;
    status: string;
  }[];
  attention: { name: string; username?: string; overdue_count: number }[];
}

export async function fetchWorkspaceAnalytics(workspaceId?: number): Promise<WorkspaceAnalytics> {
  const q = workspaceId ? `?workspace_id=${workspaceId}` : "";
  return apiFetch<WorkspaceAnalytics>(`/analytics/workspace${q}`);
}

// === User ===

export interface UserData {
  id: number;
  telegram_id: number;
  avatar_url?: string;
  username?: string;
  full_name: string;
  language: string;
  plan: string;
  created_at: string;
  onboarding_completed?: boolean;
}

export async function fetchMe(): Promise<UserData> {
  return apiFetch<UserData>("/me");
}

export async function completeOnboarding(): Promise<{ ok: boolean }> {
  return apiFetch("/me/onboarding", { method: "PATCH" });
}

// === Workspace management ===

export interface WorkspaceData {
  id: number;
  name: string;
  owner_id: number;
  plan: string;
  invite_code: string;
  project_count: number;
  role: string;
}

export async function fetchWorkspaces(): Promise<WorkspaceData[]> {
  const user = getTelegramUser();
  if (!user) return [];
  const data = await apiFetch<{ workspaces: WorkspaceData[] }>('/workspaces?telegram_id=' + user.id);
  return data.workspaces || [];
}


export async function createWorkspace(name: string): Promise<WorkspaceData> {
  return apiFetch('/workspaces', { method: 'POST', body: JSON.stringify({ name }) });
}

export async function joinWorkspaceByCode(inviteCode: string): Promise<{ joined: boolean; workspace: { id: number; name: string } }> {
  return apiFetch(`/workspaces/join/${inviteCode}`, { method: 'POST' });
}

export async function renameWorkspace(workspaceId: number, name: string): Promise<void> {
  await apiFetch(`/workspaces/${workspaceId}`, { method: "PATCH", body: JSON.stringify({ name }) });
}

export async function changeWorkspaceMemberRole(workspaceId: number, userId: number, role: string): Promise<void> {
  await apiFetch(`/workspaces/${workspaceId}/members/${userId}/role`, { method: "PATCH", body: JSON.stringify({ role }) });
}

export async function removeWorkspaceMember(workspaceId: number, userId: number): Promise<void> {
  await apiFetch(`/workspaces/${workspaceId}/members/${userId}`, { method: "DELETE" });
}

export async function fetchWorkspaceMembers(workspaceId: number): Promise<MemberData[]> {
  const data = await apiFetch<{ members: MemberData[] }>(`/workspaces/${workspaceId}/members`);
  return data.members;
}

// === Project team management ===

export async function changeProjectMemberRole(projectId: number, userId: number, role: string): Promise<void> {
  // Uses existing team endpoint via projects API
  await apiFetch(`/projects/${projectId}/members/${userId}/role`, { method: "PATCH", body: JSON.stringify({ role }) });
}

export async function removeProjectMember(projectId: number, userId: number): Promise<void> {
  await apiFetch(`/projects/${projectId}/members/${userId}`, { method: "DELETE" });
}

// === Schedule ===

export interface ScheduleData {
  project_id: number;
  work_days: number[];
  work_start: string;
  work_end: string;
  morning_notify: boolean;
  evening_notify: boolean;
  deadline_notify: boolean;
  event_remind: boolean;
}

export async function fetchSchedule(projectId: number): Promise<ScheduleData> {
  return apiFetch<ScheduleData>(`/projects/${projectId}/schedule`);
}

export async function updateSchedule(projectId: number, updates: Partial<ScheduleData>): Promise<ScheduleData> {
  return apiFetch<ScheduleData>(`/projects/${projectId}/schedule`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

// === Comments ===

export interface CommentData {
  id: number;
  text: string;
  user: { id: number; name: string; username?: string; avatar_url?: string };
  created_at: string;
  onboarding_completed?: boolean;
}

export async function fetchComments(taskId: number): Promise<CommentData[]> {
  const data = await apiFetch<{ comments: CommentData[] }>(`/tasks/${taskId}/comments`);
  return data.comments;
}

export async function createComment(taskId: number, text: string): Promise<CommentData> {
  return apiFetch<CommentData>(`/tasks/${taskId}/comments`, {
    method: "POST",
    body: JSON.stringify({ text }),
  });
}

export async function deleteComment(taskId: number, commentId: number): Promise<void> {
  await apiFetch(`/tasks/${taskId}/comments/${commentId}`, { method: "DELETE" });
}

// === Events ===

export interface EventData {
  id: number;
  project_id: number;
  title: string;
  description?: string;
  start_at: string;
  end_at: string;
  creator_id: number;
  color: string;
  remind_before: number;
  notify_at_start: boolean;
  participants: { id: number; name: string; username?: string }[];
  created_at: string;
  onboarding_completed?: boolean;
  recurrence_rule?: string;
  recurrence_parent_id?: number;
  is_recurrence_template?: boolean;
  recurrence_end_date?: string;
}

export async function fetchEvents(projectId?: number, start?: string, end?: string): Promise<EventData[]> {
  const params: string[] = [];
  if (projectId) params.push(`project_id=${projectId}`);
  if (start) params.push(`start=${start}`);
  if (end) params.push(`end=${end}`);
  const path = `/events${params.length ? "?" + params.join("&") : ""}`;
  const data = await apiFetch<{ events: EventData[] }>(path);
  return data.events;
}

export async function createEvent(event: {
  title: string;
  description?: string;
  start_at: string;
  end_at: string;
  project_id: number;
  color?: string;
  remind_before?: number;
  participant_ids?: number[];
  recurrence_rule?: string;
  recurrence_end_date?: string;
}): Promise<EventData> {
  return apiFetch<EventData>("/events", {
    method: "POST",
    body: JSON.stringify(event),
  });
}

export async function updateEvent(eventId: number, updates: {
  title?: string;
  description?: string;
  start_at?: string;
  end_at?: string;
  color?: string;
  remind_before?: number;
  participant_ids?: number[];
}): Promise<EventData> {
  return apiFetch<EventData>(`/events/${eventId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export async function deleteEvent(eventId: number, deleteMode?: string): Promise<void> {
  let path = `/events/${eventId}`;
  if (deleteMode) path += `?delete_mode=${deleteMode}`;
  await apiFetch(path, { method: "DELETE" });
}

// === Subtasks ===

export interface SubtaskData {
  id: number;
  title: string;
  completed: boolean;
  position: number;
}

export async function fetchSubtasks(taskId: number): Promise<SubtaskData[]> {
  const data = await apiFetch<{ subtasks: SubtaskData[] }>(`/tasks/${taskId}/subtasks`);
  return data.subtasks;
}

export async function createSubtask(taskId: number, title: string): Promise<SubtaskData> {
  return apiFetch<SubtaskData>(`/tasks/${taskId}/subtasks`, {
    method: "POST",
    body: JSON.stringify({ title }),
  });
}

export async function updateSubtask(taskId: number, subtaskId: number, updates: { title?: string; completed?: boolean }): Promise<SubtaskData> {
  return apiFetch<SubtaskData>(`/tasks/${taskId}/subtasks/${subtaskId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export async function deleteSubtask(taskId: number, subtaskId: number): Promise<void> {
  await apiFetch(`/tasks/${taskId}/subtasks/${subtaskId}`, { method: "DELETE" });
}


// === Calendar Projects ===

export interface CalendarProjectSubtaskData {
  id: number;
  title: string;
  completed: boolean;
  position: number;
}

export interface CalendarProjectData {
  id: number;
  project_id: number;
  title: string;
  description?: string;
  start_date: string;
  end_date: string;
  creator_id: number;
  assignee_id?: number;
  status: string;
  participants: { id: number; name: string; username?: string }[];
  subtasks: CalendarProjectSubtaskData[];
  subtask_total: number;
  subtask_done: number;
  created_at: string;
  onboarding_completed?: boolean;
}

export async function fetchCalendarProjects(projectId?: number, start?: string, end?: string): Promise<CalendarProjectData[]> {
  const params: string[] = [];
  if (projectId) params.push(`project_id=${projectId}`);
  if (start) params.push(`start=${start}`);
  if (end) params.push(`end=${end}`);
  const path = `/calendar-projects${params.length ? "?" + params.join("&") : ""}`;
  const data = await apiFetch<{ calendar_projects: CalendarProjectData[] }>(path);
  return data.calendar_projects;
}

export async function createCalendarProject(cp: {
  title: string;
  description?: string;
  start_date: string;
  end_date: string;
  project_id: number;
  assignee_id?: number;
  participant_ids?: number[];
  subtasks: { title: string; completed?: boolean; position?: number }[];
}): Promise<CalendarProjectData> {
  return apiFetch<CalendarProjectData>("/calendar-projects", {
    method: "POST",
    body: JSON.stringify(cp),
  });
}

export async function updateCalendarProject(cpId: number, updates: {
  title?: string;
  description?: string;
  start_date?: string;
  end_date?: string;
  assignee_id?: number;
  status?: string;
  participant_ids?: number[];
  subtasks?: { id?: number; title: string; completed?: boolean; position?: number }[];
}): Promise<CalendarProjectData> {
  return apiFetch<CalendarProjectData>(`/calendar-projects/${cpId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export async function deleteCalendarProject(cpId: number): Promise<void> {
  await apiFetch(`/calendar-projects/${cpId}`, { method: "DELETE" });
}

export async function toggleCalendarProjectSubtask(cpId: number, subtaskId: number): Promise<{ id: number; completed: boolean; parent_status: string }> {
  return apiFetch(`/calendar-projects/${cpId}/subtasks/${subtaskId}`, { method: "PATCH" });
}


// === Change Requests ===

export interface ChangeRequestData {
  id: number;
  task_id: number;
  task_title: string;
  requester_id: number;
  requester_name: string;
  field: string;
  field_label: string;
  old_value: string | null;
  new_value: string;
  reason: string | null;
  status: string;
  created_at: string;
  onboarding_completed?: boolean;
}

export async function createChangeRequest(taskId: number, data: {
  field: string;
  new_value: string;
  reason?: string;
}): Promise<ChangeRequestData> {
  return apiFetch<ChangeRequestData>(`/tasks/${taskId}/change-request`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function fetchPendingRequests(projectId?: number): Promise<ChangeRequestData[]> {
  let path = "/change-requests/pending";
  if (projectId) path += `?project_id=${projectId}`;
  const data = await apiFetch<{ change_requests: ChangeRequestData[] }>(path);
  return data.change_requests;
}

export async function approveChangeRequest(crId: number): Promise<void> {
  await apiFetch(`/change-requests/${crId}/approve`, { method: "PATCH" });
}

export async function rejectChangeRequest(crId: number): Promise<void> {
  await apiFetch(`/change-requests/${crId}/reject`, { method: "PATCH" });
}

export async function fetchUserRole(projectId: number): Promise<string> {
  const data = await apiFetch<{ role: string }>(`/projects/${projectId}/my-role`);
  return data.role;
}

// === Trash / Soft Delete ===

export async function fetchDeletedTasks(projectId?: number): Promise<TaskData[]> {
  let path = "/tasks/deleted";
  if (projectId) path += `?project_id=${projectId}`;
  const data = await apiFetch<{ tasks: TaskData[] }>(path);
  return data.tasks;
}

export async function restoreTask(taskId: number): Promise<void> {
  await apiFetch(`/tasks/${taskId}/restore`, { method: "PATCH" });
}

export async function permanentDeleteTask(taskId: number): Promise<void> {
  await apiFetch(`/tasks/${taskId}/permanent`, { method: "DELETE" });
}

// === Archive ===

export async function archiveTask(taskId: number): Promise<void> {
  await apiFetch(`/tasks/${taskId}/archive`, { method: "POST" });
}

export async function unarchiveTask(taskId: number): Promise<void> {
  await apiFetch(`/tasks/${taskId}/unarchive`, { method: "PATCH" });
}

export async function fetchBinTasks(projectId?: number): Promise<TaskData[]> {
  let path = "/tasks/bin";
  if (projectId) path += `?project_id=${projectId}`;
  const data = await apiFetch<{ tasks: TaskData[] }>(path);
  return data.tasks;
}


// === Detailed Analytics ===

export interface DetailedAnalytics {
  period: { start: string; end: string };
  summary: {
    total: number; completed: number; in_progress: number;
    overdue: number; todo: number; review?: number; completion_rate: number;
  };
  by_priority: Record<string, { total: number; completed: number; overdue: number }>;
  by_member: {
    id: number; name: string; avatar_url?: string;
    total: number; completed: number; overdue: number; in_progress: number;
    completion_rate: number; avg_completion_days: number;
  }[];
  by_day: { date: string; created: number; completed: number }[];
  events_count: number;
  projects_count: number;
}

export async function fetchDetailedAnalytics(params: {
  project_id?: number; start?: string; end?: string;
  assignee_id?: number; priority?: string;
}): Promise<DetailedAnalytics> {
  const query = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${v}`).join("&");
  return apiFetch<DetailedAnalytics>(`/analytics/detailed${query ? "?" + query : ""}`);
}

export async function fetchHighestRole(workspaceId?: number): Promise<string> {
  const query = workspaceId ? `?workspace_id=${workspaceId}` : "";
  const data = await apiFetch<{ role: string; role_label?: string }>(`/my-highest-role${query}`);
  return data.role;
}

export async function fetchUserRoleInProject(projectId: number): Promise<{ role: string; role_label: string }> {
  return apiFetch<{ role: string; role_label: string }>(`/projects/${projectId}/my-role`);
}

export async function changeWorkspaceRole(userId: number, role: string): Promise<void> {
  await apiFetch(`/workspace/members/${userId}/role`, { method: "PATCH", body: JSON.stringify({ role }) });
}

// === Audit Logs ===

export interface AuditLogEntry {
  id: number;
  action: string;
  action_label: string;
  user_name: string;
  user_avatar?: string;
  target_user_name?: string;
  project_name?: string;
  details?: string;
  created_at: string;
  onboarding_completed?: boolean;
}

export async function fetchAuditLogs(params?: {
  start?: string; end?: string; action?: string; limit?: number; offset?: number; workspace_id?: number;
}): Promise<{ logs: AuditLogEntry[]; total: number }> {
  const query = Object.entries(params || {})
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${v}`).join("&");
  return apiFetch(`/audit-logs${query ? "?" + query : ""}`);
}


export async function transferDirector(targetUserId: number): Promise<{ ok: boolean; new_director: { id: number; name: string }; your_new_role: string }> {
  return apiFetch("/workspaces/transfer-director", {
    method: "POST",
    body: JSON.stringify({ user_id: targetUserId }),
  });
}


export async function updateLanguage(language: string): Promise<{ ok: boolean; language: string }> {
  return apiFetch('/me/language', {
    method: 'PATCH',
    body: JSON.stringify({ language }),
  });
}

// === Workspace Schedule ===

export async function fetchWorkspaceSchedule(workspaceId: number): Promise<ScheduleData> {
  const data = await apiFetch<any>(`/workspaces/${workspaceId}/schedule`);
  return { ...data, project_id: data.workspace_id };
}

export async function updateWorkspaceSchedule(workspaceId: number, updates: Partial<ScheduleData>): Promise<ScheduleData> {
  const data = await apiFetch<any>(`/workspaces/${workspaceId}/schedule`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
  return { ...data, project_id: data.workspace_id };
}

export async function changeProjectParent(projectId: number, parentId: number | null): Promise<{ ok: boolean }> {
  return apiFetch(`/projects/${projectId}/parent`, {
    method: "PATCH",
    body: JSON.stringify({ parent_id: parentId }),
  });
}

export async function transferProjectWorkspace(projectId: number, workspaceId: number): Promise<{ ok: boolean }> {
  return apiFetch(`/projects/${projectId}/workspace`, {
    method: "PATCH",
    body: JSON.stringify({ workspace_id: workspaceId }),
  });
}

// === Attachments ===

export interface AttachmentData {
  id: number;
  task_id: number;
  filename: string;
  original_name: string;
  file_url: string;
  file_type: string;
  file_size: number;
  created_at: string;
}

export async function uploadAttachment(taskId: number, file: File): Promise<AttachmentData> {
  const user = getTelegramUser();
  const formData = new FormData();
  formData.append("file", file);
  const url = `${API_BASE}/tasks/${taskId}/attachments?telegram_id=${user?.id || 0}`;
  const res = await fetch(url, {
    method: "POST",
    body: formData,
    headers: { "X-Telegram-Init-Data": getInitData() },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function fetchAttachments(taskId: number): Promise<AttachmentData[]> {
  const data = await apiFetch<{ attachments: AttachmentData[] }>(`/tasks/${taskId}/attachments`);
  return data.attachments;
}

export async function deleteAttachment(attachmentId: number): Promise<void> {
  await apiFetch(`/attachments/${attachmentId}`, { method: "DELETE" });
}
