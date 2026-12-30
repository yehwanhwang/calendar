/** 장소를 지도에서 여는 주소. 지도 링크를 붙여 넣었으면 그 링크 그대로(앱은 폰의 지도 앱을 연다) */
export function mapUrl(place: string): string {
  const link = /https?:\/\/\S+/.exec(place)?.[0];
  return link ?? `https://map.naver.com/p/search/${encodeURIComponent(place.trim())}`;
}
