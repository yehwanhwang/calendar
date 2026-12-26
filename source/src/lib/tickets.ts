// 서울 올리기 주소(표) 모아 두기. 규칙은 앱 native-app/.../domain/Tickets.kt 와 같게.
//   사진은 가까운 서울(서버 server/seoul.js 가 준 주소)로 올리고, 못 쓰면 지금 길(POST /photo)로 올린다.
//   주소를 받아 오는 데 미국까지 한 번 다녀와야 해서, 고르기 전에 미리 여러 개 받아 둔다.
export interface Ticket {
  id: string;
  url: string;
}

/** 한 번에 받는 수(사진 6장치: 큰 것·작은 것) */
export const TICKETS_ASK = 12;
/** 이보다 적게 남으면 미리 더 받는다 */
export const TICKETS_LOW = 4;
/** 주소는 두 시간 동안 쓸 수 있다. 넉넉히 남기고 버린다 */
export const TICKETS_TTL = 90 * 60_000;
/** 서버가 못 준다고 했을 때(설정 없음·멈춤) / 올리다 실패했을 때 쉬는 시간 */
export const OFF_LONG = 10 * 60_000;
export const OFF_SHORT = 60_000;

export class Tickets {
  private have: Array<Ticket & { at: number }> = [];
  private asking: Promise<void> | null = null;
  private offUntil = 0;

  constructor(
    private ask: (n: number) => Promise<Ticket[]>,
    private now: () => number = Date.now,
  ) {}

  /** 미리 받아 둔다 */
  warm(): void {
    void this.fill();
  }

  /** 하나 꺼낸다. 지금 서울을 쓸 수 없으면 null */
  async take(): Promise<Ticket | null> {
    for (;;) {
      if (this.now() < this.offUntil) return null;
      this.prune();
      const t = this.have.shift();
      if (t) {
        this.warm();
        return { id: t.id, url: t.url };
      }
      await this.fill();
    }
  }

  /** 올리다 실패했다: 잠깐 지금 길로 */
  failed(): void {
    this.offUntil = Math.max(this.offUntil, this.now() + OFF_SHORT);
  }

  /** 로그아웃: 다른 사람 것과 섞이지 않게 */
  clear(): void {
    this.have = [];
    this.asking = null;
    this.offUntil = 0;
  }

  private prune() {
    this.have = this.have.filter((t) => this.now() - t.at < TICKETS_TTL);
  }

  private fill(): Promise<void> {
    this.prune();
    if (this.asking) return this.asking;
    if (this.have.length >= TICKETS_LOW || this.now() < this.offUntil) return Promise.resolve();
    const at = this.now();
    const run: Promise<void> = this.ask(TICKETS_ASK).then(
      (got) => {
        if (this.asking !== run) return;
        this.asking = null;
        if (got.length) this.have.push(...got.map((t) => ({ ...t, at })));
        else this.offUntil = this.now() + OFF_LONG;
      },
      () => {
        if (this.asking !== run) return;
        this.asking = null;
        this.offUntil = this.now() + OFF_SHORT;
      },
    );
    this.asking = run;
    return run;
  }
}
