import { memo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Image from './CachedImage';
import { Ionicons } from '@expo/vector-icons';
import { colors, typography } from './theme';
import { displayTitle, imageFor, yearFor, type SearchItem } from './search';

type PosterCardProps = {
  item: SearchItem;
  onPress?: (item: SearchItem) => void;
  onImageReady?: () => void;
  subtitle?: string;
  showBadge?: boolean;
  style?: StyleProp<ViewStyle>;
};

function PosterCard({
  item,
  onPress,
  onImageReady,
  subtitle,
  showBadge = true,
  style,
}: PosterCardProps) {
  const [failed, setFailed] = useState(false);
  const imageReported = useRef(false);
  const uri = imageFor(item);
  const title = displayTitle(item);

  const reportImageReady = () => {
    if (!imageReported.current) {
      imageReported.current = true;
      onImageReady?.();
    }
  };

  if (!uri || failed) return null;

  return (
    <Pressable
      onPress={onPress ? () => onPress(item) : undefined}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={title}
      style={({ pressed }) => [styles.card, pressed && onPress ? styles.pressed : undefined, style]}
    >
      <View style={styles.art}>
        <Image
          source={{ uri }}
          resizeMode="cover"
          onLoad={reportImageReady}
          onError={() => {
            setFailed(true);
            reportImageReady();
          }}
          style={styles.image}
        />
        {item.media_type !== 'person' && item.vote_average ? (
          <View style={styles.score}>
            <Ionicons name="star" size={8} color={colors.accent} />
            <Text style={styles.scoreText}>{(item.vote_average * 10).toFixed(1).replace(/\.0$/, '')}</Text>
          </View>
        ) : null}
        {showBadge && item.media_type !== 'person' ? (
          <Text style={styles.mediaType}>{item.media_type === 'movie' ? 'MOVIE' : 'SHOW'}</Text>
        ) : null}
        {yearFor(item) ? <Text style={styles.year}>{yearFor(item)}</Text> : null}
        {item.media_type === 'person' ? (
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.personName}>
            {title}
          </Text>
        ) : null}
      </View>
      {subtitle ? (
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.subtitle}>
          {subtitle}
        </Text>
      ) : null}
    </Pressable>
  );
}

export default memo(PosterCard);

const styles = StyleSheet.create({
  card: { width: '31%' },
  pressed: { opacity: 0.78 },
  art: { width: '100%', aspectRatio: 0.68, backgroundColor: colors.surfaceRaised, borderRadius: 9, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  score: {
    position: 'absolute',
    top: 7,
    left: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(6,14,26,0.9)',
    borderRadius: 7,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  scoreText: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 8 },
  mediaType: {
    position: 'absolute',
    top: 7,
    right: 7,
    color: colors.text,
    fontFamily: typography.labelFamily,
    fontSize: 6,
    backgroundColor: 'rgba(6,14,26,0.9)',
    overflow: 'hidden',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 4,
    letterSpacing: 0.4,
  },
  year: {
    position: 'absolute',
    bottom: 7,
    right: 7,
    color: colors.text,
    fontFamily: typography.labelFamily,
    fontSize: 7,
    backgroundColor: 'rgba(6,14,26,0.9)',
    overflow: 'hidden',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  personName: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 10,
    color: colors.text,
    fontFamily: typography.displayFamily,
    fontSize: 13,
    letterSpacing: 0.2,
    textTransform: 'uppercase',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowRadius: 5,
    textShadowOffset: { width: 0, height: 1 },
  },
  subtitle: {
    color: colors.muted,
    fontFamily: typography.bodyFamily,
    fontSize: 11,
    marginTop: 5,
  },
});
