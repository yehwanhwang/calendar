import type { DiaryPhoto } from './types';

// 대화·일기 사진을 이 기기에 내려받는다(웹은 다운로드 폴더, 앱은 갤러리). 이름·문구는 앱 domain/PhotoFile.kt 와 같게.

const two = (n: number) => String(n).padStart(2, '0');

/** calendar-20261226-185312.jpg, 여러 장이면 뒤에 -1, -2 */
export function photoFileName(at: Date, index: number, count: number): string {
  const day = `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}`;
  const time = `${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
  return `calendar-${day}-${time}${count > 1 ? `-${index + 1}` : ''}.jpg`;
}

export function savedText(done: number, count: number): string {
  if (done === 0) return '사진을 저장하지 못했어요. 다시 해 주세요.';
  if (done < count) return `사진 ${count}장 중 ${done}장만 저장했어요.`;
  return count > 1 ? `사진 ${count}장을 저장했어요.` : '사진을 저장했어요.';
}

/** 늘 큰 것(f)을 받아 내려받고, 보여 줄 안내 문구를 돌려준다 */
export async function savePhotos(repo: { photoUrl(id: string): Promise<string> }, photos: DiaryPhoto[]): Promise<string> {
  const at = new Date();
  let done = 0;
  for (const [i, p] of photos.entries()) {
    try {
      const a = document.createElement('a');
      a.href = await repo.photoUrl(p.f);
      a.download = photoFileName(at, i, photos.length);
      document.body.append(a);
      a.click();
      a.remove();
      done++;
      // 여러 장을 한꺼번에 누르면 브라우저가 앞의 것을 버린다
      if (i < photos.length - 1) await new Promise((r) => setTimeout(r, 300));
    } catch {
      /* 못 받은 사진은 건너뛰고 몇 장인지 알린다 */
    }
  }
  return savedText(done, photos.length);
}
