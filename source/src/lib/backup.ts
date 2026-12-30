// 내 데이터 내려받기(JSON 한 파일). 설정과 연결 해제 뒤 화면에서 같이 쓴다.
import type { Repo } from './repo';
import { todayLocal } from './dates';

export async function downloadBackup(repo: Repo): Promise<void> {
  const data = await repo.exportData();
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `calendar-${todayLocal()}.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
