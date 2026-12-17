"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ensureSupabaseUser, isSupabaseConfigured, supabase } from "@/lib/supabase";
import { Users, UserCheck, Copy, Wand2, AlertTriangle, CheckSquare } from "lucide-react";

export default function RoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const [room, setRoom] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [decisions, setDecisions] = useState<any[]>([]);
  const [openQuestions, setOpenQuestions] = useState<any[]>([]);
  const [latestMeeting, setLatestMeeting] = useState<any>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [conflicts, setConflicts] = useState<any[]>([]);
  const [currentUser, setCurrentUser] = useState<string>("");
  const [joinName, setJoinName] = useState("");
  const [memoInput, setMemoInput] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState("");
  const [joinError, setJoinError] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");
  const [filter, setFilter] = useState<"all" | "mine" | "ambiguous">("all");
  const [briefingOpen, setBriefingOpen] = useState(false);

  const loadRoomData = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const user = await ensureSupabaseUser();
      const { data: ownMembership } = await supabase
        .from("room_members")
        .select("id, name")
        .eq("room_id", roomId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (!ownMembership) {
        setCurrentUser("");
        setRoom(null);
        setMembers([]);
        setDecisions([]);
        setTasks([]);
        return;
      }

      setCurrentUser(ownMembership.name);
      localStorage.setItem("meetflow_user_name", ownMembership.name);

      const [{ data: r }, { data: m }, { data: d }, { data: t }, { data: q }, { data: meetingRows }] = await Promise.all([
        supabase.from("rooms").select("*").eq("id", roomId).single(),
        supabase.from("room_members").select("*").eq("room_id", roomId).order("joined_at"),
        supabase.from("decisions").select("*").eq("room_id", roomId).eq("is_active", true).order("created_at", { ascending: false }),
        supabase.from("action_items").select("*").eq("room_id", roomId).order("created_at", { ascending: false }),
        supabase.from("open_questions").select("*").eq("room_id", roomId).eq("resolved", false).order("created_at", { ascending: false }),
        supabase.from("meetings").select("id, meeting_date, raw_input, summary_3lines, created_at").eq("room_id", roomId).order("created_at", { ascending: false }).limit(1),
      ]);
      if (r) setRoom(r);
      if (m) setMembers(m);
      if (d) setDecisions(d);
      if (t) setTasks(t);
      setOpenQuestions(q || []);
      setLatestMeeting(meetingRows?.[0] || null);
    } catch {
      setCurrentUser("");
    }
  }, [roomId]);

  useEffect(() => {
    const savedName = localStorage.getItem("meetflow_user_name") || "";
    setJoinName(savedName);
    loadRoomData();
  }, [loadRoomData]);

  async function handleCopyInviteLink() {
    const inviteUrl = new URL(`/room/${encodeURIComponent(roomId)}`, window.location.origin).toString();
    try {
      let copied = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(inviteUrl);
          copied = true;
        } catch {
          // Fall back for browsers that deny clipboard access.
        }
      }

      if (!copied) {
        const field = document.createElement("textarea");
        field.value = inviteUrl;
        field.readOnly = true;
        field.style.position = "fixed";
        field.style.left = "-9999px";
        document.body.appendChild(field);
        field.select();
        copied = document.execCommand("copy");
        field.remove();
      }

      if (!copied) throw new Error("Clipboard copy failed");
      setInviteMessage("초대 링크를 복사했습니다.");
    } catch {
      setInviteMessage("복사하지 못했습니다. 브라우저 주소창의 링크를 복사해 주세요.");
    }
  }

  // 초대 링크 입장: 이름 입력 -> 자동 멤버 등록 + 과거 임시 할 일 매칭
  async function handleJoinByName(e: React.FormEvent) {
    e.preventDefault();
    if (!isSupabaseConfigured) return;
    const name = joinName.trim();
    if (!name) return;

    setJoinError("");
    try {
      const user = await ensureSupabaseUser();
      const { data: member, error } = await supabase
        .from("room_members")
        .upsert({ room_id: roomId, user_id: user.id, name, role: "팀원" }, { onConflict: "room_id,user_id" })
        .select()
        .single();
      if (error || !member) throw error || new Error("멤버 등록에 실패했습니다.");

      await supabase
        .from("action_items")
        .update({ member_id: member.id })
        .eq("room_id", roomId)
        .eq("assignee_name", name)
        .is("member_id", null);

      localStorage.setItem("meetflow_user_name", name);
      setCurrentUser(name);
      setBriefingOpen(true);
      await loadRoomData();
    } catch {
      setJoinError("입장할 수 없습니다. Supabase 익명 로그인 설정과 데이터베이스 스키마를 확인해 주세요.");
    }
  }

  async function handleAnalyzeMemo() {
    if (!memoInput.trim()) return;
    setAnalyzing(true);
    setAnalyzeError("");
    try {
      await ensureSupabaseUser();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("로그인이 필요합니다.");
      const now = new Date();
      const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + session.access_token,
        },
        body: JSON.stringify({
          roomId,
          meetingInput: memoInput,
          roomMembers: members.map((m) => `${m.name}(${m.role})`),
          existingDecisions: decisions.map((d) => ({ id: d.id, topic: d.topic, decision: d.decision })),
          meetingDate: today,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        setAnalyzeError(result.error || "AI 분석에 실패했습니다.");
        return;
      }

      const summary = Array.isArray(result.summary_3lines)
        ? result.summary_3lines.filter((line: unknown): line is string => typeof line === "string").slice(0, 3)
        : [];
      const { data: meeting, error: meetingError } = await supabase
        .from("meetings")
        .insert({ room_id: roomId, meeting_date: today, raw_input: memoInput.trim(), summary_3lines: summary })
        .select("id")
        .single();
      if (meetingError || !meeting) throw meetingError || new Error("회의 내용을 저장하지 못했습니다.");

      const asText = (value: unknown) => typeof value === "string" ? value.trim() : "";
      const rawDecisions = Array.isArray(result.decisions) ? result.decisions : [];
      const decisionRows = rawDecisions.flatMap((d: any) => {
        if (!d || typeof d !== "object") return [];
        const decision = asText(d.decision ?? d.description ?? d.text ?? d.source_quote);
        if (!decision) return [];
        return [{
          room_id: roomId,
          meeting_id: meeting.id,
          topic: asText(d.topic ?? d.title) || decision.slice(0, 80),
          decision,
          source_quote: asText(d.source_quote) || null,
          decided_at: today,
        }];
      });
      if (decisionRows.length) {
        const { error } = await supabase.from("decisions").insert(decisionRows);
        if (error) throw error;
      }

      const rawQuestions = Array.isArray(result.open_questions) ? result.open_questions : [];
      const questionRows = rawQuestions.flatMap((q: any) => {
        if (!q || typeof q !== "object") return [];
        const topic = asText(q.topic ?? q.question ?? q.title ?? q.text ?? q.context);
        if (!topic) return [];
        return [{
          room_id: roomId,
          topic,
          context: asText(q.context) || null,
        }];
      });
      if (questionRows.length) {
        const { error } = await supabase.from("open_questions").insert(questionRows);
        if (error) throw error;
      }

      const rawActions = Array.isArray(result.action_items) ? result.action_items : [];
      const actionRows = rawActions.flatMap((t: any) => {
        if (!t || typeof t !== "object") return [];
        const task = asText(t.task ?? t.action ?? t.description ?? t.text ?? t.item ?? t.source_quote);
        if (!task) return [];
        const assigneeName = asText(t.assignee_name ?? t.assignee) || null;
        const matched = assigneeName ? members.find((m) => m.name === assigneeName) : null;
        const rawDueDate = asText(t.due_date ?? t.dueDate);
        const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDueDate) ? rawDueDate : null;
        return [{
          room_id: roomId,
          meeting_id: meeting.id,
          task,
          assignee_name: assigneeName,
          member_id: matched?.id || null,
          due_date: dueDate,
          status_flag: asText(t.status_flag) || "확정",
          ambiguity_reason: asText(t.ambiguity_reason) || null,
          source_quote: asText(t.source_quote) || null,
        }];
      });
      if (actionRows.length) {
        const { error } = await supabase.from("action_items").insert(actionRows);
        if (error) throw error;
      }

      const skippedCount = rawDecisions.length - decisionRows.length
        + rawQuestions.length - questionRows.length
        + rawActions.length - actionRows.length;
      if (skippedCount > 0) {
        setAnalyzeError(`내용을 확인할 수 없는 항목 ${skippedCount}개는 건너뛰었습니다. 회의 원문은 저장했습니다.`);
      }
      if (Array.isArray(result.conflicts)) setConflicts(result.conflicts);
      setMemoInput("");
      await loadRoomData();
    } catch (error) {
      console.error("[MeetFlow] Analysis result could not be saved", error);
      const errorCode =
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "";
      setAnalyzeError(
        `분석 결과를 저장하지 못했습니다${errorCode ? ` (${errorCode})` : ""}. 입력 내용은 유지했으니 다시 확인해 주세요.`,
      );
    } finally {
      setAnalyzing(false);
    }
  }

  async function toggleTask(task: any) {
    await supabase.from("action_items").update({ done: !task.done }).eq("id", task.id);
    loadRoomData();
  }

  if (!currentUser) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4 bg-slate-50">
        <form onSubmit={handleJoinByName} className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h1 className="text-lg font-bold text-slate-900">{room?.name || "회의 방"} 초대 입장</h1>
          <p className="text-sm text-slate-500">이름만 입력하면 바로 방에 합류하고, 내게 배정된 할 일을 확인할 수 있습니다.</p>
          {!isSupabaseConfigured && <p role="status" className="text-xs text-amber-800">Supabase 설정 후 사용할 수 있습니다.</p>}
          {joinError && <p role="alert" className="text-sm text-rose-700">{joinError}</p>}
          <input
            type="text"
            required
            value={joinName}
            onChange={(e) => setJoinName(e.target.value)}
            placeholder="이름 입력 (예: 최수빈)"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
          <button type="submit" disabled={!isSupabaseConfigured} className="w-full py-2.5 rounded-xl bg-indigo-600 disabled:opacity-50 text-white text-sm font-semibold">
            방에 들어가기
          </button>
        </form>
      </main>
    );
  }

  const filteredTasks = tasks.filter((t) => {
    if (filter === "mine") return t.assignee_name === currentUser;
    if (filter === "ambiguous") return t.status_flag === "확인 필요";
    return true;
  });

  const doneCount = tasks.filter((t) => t.done).length;
  const pct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      <header className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{room?.name || "회의 방"}</h1>
          <p className="text-xs text-slate-500 mt-1">접속자: {currentUser} · 참여자 {members.length}명 · 완료율 {pct}%</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleCopyInviteLink}
            className="px-3 py-2 rounded-xl bg-slate-100 text-xs font-semibold flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" /> 초대 링크 복사
          </button>
          <Link href="/myspace" className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5" /> 내 방 (마이 스페이스)
          </Link>
        </div>
      </header>
      <div className="space-y-1 px-1">
        {inviteMessage && <p role="status" className="text-xs font-semibold text-emerald-700">{inviteMessage}</p>}
        <p className="text-xs text-slate-500">초대받은 사람은 자신의 브라우저에서 링크를 열고 이름을 입력하면 참여합니다. 같은 브라우저에서 열면 현재 참가자로 표시됩니다.</p>
      </div>

      {conflicts.map((c, idx) => (
        <div key={idx} className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-bold text-rose-800">이전 결정과의 충돌 감지 ({c.topic})</div>
            <p className="text-slate-700 mt-1">기존: {c.old_decision} → 새 논의: {c.new_decision}</p>
          </div>
        </div>
      ))}

      {briefingOpen && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-amber-900 text-sm">{currentUser}님을 위한 신규 합류자 요약</h2>
            <button onClick={() => setBriefingOpen(false)} className="text-xs text-amber-700 underline">닫기</button>
          </div>
          <p className="text-xs text-slate-700">확정된 결정 {decisions.length}건과 내게 배정된 할 일 {tasks.filter((t) => t.assignee_name === currentUser && !t.done).length}건이 있습니다.</p>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h2 className="font-bold text-sm flex items-center gap-2"><Wand2 className="w-4 h-4 text-indigo-600" /> 새 회의 메모·녹취록 입력</h2>
        {analyzeError && <p role="alert" className="text-sm text-rose-700">{analyzeError}</p>}
        <textarea
          rows={4}
          value={memoInput}
          onChange={(e) => setMemoInput(e.target.value)}
          placeholder="회의 내용을 입력하면 결정 사항, 상대 날짜 변환, 담당자별 할 일, 충돌 여부를 자동 분석합니다."
          className="w-full rounded-xl border border-slate-200 p-3 text-sm"
        />
        <button
          onClick={handleAnalyzeMemo}
          disabled={analyzing}
          className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
        >
          {analyzing ? "AI 분석 중..." : "AI로 정리하기"}
        </button>
      </div>

      {latestMeeting && (
        <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div>
            <h2 className="font-bold text-base">최근 회의 요약</h2>
            <p className="text-xs text-slate-500 mt-1">회의 날짜 {latestMeeting.meeting_date}</p>
          </div>
          {Array.isArray(latestMeeting.summary_3lines) && latestMeeting.summary_3lines.length > 0 ? (
            <ol className="list-decimal list-inside space-y-1 text-sm text-slate-700">
              {latestMeeting.summary_3lines.map((line: string, index: number) => <li key={index}>{line}</li>)}
            </ol>
          ) : <p className="text-sm text-slate-500">저장된 요약이 없습니다.</p>}
          <details className="text-sm text-slate-600">
            <summary className="cursor-pointer font-semibold">회의 원문 보기</summary>
            <p className="mt-2 whitespace-pre-wrap">{latestMeeting.raw_input}</p>
          </details>
        </section>
      )}

      {openQuestions.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-5 space-y-3">
          <h2 className="font-bold text-base text-amber-900">보류 안건</h2>
          <ul className="space-y-2">
            {openQuestions.map((question) => (
              <li key={question.id} className="text-sm text-slate-700">
                <strong>{question.topic}</strong>
                {question.context && <span> · {question.context}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base flex items-center gap-2"><CheckSquare className="w-4 h-4 text-indigo-600" /> 할 일 목록</h2>
            <div className="flex gap-1 bg-slate-100 p-1 rounded-xl text-xs">
              {(["all", "mine", "ambiguous"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-2.5 py-1 rounded-lg font-semibold ${filter === f ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600"}`}
                >
                  {f === "all" ? "전체" : f === "mine" ? "내 할 일만" : "확인 필요"}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2.5">
            {filteredTasks.map((t) => (
              <div key={t.id} className="p-3 rounded-xl border border-slate-200 flex items-start gap-3">
                <input type="checkbox" checked={t.done} onChange={() => toggleTask(t)} className="mt-1" />
                <div className="flex-1 text-sm">
                  <div className={t.done ? "line-through text-slate-400 font-semibold" : "font-semibold text-slate-900"}>{t.task}</div>
                  <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-2">
                    <span>담당: {t.assignee_name || "미정"}</span>
                    <span>마감: {t.due_date || "미정"}</span>
                    {t.status_flag === "확인 필요" && <span className="text-amber-700 font-semibold">[{t.ambiguity_reason}]</span>}
                    {t.ping_note && <span className="text-violet-700 font-semibold">[{t.ping_note}]</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h2 className="font-bold text-base flex items-center gap-2"><Users className="w-4 h-4 text-emerald-600" /> 확정된 결정 사항</h2>
          {decisions.map((d) => (
            <div key={d.id} className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100 text-sm">
              <div className="text-xs font-semibold text-emerald-700">{d.topic} · {d.decided_at}</div>
              <div className="font-medium text-slate-800 mt-0.5">{d.decision}</div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

