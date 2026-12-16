"use client";

import { useEffect, useState, useCallback } from "react";
import { ensureSupabaseUser, isSupabaseConfigured, supabase } from "@/lib/supabase";
import { Send, NotebookPen } from "lucide-react";

export default function MySpacePage() {
  const [userName, setUserName] = useState("");
  const [tasks, setTasks] = useState<any[]>([]);
  const [note, setNote] = useState("");

  const loadMyData = useCallback(async (name: string) => {
    if (!name || !isSupabaseConfigured) return;
    try {
      const user = await ensureSupabaseUser();
      const { data: memberships } = await supabase
        .from("room_members")
        .select("id")
        .eq("user_id", user.id);
      const memberIds = (memberships || []).map((membership) => membership.id);

      if (memberIds.length) {
        const { data: t } = await supabase
          .from("action_items")
          .select("*, rooms(name)")
          .in("member_id", memberIds)
          .order("due_date");
        if (t) setTasks(t);
      } else {
        setTasks([]);
      }

      const { data: n } = await supabase
        .from("personal_notes")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();
      if (n) setNote(n.content || "");
    } catch {
      setTasks([]);
    }
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("meetflow_user_name") || "";
    setUserName(saved);
    loadMyData(saved);
  }, [loadMyData]);

  async function toggleDone(task: any) {
    await supabase.from("action_items").update({ done: !task.done }).eq("id", task.id);
    loadMyData(userName);
  }

  async function sendPing(task: any) {
    await supabase.from("action_items").update({ ping_note: `${userName}님이 기한 연장 요청` }).eq("id", task.id);
    loadMyData(userName);
  }

  async function saveNote(val: string) {
    setNote(val);
    if (!userName) return;
    const user = await ensureSupabaseUser();
    await supabase
      .from("personal_notes")
      .upsert(
        { user_id: user.id, member_name: userName, content: val, updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="bg-indigo-600 text-white rounded-2xl p-6">
        <h1 className="text-xl font-bold">{userName || "참가자"}님의 마이 스페이스</h1>
        <p className="text-sm text-indigo-100 mt-1">참여 중인 모든 회의 방의 내 할 일을 한눈에 관리합니다.</p>
      </div>

      {!isSupabaseConfigured && <p role="status" className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">Supabase 설정 후 이용할 수 있습니다.</p>}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        <section className="md:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h2 className="font-bold text-base">모든 방 통합 내 할 일</h2>
          {tasks.map((t) => (
            <div key={t.id} className="p-3.5 rounded-xl border border-slate-200 flex items-start gap-3">
              <input type="checkbox" checked={t.done} onChange={() => toggleDone(t)} className="mt-1" />
              <div className="flex-1 text-sm">
                <div className="text-xs text-slate-400">{t.rooms?.name} · 마감 {t.due_date || "미정"}</div>
                <div className={t.done ? "line-through text-slate-400 font-semibold" : "font-semibold text-slate-900"}>{t.task}</div>
                {!t.done && (
                  <button
                    onClick={() => sendPing(t)}
                    className="mt-2 inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-violet-50 text-violet-700 border border-violet-200"
                  >
                    <Send className="w-3 h-3" /> 원래 방에 기한 연장 요청 핑
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>

        <section className="md:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
          <h2 className="font-bold text-base flex items-center gap-2"><NotebookPen className="w-4 h-4 text-violet-600" /> 나만의 비공개 메모장</h2>
          <textarea
            rows={6}
            value={note}
            onChange={(e) => saveNote(e.target.value)}
            placeholder="다음 회의에서 물어볼 내용을 적어두세요."
            className="w-full rounded-xl border border-slate-200 p-3 text-sm"
          />
        </section>
      </div>
    </main>
  );
}

