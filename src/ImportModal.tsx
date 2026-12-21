import Image from './CachedImage';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { useLibrary } from './library';
import {
  displayTitle,
  imageFor,
  loadEpisodeGroupDetails,
  loadEpisodeGroups,
  searchTitles,
  yearFor,
  type EpisodeGroupDetails,
  type EpisodeGroupSummary,
  type SearchItem,
} from './search';
import {
  buildRatingEntryFromRow,
  parseSheetText,
  type ImportMergeMode,
} from './sheetImport';
import { colors, radius, spacing, typography } from './theme';

type ImportModalProps = {
  visible: boolean;
  onClose: () => void;
};

type Step = 'search' | 'upload' | 'preview' | 'done';

export default function ImportModal({ visible, onClose }: ImportModalProps) {
  const { ratings, saveRating } = useLibrary();

  const [step, setStep] = useState<Step>('search');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [results, setResults] = useState<SearchItem[]>([]);
  const [selectedShow, setSelectedShow] = useState<SearchItem | null>(null);

  const [episodeGroups, setEpisodeGroups] = useState<EpisodeGroupSummary[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedGroupDetails, setSelectedGroupDetails] = useState<EpisodeGroupDetails | null>(null);
  const [loadingGroupDetails, setLoadingGroupDetails] = useState(false);

  const [fileName, setFileName] = useState('');
  const [rawText, setRawText] = useState('');
  const [fileError, setFileError] = useState('');

  const [mergeMode, setMergeMode] = useState<ImportMergeMode>('overwrite');
  const [formulaOverride, setFormulaOverride] = useState<'auto' | 'standard' | 'comedy'>('auto');
  const [importing, setImporting] = useState(false);
  const [importedCount, setImportedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [importError, setImportError] = useState('');

  const resetAndClose = () => {
    setStep('search');
    setQuery('');
    setResults([]);
    setSelectedShow(null);
    setEpisodeGroups([]);
    setSelectedGroupId(null);
    setSelectedGroupDetails(null);
    setFileName('');
    setRawText('');
    setFileError('');
    setMergeMode('overwrite');
    setFormulaOverride('auto');
    setSearchError('');
    setImportError('');
    setImporting(false);
    setImportedCount(0);
    setSkippedCount(0);
    onClose();
  };

  const handleSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchError('');
    try {
      const items = await searchTitles(trimmed);
      setResults(items.filter((item) => item.media_type === 'tv').slice(0, 12));
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : 'Could not search TMDB.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectShow = async (item: SearchItem) => {
    setSelectedShow(item);
    setSelectedGroupId(null);
    setSelectedGroupDetails(null);
    setEpisodeGroups([]);
    setFileName('');
    setRawText('');
    setFileError('');
    setStep('upload');
    setLoadingGroups(true);
    try {
      const groups = await loadEpisodeGroups(item.id);
      setEpisodeGroups(groups);
    } catch {
      // Optional enhancement: fall back silently to TMDB default numbering.
      setEpisodeGroups([]);
    } finally {
      setLoadingGroups(false);
    }
  };

  const handleSelectGroup = async (groupId: string | null) => {
    setSelectedGroupId(groupId);
    if (!groupId) {
      setSelectedGroupDetails(null);
      return;
    }
    setLoadingGroupDetails(true);
    try {
      const details = await loadEpisodeGroupDetails(groupId);
      setSelectedGroupDetails(details);
    } catch {
      setSelectedGroupDetails(null);
    } finally {
      setLoadingGroupDetails(false);
    }
  };

  const handlePickCsv = async () => {
    setFileError('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'text/tab-separated-values', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets || picked.assets.length === 0) return;

      const asset = picked.assets[0];
      const response = await fetch(asset.uri);
      const text = await response.text();
      if (!text.trim()) {
        setFileError('The selected file is empty.');
        return;
      }
      setFileName(asset.name || 'selected.csv');
      setRawText(text);
    } catch (error) {
      setFileError(error instanceof Error ? error.message : 'Could not read the selected file.');
    }
  };

  const parsed = useMemo(() => {
    if (!selectedShow || !rawText.trim()) return null;
    const forceComedy = formulaOverride === 'auto' ? undefined : formulaOverride === 'comedy';
    return parseSheetText(rawText, selectedShow.id, selectedGroupDetails, forceComedy);
  }, [rawText, selectedShow, selectedGroupDetails, formulaOverride]);

  const conflictStats = useMemo(() => {
    if (!parsed) return { existing: 0, fresh: 0 };
    let existing = 0;
    let fresh = 0;
    for (const row of parsed.rows) {
      if (ratings[row.targetKey]) {
        existing += 1;
      } else {
        fresh += 1;
      }
    }
    return { existing, fresh };
  }, [parsed, ratings]);

  const handleImport = async () => {
    if (!selectedShow || !parsed || parsed.rows.length === 0) return;
    setImporting(true);
    setImportError('');
    let saved = 0;
    let skipped = 0;
    try {
      const title = displayTitle(selectedShow);
      for (const row of parsed.rows) {
        const alreadyExists = Boolean(ratings[row.targetKey]);
        if (alreadyExists && mergeMode === 'skip') {
          skipped += 1;
          continue;
        }
        const entry = buildRatingEntryFromRow(row, selectedShow.id, title, selectedShow.poster_path);
        await saveRating(entry);
        saved += 1;
      }
      setImportedCount(saved);
      setSkippedCount(skipped);
      setStep('done');
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={resetAndClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.eyebrow}>CSV IMPORT</Text>
              <Text style={styles.title}>
                {step === 'search'
                  ? 'SELECT SHOW'
                  : step === 'upload'
                    ? 'UPLOAD CSV'
                    : step === 'preview'
                      ? 'PREVIEW IMPORT'
                      : 'IMPORT COMPLETE'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close import"
              onPress={resetAndClose}
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={18} color={colors.text} />
            </Pressable>
          </View>

          {step === 'search' ? (
            <View style={styles.stepBody}>
              <View style={styles.searchRow}>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  onSubmitEditing={() => void handleSearch()}
                  placeholder="Search TV show or anime..."
                  placeholderTextColor={colors.muted}
                  returnKeyType="search"
                  style={styles.input}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handleSearch()}
                  style={styles.searchBtn}
                >
                  <Ionicons name="search" size={16} color={colors.accentInk} />
                </Pressable>
              </View>

              {searchError ? <Text style={styles.errorText}>{searchError}</Text> : null}

              {searching ? (
                <View style={styles.centerBox}>
                  <ActivityIndicator color={colors.accent} />
                </View>
              ) : (
                <ScrollView style={styles.resultsScroll} keyboardShouldPersistTaps="handled">
                  {results.map((item) => {
                    const thumb = imageFor(item);
                    const isSelected = selectedShow?.id === item.id;
                    return (
                      <Pressable
                        key={item.id}
                        accessibilityRole="button"
                        onPress={() => void handleSelectShow(item)}
                        style={[styles.resultRow, isSelected && styles.resultRowActive]}
                      >
                        <View style={styles.resultThumb}>
                          {thumb ? (
                            <Image source={{ uri: thumb }} resizeMode="cover" style={styles.fillImage} />
                          ) : (
                            <Ionicons name="tv-outline" size={16} color={colors.muted} />
                          )}
                        </View>
                        <View style={styles.resultText}>
                          <Text numberOfLines={1} style={styles.resultTitle}>
                            {displayTitle(item)}
                          </Text>
                          <Text style={styles.resultMeta}>
                            {[yearFor(item), `TMDB #${item.id}`].filter(Boolean).join(' · ')}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          ) : null}

          {step === 'upload' && selectedShow ? (
            <ScrollView style={styles.previewScroll} showsVerticalScrollIndicator={false}>
              <Text style={styles.selectedLabel}>
                Show: <Text style={styles.selectedName}>{displayTitle(selectedShow)}</Text>
              </Text>

              <Text style={styles.modeHeading}>TMDB EPISODE ORDERING</Text>
              {loadingGroups ? (
                <ActivityIndicator size="small" color={colors.accent} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.groupsScroll}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handleSelectGroup(null)}
                    style={[styles.groupChip, selectedGroupId === null && styles.modePillActive]}
                  >
                    <Text style={[styles.modeText, selectedGroupId === null && styles.modeTextActive]}>
                      Default TMDB
                    </Text>
                  </Pressable>
                  {episodeGroups.map((group) => (
                    <Pressable
                      key={group.id}
                      accessibilityRole="button"
                      onPress={() => void handleSelectGroup(group.id)}
                      style={[styles.groupChip, selectedGroupId === group.id && styles.modePillActive]}
                    >
                      <Text style={[styles.modeText, selectedGroupId === group.id && styles.modeTextActive]}>
                        {group.name} ({group.group_count} groups)
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              {loadingGroupDetails ? (
                <Text style={styles.helperText}>Loading episode group from TMDB...</Text>
              ) : null}

              <Text style={styles.modeHeading}>RATING FORMULA</Text>
              <View style={styles.modeRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFormulaOverride('auto')}
                  style={[styles.modePill, formulaOverride === 'auto' && styles.modePillActive]}
                >
                  <Text style={[styles.modeText, formulaOverride === 'auto' && styles.modeTextActive]}>
                    Auto
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFormulaOverride('standard')}
                  style={[styles.modePill, formulaOverride === 'standard' && styles.modePillActive]}
                >
                  <Text style={[styles.modeText, formulaOverride === 'standard' && styles.modeTextActive]}>
                    Standard
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFormulaOverride('comedy')}
                  style={[styles.modePill, formulaOverride === 'comedy' && styles.modePillActive]}
                >
                  <Text style={[styles.modeText, formulaOverride === 'comedy' && styles.modeTextActive]}>
                    Comedy
                  </Text>
                </Pressable>
              </View>

              <Text style={styles.helperText}>
                Upload your downloaded `.csv` (or `.tsv`) file from Google Sheets matching Season, Episode, Enjoyment, Story, Visuals, Audio, Pacing (or the Comedy variant).
              </Text>

              <Pressable
                accessibilityRole="button"
                onPress={() => void handlePickCsv()}
                style={styles.uploadBox}
              >
                <Ionicons name="document-text-outline" size={28} color={colors.accent} />
                <Text style={styles.uploadTitle}>
                  {fileName || 'Choose CSV File'}
                </Text>
                <Text style={styles.uploadMeta}>
                  {fileName && parsed
                    ? `${parsed.rows.length} episode${parsed.rows.length === 1 ? '' : 's'} detected — tap to change`
                    : 'Tap to browse files on your device'}
                </Text>
              </Pressable>

              {fileError ? <Text style={styles.errorText}>{fileError}</Text> : null}

              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={() => setStep('search')} style={styles.secondaryBtn}>
                  <Text style={styles.secondaryText}>Back</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={!parsed || parsed.rows.length === 0 || loadingGroupDetails}
                  onPress={() => setStep('preview')}
                  style={[
                    styles.primaryBtn,
                    (!parsed || parsed.rows.length === 0 || loadingGroupDetails) && styles.disabledBtn,
                  ]}
                >
                  <Text style={styles.primaryText}>
                    Preview ({parsed?.rows.length ?? 0})
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          ) : null}

          {step === 'preview' && selectedShow && parsed ? (
            <ScrollView style={styles.previewScroll} showsVerticalScrollIndicator={false}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryTitle}>{displayTitle(selectedShow)}</Text>
                <Text style={styles.summaryLine}>File: {fileName}</Text>
                <Text style={styles.summaryLine}>
                  Ordering: {selectedGroupDetails ? selectedGroupDetails.name : 'Default TMDB'}
                </Text>
                <Text style={styles.summaryLine}>
                  Parsed episodes: {parsed.rows.length} (Seasons: {parsed.seasons.join(', ') || '—'})
                </Text>
                <Text style={styles.summaryLine}>
                  Formula: {(parsed.rows[0]?.isComedy ?? parsed.isComedyDetected) ? 'Comedy' : 'Standard'}
                  {formulaOverride !== 'auto' ? ' (override)' : ''}
                </Text>
                <Text style={styles.summaryLine}>
                  New: {conflictStats.fresh} · Already rated: {conflictStats.existing}
                </Text>
              </View>

              {parsed.mappingNotes.length > 0 ? (
                <View style={styles.infoBanner}>
                  <Ionicons name="git-branch-outline" size={15} color={colors.accent} />
                  <Text style={styles.infoText}>
                    {parsed.mappingNotes.slice(0, 4).join('\n')}
                    {parsed.mappingNotes.length > 4 ? `\n+${parsed.mappingNotes.length - 4} more mapped via TMDB` : ''}
                  </Text>
                </View>
              ) : null}

              {parsed.errors.length > 0 ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorText}>
                    {parsed.errors.slice(0, 4).join('\n')}
                    {parsed.errors.length > 4 ? `\n+${parsed.errors.length - 4} more warnings` : ''}
                  </Text>
                </View>
              ) : null}

              <Text style={styles.modeHeading}>IF EPISODE ALREADY RATED</Text>
              <View style={styles.modeRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setMergeMode('skip')}
                  style={[styles.modePill, mergeMode === 'skip' && styles.modePillActive]}
                >
                  <Text style={[styles.modeText, mergeMode === 'skip' && styles.modeTextActive]}>
                    Skip existing
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setMergeMode('overwrite')}
                  style={[styles.modePill, mergeMode === 'overwrite' && styles.modePillActive]}
                >
                  <Text style={[styles.modeText, mergeMode === 'overwrite' && styles.modeTextActive]}>
                    Overwrite existing
                  </Text>
                </Pressable>
              </View>

              {importError ? <Text style={styles.errorText}>{importError}</Text> : null}

              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={() => setStep('upload')} style={styles.secondaryBtn}>
                  <Text style={styles.secondaryText}>Back</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={importing}
                  onPress={() => void handleImport()}
                  style={[styles.primaryBtn, importing && styles.disabledBtn]}
                >
                  {importing ? (
                    <ActivityIndicator size="small" color={colors.accentInk} />
                  ) : (
                    <Text style={styles.primaryText}>Import {parsed.rows.length}</Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          ) : null}

          {step === 'done' ? (
            <View style={styles.doneBox}>
              <Ionicons name="checkmark-circle" size={44} color={colors.accent} />
              <Text style={styles.doneTitle}>Import finished</Text>
              <Text style={styles.doneSubtitle}>
                Saved {importedCount} rating{importedCount === 1 ? '' : 's'}
                {skippedCount > 0 ? ` · Skipped ${skippedCount} existing` : ''}.
              </Text>
              <Pressable accessibilityRole="button" onPress={resetAndClose} style={styles.doneBtn}>
                <Text style={styles.primaryText}>Done</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(6,14,26,0.82)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    borderTopWidth: 1,
    borderColor: colors.line,
    padding: spacing.page,
    maxHeight: '90%',
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  headerText: { flex: 1 },
  eyebrow: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: typography.caption, letterSpacing: 1 },
  title: { color: colors.text, fontFamily: typography.displayFamily, fontSize: 28, lineHeight: 30, marginTop: 4 },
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
  stepBody: { marginTop: 14, maxHeight: 460 },
  searchRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    height: 42,
    borderRadius: radius.control,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    color: colors.text,
    fontFamily: typography.bodyFamily,
    fontSize: 13,
  },
  searchBtn: {
    width: 42,
    height: 42,
    borderRadius: radius.control,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBox: { paddingVertical: 28, alignItems: 'center' },
  resultsScroll: { marginTop: 12, maxHeight: 340 },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    marginBottom: 8,
    borderRadius: radius.control,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
  },
  resultRowActive: { borderColor: colors.accent },
  resultThumb: {
    width: 36,
    height: 52,
    borderRadius: 5,
    overflow: 'hidden',
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fillImage: { width: '100%', height: '100%' },
  resultText: { flex: 1, minWidth: 0 },
  resultTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 13 },
  resultMeta: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 11, marginTop: 2 },
  selectedLabel: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 12 },
  selectedName: { color: colors.text, fontFamily: typography.boldFamily },
  groupsScroll: { marginTop: 8, flexGrow: 0 },
  groupChip: {
    paddingHorizontal: 12,
    height: 34,
    marginRight: 8,
    borderRadius: radius.control,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helperText: { color: colors.secondaryText, fontFamily: typography.bodyFamily, fontSize: 12, marginTop: 10, lineHeight: 17 },
  uploadBox: {
    marginTop: 12,
    paddingVertical: 26,
    paddingHorizontal: 16,
    borderRadius: radius.control,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  uploadTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 14, textAlign: 'center' },
  uploadMeta: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 11, textAlign: 'center' },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 10,
    padding: 10,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
  },
  infoText: { flex: 1, color: colors.secondaryText, fontFamily: typography.bodyFamily, fontSize: 11, lineHeight: 16 },
  errorBanner: {
    marginTop: 10,
    padding: 10,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.warmText,
  },
  errorText: { color: colors.warmText, fontFamily: typography.bodyFamily, fontSize: 11, marginTop: 6 },
  previewScroll: { marginTop: 14, maxHeight: 460 },
  summaryCard: {
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 4,
  },
  summaryTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 15 },
  summaryLine: { color: colors.secondaryText, fontFamily: typography.bodyFamily, fontSize: 12 },
  modeHeading: { color: colors.muted, fontFamily: typography.labelFamily, fontSize: 10, marginTop: 14, letterSpacing: 0.8 },
  modeRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  modePill: {
    flex: 1,
    height: 36,
    borderRadius: radius.control,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modePillActive: { backgroundColor: colors.navActive, borderColor: colors.accent },
  modeText: { color: colors.muted, fontFamily: typography.boldFamily, fontSize: 12 },
  modeTextActive: { color: colors.accent },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  secondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: colors.secondaryText, fontFamily: typography.boldFamily, fontSize: 13 },
  primaryBtn: {
    flex: 2,
    height: 44,
    borderRadius: radius.control,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: { opacity: 0.45 },
  primaryText: { color: colors.accentInk, fontFamily: typography.boldFamily, fontSize: 13 },
  doneBox: { alignItems: 'center', paddingVertical: 26, gap: 10 },
  doneTitle: { color: colors.text, fontFamily: typography.displayFamily, fontSize: 26 },
  doneSubtitle: { color: colors.secondaryText, fontFamily: typography.bodyFamily, fontSize: 13 },
  doneBtn: {
    marginTop: 8,
    paddingHorizontal: 28,
    height: 42,
    borderRadius: radius.control,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
