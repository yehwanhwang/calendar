// 일정 대화방의 AI(서버 server/features/prep.js). 화면·서버가 같이 쓴다.
// 이름 없이 로봇 프사를 단 대화 참여자로 보인다(2026-12-17 사용자: 같이 대화에 참여하는 것처럼, 알림도).
import type { Comment } from './types';

/** 서버에 남는 작성자 이름(화면에는 로봇 프사만). 옛 앱에는 이 이름의 말로 보인다 */
export const BOT_NAME = '미리 챙겨요';
/**
 * 대화 말 가운데 AI 가 읽어 볼 만한 것: 글이 네 글자 이상이고 글자(한글·영문·숫자)가 있으면.
 * 서버는 이런 말만 판단하고, 화면은 이런 말을 보낸 뒤 잠깐 동안 한 줄 답을 기다린다.
 */
export const worthReading = (body: unknown): boolean => {
  if (typeof body !== 'string') return false;
  const t = body.trim();
  return t.replace(/\s/g, '').length >= 4 && /[가-힣A-Za-z0-9]/.test(t);
};

/** AI 가 남긴 말인지 */
export const isBot = (c: Pick<Comment, 'bot'>): boolean => c.bot === true;

/** '준비물에 넣기' 버튼 글: 준비물에 넣기 (아이젠·장갑·핫팩) */
export const addItemsLabel = (items: string[]): string => `준비물에 넣기 (${items.join('·')})`;
