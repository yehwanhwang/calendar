import { useEffect, useMemo, useRef, useState } from 'react';
import { useBackClose } from '../lib/backstack';
import { SHOW_PHOTOS } from '../lib/features';
import { back, go, goHome, useStore } from '../store';
import type { Comment, DiaryPhoto } from '../lib/types';
import type { VideoFile } from '../lib/videoFile';
import { REACTIONS } from '../lib/types';
import { occurrenceAt } from '../lib/recurrence';
import { applyHeart, isHearted, yearsAt } from '../lib/anniversary';
import { formatDay, formatStamp, formatTime, todayLocal } from '../lib/dates';
import { formatLunar } from '../lib/lunar';
import { preparePhoto } from '../lib/photos';
import { failedText, lanes, UPLOAD_LANES } from '../lib/uploads';
import { savePhotos } from '../lib/savePhoto';
import { botProfile, worthReading } from '../lib/bot';
import { sameRun } from '../lib/chatRun';
import { BotAvatar, Face } from './BotAvatar';
import { CopySheet } from './CopySheet';
import { useRemoveEvent } from './useRemoveEvent';
import { repeatText as repeatWords } from '../lib/repeatEdit';
import { remindLabel } from '../lib/remind';
import { mapUrl } from '../lib/place';
import { EventChecks } from './EventChecks';
import { PdfCard, usePdf } from './PdfCard';
import { PlayMark, saveVideo, useVideos, VideoSending, VideoViewer } from './VideoBubble';
import { PhotoImg, Viewer } from './DiaryView';
import { BackButton, Dot, Icon, Nav, Sheet, TintButton } from './ui';

/** 한 번에 보내는 사진 수 */
const MAX_PHOTOS = 10;

export function EventRoom({ id, date }: { id: string; date: string | null }) {
  const { events, repo, user, nameOf, saveEvent, addComment, showToast, versions, confirm, choose, catOf, canWriteTodo, me, partner, members, alone, oneCategory } = useStore();
  const remove = useRemoveEvent();
  const bot = botProfile([me, partner].filter((m): m is NonNullable<typeof m> => !!m));
  const event = events.find((e) => e.id === id);
  const [comments, setComments] = useState<Comment[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [picker, setPicker] = useState<string | null>(null);
  useBackClose(picker !== null, () => setPicker(null));
  // 사진: 올리는 중(고른 사진 미리보기와 올린 수), 크게 보기
  const [uploading, setUploading] = useState<{ previews: string[]; done: number } | null>(null);
  const [viewer, setViewer] = useState<{ photos: DiaryPhoto[]; start: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);
  const [attaching, setAttaching] = useState(false);
  const pdf = usePdf(event, (c) => setComments((l) => (l.some((x) => x.id === c.id) ? l : [...l, c])));
  const videos = useVideos(event, (c) => setComments((l) => (l.some((x) => x.id === c.id) ? l : [...l, c])));
  const [playing, setPlaying] = useState<VideoFile | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const firstLoad = useRef(true);
  // 대화가 없으면 화면이 허전하지 않게 메모·준비물을 펼쳐서 연다(처음 불러올 때 한 번).
  const [detailOpen, setDetailOpen] = useState(false);
  const openDecided = useRef(false);
  // 접힌 요약의 '+ 준비물'을 누르면 펼치면서 바로 적을 수 있게 입력 칸에 커서를 둔다
  const [focusAdd, setFocusAdd] = useState(false);

  // 물을 만한 말을 보낸 뒤나 AI 가 찾아보는 중(•••)이면 2분까지 자주 받아 온다
  const waitingBot = comments.some((c) => c.bot && c.pending);
  const askedAt = useRef(0);
  useEffect(() => {
    if (!waitingBot && Date.now() - askedAt.current > 5_000) return;
    const started = Date.now();
    const t = window.setInterval(() => {
      if (Date.now() - started > 120_000) window.clearInterval(t);
      else void repo.refresh?.();
    }, 3000);
    return () => window.clearInterval(t);
  }, [waitingBot, comments.length, repo]);

  useEffect(() => {
    let alive = true;
    repo
      .listComments(id)
      .then((list) => {
        if (!alive) return;
        setComments(list);
        if (!openDecided.current) {
          openDecided.current = true;
          setDetailOpen(list.length === 0);
        }
      })
      .catch((e) => showToast((e as Error).message));
    return () => {
      alive = false;
    };
  }, [id, repo, versions.comments, versions.reactions, showToast]);

  // 대화가 있으면 처음 불러왔을 때 바로 맨 아래(최근 말)로, 그 뒤 새 말이 오면 부드럽게 아래로.
  // 일정 정보는 위로 올리면 보인다.
  useEffect(() => {
    if (firstLoad.current) {
      if (comments.length === 0) return;
      firstLoad.current = false;
      endRef.current?.scrollIntoView({ block: 'end' });
      return;
    }
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [comments.length, uploading !== null, pdf.sending.length, videos.sending.length, videos.sending.filter((v) => v.preview).length]);

  // 위 요약을 펼치거나 접어 대화 칸 높이가 바뀌어도 최근 말이 보이게
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [detailOpen]);

  // 맨 아래 말을 누르면 단추 줄(반응·복사·저장)이 입력 칸 뒤로 숨지 않게
  useEffect(() => {
    if (picker) document.querySelector('.bubbles .tapback')?.scrollIntoView({ block: 'nearest' });
  }, [picker]);

  // 입력창이 글에 맞춰 늘어나게
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [text]);

  const occ = useMemo(() => (event ? occurrenceAt(event, date) : null), [event, date]);
  // 하트를 누른 직후 값(서버 답 전). 훅은 아래 '찾을 수 없는 일정' 돌려주기보다 앞에 둔다:
  // 알림을 눌러 열면 일정을 받아 오기 전에 한 번 그려져, 뒤에 두면 훅 수가 달라져 화면이 하얗게 죽는다
  const [heartNow, setHeartNow] = useState<boolean | null>(null);
  const [copying, setCopying] = useState(false);
  // 알림을 눌러 막 생긴 일정을 열면 받아 오는 동안 잠깐 없다. '찾을 수 없어요'는 조금 기다렸다가 말한다
  const [waited, setWaited] = useState(false);
  const missing = !event || !occ;
  useEffect(() => {
    if (!missing) return;
    void repo.refresh?.();
    const t = window.setTimeout(() => setWaited(true), 3000);
    return () => window.clearTimeout(t);
  }, [missing, repo]);

  if (!event || !occ) {
    return (
      <div className="screen">
        <Nav left={<BackButton onClick={() => back('/')} />} />
        <p className="empty">{waited ? '지워졌거나 찾을 수 없는 일정이에요.' : '불러오는 중…'}</p>
      </div>
    );
  }

  const cat = catOf(event);
  const isTodo = cat.kind === 'todo';
  // 할 일은 각자 자기 것만 고친다(상대 목록은 읽기만)
  const canCheck = !isTodo || (canWriteTodo && (!event?.createdBy || event.createdBy === me?.userId));
  // 혼자 쓸 때 이 칸은 대화가 아니라 메모와 AI 에게 묻는 자리다
  const aiOn = !!me?.prefs?.aiConsent;
  const emptyHint = !alone
    ? '첫 마디를 남기거나 준비물 캡처, 예약 PDF 를 올려 보세요. 날씨·길 상황을 물으면 AI도 대화에 들어와 찾아봐 줘요.'
    : aiOn
      ? '날씨·길 상황처럼 궁금한 걸 적으면 AI 가 찾아봐 답해 줘요. 메모나 준비물 캡처, 예약 PDF 를 남겨 둬도 좋아요.'
      : '메모나 준비물 캡처, 예약 PDF 를 남겨 보세요. 설정에서 AI 를 켜면 날씨·길 상황도 물어볼 수 있어요.';
  const composerHint = !alone ? '메시지' : aiOn ? 'AI 에게 묻거나 메모 남기기' : '메모 남기기';
  const years = event.isAnniversary ? yearsAt(event, occ.date) : 0;
  const multi = occ.date !== occ.endDate;
  const withYear = occ.date.slice(0, 4) !== todayLocal().slice(0, 4);
  const repeatText =
    event.repeat === 'lunar_yearly' && event.lunarMonth && event.lunarDay
      ? `${formatLunar(event.lunarMonth, event.lunarDay, event.lunarLeap)} 매년 반복`
      : repeatWords(event);
  const remind = remindLabel(event);

  // 하트: 편집에 들어가지 않고 여기서 바로 켜고 끈다(2026-12-18 사용자). 서버 답을 기다리지 않고 먼저 바꿔 보인다
  const hearted = heartNow ?? isHearted(event);
  const toggleHeart = async () => {
    const on = !hearted;
    setHeartNow(on);
    try {
      await saveEvent(applyHeart(event, on), false, event);
      if (on) showToast('한 달 앞부터 달력 위에 D-day 로 보여요.');
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setHeartNow(null);
    }
  };

  const addItems = async (c: Comment) => {
    try {
      await repo.ai('addPrepItems', { commentId: c.id });
      showToast('준비물에 추가했어요');
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const c = await addComment(event, body);
      setComments((list) => (list.some((x) => x.id === c.id) ? list : [...list, c]));
      setText('');
      if (worthReading(body)) askedAt.current = Date.now();
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  // 사진 고르면 바로 올려서 사진 말 하나로 보낸다(준비물 캡처 등)
  const sendPhotos = async (files: File[]) => {
    if (!files.length || uploading) return;
    const list = files.slice(0, MAX_PHOTOS);
    if (files.length > MAX_PHOTOS) showToast(`사진은 한 번에 ${MAX_PHOTOS}장까지 보내요.`);
    const previews = list.map((f) => URL.createObjectURL(f));
    setUploading({ previews, done: 0 });
    // 여러 장을 나란히 올리고, 보낼 때는 고른 순서대로
    const lane = lanes(UPLOAD_LANES);
    const results = await Promise.allSettled(
      list.map((f) =>
        lane(async (): Promise<DiaryPhoto> => {
          const prep = await preparePhoto(f, { chat: true });
          URL.revokeObjectURL(prep.preview);
          const ids = await repo.uploadPhoto(prep.full, prep.thumb, todayLocal());
          setUploading((u) => (u ? { ...u, done: u.done + 1 } : u));
          return { ...ids, w: prep.w, h: prep.h };
        }),
      ),
    );
    const photos = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed.length) showToast(`${failedText(failed.length, failed[0].reason)} 그 사진만 다시 보내 주세요.`);
    try {
      if (photos.length) {
        const c = await addComment(event, '', photos);
        setComments((l) => (l.some((x) => x.id === c.id) ? l : [...l, c]));
      }
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      previews.forEach((u) => URL.revokeObjectURL(u));
      setUploading(null);
    }
  };

  // 말을 눌러 뜨는 줄: 반응 뒤에 글 복사·사진 저장
  const copyBody = async (c: Comment) => {
    setPicker(null);
    try {
      await navigator.clipboard.writeText(c.body);
      showToast('글을 복사했어요.');
    } catch {
      showToast('복사하지 못했어요. 다시 해 주세요.');
    }
  };
  const talkActs = (c: Comment) => (
    <>
      {c.body && !c.file && !c.pending && (
        <button type="button" onClick={() => void copyBody(c)} aria-label="글 복사">
          <Icon name="copy" size={18} />
        </button>
      )}
      {c.video && (
        <button
          type="button"
          onClick={() => {
            setPicker(null);
            void saveVideo(repo, c.video!).then(showToast);
          }}
          aria-label="동영상 저장"
        >
          <Icon name="download" size={19} />
        </button>
      )}
      {!c.video && !!c.photos?.length && (
        <button
          type="button"
          onClick={() => {
            setPicker(null);
            void savePhotos(repo, c.photos!).then(showToast);
          }}
          aria-label={c.photos.length > 1 ? `사진 ${c.photos.length}장 저장` : '사진 저장'}
        >
          <Icon name="download" size={19} />
        </button>
      )}
    </>
  );

  const react = async (commentId: string, emoji: string) => {
    setPicker(null);
    try {
      await repo.toggleReaction(commentId, emoji);
      setComments(await repo.listComments(id));
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  const removeComment = async (commentId: string) => {
    setPicker(null);
    if (!(await confirm('이 댓글을 지울까요?'))) return;
    try {
      await repo.deleteComment(commentId);
      setComments((list) => list.filter((c) => c.id !== commentId));
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  /** 반복 일정은 이 날만 고칠지 전체를 고칠지 먼저 고른다 */
  const edit = async () => {
    if (event.repeat === 'none') return go(`/edit/${event.id}`);
    const got = await choose('반복되는 일정이에요. 어디까지 고칠까요?', [
      { id: 'one', label: '이 날만' },
      { id: 'all', label: '반복 전체' },
    ]);
    if (got) go(`/edit/${event.id}?d=${occ.date}${got === 'one' ? `&one=${occ.date}` : ''}`);
  };

  // 편집 화면까지 가지 않고 여기서 바로 지운다
  const removeEvent = async () => {
    if (!event) return;
    try {
      if (await remove(event, occ.date)) goHome(occ.date);
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  const groupReactions = (c: Comment) => {
    const map = new Map<string, { emoji: string; count: number; mine: boolean }>();
    for (const r of c.reactions) {
      const g = map.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false };
      g.count++;
      if (r.userId === user?.id) g.mine = true;
      map.set(r.emoji, g);
    }
    return Array.from(map.values());
  };

  const doneCount = event.checklist.filter((c) => c.done).length;
  // 준비물을 바로 넣는 칸이 있어 늘 펼칠 수 있다(넣을 수 없는 상대 할 일 목록만 빼고)
  const hasDetail = canCheck || !!repeatText || !!event.place || !!remind || !!event.memo || event.checklist.length > 0;
  const checkWord = isTodo ? '할 일' : '준비물';
  const whenLine = multi
    ? `${formatDay(occ.date, withYear)}${event.startTime ? ` ${formatTime(event.startTime)}` : ''} – ${formatDay(occ.endDate, withYear)}${event.endTime ? ` ${formatTime(event.endTime)}` : ''}`
    : `${formatDay(occ.date, withYear)} · ${event.startTime ? `${formatTime(event.startTime)} – ${formatTime(event.endTime)}` : '하루 종일'}`;

  return (
    <div className="screen detail">
      <Nav
        line
        left={<BackButton onClick={() => back('/')} />}
        right={
          isTodo && !canCheck ? undefined : (
            <>
              <TintButton label="일정 복사" onClick={() => setCopying(true)}>
                복사
              </TintButton>
              <TintButton onClick={() => void edit()}>편집</TintButton>
              <TintButton label="일정 삭제" danger onClick={() => void removeEvent()}>
                삭제
              </TintButton>
            </>
          )
        }
      />

      {/* 일정 요약은 위에 고정하고 아래 대화만 넘긴다. 누르면 메모·준비물이 펼쳐진다. */}
      <section className={`room-sum ${detailOpen ? 'open' : ''} ${isTodo ? '' : 'has-heart'}`}>
        <button type="button" className="room-sum-head" disabled={!hasDetail} aria-expanded={hasDetail ? detailOpen : undefined} onClick={(e) => {
            setFocusAdd(!detailOpen && !!(e.target as HTMLElement).closest('.room-chip.add'));
            setDetailOpen((v) => !v);
          }}>
          {/* 일정 카테고리가 하나뿐이면 이름을 적지 않는다 */}
          {(isTodo || !oneCategory) && (
            <span className="room-cat">
              <Dot color={cat.color} small />
              {cat.name}
            </span>
          )}
          <span className="room-title">
            {isTodo ? `${formatDay(occ.date)} ${cat.name}` : event.title}
            {years > 0 && <span className="anniv-chip">{years}주년</span>}
          </span>
          {!isTodo && <span className="room-when">{whenLine}</span>}
          {hasDetail && !detailOpen && (
            <span className="room-chips">
              {event.place && <span className="room-chip">{event.place}</span>}
              {remind && <span className="room-chip">{remind} 알림</span>}
              {repeatText && <span className="room-chip">{repeatText}</span>}
              {event.memo && <span className="room-chip">메모</span>}
              {event.checklist.length > 0 && (
                <span className="room-chip">
                  {checkWord} <b>{doneCount}/{event.checklist.length}</b>
                </span>
              )}
              {canCheck && event.checklist.length === 0 && <span className="room-chip add">+ {checkWord}</span>}
              <span className="room-more-label">자세히</span>
            </span>
          )}
        </button>
        {!isTodo && (
          <button
            type="button"
            className={`room-heart ${hearted ? 'on' : ''}`}
            aria-label="달력 위에 D-day 로 보기"
            aria-pressed={hearted}
            onClick={() => void toggleHeart()}
          >
            <Icon name="heart" size={26} filled={hearted} />
          </button>
        )}
        {detailOpen && hasDetail && (
          <div className="room-more">
            {event.place && (
              <a className="d-place" href={mapUrl(event.place)} target="_blank" rel="noreferrer">
                <Icon name="pin" size={18} />
                <span className="t">{event.place}</span>
                <span className="go">지도 보기</span>
              </a>
            )}
            {remind && <div className="d-memo">{remind} 알림</div>}
            {repeatText && <div className="d-memo">{repeatText}</div>}
            {event.memo && <div className="d-memo">{event.memo}</div>}
            <EventChecks event={event} todo={isTodo} canEdit={canCheck} focusAdd={focusAdd} onEmptied={() => goHome(occ.date)} />
            <button type="button" className="room-fold" onClick={() => setDetailOpen(false)}>
              접기
            </button>
          </div>
        )}
      </section>

      <div className="detail-scroll">
        {!isTodo && SHOW_PHOTOS && (
          <>
            <p className="d-section-title">사진·동영상</p>
            <div className="photo-slot">
              <Icon name="photo" size={22} />
              <span>2단계에서 원드라이브를 연결하면, 이 일정 시간에 둘이 찍은 사진과 동영상이 올리지 않아도 여기 모여요.</span>
            </div>
          </>
        )}
        {comments.length === 0 && !uploading && !pdf.sending.length && !videos.sending.length && <p className="hint pad-x">{emptyHint}</p>}
        <ul className="bubbles">
          {comments.map((c, i) => {
            if (c.bot) {
              // AI 는 로봇 프사를 단 대화 참여자(짝의 말처럼 왼쪽 말풍선)
              // 짝의 말과 같은 모양: 이어 말하면 첫 말에만 프사·이름
              const grouped = groupReactions(c);
              const first = !sameRun(comments[i - 1], c);
              return (
                <li key={c.id} className={`theirs side bot ${first ? 'first' : ''}`}>
                  {first ? <BotAvatar photo={bot.avatar} /> : <span className="side-gap" aria-hidden="true" />}
                  <div className="side-col">
                    {first && bot.name && <span className="author">{bot.name}</span>}
                    <button type="button" className="bubble" aria-expanded={picker === c.id} onClick={() => setPicker(picker === c.id ? null : c.id)}>
                      {c.pending ? <span className="typing" aria-label="찾아보는 중">•••</span> : c.body}
                    </button>
                    {!c.pending &&
                      c.items &&
                      c.items.length > 0 &&
                      (c.itemsAdded ? (
                        <span className="bot-add done">
                          <Icon name="check" size={16} weight={2.4} />
                          <span className="bot-add-t">준비물에 추가했어요</span>
                        </span>
                      ) : (
                        <button type="button" className="bot-add" onClick={() => void addItems(c)}>
                          <Icon name="plus" size={16} weight={2.4} />
                          <span className="bot-add-t">준비물 추가</span>
                          <span className="bot-add-items">{c.items.join(' · ')}</span>
                        </button>
                      ))}
                    {grouped.length > 0 && (
                      <span className="reactions">
                        {grouped.map((g) => (
                          <button type="button" key={g.emoji} className={g.mine ? 'mine' : ''} onClick={() => react(c.id, g.emoji)} aria-label={`${g.emoji} ${g.count}`}>
                            {g.emoji}
                            {g.count > 1 && <small>{g.count}</small>}
                          </button>
                        ))}
                      </span>
                    )}
                    {picker === c.id && (
                      <span className="tapback">
                        {REACTIONS.map((r) => (
                          <button type="button" key={r} onClick={() => react(c.id, r)} aria-label={`${r} 반응`}>
                            {r}
                          </button>
                        ))}
                        {talkActs(c)}
                        <button type="button" className="del" onClick={() => removeComment(c.id)} aria-label="AI 말 지우기">
                          <Icon name="trash" size={18} />
                        </button>
                      </span>
                    )}
                    <span className="stamp">{formatStamp(c.createdAt)}</span>
                  </div>
                </li>
              );
            }
            const mine = c.authorId === user?.id;
            const who = c.authorId ? nameOf(c.authorId) : (c.authorName ?? '');
            // 짝의 말은 AI 말과 같이 프사 + 이름(이어 말하면 첫 말에만)
            const first = !mine && !sameRun(comments[i - 1], c);
            const grouped = groupReactions(c);
            const inner = (
              <>
                {first && who && <span className="author">{who}</span>}
                {c.photos && c.photos.length > 0 && (
                  <div className={`bubble-photos ${c.photos.length === 1 ? 'one' : ''}`}>
                    {c.photos.map((p, k) => (
                      <button
                        type="button"
                        key={p.f}
                        style={c.photos!.length === 1 ? { aspectRatio: String(Math.min(1.6, Math.max(0.6, p.w / p.h))) } : undefined}
                        onClick={() => (c.video ? setPlaying(c.video) : setViewer({ photos: c.photos!, start: k }))}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setPicker(c.id);
                        }}
                        aria-label={c.video ? '동영상 재생' : `사진 ${k + 1} 크게 보기`}
                      >
                        <PhotoImg photo={p} alt={c.video ? '' : `${who}의 사진 ${k + 1}`} />
                        {c.video && <PlayMark ms={c.video.ms} />}
                      </button>
                    ))}
                  </div>
                )}
                {c.file && (
                  <PdfCard file={c.file} state={pdf.opening === c.file.id ? '여는 중' : undefined} onOpen={() => void pdf.open(c.file!)} onMenu={() => setPicker(c.id)} />
                )}
                {!c.file && (c.body || !c.photos?.length) && (
                  <button type="button" className="bubble" aria-expanded={picker === c.id} onClick={() => setPicker(picker === c.id ? null : c.id)}>
                    {c.body}
                  </button>
                )}
                {grouped.length > 0 && (
                  <span className="reactions">
                    {grouped.map((g) => (
                      <button type="button" key={g.emoji} className={g.mine ? 'mine' : ''} onClick={() => react(c.id, g.emoji)} aria-label={`${g.emoji} ${g.count}`}>
                        {g.emoji}
                        {g.count > 1 && <small>{g.count}</small>}
                      </button>
                    ))}
                  </span>
                )}
                {picker === c.id && (
                  <span className="tapback">
                    {REACTIONS.map((r) => (
                      <button type="button" key={r} onClick={() => react(c.id, r)} aria-label={`${r} 반응`}>
                        {r}
                      </button>
                    ))}
                    {talkActs(c)}
                    {(mine || !c.authorId) && (
                      <button type="button" className="del" onClick={() => removeComment(c.id)} aria-label="댓글 지우기">
                        <Icon name="trash" size={18} />
                      </button>
                    )}
                  </span>
                )}
                <span className="stamp">{formatStamp(c.createdAt)}</span>
              </>
            );
            if (mine)
              return (
                <li key={c.id} className="mine">
                  {inner}
                </li>
              );
            const face = members.find((m) => m.userId === c.authorId);
            return (
              <li key={c.id} className={`theirs side ${first ? 'first' : ''}`}>
                {first ? <Face name={who} photo={face?.avatar ?? null} /> : <span className="side-gap" aria-hidden="true" />}
                <div className="side-col">{inner}</div>
              </li>
            );
          })}
          {uploading && (
            <li className="mine">
              <div className={`bubble-photos sending ${uploading.previews.length === 1 ? 'one' : ''}`}>
                {uploading.previews.map((u) => (
                  <button type="button" key={u} disabled>
                    <img src={u} alt="" />
                  </button>
                ))}
              </div>
              <span className="stamp">
                올리는 중 {uploading.done}/{uploading.previews.length}
              </span>
            </li>
          )}
          {videos.sending.map((v) => (
            <VideoSending key={v.key} job={v} />
          ))}
          {pdf.sending.map((f) => (
            <li key={f.key} className="mine">
              <PdfCard file={f} state="올리는 중" />
            </li>
          ))}
        </ul>
        <div ref={endRef} />
      </div>

      <div className="composer">
        <button type="button" className="attach" onClick={() => (repo.warmUploads(), setAttaching(true))} aria-label="사진·동영상·PDF 보내기" aria-haspopup="dialog">
          <Icon name="plus" size={20} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            const clips = files.filter((f) => f.type.startsWith('video/'));
            void sendPhotos(files.filter((f) => !clips.includes(f)));
            void videos.send(clips);
          }}
        />
        <input
          ref={pdfRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            void pdf.send(files);
          }}
        />
        <div className="composer-field">
          <textarea
            ref={inputRef}
            rows={1}
            placeholder={composerHint}
            aria-label={composerHint}
            enterKeyHint="send"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // 엔터로 보내기, Shift+엔터는 줄 바꿈. 한글 조합 중 엔터는 글자 확정이라 넘긴다
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button type="button" className="send" disabled={!text.trim() || sending} onClick={send} aria-label="보내기">
            <Icon name="arrowUp" size={18} weight={2.6} />
          </button>
        </div>
      </div>
      {attaching && (
        <Sheet title="올리기" onClose={() => setAttaching(false)}>
          <div className="group-wrap">
            <div className="group">
              <button
                type="button"
                className="row"
                disabled={!!uploading}
                onClick={() => {
                  setAttaching(false);
                  fileRef.current?.click();
                }}
              >
                <Icon name="photo" size={20} />
                <span className="k">사진·동영상</span>
                {uploading && <span className="v">올리는 중</span>}
              </button>
              <button
                type="button"
                className="row"
                onClick={() => {
                  setAttaching(false);
                  pdfRef.current?.click();
                }}
              >
                <Icon name="file" size={20} />
                <span className="k">PDF</span>
              </button>
            </div>
          </div>
        </Sheet>
      )}
      {copying && (
        <CopySheet
          event={event}
          date={occ.date}
          onClose={() => setCopying(false)}
          onEdit={() => {
            setCopying(false);
            go(`/new?copy=${event.id}&date=${occ.date}`);
          }}
        />
      )}
      {playing && <VideoViewer video={playing} onClose={() => setPlaying(null)} />}
      {viewer && <Viewer photos={viewer.photos} start={viewer.start} onClose={() => setViewer(null)} />}
    </div>
  );
}
