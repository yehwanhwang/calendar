import { PhotoImg } from './DiaryView';
import { Icon } from './ui';

/** 일정 대화 AI 의 프사: 사진이 있으면 사진, 없으면 동그라미 안 로봇 */
export function BotAvatar({ photo, size = 28 }: { photo: { f: string; t: string } | null; size?: number }) {
  return (
    <span className="bot-ava" style={{ width: size, height: size }} aria-label="AI">
      {photo ? <PhotoImg photo={{ ...photo, w: 1, h: 1 }} eager alt="AI 프사" /> : <Icon name="robot" size={Math.round(size * 0.64)} />}
    </span>
  );
}
