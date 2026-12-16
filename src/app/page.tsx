"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ensureSupabaseUser, isSupabaseConfigured, supabase } from "@/lib/supabase";
import { Sparkles, ArrowRight } from "lucide-react";

export default function HomePage() {
  const router = useRouter();
  const [roomName, setRoomName] = useState("");
  const [creatorName, setCreatorName] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!roomName.trim() || !creatorName.trim()) return;
    if (!isSupabaseConfigured) {
      setErrorMessage("서비스 연결이 아직 설정되지 않았습니다. Supabase 환경 변수를 등록해 주세요.");
      return;
    }
    setErrorMessage("");
    setLoading(true);

    try {
      const user = await ensureSupabaseUser();
      const slug = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const { data: room, error } = await supabase
        .from("rooms")
        .insert({ name: roomName.trim(), slug, owner_id: user.id })
        .select()
        .single();

      if (error || !room) throw error || new Error("회의 방을 만들지 못했습니다.");

      const { error: memberError } = await supabase.from("room_members").insert({
        room_id: room.id,
        user_id: user.id,
        name: creatorName.trim(),
        role: "방장",
      });
      if (memberError) throw memberError;

      localStorage.setItem("meetflow_user_name", creatorName.trim());
      router.push(`/room/${room.id}`);
    } catch {
      setErrorMessage("회의 방 생성에 실패했습니다. Supabase 설정과 데이터베이스 스키마를 확인해 주세요.");
    } finally {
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

        {!isSupabaseConfigured && (
          <p role="status" className="mt-5 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
            미리보기 상태입니다. 회의 방 기능을 사용하려면 Supabase 환경 변수와 스키마 설정이 필요합니다.
          </p>
        )}

        {errorMessage && <p role="alert" className="mt-4 text-sm text-rose-700">{errorMessage}</p>}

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
            disabled={loading || !isSupabaseConfigured}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <span>{loading ? "방 생성 중..." : "회의 방 만들고 초대 링크 받기"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </main>
  );
}

