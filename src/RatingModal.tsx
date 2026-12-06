import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  computeWeightedScore,
  createInitialTraits,
  getTraitDefinitions,
  isComedyGenre,
  type RatingEntry,
  type TraitKey,
  type TraitScores,
} from './rating';
import { colors, radius, spacing, typography } from './theme';

export type RatingTarget = {
  targetKey: string;
  title: string;
  subtitle?: string;
  mediaType?: 'movie' | 'tv' | 'episode';
  tmdbId?: number;
  showId?: number;
  seasonNumber?: number;
  episodeNumber?: number;
  posterPath?: string | null;
  genres?: { id?: number; name: string }[];
};

type RatingModalProps = {
  target: RatingTarget | null;
  existing?: RatingEntry;
  onClose: () => void;
  onSave: (entry: RatingEntry) => void;
};

const SCORE_STEPS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export default function RatingModal({ target, existing, onClose, onSave }: RatingModalProps) {
  const isComedy = isComedyGenre(target?.genres);
  const [traits, setTraits] = useState<TraitScores>(() => createInitialTraits(isComedy, existing?.traits));

  useEffect(() => {
    if (!target) return;
    const comedy = isComedyGenre(target.genres);
    setTraits(createInitialTraits(comedy, existing?.traits));
  }, [target, existing]);

  if (!target) return null;

  const definitions = getTraitDefinitions(isComedy);
  const totalScore = computeWeightedScore(isComedy, traits);

  const setTrait = (key: TraitKey, value: number) => {
    setTraits((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    onSave({
      targetKey: target.targetKey,
      title: target.title,
      ...(target.subtitle ? { subtitle: target.subtitle } : {}),
      ...(target.mediaType ? { mediaType: target.mediaType } : {}),
      ...(typeof target.tmdbId === 'number' && target.tmdbId > 0 ? { tmdbId: target.tmdbId } : {}),
      ...(typeof target.showId === 'number' && target.showId > 0 ? { showId: target.showId } : {}),
      ...(typeof target.seasonNumber === 'number' && target.seasonNumber >= 0 ? { seasonNumber: target.seasonNumber } : {}),
      ...(typeof target.episodeNumber === 'number' && target.episodeNumber >= 0 ? { episodeNumber: target.episodeNumber } : {}),
      ...(target.posterPath !== undefined ? { posterPath: target.posterPath } : {}),
      isComedy,
      traits,
      score: totalScore,
      updatedAt: Date.now(),
    });
    onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.eyebrow}>{isComedy ? 'COMEDY RATING' : 'TITLE RATING'}</Text>
              <Text numberOfLines={2} style={styles.title}>
                {target.title}
              </Text>
              {target.subtitle ? <Text style={styles.subtitle}>{target.subtitle}</Text> : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close rating" onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={18} color={colors.text} />
            </Pressable>
          </View>

          <View style={styles.scoreCard}>
            <View>
              <Text style={styles.scoreLabel}>WEIGHTED SCORE</Text>
              <Text style={styles.formulaNote}>
                {isComedy ? 'Comedy formula (40% Funny)' : 'Standard formula'}
              </Text>
            </View>
            <View style={styles.scoreValueWrap}>
              <Text style={styles.scoreValue}>{totalScore}</Text>
              <Text style={styles.scoreMax}>/ 100</Text>
            </View>
          </View>

          <ScrollView style={styles.traitsScroll} showsVerticalScrollIndicator={false}>
            {definitions.map((trait) => {
              const current = traits[trait.key] ?? 0;
              return (
                <View key={trait.key} style={styles.traitBlock}>
                  <View style={styles.traitHeader}>
                    <Text style={styles.traitLabel}>
                      {trait.label} <Text style={styles.traitWeight}>({Math.round(trait.weight * 100)}%)</Text>
                    </Text>
                    <Text style={styles.traitValue}>{current} / 10</Text>
                  </View>
                  <View style={styles.stepRow}>
                    {SCORE_STEPS.map((step) => {
                      const active = current === step;
                      return (
                        <Pressable
                          key={step}
                          accessibilityRole="button"
                          accessibilityLabel={`${trait.label} ${step}`}
                          onPress={() => setTrait(trait.key, step)}
                          style={[styles.stepPill, active && styles.stepPillActive]}
                        >
                          <Text style={[styles.stepText, active && styles.stepTextActive]}>{step}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </ScrollView>

          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={handleSave} style={styles.saveBtn}>
              <Ionicons name="star" size={14} color={colors.accentInk} />
              <Text style={styles.saveText}>{existing ? 'Update Rating' : 'Save Rating'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6,14,26,0.82)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    borderTopWidth: 1,
    borderColor: colors.line,
    padding: spacing.page,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerText: { flex: 1, minWidth: 0 },
  eyebrow: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: typography.caption, letterSpacing: 1 },
  title: { color: colors.text, fontFamily: typography.displayFamily, fontSize: 28, lineHeight: 30, marginTop: 4 },
  subtitle: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 12, marginTop: 2 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreCard: {
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scoreLabel: { color: colors.text, fontFamily: typography.labelFamily, fontSize: typography.caption, letterSpacing: 1 },
  formulaNote: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 11, marginTop: 3 },
  scoreValueWrap: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  scoreValue: { color: colors.accent, fontFamily: typography.displayFamily, fontSize: 36, lineHeight: 38 },
  scoreMax: { color: colors.muted, fontFamily: typography.labelFamily, fontSize: 11 },
  traitsScroll: { marginTop: 14 },
  traitBlock: { marginBottom: 14 },
  traitHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 },
  traitLabel: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 13 },
  traitWeight: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 11 },
  traitValue: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: 11 },
  stepRow: { flexDirection: 'row', gap: 4 },
  stepPill: {
    flex: 1,
    height: 32,
    borderRadius: 8,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepPillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  stepText: { color: colors.secondaryText, fontFamily: typography.labelFamily, fontSize: 10 },
  stepTextActive: { color: colors.accentInk, fontFamily: typography.boldFamily },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  cancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { color: colors.secondaryText, fontFamily: typography.boldFamily, fontSize: 13 },
  saveBtn: {
    flex: 2,
    height: 44,
    borderRadius: radius.control,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  saveText: { color: colors.accentInk, fontFamily: typography.boldFamily, fontSize: 13 },
});
