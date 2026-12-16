import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const { meetingInput, roomMembers, existingDecisions, meetingDate } = await req.json();
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      return NextResponse.json({ error: "OPENAI_API_KEY가 설정되지 않았습니다." }, { status: 500 });
    }

    const systemPrompt = `당신은 팀원들이 회의에서 정한 내용과 각자 해야 할 일을 한눈에 확인하도록 정리하는 '회의 정리 AI 에이전트'입니다.
입력 정보:
- 방 참여자 목록: ${JSON.stringify(roomMembers)}
- 기존 확정 결정 사항: ${JSON.stringify(existingDecisions)}
- 오늘 회의 날짜: ${meetingDate}

규칙:
1. 상대 날짜("내일", "다음 주 수요일" 등)는 오늘 회의 날짜 기준으로 정확한 YYYY-MM-DD로 변환하세요.
2. 기존 확정 결정 사항과 상충되는 새로운 결정이 있으면 conflicts 배열에 추가하세요.
3. 담당자나 마감일이 모호하면 추측하지 말고 status_flag를 "확인 필요"로 설정하고 ambiguity_reason을 적으세요.
4. 반드시 유효한 JSON만 출력하세요.

출력 JSON 스키마:
{
  "summary_3lines": ["요약1", "요약2", "요약3"],
  "decisions": [{ "topic": "안건", "decision": "결정 내용", "source_quote": "근거 발화" }],
  "open_questions": [{ "topic": "보류 안건", "context": "사유" }],
  "conflicts": [{ "existing_decision_id": "기존ID", "topic": "안건", "old_decision": "기존 내용", "new_decision": "새 내용" }],
  "action_items": [{ "task": "할 일", "assignee_name": "이름 또는 null", "due_date": "YYYY-MM-DD 또는 null", "status_flag": "확정 | 확인 필요", "ambiguity_reason": "사유 또는 null", "source_quote": "근거 발화" }]
}`;

    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: meetingInput },
        ],
      }),
    });

    const data = await res.json();
    const parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}");
    return NextResponse.json(parsed);
  } catch (err) {
    return NextResponse.json({ error: "회의 분석 중 오류가 발생했습니다." }, { status: 500 });
  }
}
