import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ImportModal from './ImportModal';
import RatingModal, { type RatingTarget } from './RatingModal';
import { formatFirebaseAuthError } from './firebase';
import { useLibrary, type LibraryEntry } from './library';
import { getTraitDefinitions, type RatingEntry } from './rating';
import { imagePath } from './search';
import { colors, radius, spacing, typography } from './theme';

type ProfileSection = 'Watchlist' | 'Watched' | 'Ratings' | 'Following';

const sections: ProfileSection[] = ['Watchlist', 'Watched', 'Ratings', 'Following'];

function AuthScreen() {
  const { firebaseReady, signInWithEmail, signUpWithEmail, resetPassword } = useLibrary();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleSubmit = async () => {
    if (!firebaseReady) {
      setError('Firebase configuration is missing in .env.');
      return;
    }
    if (!email.trim() || !password) {
      setError('Enter both your email and password.');
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else {
        await signUpWithEmail(email, password, displayName);
      }
    } catch (reason: unknown) {
      setError(formatFirebaseAuthError(reason));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!firebaseReady) {
      setError('Firebase configuration is missing in .env.');
      return;
    }
    if (!email.trim()) {
      setError('Enter your email address above first.');
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      await resetPassword(email);
      setNotice('Password reset email sent. Check your inbox.');
    } catch (reason: unknown) {
      setError(formatFirebaseAuthError(reason));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.authContainer}
    >
      <ScrollView contentContainerStyle={styles.authScroll} showsVerticalScrollIndicator={false}>
        <View style={styles.authBadge}>
          <Ionicons name="person-outline" size={28} color={colors.accent} />
        </View>
        <Text style={styles.authKicker}>R8IT · ACCOUNT</Text>
        <Text style={styles.authTitle}>{mode === 'signin' ? 'WELCOME BACK' : 'CREATE ACCOUNT'}</Text>
        <Text style={styles.authSubtitle}>
          Sign in to sync your ratings, watchlist, watched progress, and followed people across sessions.
        </Text>

        <View style={styles.modeSwitch}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setMode('signin');
              setError('');
            }}
            style={[styles.modePill, mode === 'signin' && styles.modePillActive]}
          >
            <Text style={[styles.modeText, mode === 'signin' && styles.modeTextActive]}>Sign In</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setMode('signup');
              setError('');
            }}
            style={[styles.modePill, mode === 'signup' && styles.modePillActive]}
          >
            <Text style={[styles.modeText, mode === 'signup' && styles.modeTextActive]}>Create Account</Text>
          </Pressable>
        </View>

        <View style={styles.formStack}>
          {mode === 'signup' ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>DISPLAY NAME (OPTIONAL)</Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your name"
                placeholderTextColor={colors.muted}
                autoCapitalize="words"
                style={styles.input}
              />
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>EMAIL</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={colors.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>PASSWORD</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="At least 6 characters"
              placeholderTextColor={colors.muted}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />
          </View>

          {mode === 'signin' ? (
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={() => void handleForgotPassword()}
              style={styles.forgotBtn}
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </Pressable>
          ) : null}

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={16} color={colors.warmText} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {notice ? (
            <View style={styles.noticeBox}>
              <Ionicons name="checkmark-circle-outline" size={16} color={colors.accent} />
              <Text style={styles.noticeText}>{notice}</Text>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            onPress={() => void handleSubmit()}
            style={({ pressed }) => [styles.submitBtn, (pressed || submitting) && styles.pressed]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.accentInk} />
            ) : (
              <Text style={styles.submitText}>{mode === 'signin' ? 'Sign In' : 'Create Account'}</Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function EmptySection({ icon, title, body }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string }) {
  return (
    <View style={styles.emptyBox}>
      <Ionicons name={icon} size={28} color={colors.accent} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
    </View>
  );
}

function LibraryRow({
  item,
  actionLabel,
  actionIcon,
  onAction,
}: {
  item: LibraryEntry;
  actionLabel: string;
  actionIcon: keyof typeof Ionicons.glyphMap;
  onAction: () => void;
}) {
  const posterUri = imagePath(item.posterPath, 'w185');
  const typeLabel = item.mediaType === 'movie' ? 'MOVIE' : item.mediaType === 'tv' ? 'SHOW' : 'EPISODE';

  return (
    <View style={styles.itemRow}>
      <View style={item.mediaType === 'episode' ? styles.episodeThumb : styles.posterThumb}>
        {posterUri ? (
          <Image source={{ uri: posterUri }} resizeMode="cover" style={styles.fillImage} />
        ) : (
          <Ionicons name="film-outline" size={18} color={colors.muted} />
        )}
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowKicker}>{[typeLabel, item.year].filter(Boolean).join(' · ')}</Text>
        <Text numberOfLines={2} style={styles.rowTitle}>
          {item.title}
        </Text>
        {item.subtitle ? (
          <Text numberOfLines={1} style={styles.rowSubtitle}>
            {item.subtitle}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${actionLabel} ${item.title}`}
        onPress={onAction}
        style={({ pressed }) => [styles.rowActionBtn, pressed && styles.pressed]}
      >
        <Ionicons name={actionIcon} size={14} color={colors.accent} />
        <Text style={styles.rowActionText}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
}

export default function ProfilePage() {
  const {
    user,
    authLoading,
    syncError,
    clearSyncError,
    followedPeople,
    ratings,
    libraryItems,
    toggleFollowPerson,
    toggleWatchlist,
    toggleWatched,
    saveRating,
    deleteRating,
    signOutUser,
  } = useLibrary();

  const [section, setSection] = useState<ProfileSection>('Watchlist');
  const [signingOut, setSigningOut] = useState(false);
  const [editingRating, setEditingRating] = useState<RatingEntry | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  if (authLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const watchlistItems = Object.values(libraryItems)
    .filter((entry) => entry.inWatchlist)
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const watchedItems = Object.values(libraryItems)
    .filter((entry) => entry.watched)
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const ratingEntries = Object.values(ratings).sort((a, b) => b.updatedAt - a.updatedAt);
  const followedList = Object.values(followedPeople).sort((a, b) => b.followedAt - a.followedAt);

  const editingTarget: RatingTarget | null = editingRating
    ? {
        targetKey: editingRating.targetKey,
        title: editingRating.title,
        subtitle: editingRating.subtitle,
        mediaType: editingRating.mediaType,
        tmdbId: editingRating.tmdbId,
        showId: editingRating.showId,
        seasonNumber: editingRating.seasonNumber,
        episodeNumber: editingRating.episodeNumber,
        posterPath: editingRating.posterPath,
        genres: editingRating.isComedy ? [{ id: 35, name: 'Comedy' }] : [],
      }
    : null;

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOutUser();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <View style={styles.page}>
      <View style={styles.profileHeader}>
        <View style={styles.avatarCircle}>
          <Ionicons name="person" size={24} color={colors.accent} />
        </View>
        <View style={styles.profileIdentity}>
          <Text numberOfLines={1} style={styles.profileName}>
            {user.displayName || user.email?.split('@')[0] || 'R8IT Member'}
          </Text>
          {user.email ? (
            <Text numberOfLines={1} style={styles.profileEmail}>
              {user.email}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setImportOpen(true)}
          style={({ pressed }) => [styles.signOutBtn, pressed && styles.pressed]}
        >
          <Ionicons name="cloud-upload-outline" size={16} color={colors.accent} />
          <Text style={styles.signOutText}>Import</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={signingOut}
          onPress={() => void handleSignOut()}
          style={({ pressed }) => [styles.signOutBtn, (pressed || signingOut) && styles.pressed]}
        >
          <Ionicons name="log-out-outline" size={16} color={colors.secondaryText} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </Pressable>
      </View>

      {syncError ? (
        <Pressable accessibilityRole="button" onPress={clearSyncError} style={styles.syncBanner}>
          <Ionicons name="alert-circle-outline" size={15} color={colors.warmText} />
          <Text numberOfLines={2} style={styles.syncBannerText}>
            {syncError}
          </Text>
          <Ionicons name="close" size={14} color={colors.muted} />
        </Pressable>
      ) : null}

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{watchlistItems.length}</Text>
          <Text style={styles.statLabel}>WATCHLIST</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{watchedItems.length}</Text>
          <Text style={styles.statLabel}>WATCHED</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{ratingEntries.length}</Text>
          <Text style={styles.statLabel}>RATED</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{followedList.length}</Text>
          <Text style={styles.statLabel}>FOLLOWING</Text>
        </View>
      </View>

      <ScrollView
        horizontal
        nestedScrollEnabled
        style={styles.tabScroll}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabRow}
      >
        {sections.map((entry) => {
          const active = section === entry;
          return (
            <Pressable
              key={entry}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setSection(entry)}
              style={[styles.tabPill, active && styles.tabPillActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{entry}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {section === 'Watchlist' ? (
          watchlistItems.length === 0 ? (
            <EmptySection
              icon="bookmark-outline"
              title="Watchlist is empty"
              body="Tap Watchlist on any movie or show detail screen to save it here."
            />
          ) : (
            <View style={styles.listStack}>
              {watchlistItems.map((item) => (
                <LibraryRow
                  key={item.itemKey}
                  item={item}
                  actionLabel="Remove"
                  actionIcon="bookmark"
                  onAction={() => void toggleWatchlist(item)}
                />
              ))}
            </View>
          )
        ) : null}

        {section === 'Watched' ? (
          watchedItems.length === 0 ? (
            <EmptySection
              icon="checkmark-circle-outline"
              title="Nothing watched yet"
              body="Mark movies, shows, or episodes as watched to track progress and unlock episode stills."
            />
          ) : (
            <View style={styles.listStack}>
              {watchedItems.map((item) => (
                <LibraryRow
                  key={item.itemKey}
                  item={item}
                  actionLabel="Unwatch"
                  actionIcon="checkmark-circle"
                  onAction={() => void toggleWatched(item)}
                />
              ))}
            </View>
          )
        ) : null}

        {section === 'Ratings' ? (
          ratingEntries.length === 0 ? (
            <EmptySection
              icon="star-outline"
              title="No ratings yet"
              body="Rate movies or episodes using the trait breakdown to see your scores here."
            />
          ) : (
            <View style={styles.listStack}>
              {ratingEntries.map((entry) => {
                const traits = getTraitDefinitions(entry.isComedy);
                return (
                  <View key={entry.targetKey} style={styles.ratingCard}>
                    <View style={styles.ratingTop}>
                      <View style={styles.rowBody}>
                        <Text style={styles.rowKicker}>{entry.isComedy ? 'COMEDY FORMULA' : 'STANDARD FORMULA'}</Text>
                        <Text numberOfLines={2} style={styles.rowTitle}>
                          {entry.title}
                        </Text>
                        {entry.subtitle ? <Text style={styles.rowSubtitle}>{entry.subtitle}</Text> : null}
                      </View>
                      <View style={styles.scoreBadge}>
                        <Text style={styles.scoreBadgeValue}>{entry.score}</Text>
                        <Text style={styles.scoreBadgeMax}>/100</Text>
                      </View>
                    </View>
                    <View style={styles.traitSummaryRow}>
                      {traits.map((trait) => (
                        <View key={trait.key} style={styles.traitChip}>
                          <Text style={styles.traitChipText}>
                            {trait.label} {entry.traits[trait.key] ?? 0}
                          </Text>
                        </View>
                      ))}
                    </View>
                    <View style={styles.ratingActions}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setEditingRating(entry)}
                        style={({ pressed }) => [styles.rowActionBtn, pressed && styles.pressed]}
                      >
                        <Ionicons name="create-outline" size={14} color={colors.accent} />
                        <Text style={styles.rowActionText}>Edit</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void deleteRating(entry.targetKey)}
                        style={({ pressed }) => [styles.rowActionBtn, pressed && styles.pressed]}
                      >
                        <Ionicons name="trash-outline" size={14} color={colors.muted} />
                        <Text style={styles.deleteText}>Delete</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          )
        ) : null}

        {section === 'Following' ? (
          followedList.length === 0 ? (
            <EmptySection
              icon="people-outline"
              title="Not following anyone yet"
              body="Tap Follow on any actor or director detail page to keep track of them."
            />
          ) : (
            <View style={styles.listStack}>
              {followedList.map((person) => {
                const avatarUri = imagePath(person.profilePath, 'w185');
                const role = person.department === 'Directing' ? 'DIRECTOR' : 'ACTOR';
                return (
                  <View key={person.personId} style={styles.itemRow}>
                    <View style={styles.personAvatar}>
                      {avatarUri ? (
                        <Image source={{ uri: avatarUri }} resizeMode="cover" style={styles.fillImage} />
                      ) : (
                        <Ionicons name="person-outline" size={20} color={colors.muted} />
                      )}
                    </View>
                    <View style={styles.rowBody}>
                      <Text style={styles.rowKicker}>{role}</Text>
                      <Text numberOfLines={1} style={styles.rowTitle}>
                        {person.name}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void toggleFollowPerson(person)}
                      style={({ pressed }) => [styles.rowActionBtn, pressed && styles.pressed]}
                    >
                      <Ionicons name="checkmark-circle" size={14} color={colors.accent} />
                      <Text style={styles.rowActionText}>Following</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )
        ) : null}
      </ScrollView>

      <ImportModal visible={importOpen} onClose={() => setImportOpen(false)} />

      <RatingModal
        target={editingTarget}
        existing={editingRating ?? undefined}
        onClose={() => setEditingRating(null)}
        onSave={(entry) => void saveRating(entry)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  authContainer: { flex: 1, backgroundColor: colors.background },
  authScroll: { padding: spacing.page, paddingTop: 32, paddingBottom: 36 },
  authBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  authKicker: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: typography.caption, letterSpacing: 1.2 },
  authTitle: { color: colors.text, fontFamily: typography.displayFamily, fontSize: 36, marginTop: 6, letterSpacing: 0.8 },
  authSubtitle: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 13, lineHeight: 19, marginTop: 6 },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 4,
    marginTop: 22,
  },
  modePill: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  modePillActive: { backgroundColor: colors.accent },
  modeText: { color: colors.muted, fontFamily: typography.boldFamily, fontSize: 12 },
  modeTextActive: { color: colors.accentInk },
  formStack: { marginTop: 18, gap: 14 },
  fieldGroup: { gap: 6 },
  fieldLabel: { color: colors.secondaryText, fontFamily: typography.labelFamily, fontSize: 9, letterSpacing: 0.9 },
  input: {
    height: 46,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    color: colors.text,
    fontFamily: typography.bodyFamily,
    fontSize: 14,
  },
  forgotBtn: {
    alignSelf: 'flex-end',
    paddingVertical: 2,
  },
  forgotText: {
    color: colors.accent,
    fontFamily: typography.boldFamily,
    fontSize: 12,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(216,190,131,0.12)',
    borderWidth: 1,
    borderColor: colors.accent,
  },
  noticeText: {
    flex: 1,
    color: colors.text,
    fontFamily: typography.bodyFamily,
    fontSize: 13,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
  },
  errorText: { flex: 1, color: colors.warmText, fontFamily: typography.bodyFamily, fontSize: 12 },
  submitBtn: {
    height: 48,
    borderRadius: radius.control,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitText: { color: colors.accentInk, fontFamily: typography.boldFamily, fontSize: 14 },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.page,
    paddingTop: 14,
    paddingBottom: 12,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileIdentity: { flex: 1, minWidth: 0 },
  profileName: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 17 },
  profileEmail: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 12, marginTop: 2 },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  signOutText: { color: colors.secondaryText, fontFamily: typography.boldFamily, fontSize: 11 },
  syncBanner: {
    marginHorizontal: spacing.page,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  syncBannerText: { flex: 1, color: colors.warmText, fontFamily: typography.bodyFamily, fontSize: 11 },
  statsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: spacing.page, marginBottom: 12 },
  statCard: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
  },
  statNumber: { color: colors.accent, fontFamily: typography.displayFamily, fontSize: 22, lineHeight: 24 },
  statLabel: { color: colors.muted, fontFamily: typography.labelFamily, fontSize: 7, letterSpacing: 0.7, marginTop: 2 },
  tabScroll: { height: 42, flex: 0, flexGrow: 0, flexShrink: 0 },
  tabRow: { paddingHorizontal: spacing.page, gap: 7, alignItems: 'center' },
  tabPill: {
    paddingHorizontal: 14,
    height: 31,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  tabPillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { color: colors.muted, fontFamily: typography.modernBodyFamily, fontSize: 11 },
  tabTextActive: { color: colors.accentInk, fontFamily: typography.modernBoldFamily },
  listContent: { padding: spacing.page, paddingBottom: 28 },
  listStack: { gap: 10 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  posterThumb: {
    width: 48,
    aspectRatio: 0.68,
    borderRadius: 8,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  episodeThumb: {
    width: 72,
    aspectRatio: 16 / 9,
    borderRadius: 8,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  personAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fillImage: { width: '100%', height: '100%' },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  rowKicker: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: 8, letterSpacing: 0.8 },
  rowTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 14 },
  rowSubtitle: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 11 },
  rowActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rowActionText: { color: colors.accent, fontFamily: typography.boldFamily, fontSize: 11 },
  deleteText: { color: colors.muted, fontFamily: typography.boldFamily, fontSize: 11 },
  ratingCard: {
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 10,
  },
  ratingTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  scoreBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
  },
  scoreBadgeValue: { color: colors.accent, fontFamily: typography.displayFamily, fontSize: 22, lineHeight: 24 },
  scoreBadgeMax: { color: colors.muted, fontFamily: typography.labelFamily, fontSize: 8 },
  traitSummaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  traitChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
  },
  traitChipText: { color: colors.secondaryText, fontFamily: typography.bodyFamily, fontSize: 10 },
  ratingActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  emptyBox: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 48 },
  emptyTitle: { color: colors.text, fontFamily: typography.boldFamily, fontSize: 16, marginTop: 12 },
  emptyBody: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  pressed: { opacity: 0.78 },
});
