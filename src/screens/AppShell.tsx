import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppData } from '../hooks/useAppData';
import { ACTIVE_STATUSES, CLOSED_STATUSES, DEV_VIEW_SWITCH } from '../lib/constants';
import { t } from '../lib/i18n';
import { listenForPushTaps, registerPush, setBadge } from '../lib/push';
import type { PushData } from '../lib/push';
import { supabase } from '../lib/supabase';
import type { AppCtx, BookFor, Flash, GoOptions, Notice, Profile, Screen } from '../lib/types';
import { AppHeader } from '../ui/AppHeader';
import { Banner } from '../ui/Banner';
import { fadeScreen } from '../ui/motion';
import { NotificationsPanel } from '../ui/NotificationsPanel';
import { ProfilePanel } from '../ui/ProfilePanel';
import { TabBar } from '../ui/TabBar';
import type { Tab } from '../ui/TabBar';
import { colors, spacing, statusBarStyle } from '../ui/theme';
import { BookScreen } from './customer/BookScreen';
import { GarageScreen } from './customer/GarageScreen';
import { HomeScreen } from './customer/HomeScreen';
import { StatusScreen } from './customer/StatusScreen';
import { HistoryScreen } from './shared/HistoryScreen';
import { MessageThread } from './shared/MessageThread';
import { JobsScreen } from './staff/JobsScreen';
import { OverviewScreen } from './staff/OverviewScreen';
import { CustomersScreen } from './staff/CustomersScreen';
import { ServicesScreen } from './staff/ServicesScreen';

// The frame around every screen: header, tab bar, panels.
export function AppShell({ profile, onProfileUpdated }: { profile: Profile; onProfileUpdated: () => void }) {
  const canSwitch = DEV_VIEW_SWITCH && profile.role === 'staff';
  const [viewAs, setViewAs] = useState<'staff' | 'customer'>('staff');
  const isStaff = profile.role === 'staff' && viewAs === 'staff';
  const isMechanic = profile.role === 'mechanic';
  const isWorker = isStaff || isMechanic; // sees the Jobs board instead of customer screens
  const isCustomer = !isWorker;

  const [screen, setScreen] = useState<Screen>(isStaff ? 'overview' : isMechanic ? 'jobs' : 'home');
  const [showProfile, setShowProfile] = useState(false);
  const [showNotices, setShowNotices] = useState(false);
  // Ids that were unread when the bell was opened; they stay tinted while the
  // panel is open even though opening it marks them read.
  const [freshIds, setFreshIds] = useState<string[]>([]);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [bookServiceId, setBookServiceId] = useState<string | null>(null);
  // Motorcycle and issues picked in the Garage ("Book service for this").
  const [bookFor, setBookFor] = useState<BookFor | null>(null);
  // Booking to open when a screen mounts (from a notification). navKey remounts
  // the screen each time, so the same booking can be opened again.
  const [focusBookingId, setFocusBookingId] = useState<string | null>(null);
  const [navKey, setNavKey] = useState(0);
  // Booking whose conversation is open.
  const [threadId, setThreadId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const { allBookings, allBikes, notices, services, takenSlots, closures, people, items, reviews, photos, promos, waitlist, issues, issuesDemo, settings, loaded, loadError, sync } = useAppData(profile);
  const banner: Flash | null = flash ?? (loadError ? { type: 'error', text: loadError } : null);

  const say = useCallback((type: 'error' | 'ok', text: string) => setFlash({ type, text }), []);
  const go = (s: Screen, opts?: GoOptions) => {
    setFlash(null);
    setBookServiceId(opts?.serviceId ?? null);
    setBookFor(opts?.bookFor ?? null);
    setFocusBookingId(opts?.bookingId ?? null);
    if (opts?.bookingId) setNavKey((k) => k + 1);
    setScreen(s);
  };
  const switchView = () => {
    const next = viewAs === 'staff' ? 'customer' : 'staff';
    setViewAs(next);
    setFlash(null);
    setScreen(next === 'staff' ? 'overview' : 'home');
  };
  const openBell = async () => {
    const unreadIds = notices.filter((n) => !n.read_at).map((n) => n.id);
    setFreshIds(unreadIds);
    setShowNotices(true);
    if (unreadIds.length > 0) {
      await supabase.rpc('mark_notifications_read');
      sync();
    }
  };

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 7000);
    return () => clearTimeout(t);
  }, [flash]);

  // Customers (and staff testing the customer view) see only their own data.
  // Mechanics only receive the jobs assigned to them (Row Level Security).
  const bookings = isWorker ? allBookings : allBookings.filter((b) => b.customer_id === profile.id);
  const bikes = isWorker ? allBikes : allBikes.filter((b) => b.owner_id === profile.id);

  const ctx: AppCtx = {
    profile,
    isStaff,
    isMechanic,
    people,
    bookings,
    bikes,
    notices,
    services,
    takenSlots,
    closures,
    settings,
    items,
    reviews,
    photos,
    promos,
    waitlist,
    issues,
    issuesDemo,
    activeBookings: bookings.filter((b) => ACTIVE_STATUSES.includes(b.status)),
    completedBookings: bookings.filter((b) => b.status === 'Completed'),
    closedBookings: bookings.filter((b) => CLOSED_STATUSES.includes(b.status)),
    sync,
    say,
    go,
    openNotices: openBell,
    openThread: setThreadId,
    scrollTop: () => scrollRef.current?.scrollTo({ y: 0, animated: false }),
    bookServiceId,
    bookFor,
    focusBookingId,
  };

  const unread = notices.filter((n) => !n.read_at).length;

  // A notification opens its booking: finished jobs in History (full details),
  // open ones on the Status tab (customers) or the Jobs board (staff, mechanics).
  // A message opens the conversation; a waitlist notice opens Book.
  const bookingOf = (n: Notice) => (n.booking_id ? bookings.find((b) => b.id === n.booking_id) : undefined);
  const canOpenNotice = (n: Notice) => (n.kind === 'waitlist' ? isCustomer : !!bookingOf(n));
  const openNotice = (n: Notice) => {
    if (n.kind === 'waitlist') {
      setShowNotices(false);
      go('book');
      return;
    }
    const b = bookingOf(n);
    if (!b) return;
    setShowNotices(false);
    const target: Screen = CLOSED_STATUSES.includes(b.status) ? 'history' : isWorker ? 'jobs' : 'track';
    // A message opens only the conversation (one full page at a time).
    const open = () => (n.kind === 'message' ? setThreadId(b.id) : go(target, { bookingId: b.id }));
    // iOS can't present another page while the notifications sheet is still sliding away.
    if (Platform.OS === 'ios' && (target === 'history' || n.kind === 'message')) setTimeout(open, 450);
    else open();
  };

  // Phones: register for push once signed in, and keep the icon badge in step with the bell.
  useEffect(() => {
    registerPush();
  }, [profile.id]);
  useEffect(() => {
    if (loaded) setBadge(unread);
  }, [loaded, unread]);

  // A tapped push opens like the same notification in the bell. Listening starts
  // once the data has loaded, so the booking it is about can be found.
  const openPush = useEffectEvent((data: PushData) => {
    if (!data.notificationId) return;
    const n: Notice = notices.find((x) => x.id === data.notificationId) ?? {
      id: data.notificationId,
      user_id: profile.id,
      booking_id: data.bookingId ?? null,
      subject: '',
      created_at: '',
      read_at: null,
      kind: data.kind === 'message' || data.kind === 'waitlist' ? data.kind : '',
    };
    supabase.rpc('mark_notification_read', { target: n.id }).then(() => sync());
    // Not loaded yet (e.g. a job assigned a moment ago): show the list instead.
    if (canOpenNotice(n)) openNotice(n);
    else openBell();
  });
  useEffect(() => {
    if (!loaded) return;
    return listenForPushTaps(openPush);
  }, [loaded]);

  const threadBooking = threadId ? bookings.find((b) => b.id === threadId) : undefined;

  const tabs: Tab[] = isStaff
    ? [
        { key: 'overview', label: t('Overview'), icon: 'stats-chart', iconOff: 'stats-chart-outline' },
        { key: 'jobs', label: t('Jobs'), icon: 'clipboard', iconOff: 'clipboard-outline' },
        { key: 'customers', label: t('Customers'), icon: 'people', iconOff: 'people-outline' },
        { key: 'history', label: t('History'), icon: 'receipt', iconOff: 'receipt-outline' },
        { key: 'services', label: t('Services'), icon: 'pricetags', iconOff: 'pricetags-outline' },
      ]
    : isMechanic
    ? [
        { key: 'jobs', label: t('My jobs'), icon: 'construct', iconOff: 'construct-outline' },
        { key: 'history', label: t('History'), icon: 'receipt', iconOff: 'receipt-outline' },
      ]
    : [
        { key: 'home', label: t('Home'), icon: 'home', iconOff: 'home-outline' },
        { key: 'track', label: t('Status'), icon: 'pulse', iconOff: 'pulse-outline' },
        { key: 'book', label: t('Book'), icon: 'add', iconOff: 'add', primary: true },
        { key: 'history', label: t('History'), icon: 'receipt', iconOff: 'receipt-outline' },
        { key: 'garage', label: t('Garage'), icon: 'bicycle', iconOff: 'bicycle-outline' },
      ];

  return (
    <SafeAreaView style={shell.safe} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={statusBarStyle} />

      <AppHeader
        name={profile.full_name}
        avatarPath={profile.avatar_path}
        tag={isStaff ? t('Staff') : isMechanic ? t('Mechanic') : undefined}
        showBell
        unread={unread}
        onBell={openBell}
        onAvatar={() => setShowProfile(true)}
      />

      <View style={{ flex: 1 }}>
        {/* pinned above the scrolling content, so it stays visible wherever the user has scrolled to */}
        {banner && <Banner type={banner.type} text={banner.text} style={shell.banner} />}

        {screen === 'book' && isCustomer && loaded ? (
          <Animated.View key="book" entering={fadeScreen} style={{ flex: 1 }}>
            <BookScreen ctx={ctx} />
          </Animated.View>
        ) : (
          <ScrollView ref={scrollRef} style={shell.scroll} contentContainerStyle={shell.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {!loaded ? (
              <ActivityIndicator color={colors.hint} style={{ marginTop: spacing.xxl }} />
            ) : (
              // keyed by tab, so each tab fades in when it is opened
              <Animated.View key={`${screen}-${navKey}`} entering={fadeScreen}>
                {screen === 'home' && isCustomer && <HomeScreen ctx={ctx} />}
                {screen === 'track' && isCustomer && <StatusScreen ctx={ctx} />}
                {screen === 'garage' && isCustomer && <GarageScreen ctx={ctx} />}
                {screen === 'history' && <HistoryScreen ctx={ctx} />}
                {screen === 'overview' && isStaff && <OverviewScreen ctx={ctx} />}
                {screen === 'jobs' && isWorker && <JobsScreen ctx={ctx} />}
                {screen === 'customers' && isStaff && <CustomersScreen ctx={ctx} />}
                {screen === 'services' && isStaff && <ServicesScreen ctx={ctx} />}
              </Animated.View>
            )}
          </ScrollView>
        )}
      </View>

      <TabBar tabs={tabs} active={screen} onSelect={go} />

      <NotificationsPanel visible={showNotices} onClose={() => setShowNotices(false)} notices={notices} freshIds={freshIds} canOpen={canOpenNotice} onOpen={openNotice} />

      {threadBooking && <MessageThread booking={threadBooking} ctx={ctx} onClose={() => setThreadId(null)} />}

      {/* mounted only while open, so the form starts fresh each time */}
      {showProfile && (
        <ProfilePanel
          ctx={ctx}
          visible={showProfile}
          onClose={() => setShowProfile(false)}
          canSwitch={canSwitch}
          viewAs={viewAs}
          onSwitchView={switchView}
          onProfileUpdated={onProfileUpdated}
        />
      )}
    </SafeAreaView>
  );
}

const shell = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  banner: { marginHorizontal: spacing.mdl, marginTop: spacing.xs, marginBottom: spacing.sm },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.mdl, paddingTop: spacing.smd, paddingBottom: spacing.xl, width: '100%', maxWidth: 640, alignSelf: 'center' },
});
