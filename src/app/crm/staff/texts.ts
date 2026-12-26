import type { Dict } from "@/i18n";

export const secretTexts = ({ staff }: Dict, title: string) => ({
  title, label: staff.tempPassword, hint: staff.tempHint, whatsapp: staff.whatsapp, copy: staff.copy, copied: staff.copied, open: staff.open,
});
