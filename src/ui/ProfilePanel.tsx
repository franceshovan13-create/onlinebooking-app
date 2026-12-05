import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { logout } from '../lib/auth';
import { MIN_PASSWORD } from '../lib/constants';
import { initialsOf } from '../lib/format';
import { supabase } from '../lib/supabase';
import type { AppCtx, Flash } from '../lib/types';
import { Banner } from './Banner';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { TextField } from './TextField';
import { styles } from './styles';
import { spacing } from './theme';

type Props = {
  ctx: AppCtx;
  visible: boolean;
  onClose: () => void;
  canSwitch: boolean;
  viewAs: 'staff' | 'customer';
  onSwitchView: () => void;
  onProfileUpdated: () => void;
};

// The panel that opens from the avatar button (top right).
export function ProfilePanel({ ctx, visible, onClose, canSwitch, viewAs, onSwitchView, onProfileUpdated }: Props) {
  const { profile, isStaff, isMechanic, bikes, activeBookings, closedBookings, completedBookings, go, sync } = ctx;

  const isWorker = isStaff || isMechanic;
  const [nameInput, setNameInput] = useState(profile.full_name);
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [msg, setMsg] = useState<Flash | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [working, setWorking] = useState(false);

  const saveName = async () => {
    if (working) return;
    const n = nameInput.trim();
    if (n.length < 2) return setMsg({ type: 'error', text: 'Enter your full name.' });
    setWorking(true);
    const { error } = await supabase.rpc('update_my_name', { new_name: n });
    setWorking(false);
    if (error) return setMsg({ type: 'error', text: error.message });
    setMsg({ type: 'ok', text: 'Name updated.' });
    onProfileUpdated();
    sync();
  };

  const savePassword = async () => {
    if (working) return;
    if (newPw.length < MIN_PASSWORD) return setMsg({ type: 'error', text: `Password must be at least ${MIN_PASSWORD} characters.` });
    if (newPw !== confirmPw) return setMsg({ type: 'error', text: 'The two passwords do not match.' });
    setWorking(true);
    const { error } = await supabase.auth.updateUser({ password: newPw });
    setWorking(false);
    if (error) return setMsg({ type: 'error', text: error.message });
    setNewPw('');
    setConfirmPw('');
    setMsg({ type: 'ok', text: 'Password changed.' });
  };

  return (
    <Sheet visible={visible} title="Profile" onClose={onClose}>
      <View style={p.identity}>
        <View style={styles.avatarLarge}>
          <Text style={styles.avatarLargeText}>{initialsOf(profile.full_name)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.screenHeadingTitle}>{profile.full_name}</Text>
          <Text style={styles.trackingHeroTask}>{profile.email}</Text>
          <View style={[styles.badgeContainer, { alignSelf: 'flex-start', marginTop: spacing.xs + 2 }]}>
            <Text style={styles.activeBadgeText}>{profile.role.toUpperCase()}</Text>
          </View>
        </View>
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>{isWorker ? 'Active jobs' : 'Motorcycles'}</Text>
          <Text style={styles.metricValue}>{isWorker ? activeBookings.length : bikes.length}</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>{isWorker ? 'Finished jobs' : 'Completed repairs'}</Text>
          <Text style={styles.metricValue}>{isWorker ? closedBookings.length : completedBookings.length}</Text>
        </View>
      </View>

      {msg && <Banner type={msg.type} text={msg.text} style={{ marginTop: 0, marginBottom: 14 }} />}

      {!isWorker && (
        <Button
          title="Go to my garage"
          variant="soft"
          icon="speedometer-outline"
          block
          size="md"
          style={{ marginBottom: spacing.smd }}
          onPress={() => {
            onClose();
            go('garage');
          }}
        />
      )}

      {canSwitch && (
        <Button
          title={viewAs === 'staff' ? 'Testing: view as customer' : 'Testing: view as staff'}
          variant="soft"
          block
          size="md"
          style={{ marginBottom: spacing.smd }}
          onPress={() => {
            onClose();
            onSwitchView();
          }}
        />
      )}

      <Text style={[styles.sectionTitle, { marginTop: 8 }]}>Edit name</Text>
      <TextField value={nameInput} onChangeText={setNameInput} placeholder="Full name" accessibilityLabel="Full name" autoCapitalize="words" maxLength={60} />
      <Button title="Save name" size="md" block disabled={working} onPress={saveName} style={{ marginBottom: spacing.md }} />

      <Text style={[styles.sectionTitle, { marginTop: 8 }]}>Change password</Text>
      <TextField
        value={newPw}
        onChangeText={setNewPw}
        placeholder={`New password (min ${MIN_PASSWORD} characters)`}
        accessibilityLabel="New password"
        secureTextEntry
        autoCapitalize="none"
      />
      <TextField
        value={confirmPw}
        onChangeText={setConfirmPw}
        placeholder="Confirm new password"
        accessibilityLabel="Confirm new password"
        secureTextEntry
        autoCapitalize="none"
      />
      <Button title="Update password" size="md" block disabled={working} onPress={savePassword} style={{ marginBottom: spacing.md }} />

      <Button
        title={confirmLogout ? 'Tap again to log out' : 'Log out'}
        variant={confirmLogout ? 'danger' : 'dangerOutline'}
        icon="log-out-outline"
        size="md"
        block
        onPress={() => (confirmLogout ? logout() : setConfirmLogout(true))}
      />
    </Sheet>
  );
}

const p = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
});
