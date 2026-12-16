// 일정 대화방의 '도우미'(서버 server/features/prep.js). 화면·서버가 같이 쓴다.
import type { Comment } from './types';

export const BOT_NAME = '도우미';

/** 도우미를 불렀는지: 말에 '도우미' 라는 낱말이 들어 있으면 */
export const callsBot = (body: unknown): boolean => typeof body === 'string' && body.includes(BOT_NAME);

/** 도우미가 남긴 말인지 */
export const isBot = (c: Pick<Comment, 'bot'>): boolean => c.bot === true;

/** '준비물에 넣기' 버튼 글: 준비물에 넣기 (아이젠·장갑·핫팩) */
export const addItemsLabel = (items: string[]): string => `준비물에 넣기 (${items.join('·')})`;
