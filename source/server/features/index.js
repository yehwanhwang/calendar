// 커플 저장소에 덧붙이는 기능 목록. 기능마다 파일 하나를 만들고 여기에 한 줄씩 넣는다.
// 기능 파일 모양: export default (ctx) => ({ fns: { 화면이 부르는 함수 }, internal: { 서버(cron 등)만 부르는 함수 } })
// ctx 에 들어 있는 것은 server/couple.js 의 "덧붙인 기능" 부분과 multi-couple/extending.md 를 본다.
import ai from './ai.js';
import aiChat from './ai-chat.js';
import anniversary from './anniversary.js';
import calTabs from './cal-tabs.js';
import eventDraft from './event-draft.js';
import freetime from './freetime.js';
import prep from './prep.js';
import trash from './trash.js';

export const FEATURES = [ai, aiChat, calTabs, eventDraft, freetime, anniversary, prep, trash];
