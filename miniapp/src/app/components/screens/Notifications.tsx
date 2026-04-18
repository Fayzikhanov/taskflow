import { motion } from "motion/react";
import { ArrowLeft, UserPlus, Clock, CheckCircle, AlertCircle, MessageSquare } from "lucide-react";
import { useNavigate } from "react-router";
import { useI18n } from "../../i18n/useI18n";
import { t } from "../../i18n";

interface Notification {
  id: string;
  type: "assigned" | "deadline" | "overdue" | "completed" | "comment";
  title: string;
  description: string;
  time: string;
  read: boolean;
}

const notifications: Notification[] = [
  {
    id: "1",
    type: "assigned",
    title: "Новая задача",
    description: "Вам назначена задача 'Разработать дизайн главной страницы'",
    time: "5 мин назад",
    read: false,
  },
  {
    id: "2",
    type: "comment",
    title: "Новый комментарий",
    description: "Мария оставила комментарий в задаче 'Интеграция API'",
    time: "15 мин назад",
    read: false,
  },
  {
    id: "3",
    type: "deadline",
    title: "Приближается дедлайн",
    description: "Задача 'Написать документацию' должна быть завершена через 1 день",
    time: "1 час назад",
    read: false,
  },
  {
    id: "4",
    type: "completed",
    title: "Задача выполнена",
    description: "Иван завершил задачу 'Настройка CI/CD'",
    time: "2 часа назад",
    read: true,
  },
  {
    id: "5",
    type: "overdue",
    title: "Просроченная задача",
    description: "Задача 'Код-ревью модуля авторизации' просрочена на 1 день",
    time: "3 часа назад",
    read: true,
  },
  {
    id: "6",
    type: "assigned",
    title: "Новая задача",
    description: "Вам назначена задача 'Оптимизация базы данных'",
    time: "вчера",
    read: true,
  },
  {
    id: "7",
    type: "comment",
    title: "Новый комментарий",
    description: "Дмитрий ответил на ваш комментарий",
    time: "вчера",
    read: true,
  },
  {
    id: "8",
    type: "completed",
    title: "Задача выполнена",
    description: "Анна завершила задачу 'Рефакторинг компонентов'",
    time: "2 дня назад",
    read: true,
  },
];

const notificationConfig = {
  assigned: { icon: UserPlus, color: "info", label: "type_assigned" },
  deadline: { icon: Clock, color: "warning", label: "type_deadline" },
  overdue: { icon: AlertCircle, color: "destructive", label: "type_overdue" },
  completed: { icon: CheckCircle, color: "success", label: "type_completed" },
  comment: { icon: MessageSquare, color: "muted-foreground", label: "type_comment" },
};

const groupedNotifications = [
  { label: "today", items: notifications.filter((n) => n.time.includes("мин") || n.time.includes("час")) },
  { label: "yesterday", items: notifications.filter((n) => n.time === "вчера") },
  { label: "earlier", items: notifications.filter((n) => n.time.includes("дня") || n.time.includes("дней")) },
];

export function Notifications() {
  const navigate = useNavigate();
  const { t } = useI18n();

  return (
    <motion.div
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      className="h-full flex flex-col bg-background"
    >
      <header className="flex-shrink-0 px-4 pt-4 pb-3 border-b border-border">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(-1)}
              className="p-2 -ml-2 text-foreground active:scale-97 active:brightness-110"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-xl text-foreground">{t("notifications_page.title")}</h1>
          </div>
          <button className="text-sm text-primary active:scale-97">{t("notifications_page.mark_read")}</button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto">
        {groupedNotifications.map((group, groupIdx) => (
          <div key={t("notifications_page." + group.label)}>
            {group.items.length > 0 && (
              <div className="px-4 py-3 border-b border-border/30">
                <h2 className="text-xs text-muted-foreground">{t("notifications_page." + group.label)}</h2>
              </div>
            )}
            {group.items.map((notification, idx) => {
              const config = notificationConfig[notification.type];
              const Icon = config.icon;

              return (
                <motion.button
                  key={notification.id}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: (groupIdx * 0.05) + (idx * 0.05) }}
                  className="w-full px-4 py-4 border-b border-border/50 active:brightness-110 flex gap-3 relative"
                >
                  {!notification.read && (
                    <div className="absolute left-2 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-primary" />
                  )}

                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                    style={{
                      background: `var(--color-${config.color})`,
                      opacity: notification.read ? 0.4 : 1,
                    }}
                  >
                    <Icon className="w-5 h-5 text-white" />
                  </div>

                  <div className="flex-1 text-left">
                    <h3
                      className={`text-sm mb-1 ${
                        notification.read ? "text-muted-foreground" : "text-foreground"
                      }`}
                    >
                      {notification.title}
                    </h3>
                    <p className="text-xs text-muted-foreground line-clamp-2 mb-1">
                      {notification.description}
                    </p>
                    <span className="text-xs text-muted-foreground/70">{notification.time}</span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        ))}
      </div>
    </motion.div>
  );
}
