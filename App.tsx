import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { LibraryProvider } from './src/library';
import { colors, radius, typography } from './src/theme';
import CalendarPage from './src/CalendarPage';
import HomePage from './src/HomePage';
import ProfilePage from './src/ProfilePage';
import SearchPage from './src/SearchPage';

type Page = 'Home' | 'Search' | 'Calendar' | 'Profile';

const pages: { name: Page; icon: keyof typeof Ionicons.glyphMap }[] = [
  { name: 'Home', icon: 'home-outline' },
  { name: 'Search', icon: 'search-outline' },
  { name: 'Calendar', icon: 'calendar-outline' },
  { name: 'Profile', icon: 'person-outline' },
];

function ComingSoon({ page }: { page: Page }) {
  return (
    <View style={styles.content}>
      <View style={styles.orbit}>
        <View style={styles.orbitDot} />
        <Ionicons name={pages.find((entry) => entry.name === page)?.icon ?? 'home-outline'} size={38} color={colors.accent} />
      </View>
      <Text style={styles.kicker}>R8IT · {page.toUpperCase()}</Text>
      <Text style={styles.title}>COMING SOON</Text>
      <View style={styles.divider} />
      <Text style={styles.message}>This part of R8IT is on its way.</Text>
    </View>
  );
}

function NavigationBar({ selected, onChange }: { selected: Page; onChange: (page: Page) => void }) {
  return (
    <View style={styles.navBar} accessibilityRole="tablist">
      {pages.map((page) => {
        const active = selected === page.name;
        return (
          <Pressable
            key={page.name}
            onPress={() => onChange(page.name)}
            accessibilityRole="tab"
            accessibilityLabel={page.name}
            accessibilityState={{ selected: active }}
            style={[styles.navButton, active && styles.navButtonActive]}
          >
            <Ionicons name={page.icon} size={19} color={active ? colors.accent : colors.muted} />
          </Pressable>
        );
      })}
    </View>
  );
}

export default function App() {
  const [selected, setSelected] = useState<Page>('Home');
  const [pageWidth, setPageWidth] = useState(0);
  const [subscreenOpen, setSubscreenOpen] = useState(false);
  const [carouselInteracting, setCarouselInteracting] = useState(false);
  const [homeResetNonce, setHomeResetNonce] = useState(0);
  const [calendarResetNonce, setCalendarResetNonce] = useState(0);
  const [searchResetNonce, setSearchResetNonce] = useState(0);
  const pagerRef = useRef<ScrollViewInstance | null>(null);
  const [fontsLoaded] = useFonts({
    R8ITBebas: require('./assets/fonts/BebasNeue_400Regular.ttf'),
    R8ITDM: require('./assets/fonts/DMSans_400Regular.ttf'),
    R8ITDMBold: require('./assets/fonts/DMSans_700Bold.ttf'),
    R8ITPlayfair: require('./assets/fonts/PlayfairDisplay_400Regular.ttf'),
    R8ITSpaceMono: require('./assets/fonts/SpaceMono_400Regular.ttf'),
    R8ITSora: require('./assets/fonts/Sora_400Regular.ttf'),
    R8ITManrope: require('./assets/fonts/Manrope_400Regular.ttf'),
    R8ITManropeBold: require('./assets/fonts/Manrope_700Bold.ttf'),
    R8ITIBMPlexMono: require('./assets/fonts/IBMPlexMono_400Regular.ttf'),
    R8ITSerif: require('./assets/fonts/SourceSerif4_400Regular.ttf'),
    R8ITRobotoCondensed: require('./assets/fonts/RobotoCondensed_400Regular.ttf'),
    R8ITLora: require('./assets/fonts/Lora_400Regular.ttf'),
  });

  useEffect(() => {
    if (pageWidth > 0) {
      pagerRef.current?.scrollTo({ x: pageWidth * pages.findIndex((page) => page.name === selected), animated: false });
    }
  }, [pageWidth]);

  useEffect(() => {
    setCarouselInteracting(false);
  }, [selected, subscreenOpen]);

  const selectPage = (page: Page) => {
    if (page === 'Home' && selected === 'Home') {
      setHomeResetNonce((count) => count + 1);
      return;
    }
    if (page === 'Calendar' && selected === 'Calendar') {
      setCalendarResetNonce((count) => count + 1);
      return;
    }
    if (page === 'Search' && selected === 'Search') {
      setSearchResetNonce((count) => count + 1);
      return;
    }
    setSelected(page);
    if (pageWidth > 0) {
      pagerRef.current?.scrollTo({ x: pageWidth * pages.findIndex((entry) => entry.name === page), animated: true });
    }
  };

  if (!fontsLoaded) return null;

  return (
    <LibraryProvider onNavigateToProfile={() => selectPage('Profile')}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
          <StatusBar barStyle="light-content" />
          <View style={styles.app}>
            <ScrollView
              ref={pagerRef}
              horizontal
              pagingEnabled
              nestedScrollEnabled
              scrollEnabled={!subscreenOpen && !carouselInteracting}
              bounces={false}
              showsHorizontalScrollIndicator={false}
              onLayout={(event) => setPageWidth(event.nativeEvent.layout.width)}
              onMomentumScrollEnd={(event) => {
                if (pageWidth <= 0) return;
                const index = Math.max(0, Math.min(pages.length - 1, Math.round(event.nativeEvent.contentOffset.x / pageWidth)));
                setSelected(pages[index].name);
              }}
              style={styles.pager}
            >
              {pages.map((page) => (
                <View key={page.name} style={[styles.pagePanel, { width: pageWidth || 1 }]}>
                  {page.name === 'Home' ? (
                    <HomePage
                      isActive={selected === 'Home'}
                      resetTrigger={homeResetNonce}
                      onSubscreenChange={setSubscreenOpen}
                      onCarouselInteracting={setCarouselInteracting}
                      onNavigateToSearch={() => selectPage('Search')}
                    />
                  ) : page.name === 'Search' ? (
                    <SearchPage
                      isActive={selected === 'Search'}
                      resetTrigger={searchResetNonce}
                      onSubscreenChange={setSubscreenOpen}
                      onCarouselInteracting={setCarouselInteracting}
                    />
                  ) : page.name === 'Calendar' ? (
                    <CalendarPage
                      isActive={selected === 'Calendar'}
                      resetTrigger={calendarResetNonce}
                      onSubscreenChange={setSubscreenOpen}
                    />
                  ) : page.name === 'Profile' ? (
                    <ProfilePage />
                  ) : (
                    <ComingSoon page={page.name} />
                  )}
                </View>
              ))}
            </ScrollView>
            <NavigationBar selected={selected} onChange={selectPage} />
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </LibraryProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  app: { flex: 1, width: '100%', backgroundColor: colors.background },
  pager: { flex: 1 },
  pagePanel: { flex: 1 },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 52 },
  orbit: { width: 148, height: 148, borderRadius: 9, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line, marginBottom: 29 },
  orbitDot: { position: 'absolute', top: 13, right: 16, width: 17, height: 17, borderRadius: 9, backgroundColor: colors.accent },
  kicker: { color: colors.accent, fontFamily: typography.labelFamily, fontSize: typography.caption, letterSpacing: 1.4 },
  title: { color: colors.text, fontFamily: typography.displayFamily, fontSize: typography.display, marginTop: 12, letterSpacing: 1.1 },
  divider: { width: 34, height: 3, borderRadius: 3, backgroundColor: colors.accent, marginTop: 17 },
  message: { color: colors.muted, fontFamily: typography.bodyFamily, fontSize: typography.body, marginTop: 14 },
  navBar: { width: '100%', minHeight: 57, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: 0, paddingTop: 4, paddingBottom: 4 },
  navButton: { flex: 1, height: 46, minWidth: 0, marginHorizontal: 5, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  navButtonActive: { backgroundColor: colors.navActive },
});
