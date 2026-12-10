import { useEffect, useState, type ComponentProps } from 'react';
import { tokenStore } from '../lib/api';

type PlaceImageProps = Omit<ComponentProps<'img'>, 'src'> & { src: string };

export function PlaceImage({ src, ...props }: PlaceImageProps) {
  const local = src.startsWith('/api/files/');
  const [photo, setPhoto] = useState<{ source: string; objectUrl: string }>();

  useEffect(() => {
    if (!local) return;
    const token = tokenStore.get();
    if (!token) return;

    const controller = new AbortController();
    let objectUrl: string | undefined;
    async function loadPhoto() {
      const response = await fetch(src, {
        headers: { Authorization: `Bearer ${token}` },
        redirect: 'error',
        signal: controller.signal,
      });
      if (!response.ok) return;
      const image = await response.blob();
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(image);
      setPhoto({ source: src, objectUrl });
    }
    void loadPhoto().catch(() => undefined);

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [local, src]);

  const imageSrc = local ? (photo?.source === src ? photo.objectUrl : undefined) : src;
  return <img {...props} src={imageSrc} />;
}
