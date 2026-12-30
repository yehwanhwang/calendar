import { useStore } from '../store';
import { AI_CONSENT_TEXT } from '../lib/ai';

/** AI 를 쓰는 서버 함수 부르기: 아직 AI 를 켜지 않았으면 켤지 묻고 한 번 더 부른다. 켜지 않으면 null */
export function useAiCall() {
  const { repo, confirm, reload } = useStore();
  return async <T,>(fn: string, p: Record<string, unknown>): Promise<T | null> => {
    try {
      return await repo.ai<T>(fn, p);
    } catch (e) {
      if ((e as { code?: string }).code !== 'ai_consent_required') throw e;
      if (!(await confirm(AI_CONSENT_TEXT, '켜기'))) return null;
      await repo.ai('setAiConsent', { on: true });
      await reload('members');
      return repo.ai<T>(fn, p);
    }
  };
}
