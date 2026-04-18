import { t } from "./i18n";

export function getFakeProjects() {
  return [
    { id: -1, name: "Acme Corp", color: "#6366f1", parent_id: null, task_count: 12, done_count: 5, member_count: 8, workspace_id: -1, group_chat_id: null, owner_name: "John" },
    { id: -2, name: t("onboarding.mock_it_team"), color: "#3B82F6", parent_id: -1, task_count: 6, done_count: 3, member_count: 4, workspace_id: -1, group_chat_id: null, owner_name: "John" },
    { id: -3, name: t("onboarding.mock_marketing"), color: "#10B981", parent_id: -1, task_count: 4, done_count: 2, member_count: 3, workspace_id: -1, group_chat_id: null, owner_name: "Sarah" },
  ];
}

export function getFakeTasks() {
  const now = new Date();
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  const nextWeek = new Date(now); nextWeek.setDate(now.getDate() + 5);

  return [
    // todo
    { id: -1, title: t("onboarding.fake_task_1"), status: "todo", priority: "high", project_id: -2, project_name: t("onboarding.mock_it_team"), creator_id: 1, assignee_id: 1, assignee: { id: 1, name: "Alex M.", username: "alex" }, deadline: nextWeek.toISOString(), position: 1, tags: [], subtask_total: 3, subtask_done: 1, comment_count: 2, created_at: now.toISOString() },
    { id: -2, title: t("onboarding.fake_task_2"), status: "todo", priority: "medium", project_id: -3, project_name: t("onboarding.mock_marketing"), creator_id: 1, assignee_id: null, assignee: null, deadline: tomorrow.toISOString(), position: 2, tags: [], subtask_total: 0, subtask_done: 0, comment_count: 0, created_at: now.toISOString() },
    { id: -3, title: t("onboarding.fake_task_3"), status: "todo", priority: "urgent", project_id: -2, project_name: t("onboarding.mock_it_team"), creator_id: 1, assignee_id: 1, assignee: { id: 1, name: "Sarah K.", username: "sarah" }, deadline: now.toISOString(), position: 3, tags: [], subtask_total: 0, subtask_done: 0, comment_count: 1, created_at: now.toISOString() },
    // in_progress
    { id: -4, title: t("onboarding.fake_task_4"), status: "in_progress", priority: "high", project_id: -2, project_name: t("onboarding.mock_it_team"), creator_id: 1, assignee_id: 1, assignee: { id: 1, name: "Alex M.", username: "alex" }, deadline: nextWeek.toISOString(), position: 1, tags: [], subtask_total: 5, subtask_done: 3, comment_count: 4, created_at: now.toISOString() },
    { id: -5, title: t("onboarding.fake_task_5"), status: "in_progress", priority: "medium", project_id: -3, project_name: t("onboarding.mock_marketing"), creator_id: 1, assignee_id: 1, assignee: { id: 1, name: "Maria L.", username: "maria" }, deadline: null, position: 2, tags: [], subtask_total: 2, subtask_done: 1, comment_count: 0, created_at: now.toISOString() },
    // review
    { id: -6, title: t("onboarding.fake_task_6"), status: "review", priority: "urgent", project_id: -2, project_name: t("onboarding.mock_it_team"), creator_id: 1, assignee_id: 1, assignee: { id: 1, name: "John D.", username: "john" }, deadline: tomorrow.toISOString(), position: 1, tags: [], subtask_total: 4, subtask_done: 4, comment_count: 3, created_at: now.toISOString() },
    // done
    { id: -7, title: t("onboarding.fake_task_7"), status: "done", priority: "high", project_id: -2, project_name: t("onboarding.mock_it_team"), creator_id: 1, assignee_id: 1, assignee: { id: 1, name: "Alex M.", username: "alex" }, deadline: now.toISOString(), completed_at: now.toISOString(), position: 1, tags: [], subtask_total: 2, subtask_done: 2, comment_count: 1, created_at: now.toISOString() },
    { id: -8, title: t("onboarding.fake_task_8"), status: "done", priority: "low", project_id: -3, project_name: t("onboarding.mock_marketing"), creator_id: 1, assignee_id: 1, assignee: { id: 1, name: "Sarah K.", username: "sarah" }, deadline: null, completed_at: now.toISOString(), position: 2, tags: [], subtask_total: 0, subtask_done: 0, comment_count: 0, created_at: now.toISOString() },
  ];
}

export function getFakeEvents() {
  const now = new Date();
  const today10 = new Date(now); today10.setHours(10, 0, 0, 0);
  const today11 = new Date(now); today11.setHours(11, 0, 0, 0);
  const today14 = new Date(now); today14.setHours(14, 0, 0, 0);
  const today15 = new Date(now); today15.setHours(15, 30, 0, 0);

  return [
    { id: -1, title: t("onboarding.mock_meeting"), project_id: -2, start_at: today10.toISOString(), end_at: today11.toISOString(), creator_id: 1, color: "#a7a5ff", participants: [{ id: 1, name: "Alex" }, { id: 2, name: "Sarah" }], description: "" },
    { id: -2, title: t("onboarding.fake_event_2"), project_id: -3, start_at: today14.toISOString(), end_at: today15.toISOString(), creator_id: 1, color: "#10B981", participants: [{ id: 1, name: "John" }], description: "" },
  ];
}

export function getFakeWorkspaces() {
  return [
    { id: -1, name: "Acme Corp", plan: "free", invite_code: "demo", role: "owner", project_count: 3, member_count: 8 },
  ];
}

export function getFakeCalendarProjects() {
  const now = new Date();
  const start = new Date(now); start.setDate(start.getDate() - 5);
  const end = new Date(now); end.setDate(end.getDate() + 10);

  return [
    { id: -1, project_id: -2, title: t("onboarding.mock_project_name"), start_date: start.toISOString().split("T")[0], end_date: end.toISOString().split("T")[0], status: "in_progress", subtask_total: 5, subtask_done: 2, creator_id: 1, assignee_id: 1, participants: [{ id: 1, name: "Alex" }, { id: 2, name: "Sarah" }] },
  ];
}

export function isOnboardingActive(): boolean {
  return !!(window as any).__tf_onboarding_active;
}
