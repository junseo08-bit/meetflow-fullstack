"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ensureSupabaseUser, isSupabaseConfigured, supabase } from "@/lib/supabase";
import { Users, UserCheck, Copy, Wand2, AlertTriangle, CheckSquare, PlusCircle, Mic, X, Link as LinkIcon, CalendarDays } from "lucide-react";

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
  const [inputOpen, setInputOpen] = useState(false);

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
  const mineCount = tasks.filter((t) => t.assignee_name === currentUser && !t.done).length;
  const todayLabel = new Date().toLocaleDateString("sv-SE");

  const presetAmbiguous = `회의 주제: 신규 사용자 온보딩 개선
김민수: 온보딩 튜토리얼은 생략하고 바로 메인 화면으로 진입하기로 했습니다.
이지은: 다음 주 수요일까지 온보딩 화면 시안을 마무리하겠습니다.
김민수: 결제 연동 QA 담당자는 아직 정하지 못했습니다. 다음 회의에서 배정하겠습니다.`;
  const presetConflict = `회의 주제: 신제품 런칭 일정 변경
박서연: 기존 결정과 달리 출시 목표일을 2027년 1월 12일로 변경하겠습니다.
최도윤: 랜딩 페이지 초안은 2026년 12월 23일까지 완성하겠습니다.
박서연: 고객 인터뷰 담당자는 아직 정하지 않았습니다.`;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Wand2 className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <span className="truncate font-bold tracking-tight text-slate-900">MeetFlow</span>
                <span className="hidden rounded-full border border-indigo-100 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 sm:inline-flex">프로토타입</span>
              </span>
              <span className="hidden truncate text-xs text-slate-500 sm:block">결정 사항 · 할 일 · 충돌 감지 에이전트</span>
            </span>
          </Link>

          <nav aria-label="화면 전환" className="flex shrink-0 items-center rounded-xl bg-slate-100 p-1">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-indigo-600 shadow-sm sm:px-4 sm:text-sm">
              <Users className="h-4 w-4" /><span>공용 회의 방</span>
            </span>
            <Link href="/myspace" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:text-slate-900 sm:px-4 sm:text-sm">
              <UserCheck className="h-4 w-4" /><span>내 방 (마이 스페이스)</span>
              {mineCount > 0 && <span className="ml-0.5 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[11px] text-white">{mineCount}</span>}
            </Link>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 sm:inline-flex">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700">{currentUser.slice(0, 1)}</span>
              {currentUser}
            </span>
            <button type="button" onClick={handleCopyInviteLink} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-indigo-700 sm:text-sm">
              <LinkIcon className="h-3.5 w-3.5" /><span className="hidden md:inline">초대 링크 복사</span><span className="md:hidden">초대</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">활성 방</span>
                <h1 className="text-lg font-bold text-slate-900 sm:text-xl">{room?.name || "회의 방"}</h1>
              </div>
              <p className="text-sm text-slate-500">기준일: {todayLabel} · 참여자 {members.length}명 · 누적 회의 {latestMeeting ? "1건 이상" : "0건"}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setBriefingOpen((open) => !open)} className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 transition hover:bg-amber-100 sm:text-sm">
                <Wand2 className="h-4 w-4" /><span>불참자·신규 합류자 요약</span>
              </button>
              <button type="button" onClick={handleCopyInviteLink} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-200 sm:text-sm">
                <Copy className="h-4 w-4" /><span>방 링크 복사</span>
              </button>
              <button type="button" onClick={() => setInputOpen((open) => !open)} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-slate-800 sm:text-sm">
                <PlusCircle className="h-4 w-4" /><span>새 회의 메모·녹음 정리</span>
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-col justify-between gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-2">
              {members.slice(0, 6).map((member, index) => (
                <span key={member.id} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1 pr-2.5 text-xs text-slate-600">
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${["bg-indigo-100 text-indigo-700", "bg-emerald-100 text-emerald-700", "bg-amber-100 text-amber-700", "bg-violet-100 text-violet-700"][index % 4]}`}>{member.name?.slice(0, 1)}</span>
                  {member.name}<span className="text-slate-400">{member.role}</span>
                </span>
              ))}
              {members.length > 6 && <span className="text-xs text-slate-500">+{members.length - 6}명</span>}
            </div>
            <div className="w-full sm:w-64">
              <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
                <span className="text-slate-600">방 전체 할 일 진행률</span>
                <span className="font-semibold text-indigo-600">{doneCount} / {tasks.length} 완료 ({pct}%)</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-600 transition-all duration-300" style={{ width: `${pct}%` }} />
              </div>
            </div>
          </div>
          {inviteMessage && <p role="status" className="mt-3 text-xs font-semibold text-emerald-700">{inviteMessage}</p>}
        </section>

        {conflicts.map((conflict, index) => (
          <div key={index} className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div className="text-sm">
              <div className="font-bold text-rose-800">이전 결정과의 충돌 감지 ({conflict.topic})</div>
              <p className="mt-1 text-slate-700">기존: {conflict.old_decision} → 새 논의: {conflict.new_decision}</p>
            </div>
          </div>
        ))}

        {briefingOpen && (
          <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-amber-900">{currentUser}님을 위한 신규 합류자 요약</h2>
              <button type="button" onClick={() => setBriefingOpen(false)} className="text-xs text-amber-700 underline">닫기</button>
            </div>
            <p className="text-xs text-slate-700">확정된 결정 {decisions.length}건과 내게 배정된 할 일 {mineCount}건이 있습니다.</p>
          </section>
        )}

        {inputOpen && (
          <section className="space-y-3 rounded-2xl border-2 border-indigo-200 bg-white p-5 shadow-sm">
            <div className="mb-1 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mic className="h-5 w-5 text-indigo-600" />
                <h2 className="font-bold text-slate-900">새 회의 메모 또는 녹취록 입력</h2>
              </div>
              <button type="button" onClick={() => setInputOpen(false)} aria-label="입력창 닫기" className="p-1 text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setMemoInput(presetConflict)} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100">샘플 1: 이전 결정과 충돌하는 회의 메모</button>
              <button type="button" onClick={() => setMemoInput(presetAmbiguous)} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-700 transition hover:bg-amber-100">샘플 2: 담당자 모호 + 상대 날짜 메모</button>
            </div>
            {analyzeError && <p role="alert" className="text-sm text-rose-700">{analyzeError}</p>}
            <textarea rows={5} value={memoInput} onChange={(event) => setMemoInput(event.target.value)} placeholder="여기에 회의 녹취록이나 메모를 붙여넣으세요." className="w-full rounded-xl border border-slate-200 p-3.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <p className="text-xs text-slate-500">AI가 상대 날짜를 변환하고, 과거 결정과 충돌하면 경고합니다.</p>
              <button type="button" onClick={handleAnalyzeMemo} disabled={analyzing || !memoInput.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">
                <Wand2 className="h-4 w-4" /><span>{analyzing ? "AI 분석 중..." : "AI로 정리 및 할 일 추출하기"}</span>
              </button>
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-bold text-slate-900"><CheckSquare className="h-4 w-4 text-indigo-600" />할 일 목록 <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{tasks.length}건</span></h2>
              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
                {(["all", "mine", "ambiguous"] as const).map((value) => (
                  <button key={value} type="button" onClick={() => setFilter(value)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${filter === value ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
                    {value === "all" ? "전체" : value === "mine" ? "내 할 일만" : "확인 필요"}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-4 space-y-3">
              {filteredTasks.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">표시할 할 일이 없습니다.</p>}
              {filteredTasks.map((task) => (
                <label key={task.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 transition hover:border-indigo-200 hover:bg-indigo-50/30">
                  <input type="checkbox" checked={task.done} onChange={() => toggleTask(task)} className="mt-1 h-4 w-4 rounded border-slate-300 accent-indigo-600" />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className={`block font-semibold ${task.done ? "text-slate-400 line-through" : "text-slate-900"}`}>{task.task}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>담당: {task.assignee_name || "미정"}</span><span>마감: {task.due_date || "미정"}</span>
                      {task.status_flag === "확인 필요" && <span className="font-semibold text-amber-700">확인 필요 · {task.ambiguity_reason}</span>}
                      {task.ping_note && <span className="font-semibold text-violet-700">{task.ping_note}</span>}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section className="space-y-6 lg:col-span-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-bold text-slate-900"><Users className="h-4 w-4 text-emerald-600" />확정된 결정 사항</h2>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">{decisions.length}건</span>
              </div>
              <div className="space-y-3">
                {decisions.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">아직 확정된 결정이 없습니다.</p>}
                {decisions.map((decision) => (
                  <article key={decision.id} className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3.5">
                    <div className="text-xs font-semibold text-emerald-700">{decision.topic} · {decision.decided_at}</div>
                    <p className="mt-1 font-medium text-slate-800">{decision.decision}</p>
                  </article>
                ))}
              </div>
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-bold text-slate-900">보류 안건</h2>
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">{openQuestions.length}건</span>
              </div>
              {openQuestions.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">보류 안건이 없습니다.</p> : (
                <ul className="space-y-2.5">
                  {openQuestions.map((question) => <li key={question.id} className="rounded-xl border border-amber-100 bg-amber-50/60 p-3 text-sm text-slate-700"><strong className="font-semibold text-slate-900">{question.topic}</strong>{question.context && <span className="mt-1 block text-xs text-slate-600">{question.context}</span>}</li>)}
                </ul>
              )}
            </section>
          </section>
        </div>

        {latestMeeting && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div><h2 className="font-bold text-slate-900">최근 회의 요약</h2><p className="mt-1 text-xs text-slate-500">회의 날짜 {latestMeeting.meeting_date}</p></div>
              <CalendarDays className="h-5 w-5 text-indigo-500" />
            </div>
            {Array.isArray(latestMeeting.summary_3lines) && latestMeeting.summary_3lines.length > 0 ? (
              <ol className="mt-3 list-inside list-decimal space-y-1 text-sm text-slate-700">{latestMeeting.summary_3lines.map((line: string, index: number) => <li key={index}>{line}</li>)}</ol>
            ) : <p className="mt-3 text-sm text-slate-500">저장된 요약이 없습니다.</p>}
            <details className="mt-3 text-sm text-slate-600"><summary className="cursor-pointer font-semibold">회의 원문 보기</summary><p className="mt-2 whitespace-pre-wrap">{latestMeeting.raw_input}</p></details>
          </section>
        )}
      </main>
    </div>
  );
}

