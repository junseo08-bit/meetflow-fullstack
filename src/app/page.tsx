"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Sparkles, ArrowRight } from "lucide-react";

export default function HomePage() {
  const router = useRouter();
  const [roomName, setRoomName] = useState("");
  const [creatorName, setCreatorName] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!roomName.trim() || !creatorName.trim()) return;
    setLoading(true);

    const slug = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const { data: room, error } = await supabase
      .from("rooms")
      .insert({ name: roomName.trim(), slug })
      .select()
      .single();

    if (!error && room) {
      await supabase.from("room_members").insert({
        room_id: room.id,
        name: creatorName.trim(),
        role: "방장",
      });
      localStorage.setItem("meetflow_user_name", creatorName.trim());
      router.push(`/room/${room.id}`);
    } else {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-slate-50 to-indigo-50">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-7 shadow-sm">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">MeetFlow</h1>
            <p className="text-xs text-slate-500">방 기반 회의 정리 AI 에이전트</p>
          </div>
        </div>

        <form onSubmit={handleCreateRoom} className="space-y-4 mt-6">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">새 회의 방 이름</label>
            <input
              type="text"
              required
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder="예: 신제품 런칭 TF 회의방"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">내 이름</label>
            <input
              type="text"
              required
              value={creatorName}
              onChange={(e) => setCreatorName(e.target.value)}
              placeholder="예: 김민수"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <span>{loading ? "방 생성 중..." : "회의 방 만들고 초대 링크 받기"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </main>
  );
}
