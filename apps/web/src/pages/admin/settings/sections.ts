import type { LucideIcon } from "lucide-react";
import {
  Settings2,
  MessageSquareText,
  Trophy,
  Music,
  Code2,
  Gamepad2,
  Bot,
  Bug,
} from "lucide-react";

export type SettingsSection = {
  id: string;
  label: string;
  icon: LucideIcon;
  description: string;
};

export const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    id: "general",
    label: "Cài đặt chung",
    icon: Settings2,
    description: "Tên bot, prefix, ngôn ngữ, Public API, log, stalker & voice",
  },
  {
    id: "welcome",
    label: "Hệ thống Welcome",
    icon: MessageSquareText,
    description: "Tin nhắn chào mừng, tạm biệt & DM thành viên mới",
  },
  {
    id: "xp",
    label: "Hệ thống điểm",
    icon: Trophy,
    description: "XP tin nhắn/voice, thông báo lên cấp & Role theo Level",
  },
  {
    id: "music",
    label: "Hệ thống nhạc",
    icon: Music,
    description: "Bật/tắt nhạc, âm lượng, tự rời phòng & API ưu tiên",
  },
  {
    id: "coding",
    label: "Coding",
    icon: Code2,
    description: "Thông báo LeetCode Daily & Contest",
  },
  {
    id: "game",
    label: "Game",
    icon: Gamepad2,
    description: "Giftcode các game, gửi tự động & nhật ký crawl",
  },
  {
    id: "ai",
    label: "Chat với AI",
    icon: Bot,
    description: "Cấu hình AI, tham số, phân quyền công cụ & Ký ức RAG",
  },
  {
    id: "debug",
    label: "Debug",
    icon: Bug,
    description: "Xem log AI, âm nhạc, lỗi trong bộ nhớ & gửi log lỗi qua kênh",
  },
];
