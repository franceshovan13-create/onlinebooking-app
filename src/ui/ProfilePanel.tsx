import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { logout } from '../lib/auth';
import { MIN_PASSWORD } from '../lib/constants';
import { formatPhone, normalizePhone } from '../lib/format';
import { supabase } from '../lib/supabase';
import type { AppCtx, Flash } from '../lib/types';
import { Avatar } from './Avatar';
import { Banner } from './Banner';
import { Button } from './Button';
import { Card } from './Card';
import { ListGroup, ListRow } from './List';
import { Section } from './Section';
import { Sheet } from './Sheet';
import { TextField } from './TextField';
import { colors, radius, spacing, type } from './theme';

type Props = {
  ctx: AppCtx;
  visible: boolean;
  onClose: () => void;
  canSwitch: boolean;
  viewAs: 'staff' | 'customer';
  onSwitchView: () => void;
  onProfileUpdated: () => void;
};

const ROLE_LABEL = { customer: 'Customer', staff: 'Staff', mechanic: 'Mechanic' } as const;

// The panel that opens from the avatar button (top right).
export function ProfilePanel({ ctx, visible, onClose, canSwitch, viewAs, onSwitchView, onProfileUpdated }: Props) {
  const { profile, isStaff, isMechanic, bikes, activeBookings, closedBookings, completedBookings, go, sync } = ctx;

  const isWorker = isStaff || isMechanic;
  const [nameInput, setNameInput] = useState(profile.full_name);
  const [phoneInput, setPhoneInput] = useState(formatPhone(profile.phone));
  const [addressInput, setAddressInput] = useState(profile.address);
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

  const contactChanged = normalizePhone(phoneInput) !== profile.phone || addressInput.trim() !== profile.address;
  const missingContact = !isWorker && (!profile.phone || !profile.address);

  const saveContact = async () => {
    if (working) return;
    const phone = normalizePhone(phoneInput);
    if (phone === null) return setMsg({ type: 'error', text: 'Enter a valid mobile number, e.g. 0917 123 4567.' });
    setWorking(true);
    const { error } = await supabase.rpc('update_my_contact', { new_phone: phone, new_address: addressInput.trim() });
    setWorking(false);
    if (error) return setMsg({ type: 'error', text: error.message });
    setPhoneInput(formatPhone(phone));
    setMsg({ type: 'ok', text: 'Contact details updated.' });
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

  const stats = isWorker
    ? [
        { label: 'Active jobs', value: activeBookings.length },
        { label: 'Finished jobs', value: closedBookings.length },
      ]
    : [
        { label: 'Motorcycles', value: bikes.length },
        { label: 'Completed repairs', value: completedBookings.length },
      ];

  return (
    <Sheet visible={visible} title="Profile" onClose={onClose}>
      <View style={p.identity}>
        <Avatar name={profile.full_name} size={72} />
        <Text style={p.name}>{profile.full_name}</Text>
        <Text style={p.email}>{profile.email}</Text>
        <View style={p.role}>
          <Text style={p.roleText}>{ROLE_LABEL[profile.role]}</Text>
        </View>
      </View>

      <View style={p.stats}>
        {stats.map((st) => (
          <View key={st.label} style={p.stat}>
            <Text style={p.statValue}>{st.value}</Text>
            <Text style={p.statLabel}>{st.label}</Text>
          </View>
        ))}
      </View>

      {missingContact && !msg && (
        <Banner type="info" title="Add your contact details" text="The shop uses your mobile number and address to reach you about your repairs." style={{ marginBottom: spacing.md }} />
      )}
      {msg && <Banner type={msg.type} text={msg.text} style={{ marginBottom: spacing.md }} />}

      {(!isWorker || canSwitch) && (
        <ListGroup style={{ marginBottom: spacing.lg }}>
          {!isWorker && (
            <ListRow
              icon="speedometer-outline"
              title="My garage"
              subtitle="Your motorcycles and service reminders"
              onPress={() => {
                onClose();
                go('garage');
              }}
            />
          )}
          {canSwitch && (
            <ListRow
              icon="swap-horizontal-outline"
              title={viewAs === 'staff' ? 'View as customer' : 'View as staff'}
              subtitle="Testing only"
              onPress={() => {
                onClose();
                onSwitchView();
              }}
            />
          )}
        </ListGroup>
      )}

      <Section title="Name">
        <Card>
          <TextField value={nameInput} onChangeText={setNameInput} placeholder="Full name" accessibilityLabel="Full name" autoCapitalize="words" maxLength={60} />
          <Button title="Save name" variant="outline" disabled={working || nameInput.trim() === profile.full_name} onPress={saveName} />
        </Card>
      </Section>

      <Section title="Contact details">
        <Card>
          <TextField
            label="Mobile number"
            icon="call-outline"
            value={phoneInput}
            onChangeText={setPhoneInput}
            placeholder="0917 123 4567"
            keyboardType="phone-pad"
            autoComplete="tel"
            maxLength={16}
          />
          <TextField
            label="Address"
            icon="home-outline"
            value={addressInput}
            onChangeText={setAddressInput}
            placeholder="House no., street, barangay, city"
            autoCapitalize="words"
            autoComplete="street-address"
            maxLength={200}
          />
          <Button title="Save contact details" variant="outline" disabled={working || !contactChanged} onPress={saveContact} />
        </Card>
      </Section>

      <Section title="Password">
        <Card>
          <TextField
            value={newPw}
            onChangeText={setNewPw}
            placeholder={`New password (min ${MIN_PASSWORD} characters)`}
            accessibilityLabel="New password"
            secure
            autoCapitalize="none"
          />
          <TextField value={confirmPw} onChangeText={setConfirmPw} placeholder="Confirm new password" accessibilityLabel="Confirm new password" secure autoCapitalize="none" />
          <Button title="Update password" variant="outline" disabled={working || !newPw} onPress={savePassword} />
        </Card>
      </Section>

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
  identity: { alignItems: 'center', paddingVertical: spacing.md },
  name: { ...type.title, marginTop: spacing.smd, textAlign: 'center' },
  email: { ...type.subhead, marginTop: 2, textAlign: 'center' },
  role: { marginTop: spacing.sm, paddingHorizontal: spacing.smd, paddingVertical: 3, borderRadius: radius.full, backgroundColor: colors.soft },
  roleText: { ...type.caption, color: colors.sub, fontWeight: '600' },
  stats: { flexDirection: 'row', gap: spacing.sm, marginVertical: spacing.md },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: spacing.md },
  statValue: { ...type.title, fontSize: 22 },
  statLabel: { ...type.caption, color: colors.sub, marginTop: 2 },
});
