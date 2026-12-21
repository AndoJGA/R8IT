import { useEffect, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  clampTrait,
  computeWeightedScore,
  createInitialTraits,
  getTraitDefinitions,
  isComedyGenre,
  type RatingEntry,
  type TraitKey,
  type TraitScores,
} from './rating';
import { colors, radius, spacing, typography } from './theme';
import { loadDetails, loadSeason } from './search';

export type RatingTarget = {
  targetKey: string;
  title: string;
  subtitle?: string;
  mediaType?: 'movie' | 'tv' | 'season' | 'episode';
  tmdbId?: number;
  showId?: number;
  seasonNumber?: number;
  episodeNumber?: number;
  posterPath?: string | null;
  genres?: { id?: number; name: string }[];
};

export type RatingDraft = { target: RatingTarget; traits: TraitScores; updatedAt: number };

type RatingModalProps = {
  target: RatingTarget | null;
  existing?: RatingEntry;
  onClose: () => void;
  onSave: (entry: RatingEntry) => void;
  onDelete?: (targetKey: string) => void;
  draft?: RatingDraft;
  onDraftChange?: (draft: RatingDraft | null) => void;
};

function sanitizeDecimalInput(raw: string): string {
  const normalized = raw.replace(',', '.');
  let seenDot = false;
  let out = '';
  for (const ch of normalized) {
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (ch === '.' && !seenDot) {
      seenDot = true;
      out += out.length === 0 ? '0.' : '.';
    }
  }
  return out;
}

function buildDrafts(isComedy: boolean, scores: TraitScores): Partial<Record<TraitKey, string>> {
  const drafts: Partial<Record<TraitKey, string>> = {};
  getTraitDefinitions(isComedy).forEach((trait) => {
    const val = scores[trait.key] ?? 7;
    drafts[trait.key] = String(val);
  });
  return drafts;
}

export default function RatingModal({ target, existing, onClose, onSave, onDelete, draft, onDraftChange }: RatingModalProps) {
  const isComedy = isComedyGenre(target?.genres);
  const [traits, setTraits] = useState<TraitScores>(() => createInitialTraits(isComedy, existing?.traits));
  const [drafts, setDrafts] = useState<Partial<Record<TraitKey, string>>>(() =>
    buildDrafts(isComedy, createInitialTraits(isComedy, existing?.traits)),
  );

  useEffect(() => {
    if (!target) return;
    if (draft?.target.targetKey === target.targetKey) {
      setTraits(draft.traits);
      setDrafts(buildDrafts(isComedyGenre(target.genres), draft.traits));
      return;
    }
    const comedy = isComedyGenre(target.genres);
    const initial = createInitialTraits(comedy, existing?.traits);
    setTraits(initial);
    setDrafts(buildDrafts(comedy, initial));
  }, [target?.targetKey, existing?.updatedAt]);

  useEffect(() => {
    const showId = target?.mediaType === 'tv' ? target.tmdbId : target?.showId;
    if (!showId) return;
    void loadDetails({ id: showId, media_type: 'tv' }).then((details) =>
      Promise.all((details.seasons ?? [])
        .filter((season) => season.season_number > 0 && season.episode_count > 0)
        .map((season) => loadSeason(showId, season.season_number).catch(() => null))),
    ).catch(() => undefined);
  }, [target?.targetKey]);

  useEffect(() => {
    if (target) onDraftChange?.({ target, traits, updatedAt: Date.now() });
  }, [target?.targetKey, traits]);

  if (!target) return null;

  const definitions = getTraitDefinitions(isComedy);
  const totalScore = computeWeightedScore(isComedy, traits);

  const handleChangeDraft = (key: TraitKey, raw: string) => {
    const clean = sanitizeDecimalInput(raw);
    setDrafts((prev) => ({ ...prev, [key]: clean }));
    if (clean === '' || clean === '.') {
      setTraits((prev) => ({ ...prev, [key]: 0 }));
      return;
    }
    const parsed = Number.parseFloat(clean);
    if (Number.isFinite(parsed)) {
      setTraits((prev) => ({ ...prev, [key]: parsed }));
    }
  };

  const handleBlurDraft = (key: TraitKey) => {
    const raw = drafts[key] ?? '';
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      setDrafts((prev) => ({ ...prev, [key]: String(traits[key] ?? 0) }));
    }
  };

  const invalidTraits = definitions.filter((trait) => {
    const val = traits[trait.key];
    return typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 10;
  });
  const hasValidationError = invalidTraits.length > 0;

  const handleSave = () => {
    if (hasValidationError) return;
    const normalizedTraits: TraitScores = {};
    definitions.forEach((trait) => {
      normalizedTraits[trait.key] = Math.round((traits[trait.key] ?? 0) * 100) / 100;
    });
    const finalScore = computeWeightedScore(isComedy, normalizedTraits);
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
      traits: normalizedTraits,
      score: finalScore,
      updatedAt: Date.now(),
    });
    onDraftChange?.(null);
    onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => { Keyboard.dismiss(); onClose(); }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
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

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.traitList}
            style={styles.traitsScroll}
          >
            {definitions.map((trait) => {
              const val = traits[trait.key] ?? 0;
              const isInvalid = val < 0 || val > 10;
              return (
                <View key={trait.key} style={[styles.traitRow, isInvalid && styles.traitRowInvalid]}>
                  <Text style={styles.traitLabel}>{trait.label}</Text>
                  <Text style={styles.traitWeight}>{Math.round(trait.weight * 100)}%</Text>
                  <View style={styles.inputWrap}>
                    <TextInput
                      accessibilityLabel={`${trait.label} score out of 10`}
                      value={drafts[trait.key] ?? ''}
                      onChangeText={(value) => handleChangeDraft(trait.key, value)}
                      onBlur={() => handleBlurDraft(trait.key)}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      maxLength={5}
                      placeholder="0–10"
                      placeholderTextColor={colors.muted}
                      style={[styles.traitInput, isInvalid && styles.traitInputInvalid]}
                    />
                  </View>
                  {isInvalid ? <Text style={styles.traitErrorText}>0–10</Text> : null}
                </View>
              );
            })}
          </ScrollView>

          {hasValidationError ? (
            <Text style={styles.validationBanner}>
              All trait scores must be between 0 and 10.
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            {existing && onDelete ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Remove rating" onPress={() => { onDelete(existing.targetKey); onDraftChange?.(null); onClose(); }} style={styles.cancelBtn}>
                <Text style={[styles.cancelText, { color: colors.warmText }]}>Remove</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={hasValidationError}
              onPress={handleSave}
              style={[styles.saveBtn, hasValidationError && styles.saveBtnDisabled]}
            >
              <Ionicons name="star" size={14} color={colors.accentInk} />
              <Text style={styles.saveText}>{existing ? 'Update Rating' : 'Save Rating'}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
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
  traitsScroll: { marginTop: 14, flexGrow: 0 },
  traitList: { flexDirection: 'row', gap: 8, paddingBottom: 6 },
  traitRow: {
    width: 88,
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderRadius: radius.control,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
  },
  traitRowInvalid: {
    borderColor: colors.warmText,
  },
  traitNameWrap: { alignItems: 'center' },
  traitLabel: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 11 },
  traitWeight: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 10 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  traitInput: {
    width: 60,
    height: 36,
    borderRadius: 9,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    color: colors.accent,
    fontFamily: typography.labelFamily,
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 0,
  },
  traitInputInvalid: {
    borderColor: colors.warmText,
    color: colors.warmText,
  },
  traitErrorText: { color: colors.warmText, fontFamily: typography.labelFamily, fontSize: 9 },
  validationBanner: { color: colors.warmText, fontFamily: typography.bodyFamily, fontSize: 11, marginTop: 8, textAlign: 'center' },
  saveBtnDisabled: { opacity: 0.45 },
  inputSuffix: { color: colors.muted, fontFamily: typography.labelFamily, fontSize: 10 },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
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
