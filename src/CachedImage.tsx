import { Image as ExpoImage, type ImageProps as ExpoImageProps } from 'expo-image';

type CachedImageProps = Omit<ExpoImageProps, 'contentFit'> & {
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
};

/** Disk cached, recyclable image surface for TMDB artwork. */
export default function CachedImage({ resizeMode = 'cover', source, ...props }: CachedImageProps) {
  const uri = !Array.isArray(source) && source && typeof source === 'object' && 'uri' in source
    ? source.uri
    : undefined;
  const contentFit = resizeMode === 'stretch' ? 'fill' : resizeMode === 'center' ? 'contain' : resizeMode;
  return <ExpoImage source={source} contentFit={contentFit} cachePolicy="memory-disk" recyclingKey={uri} {...props} />;
}
