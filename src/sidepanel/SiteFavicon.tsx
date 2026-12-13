import { useState } from 'react';
import { Bookmark } from 'lucide-react';
import { getFaviconUrl } from '../core/bookmarks';

export function SiteFavicon({ url, sizePx }: { url: string; sizePx: number }) {
  const [failed, setFailed] = useState(false);
  const src = getFaviconUrl(url, 32);

  if (!src || failed) {
    return (
      <Bookmark
        style={{ width: sizePx, height: sizePx }}
        className="shrink-0 text-slate-400"
      />
    );
  }
  return (
    <img
      src={src}
      alt=""
      style={{ width: sizePx, height: sizePx }}
      className="shrink-0 rounded-xs"
      onError={() => setFailed(true)}
    />
  );
}
