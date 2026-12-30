import { useEffect, useMemo, useRef, useState } from 'react';
import { go, useLeaveGuard, useStore, withNim } from '../store';
import type { DiaryPhoto, DiaryPost } from '../lib/types';
import { formatDay, newId, parts, todayLocal } from '../lib/dates';
import { preparePhoto, type PreparedPhoto } from '../lib/photos';
import { failedText } from '../lib/uploads';
import { savePhotos } from '../lib/savePhoto';
import { useBackClose } from '../lib/backstack';
import { Avatar, Icon, IconBtn, Nav, SettingsButton, Sheet, TintButton } from './ui';

const PAGE = 10;

/** 인스타처럼 '방금 · 5분 · 3시간 · 2일 · 12월 3일' */
function ago(iso: string): string {
  const mins = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 1) return '방금';
  if (mins < 60) return `${mins}분 전`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)}시간 전`;
  if (mins < 7 * 24 * 60) return `${Math.floor(mins / 1440)}일 전`;
  const d = todayLocal(Date.parse(iso));
  return formatDay(d, parts(d).y !== parts(todayLocal()).y).replace(/ \(.\)$/, '');
}
const MAX_PHOTOS = 20;

/** 화면에 가까워지면 true (피드 사진을 한꺼번에 받지 않게) */
function useNear<T extends Element>(margin = '600px') {
  const ref = useRef<T | null>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (!('IntersectionObserver' in window)) {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver((list) => {
      if (list.some((x) => x.isIntersecting)) {
        setNear(true);
        io.disconnect();
      }
    }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [near, margin]);
  return [ref, near] as const;
}

/** 드라이브 사진 한 장. 큰 것(full)을 원하면 작은 것을 먼저 보여 주고 바꿔 끼운다. */
export function PhotoImg({ photo, full = false, eager = false, alt }: { photo: DiaryPhoto; full?: boolean; eager?: boolean; alt: string }) {
  const { repo } = useStore();
  const [ref, near] = useNear<HTMLDivElement>();
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const want = eager || near;

  useEffect(() => {
    if (!want) return;
    let alive = true;
    setFailed(false);
    repo
      .photoUrl(photo.t)
      .then((u) => alive && setSrc((s) => s ?? u))
      .catch(() => alive && !full && setFailed(true));
    if (full) {
      repo
        .photoUrl(photo.f)
        .then((u) => alive && setSrc(u))
        .catch(() => alive && setFailed(true));
    }
    return () => {
      alive = false;
    };
  }, [want, photo.t, photo.f, full, repo]);

  return (
    <div ref={ref} className={`photo ${src ? 'loaded' : ''}`}>
      {src ? <img src={src} alt={alt} draggable={false} /> : failed ? <span className="photo-fail">사진을 불러오지 못했어요</span> : null}
    </div>
  );
}

/** 옆으로 넘기는 사진 묶음 */
function Carousel({ photos, ratio, onOpen, label }: { photos: DiaryPhoto[]; ratio: number; onOpen: (i: number) => void; label: string }) {
  const [index, setIndex] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const onScroll = () => {
    const el = strip.current;
    if (el) setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
  };
  return (
    <div className="carousel">
      <div ref={strip} className="strip" style={{ aspectRatio: String(ratio) }} onScroll={onScroll}>
        {photos.map((p, i) => (
          <button key={p.f} type="button" className="slide" onClick={() => onOpen(i)} aria-label={`${label} 사진 ${i + 1} 크게 보기`}>
            <PhotoImg photo={p} alt={`${label} 사진 ${i + 1}`} eager={i === 0} />
          </button>
        ))}
      </div>
      {photos.length > 1 && (
        <>
          <span className="count">
            {index + 1}/{photos.length}
          </span>
          <span className="dots" aria-hidden="true">
            {photos.map((p, i) => (
              <i key={p.f} className={i === index ? 'on' : ''} />
            ))}
          </span>
        </>
      )}
    </div>
  );
}

/** 사진을 눌렀을 때: 검은 바탕에 큰 사진. 세로로 긴 캡처는 너비에 맞춰 위아래로 넘겨 읽는다 */
export function Viewer({ photos, start, onClose }: { photos: DiaryPhoto[]; start: number; onClose: () => void }) {
  const { repo, showToast } = useStore();
  useBackClose(true, onClose);
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(start);
  useEffect(() => {
    const el = strip.current;
    if (el) el.scrollLeft = start * el.clientWidth;
  }, [start]);
  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label="사진 크게 보기">
      <div className="viewer-top">
        <span>
          {index + 1} / {photos.length}
        </span>
        <span className="viewer-acts">
          <button type="button" onClick={() => void savePhotos(repo, photos.slice(index, index + 1)).then(showToast)} aria-label="사진 저장">
            <Icon name="download" size={25} />
          </button>
          <button type="button" onClick={onClose} aria-label="닫기">
            <Icon name="close" size={26} />
          </button>
        </span>
      </div>
      <div ref={strip} className="viewer-strip" onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
        {photos.map((p, i) => (
          <div key={p.f} className={`viewer-slide ${p.h > p.w * 2 ? 'tall' : ''}`}>
            {Math.abs(i - index) <= 1 && <PhotoImg photo={p} full eager alt={`사진 ${i + 1}`} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function PostCard({ post, highlight, onEdit, onOpen }: { post: DiaryPost; highlight: boolean; onEdit: (p: DiaryPost) => void; onOpen: (p: DiaryPost, i: number) => void }) {
  const { me, members, repo, showToast, confirm, nameOf } = useStore();
  const [text, setText] = useState('');
  const [allComments, setAllComments] = useState(false);
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const author = members.find((m) => m.userId === post.createdBy);
  const mine = post.createdBy === me?.userId;
  const liked = !!me && post.likes.includes(me.userId);
  const first = post.photos[0];
  const ratio = first ? Math.min(1.91, Math.max(0.8, first.w / first.h)) : 1;
  const thisYear = parts(todayLocal()).y;
  const label = formatDay(post.date, parts(post.date).y !== thisYear);
  useBackClose(menu, () => setMenu(false));

  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ block: 'start' });
  }, [highlight]);

  const like = () => void repo.likeDiary(post.id).catch((e) => showToast((e as Error).message));
  const send = () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    setAllComments(true);
    void repo.commentDiary(post.id, body).catch((e) => showToast((e as Error).message));
  };
  const remove = async () => {
    setMenu(false);
    if (!(await confirm('이 일기를 지울까요? 사진도 함께 지워져요.'))) return;
    void repo.deleteDiary(post.id).catch((e) => showToast((e as Error).message));
  };
  const others = post.likes.filter((u) => u !== me?.userId).map((u) => withNim(nameOf(u) || '상대'));
  const likeText = liked ? (others.length ? `나와 ${others.join(', ')}이 좋아해요` : '내가 좋아해요') : others.length ? `${others.join(', ')}이 좋아해요` : '';
  const shown = allComments ? post.comments : post.comments.slice(-2);
  const nameFor = (uid: string | null) => nameOf(uid) || (uid === me?.userId ? '나' : '상대');
  const authorName = author?.name || '상대';

  return (
    <article ref={ref} className={`post ${highlight ? 'highlight' : ''}`} aria-label={`${label} 일기`}>
      <header className="post-head">
        <Avatar mine={!!author && author.userId === me?.userId} name={author?.name ?? '?'} photo={author?.avatar} />
        <span className="who">
          <b>{authorName}</b>
          <small>{label}</small>
        </span>
        {mine && <IconBtn icon="more" label="일기 메뉴" plain onClick={() => setMenu(true)} />}
      </header>
      {post.photos.length > 0 && <Carousel photos={post.photos} ratio={ratio} label={label} onOpen={(i) => onOpen(post, i)} />}
      <div className="post-actions">
        <button type="button" className={`heart ${liked ? 'on' : ''}`} aria-pressed={liked} aria-label={liked ? '하트 취소' : '하트'} onClick={like}>
          <Icon name="heart" size={26} filled={liked} weight={1.9} />
        </button>
        <button type="button" aria-label="댓글 달기" onClick={() => ref.current?.querySelector<HTMLInputElement>('.post-reply input')?.focus()}>
          <Icon name="bubble" size={25} weight={1.9} />
        </button>
      </div>
      {likeText && <p className="post-likes">{likeText}</p>}
      {post.body && (
        <p className="post-body">
          <b>{authorName}</b> {post.body}
        </p>
      )}
      {post.comments.length > 2 && !allComments && (
        <button type="button" className="post-more" onClick={() => setAllComments(true)}>
          댓글 {post.comments.length}개 모두 보기
        </button>
      )}
      {shown.length > 0 && !allComments && (
        <ul className="post-comments">
          {shown.map((c) => (
            <li key={c.id}>
              <Avatar mine={c.authorId === me?.userId} name={nameFor(c.authorId)} photo={members.find((m) => m.userId === c.authorId)?.avatar} />
              <span className="c-text">
                <b>{nameFor(c.authorId)}</b> {c.body}
              </span>
            </li>
          ))}
        </ul>
      )}
      {allComments && post.comments.length > 0 && (
        <ul className="post-thread">
          {post.comments.map((c) => {
            const who = members.find((m) => m.userId === c.authorId);
            return (
              <li key={c.id}>
                <Avatar mine={!!who && who.userId === me?.userId} name={who?.name ?? '?'} photo={who?.avatar} />
                <div className="c-main">
                  <p>
                    <b>{nameFor(c.authorId)}</b> {c.body}
                  </p>
                  <span className="c-meta">
                    {ago(c.createdAt)}
                    {c.authorId === me?.userId && (
                      <button type="button" onClick={() => void repo.deleteDiaryComment(post.id, c.id).catch((e) => showToast((e as Error).message))}>
                        지우기
                      </button>
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="post-time">{ago(post.createdAt)}</p>
      <div className="post-reply">
        <Avatar mine name={me?.name ?? '?'} photo={me?.avatar} />
        <input
          placeholder={post.createdBy === me?.userId ? '댓글 달기…' : `${authorName}님에게 댓글 달기…`}
          aria-label="댓글"
          value={text}
          enterKeyHint="send"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button type="button" className="post-send" disabled={!text.trim()} onClick={send}>
          게시
        </button>
      </div>
      {menu && (
        <div className="dialog-backdrop" onClick={() => setMenu(false)}>
          <div className="action-sheet" role="menu" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false);
                onEdit(post);
              }}
            >
              수정
            </button>
            <button type="button" role="menuitem" className="destructive" onClick={remove}>
              삭제
            </button>
            <button type="button" onClick={() => setMenu(false)}>
              취소
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

/** 사진 일기: 둘이 올린 사진과 글을 날짜순 피드로 */
export function DiaryView({ openId }: { openId: string | null }) {
  const { diary, alone } = useStore();
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<DiaryPost | 'new' | null>(null);
  const [viewer, setViewer] = useState<{ photos: DiaryPhoto[]; start: number } | null>(null);
  const [focus, setFocus] = useState<string | null>(null);

  // 알림에서 들어오면 그 일기로
  useEffect(() => {
    if (!openId) return;
    const i = diary.findIndex((d) => d.id === openId);
    if (i < 0) return;
    if (i >= limit) setLimit(i + 1);
    setFocus(openId);
    go('/diary', true);
  }, [openId, diary, limit]);

  const shown = diary.slice(0, limit);
  const months = useMemo(() => {
    const out: Array<{ key: string; label: string; list: DiaryPost[] }> = [];
    const y = parts(todayLocal()).y;
    for (const d of shown) {
      const p = parts(d.date);
      const key = `${p.y}-${p.m}`;
      const last = out[out.length - 1];
      if (last && last.key === key) last.list.push(d);
      else out.push({ key, label: p.y === y ? `${p.m}월` : `${p.y}년 ${p.m}월`, list: [d] });
    }
    return out;
  }, [shown]);

  return (
    <div className="screen diary">
      <Nav
        right={
          <>
            <IconBtn icon="plus" label="새 일기" onClick={() => setEditing('new')} />
            <SettingsButton />
          </>
        }
      />
      <h1 className="large-title">일기</h1>
      {diary.length === 0 && (
        <div className="diary-empty">
          <Icon name="photo" size={40} weight={1.3} />
          <p>{alone ? '하루를 사진과 글로 남겨 보세요.' : '함께한 날을 사진과 글로 남겨 보세요. 올린 일기는 두 사람이 같이 봐요.'}</p>
          <button type="button" className="big-btn" onClick={() => setEditing('new')}>
            첫 일기 쓰기
          </button>
        </div>
      )}
      {months.map((m) => (
        <section key={m.key} className="diary-month">
          <h2>{m.label}</h2>
          {m.list.map((d) => (
            <PostCard key={d.id} post={d} highlight={focus === d.id} onEdit={setEditing} onOpen={(p, i) => setViewer({ photos: p.photos, start: i })} />
          ))}
        </section>
      ))}
      {diary.length > limit && (
        <button type="button" className="more-btn" onClick={() => setLimit((n) => n + PAGE)}>
          더 보기
        </button>
      )}
      {editing && <DiaryEditor post={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {viewer && <Viewer photos={viewer.photos} start={viewer.start} onClose={() => setViewer(null)} />}
    </div>
  );
}

type Slot = { key: string; kind: 'saved'; photo: DiaryPhoto } | { key: string; kind: 'new'; prep: PreparedPhoto } | { key: string; kind: 'busy' };

function SavedThumb({ photo }: { photo: DiaryPhoto }) {
  return <PhotoImg photo={photo} eager alt="고른 사진" />;
}

/** 새 일기 쓰기·고치기 */
function DiaryEditor({ post, onClose }: { post: DiaryPost | null; onClose: () => void }) {
  const { repo, showToast, confirm } = useStore();
  const [slots, setSlots] = useState<Slot[]>(() => (post?.photos ?? []).map((p) => ({ key: p.f, kind: 'saved' as const, photo: p })));
  const [date, setDate] = useState(post?.date ?? todayLocal());
  const [dateTouched, setDateTouched] = useState(!!post);
  const [body, setBody] = useState(post?.body ?? '');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = slots.some((s) => s.kind === 'busy');
  /** 고르자마자 올리기 시작한 것(칸 key → 올린 id). 글을 쓰는 동안 다 올라가 '올리기'를 누르면 바로 끝난다. */
  const ups = useRef(new Map<string, Promise<Pick<DiaryPhoto, 'f' | 't'>>>());
  const startUpload = (key: string, prep: PreparedPhoto) => {
    const up = repo.uploadPhoto(prep.full, prep.thumb, date);
    up.catch(() => {}); // 실패는 '올리기'를 누를 때 다시 해 보고 알린다
    ups.current.set(key, up);
    return up;
  };
  /** 안 쓰게 된 사진은 다 올라간 뒤 서버에서 치운다 */
  const discard = (key: string) => {
    void ups.current.get(key)?.then((x) => repo.dropPhotos([x.f, x.t]), () => {});
    ups.current.delete(key);
  };
  const alive = useRef(true);

  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  useEffect(
    () => {
      alive.current = true;
      repo.warmUploads();
      return () => {
        alive.current = false;
        for (const s of slotsRef.current) if (s.kind === 'new') URL.revokeObjectURL(s.prep.preview);
        // 저장했으면 ups 는 비어 있다
        for (const key of [...ups.current.keys()]) discard(key);
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = MAX_PHOTOS - slots.length;
    const list = Array.from(files).slice(0, room);
    if (files.length > room) showToast(`사진은 한 번에 ${MAX_PHOTOS}장까지 올릴 수 있어요.`);
    const keys = list.map(() => newId());
    setSlots((s) => [...s, ...keys.map((key) => ({ key, kind: 'busy' as const }))]);
    for (let i = 0; i < list.length; i++) {
      try {
        const prep = await preparePhoto(list[i]);
        if (!alive.current) {
          URL.revokeObjectURL(prep.preview);
          return; // 고르다 닫았다
        }
        startUpload(keys[i], prep);
        setSlots((s) => s.map((x) => (x.key === keys[i] ? { key: keys[i], kind: 'new', prep } : x)));
        if (!dateTouched && prep.takenOn && i === 0 && slots.length === 0) setDate(prep.takenOn);
      } catch {
        setSlots((s) => s.filter((x) => x.key !== keys[i]));
        showToast('열 수 없는 사진이 있어요. 다른 사진을 골라 주세요.');
      }
    }
  };

  const drop = (key: string) => {
    discard(key);
    setSlots((s) =>
      s.filter((x) => {
        if (x.key === key && x.kind === 'new') URL.revokeObjectURL(x.prep.preview);
        return x.key !== key;
      }),
    );
  };

  const save = async () => {
    if (busy || progress) return;
    const ready = slots.filter((s): s is Exclude<Slot, { kind: 'busy' }> => s.kind !== 'busy');
    if (ready.length === 0 && !body.trim()) {
      onClose();
      return;
    }
    const fresh = ready.filter((s) => s.kind === 'new');
    setProgress({ done: 0, total: fresh.length });
    try {
      const uploaded = new Map<string, DiaryPhoto>();
      let done = 0;
      // 고를 때 이미 올리기 시작했다. 다 될 때까지 기다리고, 실패한 것만 한 번 더 올린다.
      const failed: unknown[] = [];
      await Promise.all(
        fresh.map(async (s) => {
          if (s.kind !== 'new') return;
          try {
            const up = ups.current.get(s.key);
            const ids = await (up ? up.catch(() => startUpload(s.key, s.prep)) : startUpload(s.key, s.prep));
            uploaded.set(s.key, { ...ids, w: s.prep.w, h: s.prep.h });
            setProgress({ done: ++done, total: fresh.length });
          } catch (e) {
            failed.push(e);
          }
        }),
      );
      if (failed.length) {
        showToast(`${failedText(failed.length, failed[0])} 다시 올리면 남은 사진만 이어서 올려요.`);
        setProgress(null);
        return;
      }
      const photos = ready.map((s) => (s.kind === 'saved' ? s.photo : uploaded.get(s.key)!));
      const now = new Date().toISOString();
      await repo.saveDiary({
        id: post?.id ?? newId(),
        date,
        body: body.trim(),
        photos,
        likes: post?.likes ?? [],
        comments: post?.comments ?? [],
        createdBy: post?.createdBy ?? null,
        createdAt: post?.createdAt ?? now,
        updatedAt: now,
      });
      ups.current.clear(); // 이제 일기에 붙은 사진이라 치우지 않는다
      onClose();
    } catch (e) {
      showToast((e as Error).message || '일기를 저장하지 못했어요. 다시 해 주세요.');
      setProgress(null);
    }
  };

  const dirty = body.trim() !== (post?.body ?? '').trim() || slots.map((s) => s.key).join() !== (post?.photos ?? []).map((p) => p.f).join() || (!!post && date !== post.date);
  const askDrop = () => confirm(post ? '고친 내용을 버릴까요?' : '쓰던 일기를 버릴까요? 고른 사진도 같이 버려요.', '버리기');
  useLeaveGuard(dirty, askDrop);
  const close = async () => {
    if (progress || (dirty && !(await askDrop()))) return;
    onClose();
  };

  return (
    <Sheet
      title={post ? '일기 고치기' : '새 일기'}
      onClose={() => void close()}
      left={<TintButton onClick={() => void close()}>취소</TintButton>}
      right={
        <TintButton bold disabled={busy || !!progress} onClick={() => void save()}>
          {post ? '완료' : '올리기'}
        </TintButton>
      }
    >
      <div className="group-wrap">
        <div className="pick-grid">
          {slots.map((s, i) => (
            <div key={s.key} className={`pick ${s.kind === 'busy' ? 'busy' : ''}`}>
              {s.kind === 'saved' && <SavedThumb photo={s.photo} />}
              {s.kind === 'new' && <img src={s.prep.preview} alt={`고른 사진 ${i + 1}`} />}
              {s.kind === 'busy' && <span className="spinner" aria-label="사진 준비 중" />}
              {i === 0 && s.kind !== 'busy' && <span className="cover-tag">대표</span>}
              {s.kind !== 'busy' && !progress && (
                <button type="button" className="pick-x" aria-label="이 사진 빼기" onClick={() => drop(s.key)}>
                  <Icon name="close" size={14} weight={2.4} />
                </button>
              )}
            </div>
          ))}
          {slots.length < MAX_PHOTOS && !progress && (
            <button type="button" className="pick add" onClick={() => fileRef.current?.click()} aria-label="사진 고르기">
              <Icon name="plus" size={28} />
              <small>사진</small>
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void pick(e.target.files);
            e.target.value = '';
          }}
        />
        <div className="group">
          <label className="row">
            <span className="k">날짜</span>
            <span className="pill">
            <input
              type="date"
              aria-label="날짜"
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker?.();
                } catch {
                  /* 지원하지 않으면 기본 동작 */
                }
              }}
              value={date}
              max={todayLocal()}
              onChange={(e) => {
                if (e.target.value) {
                  setDate(e.target.value);
                  setDateTouched(true);
                }
              }}
            />
            </span>
          </label>
          <div className="row-block">
            <textarea rows={6} placeholder="오늘 어땠어요?" aria-label="내용" value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
        </div>
        {progress ? (
          <p className="group-foot upload-note" role="status">
            {progress.total ? `사진 올리는 중 ${progress.done}/${progress.total}…` : '저장하는 중…'} 화면을 닫지 말아 주세요.
          </p>
        ) : (
          <p className="group-foot">사진은 긴 변 2560px 고화질로 저장돼요. 첫 사진이 대표 사진이에요.</p>
        )}
      </div>
    </Sheet>
  );
}
