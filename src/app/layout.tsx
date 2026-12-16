import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MeetFlow — 방 기반 회의 정리 AI 에이전트",
  description: "초대 링크 입장, 결정 사항 충돌 감지, 개인 마이 스페이스 통합 할 일 관리",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="bg-slate-50 text-slate-900 min-h-screen antialiased">{children}</body>
    </html>
  );
}
