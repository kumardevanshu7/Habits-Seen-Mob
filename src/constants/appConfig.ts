const DEFAULT_SUPPORT_EMAIL =
  (import.meta.env.VITE_SUPPORT_EMAIL as string) || 'kumardevanshu3001@gmail.com';

export const APP_CONFIG = {
  appName: 'HabitSeen',
  companyName: 'Arigato Labs',
  founderName: 'Kumar Devanshu',
  supportEmail: DEFAULT_SUPPORT_EMAIL,
  feedbackFormUrl:
    (import.meta.env.VITE_FEEDBACK_FORM_URL as string) ||
    `mailto:${DEFAULT_SUPPORT_EMAIL}?subject=${encodeURIComponent('HabitSeen Feedback & Bug Report')}`,
  copyrightYear: 2026,
};
