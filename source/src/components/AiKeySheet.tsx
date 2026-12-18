import { useEffect, useState } from "react";
import { useStore } from "../store";
import {
  ABOUT_MAX,
  AI_PROVIDER_NAME,
  providerOfKey,
  type AiStatus,
} from "../lib/ai";
import { Sheet, TintButton } from "./ui";

/** 설정 → AI 줄에 보이는 짧은 글 */
export function aiKeyLabel(st: AiStatus | null): string {
  if (!st) return "";
  if (st.key) return `${AI_PROVIDER_NAME[st.key.provider]} ${st.key.hint}`;
  return st.shared ? "공용 키" : "넣기";
}

/**
 * 내 AI 키(Claude 또는 ChatGPT)와 나에 대해. 키는 붙여 넣으면 모양으로 어느 AI 인지 안다.
 * 서버 setAiKey·setAiAbout(server/features/ai.js). 키는 짝에게도 화면에도 끝 네 글자만 보인다.
 */
export function AiKeySheet({
  status,
  onClose,
  onSaved,
}: {
  status: AiStatus | null;
  onClose: () => void;
  onSaved: (st: AiStatus) => void;
}) {
  const { repo, showToast, confirm } = useStore();
  const [key, setKey] = useState("");
  const [about, setAbout] = useState(status?.about ?? "");
  const [busy, setBusy] = useState(false);
  useEffect(() => setAbout(status?.about ?? ""), [status?.about]);
  const kind = providerOfKey(key);
  const typed = key.trim().length > 0;

  const save = async () => {
    if (typed && !kind)
      return showToast(
        "Claude 키(sk-ant-…)나 ChatGPT 키(sk-…)를 그대로 붙여 넣어 주세요.",
      );
    setBusy(true);
    try {
      let st = status;
      if (typed) st = await repo.ai<AiStatus>("setAiKey", { key: key.trim() });
      if (about.trim() !== (status?.about ?? ""))
        st = await repo.ai<AiStatus>("setAiAbout", { text: about });
      if (st) onSaved(st);
      onClose();
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };
  const remove = async () => {
    if (
      !(await confirm(
        "내 AI 키를 지울까요? 지우면 내 물음에는 AI가 답하지 않아요.",
        "지우기",
      ))
    )
      return;
    setBusy(true);
    try {
      onSaved(await repo.ai<AiStatus>("setAiKey", { key: "" }));
      setBusy(false);
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="내 AI 키"
      onClose={onClose}
      left={<TintButton onClick={onClose}>취소</TintButton>}
      right={
        <TintButton bold disabled={busy} onClick={save}>
          {busy ? "확인 중…" : "완료"}
        </TintButton>
      }
    >
      <div className="group-wrap">
        {status?.key && (
          <div className="group">
            <div className="row">
              <span className="k">지금 쓰는 키</span>
              <span className="v">
                {AI_PROVIDER_NAME[status.key.provider]} {status.key.hint}
              </span>
            </div>
            <button
              type="button"
              className="row tint"
              disabled={busy}
              onClick={() => void remove()}
            >
              키 지우기
            </button>
          </div>
        )}
        <div className="group">
          <label className="row">
            <input
              type="password"
              value={key}
              autoComplete="off"
              spellCheck={false}
              placeholder={
                status?.key ? "새 키로 바꾸기" : "sk-ant-… 또는 sk-…"
              }
              aria-label="AI 키"
              onChange={(e) => setKey(e.target.value)}
            />
            {kind && <span className="v">{AI_PROVIDER_NAME[kind]}</span>}
          </label>
        </div>
        <p className="group-foot">
          Claude는 console.anthropic.com, ChatGPT는 platform.openai.com 의 API
          Keys에서 만들어 붙여 넣어요. 요금은 키 주인 계정에서 나가고, 키는
          짝에게도 보이지 않아요.
        </p>

        <p className="group-label">나에 대해</p>
        <div className="group">
          <div className="row-block">
            <textarea
              value={about}
              maxLength={ABOUT_MAX}
              placeholder="예) 추위를 많이 타요. 주말엔 산이나 클라이밍을 가요."
              aria-label="나에 대해"
              onChange={(e) => setAbout(e.target.value)}
            />
          </div>
        </div>
        <p className="group-foot">
          ChatGPT나 Claude 앱에 "내 메모리 전부 보여 줘"라고 물어 나온 걸 붙여
          넣어도 돼요. 내가 물은 답에만 같이 보내고 짝에게는 보이지 않아요.
        </p>
      </div>
    </Sheet>
  );
}
