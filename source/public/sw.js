// 알림(웹 푸시)만 다루는 서비스 워커
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// 앞에 띄운 창에 '지금 이 대화를 보고 있어?' 하고 묻는다(답은 sheetRepo.ts). 1초 안에 답이 없으면 아닌 것으로.
// 창의 주소(client.url)는 처음 연 주소 그대로라 어느 방을 보는지 알 수 없어서 직접 묻는다.
async function watching(tag) {
  if (!tag || !tag.startsWith('comments-')) return false;
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const front = list.find((c) => c.focused);
  if (!front) return false;
  return new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e) => done(e.data === true);
    setTimeout(() => done(false), 1000);
    front.postMessage({ type: 'watching', tag }, [port2]);
  });
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || '%BRAND_NAME%';
  event.waitUntil(
    watching(data.tag).then((seen) => {
      if (seen) return undefined; // 새 말은 그 화면이 바로 받아 와 보여 준다
      return self.registration.showNotification(title, {
        body: data.body || '',
        icon: 'icons/icon-192.png',
        badge: 'icons/icon-192.png',
        tag: data.tag || undefined,
        data: { url: data.url || './' },
      });
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) {
          if ('navigate' in client) client.navigate(target);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
