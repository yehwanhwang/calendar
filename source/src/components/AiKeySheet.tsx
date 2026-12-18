import { useState } from 'react';
import { useStore } from '../store';
import { AI_PROVIDER_NAME, providerOfKey, type AiStatus } from '../lib/ai';
import { Sheet, TintButton } from './ui';

/** 설정 → AI 줄에 보이는 짧은 글 */
export function aiKeyLabel(st: AiStatus | null): string {
  if (!st) return '';
  if (st.key) return `${AI_PROVIDER_NAME[st.key.provider]} ${st.key.hint}`;
  return '없음';
}

/**
 * 내 AI 키(Claude 또는 ChatGPT). 붙여 넣으면 모양으로 어느 AI 인지 안다.
 * 서버 setAiKey(server/features/ai.js). 키는 짝에게도 화면에도 끝 네 글자만 보인다.
 */
export function AiKeySheet({ status, onClose, onSaved }: { status: AiStatus | null; onClose: () => void; onSaved: (st: AiStatus) => void }) {
  const { repo, showToast, confirm } = useStore();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const kind = providerOfKey(key);
  const typed = key.trim().length > 0;

  const save = async () => {
    if (!typed) return onClose();
    if (!kind) return showToast('Claude 키(sk-ant-…)나 ChatGPT 키(sk-…)를 그대로 붙여 넣어 주세요.');
    setBusy(true);
    try {
      onSaved(await repo.ai<AiStatus>('setAiKey', { key: key.trim() }));
      onClose();
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await confirm('내 AI 키를 지울까요? 지우면 내 물음에는 AI가 답하지 않아요.', '지우기'))) return;
    setBusy(true);
    try {
      onSaved(await repo.ai<AiStatus>('setAiKey', { key: '' }));
    } catch (e) {
      showToast((e as Error).message);
    } finally {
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
          {busy ? '확인 중…' : '완료'}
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
            <button type="button" className="row tint" disabled={busy} onClick={() => void remove()}>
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
              placeholder={status?.key ? '새 키로 바꾸기' : 'sk-ant-… 또는 sk-…'}
              aria-label="AI 키"
              onChange={(e) => setKey(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void save()}
            />
            {kind && <span className="v">{AI_PROVIDER_NAME[kind]}</span>}
          </label>
        </div>
        <p className="group-foot">
          Claude는 console.anthropic.com, ChatGPT는 platform.openai.com 의 API Keys에서 만들어 붙여 넣어요. 요금은 키 주인 계정에서 나가고, 키는 다른 사람에게 보이지 않아요.
        </p>
      </div>
    </Sheet>
  );
}
