import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppData } from '../hooks/useAppData';
import { ACTIVE_STATUSES, DEV_VIEW_SWITCH } from '../lib/constants';
import { initialsOf } from '../lib/format';
import { supabase } from '../lib/supabase';
import type { AppCtx, Flash, Profile, Screen } from '../lib/types';
import { AppHeader } from '../ui/AppHeader';
import { Banner } from '../ui/Banner';
import { NotificationsPanel } from '../ui/NotificationsPanel';
import { ProfilePanel } from '../ui/ProfilePanel';
import { SideMenu } from '../ui/SideMenu';
import type { MenuItem } from '../ui/SideMenu';
import { TabBar } from '../ui/TabBar';
import type { Tab } from '../ui/TabBar';
import { styles } from '../ui/styles';
import { colors, spacing } from '../ui/theme';
import { BookScreen } from './customer/BookScreen';
import { GarageScreen } from './customer/GarageScreen';
import { HomeScreen } from './customer/HomeScreen';
import { StatusScreen } from './customer/StatusScreen';
import { HistoryScreen } from './shared/HistoryScreen';
import { JobsScreen } from './staff/JobsScreen';
import { CustomersScreen } from './staff/CustomersScreen';
import { ServicesScreen } from './staff/ServicesScreen';

// The frame around every screen: header, hamburger menu, tab bar, panels.
export function AppShell({ profile, onProfileUpdated }: { profile: Profile; onProfileUpdated: () => void }) {
  const canSwitch = DEV_VIEW_SWITCH && profile.role === 'staff';
  const [viewAs, setViewAs] = useState<'staff' | 'customer'>('staff');
  const isStaff = profile.role === 'staff' && viewAs === 'staff';
  const isMechanic = profile.role === 'mechanic';
  const isWorker = isStaff || isMechanic; // sees the Jobs board instead of customer screens
  const isCustomer = !isWorker;

  const [screen, setScreen] = useState<Screen>(isWorker ? 'jobs' : 'home');
  const [showMenu, setShowMenu] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showNotices, setShowNotices] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [bookServiceId, setBookServiceId] = useState<string | null>(null);

  const { allBookings, allBikes, notices, services, takenSlots, people, loaded, loadError, sync } = useAppData(profile);
  const banner: Flash | null = flash ?? (loadError ? { type: 'error', text: loadError } : null);

  const say = useCallback((type: 'error' | 'ok', text: string) => setFlash({ type, text }), []);
  const go = (s: Screen, opts?: { serviceId?: string }) => {
    setFlash(null);
    setBookServiceId(opts?.serviceId ?? null);
    setScreen(s);
  };
  const switchView = () => {
    const next = viewAs === 'staff' ? 'customer' : 'staff';
    setViewAs(next);
    setFlash(null);
    setScreen(next === 'staff' ? 'jobs' : 'home');
  };
  const openBell = async () => {
    setShowNotices(true);
    if (notices.some((n) => !n.read_at)) {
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
    activeBookings: bookings.filter((b) => ACTIVE_STATUSES.includes(b.status)),
    completedBookings: bookings.filter((b) => b.status === 'Completed'),
    closedBookings: bookings.filter((b) => b.status === 'Completed' || b.status === 'Cancelled'),
    sync,
    say,
    go,
    bookServiceId,
  };

  const unread = notices.filter((n) => !n.read_at).length;

  const tabs: Tab[] = isStaff
    ? [
        { key: 'jobs', label: 'Jobs', icon: 'clipboard', iconOff: 'clipboard-outline' },
        { key: 'customers', label: 'Customers', icon: 'people', iconOff: 'people-outline' },
        { key: 'history', label: 'History', icon: 'receipt', iconOff: 'receipt-outline' },
        { key: 'services', label: 'Services', icon: 'pricetags', iconOff: 'pricetags-outline' },
      ]
    : isMechanic
    ? [
        { key: 'jobs', label: 'My jobs', icon: 'construct', iconOff: 'construct-outline' },
        { key: 'history', label: 'History', icon: 'receipt', iconOff: 'receipt-outline' },
      ]
    : [
        { key: 'home', label: 'Home', icon: 'home', iconOff: 'home-outline' },
        { key: 'track', label: 'Status', icon: 'pulse', iconOff: 'pulse-outline' },
        { key: 'history', label: 'History', icon: 'receipt', iconOff: 'receipt-outline' },
        { key: 'garage', label: 'Garage', icon: 'speedometer', iconOff: 'speedometer-outline' },
      ];

  const menuItems: MenuItem[] = isStaff
    ? [
        { key: 'jobs', label: 'Jobs', icon: 'clipboard-outline' },
        { key: 'customers', label: 'Customers & motorcycles', icon: 'people-outline' },
        { key: 'history', label: 'All finished jobs', icon: 'receipt-outline' },
        { key: 'services', label: 'Services & prices', icon: 'pricetags-outline' },
      ]
    : isMechanic
    ? [
        { key: 'jobs', label: 'My jobs', icon: 'construct-outline' },
        { key: 'history', label: 'Finished jobs', icon: 'receipt-outline' },
      ]
    : [
        { key: 'home', label: 'Home', icon: 'home-outline' },
        { key: 'book', label: 'Book a repair', icon: 'add-circle-outline' },
        { key: 'track', label: 'Repair status', icon: 'pulse-outline' },
        { key: 'history', label: 'Service history', icon: 'receipt-outline' },
        { key: 'garage', label: 'My garage', icon: 'speedometer-outline' },
      ];

  return (
    <SafeAreaView style={shell.safe}>
      <StatusBar barStyle="dark-content" />

      <AppHeader
        initials={initialsOf(profile.full_name)}
        tag={isStaff ? 'STAFF' : isMechanic ? 'MECHANIC' : undefined}
        showBell={!isStaff}
        unread={unread}
        onMenu={() => setShowMenu(true)}
        onBell={openBell}
        onAvatar={() => setShowProfile(true)}
      />

      <View style={{ flex: 1 }}>
        {/* pinned above the scrolling content, so it stays visible wherever the user has scrolled to */}
        {banner && <Banner type={banner.type} text={banner.text} style={shell.banner} />}

        {screen === 'book' && isCustomer && loaded ? (
          <BookScreen ctx={ctx} />
        ) : (
          <ScrollView style={styles.viewport} contentContainerStyle={{ paddingBottom: spacing.xl + 4 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {!loaded ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl + 8 }} />
            ) : (
              <>
                {screen === 'home' && isCustomer && <HomeScreen ctx={ctx} />}
                {screen === 'track' && isCustomer && <StatusScreen ctx={ctx} />}
                {screen === 'garage' && isCustomer && <GarageScreen ctx={ctx} />}
                {screen === 'history' && <HistoryScreen ctx={ctx} />}
                {screen === 'jobs' && isWorker && <JobsScreen ctx={ctx} />}
                {screen === 'customers' && isStaff && <CustomersScreen ctx={ctx} />}
                {screen === 'services' && isStaff && <ServicesScreen ctx={ctx} />}
              </>
            )}
          </ScrollView>
        )}
      </View>

      <TabBar tabs={tabs} active={screen} onSelect={go} center={isCustomer ? { key: 'book', label: 'Book a repair' } : undefined} />

      <SideMenu
        visible={showMenu}
        onClose={() => setShowMenu(false)}
        profile={profile}
        items={menuItems}
        active={screen}
        onSelect={(key) => {
          setShowMenu(false);
          go(key);
        }}
        onOpenProfile={() => {
          setShowMenu(false);
          setShowProfile(true);
        }}
      />

      <NotificationsPanel visible={showNotices} onClose={() => setShowNotices(false)} notices={notices} />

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
  banner: { marginHorizontal: spacing.mdl, marginTop: spacing.xs, marginBottom: spacing.xs },
});
