// YouTubeのURLから動画IDを取り出す(watch?v= / youtu.be/ / shorts/ / embed/ に対応)
export function getYouTubeId(url) {
  const m = String(url).match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/)([\w-]{11})/);
  return m ? m[1] : null;
}

// YouTubeのURLか(データベース側のチェックと同じ条件)
export function isYouTubeUrl(url) {
  return /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(url);
}
