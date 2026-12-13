import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { confirmAction } from '../../lib/confirm';
import { promoUses, termsText } from '../../lib/discount';
import { labelFromKey, toDay } from '../../lib/format';
import { dayKeyFromToday } from '../../lib/schedule';
import { supabase } from '../../lib/supabase';
import type { AppCtx, PromoCode } from '../../lib/types';
import { Button, ButtonRow } from '../../ui/Button';
import { CalendarPicker } from '../../ui/CalendarPicker';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { IconButton } from '../../ui/IconButton';
import { ListGroup, ListRow } from '../../ui/List';
import { Section } from '../../ui/Section';
import { Badge } from '../../ui/StatusBadge';
import { TextField } from '../../ui/TextField';
import { colors, spacing, type } from '../../ui/theme';

const LOYALTY_CHOICES = [0, 3, 5, 10];

// Staff (Services tab): loyalty reward, senior citizen / PWD rate and promo codes.
export function DiscountSettings({ ctx }: { ctx: AppCtx }) {
  const { settings, promos, bookings, say, sync } = ctx;
  const [working, setWorking] = useState(false);

  const run = async (op: () => PromiseLike<{ error: { message: string } | null }>, okText: string) => {
    if (working) return false;
    setWorking(true);
    const { error } = await op();
    setWorking(false);
    if (error) {
      say('error', error.message);
      return false;
    }
    say('ok', okText);
    await sync();
    return true;
  };

  const saveSettings = (patch: Partial<typeof settings>, okText: string) =>
    run(() => supabase.from('shop_settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', true), okText);

  const step = (key: 'loyalty_percent' | 'senior_pwd_percent', by: number) => {
    const next = Math.min(100, Math.max(key === 'loyalty_percent' ? 1 : 0, settings[key] + by));
    saveSettings({ [key]: next }, 'Discount rate saved.');
  };

  return (
    <>
      <Section title="Loyalty reward">
        <Card>
          <Text style={v.helper}>Registered customers get a discount on every Nth completed visit. It is applied automatically when the job is completed, unless the job already has another discount (then it waits for the next visit).</Text>
          <View style={v.chips}>
            {LOYALTY_CHOICES.map((n) => (
              <Chip key={n} label={n === 0 ? 'Off' : `Every ${n}th visit`} selected={settings.loyalty_every === n} onPress={() => saveSettings({ loyalty_every: n }, n ? `Loyalty reward on every ${n}th visit.` : 'Loyalty reward turned off.')} />
            ))}
          </View>
          {settings.loyalty_every > 0 && (
            <Stepper label="Reward" value={`${settings.loyalty_percent}% off`} disabled={working} onMinus={() => step('loyalty_percent', -5)} onPlus={() => step('loyalty_percent', 5)} />
          )}
        </Card>
      </Section>

      <Section title="Senior citizen and PWD">
        <Card>
          <Stepper label="Discount" value={`${settings.senior_pwd_percent}% off`} disabled={working} onMinus={() => step('senior_pwd_percent', -5)} onPlus={() => step('senior_pwd_percent', 5)} />
          <Text style={v.helper}>Given at the counter from the job card after checking the ID. The ID number is kept on the job (not in exports). New rates apply to discounts given from now on.</Text>
        </Card>
      </Section>

      <PromoCodes promos={promos} bookings={bookings} run={run} working={working} say={say} />
    </>
  );
}

function Stepper({ label, value, disabled, onMinus, onPlus }: { label: string; value: string; disabled: boolean; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={v.stepRow}>
      <Text style={v.stepLabel}>{label}</Text>
      <IconButton icon="remove" tone="outline" size={36} iconSize={18} disabled={disabled} onPress={onMinus} accessibilityLabel={`Lower ${label.toLowerCase()}`} />
      <Text style={v.stepValue}>{value}</Text>
      <IconButton icon="add" tone="outline" size={36} iconSize={18} disabled={disabled} onPress={onPlus} accessibilityLabel={`Raise ${label.toLowerCase()}`} />
    </View>
  );
}

type Run = (op: () => PromiseLike<{ error: { message: string } | null }>, okText: string) => Promise<boolean>;

function PromoCodes({ promos, bookings, run, working, say }: { promos: PromoCode[]; bookings: AppCtx['bookings']; run: Run; working: boolean; say: AppCtx['say'] }) {
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<'percent' | 'amount'>('percent');
  const [value, setValue] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [once, setOnce] = useState(true);
  const [endsOn, setEndsOn] = useState<string | null>(null);
  const [pickingEnd, setPickingEnd] = useState(false);
  const todayKey = toDay(new Date()).key;

  const reset = () => {
    setAdding(false);
    setCode('');
    setDescription('');
    setValue('');
    setMaxUses('');
    setOnce(true);
    setEndsOn(null);
    setPickingEnd(false);
  };

  const add = async () => {
    const n = Number(value);
    const uses = maxUses.trim() ? parseInt(maxUses, 10) : null;
    if (!/^[A-Z0-9-]{3,20}$/.test(code)) return say('error', 'The code must be 3-20 letters, numbers or dashes.');
    if (!Number.isFinite(n) || n <= 0 || (mode === 'percent' && n > 100)) return say('error', mode === 'percent' ? 'Enter a percentage from 1 to 100.' : 'Enter the peso amount.');
    const row = {
      code,
      description: description.trim(),
      percent_off: mode === 'percent' ? n : null,
      amount_off: mode === 'amount' ? n : null,
      max_uses: uses && uses > 0 ? uses : null,
      once_per_customer: once,
      ends_on: endsOn,
    };
    const ok = await run(
      () => supabase.from('promo_codes').insert(row).then((r) => (r.error?.code === '23505' ? { error: { message: 'That code already exists.' } } : r)),
      `Promo code ${code} created.`
    );
    if (ok) reset();
  };

  const toggle = (p: PromoCode) => run(() => supabase.from('promo_codes').update({ active: !p.active }).eq('code', p.code), p.active ? `${p.code} paused.` : `${p.code} active again.`);
  const remove = async (p: PromoCode) => {
    if (promoUses(p.code, bookings) > 0) return toggle(p);
    if (!(await confirmAction('Delete this promo code?', `${p.code} has not been used yet. Delete it?`, 'Delete', true))) return;
    run(() => supabase.from('promo_codes').delete().eq('code', p.code), `${p.code} deleted.`);
  };

  const status = (p: PromoCode) => {
    if (!p.active) return { label: 'Paused', color: colors.sub };
    if (p.ends_on && p.ends_on < todayKey) return { label: 'Expired', color: colors.sub };
    if (p.max_uses && promoUses(p.code, bookings) >= p.max_uses) return { label: 'Used up', color: colors.warning };
    return { label: 'Active', color: colors.successInk };
  };

  return (
    <Section title={`Promo codes (${promos.length})`} actionLabel={adding ? undefined : 'New code'} onAction={() => setAdding(true)}>
      {adding && (
        <Card>
          <TextField label="Code" placeholder="e.g. CHRISTMAS10" value={code} onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20))} autoCapitalize="characters" autoCorrect={false} />
          <TextField label="Description (shown to customers)" placeholder="e.g. Holiday promo" value={description} onChangeText={setDescription} maxLength={80} />
          <View style={v.chips}>
            <Chip label="% off" selected={mode === 'percent'} onPress={() => setMode('percent')} />
            <Chip label="₱ off" selected={mode === 'amount'} onPress={() => setMode('amount')} />
          </View>
          <View style={v.twoCol}>
            <TextField label={mode === 'percent' ? 'Percent off' : 'Pesos off'} placeholder={mode === 'percent' ? '10' : '100'} value={value} onChangeText={(t) => setValue(t.replace(/[^0-9.]/g, ''))} keyboardType="numeric" style={{ flex: 1 }} />
            <TextField label="Max uses (blank = no limit)" placeholder="—" value={maxUses} onChangeText={(t) => setMaxUses(t.replace(/[^0-9]/g, '').slice(0, 5))} keyboardType="numeric" style={{ flex: 1 }} />
          </View>
          <View style={v.chips}>
            <Chip label="Once per customer" selected={once} onPress={() => setOnce((x) => !x)} />
            <Chip label={endsOn ? `Ends ${labelFromKey(endsOn)}` : 'No end date'} selected={!!endsOn || pickingEnd} onPress={() => (endsOn ? setEndsOn(null) : setPickingEnd((x) => !x))} />
          </View>
          {pickingEnd && !endsOn && (
            <CalendarPicker
              value={endsOn}
              minKey={todayKey}
              maxKey={dayKeyFromToday(365)}
              onChange={(k) => {
                setEndsOn(k);
                setPickingEnd(false);
              }}
            />
          )}
          <ButtonRow>
            <Button title="Create code" icon="add" disabled={working} onPress={add} />
            <Button title="Cancel" variant="soft" disabled={working} onPress={reset} />
          </ButtonRow>
        </Card>
      )}
      {promos.length === 0 && !adding && <Text style={v.helper}>No promo codes yet. Customers enter a code when they book; staff can also add one to a job.</Text>}
      {promos.length > 0 && (
        <ListGroup>
          {promos.map((p) => {
            const st = status(p);
            const uses = promoUses(p.code, bookings);
            return (
              <ListRow
                key={p.code}
                icon="pricetag-outline"
                title={`${p.code} · ${termsText(p)}`}
                subtitle={[p.description, `${uses}${p.max_uses ? `/${p.max_uses}` : ''} used`, p.ends_on ? `until ${labelFromKey(p.ends_on)}` : '', p.once_per_customer ? 'once per customer' : ''].filter(Boolean).join(' · ')}
                right={
                  <View style={v.promoRight}>
                    <Badge label={st.label} color={st.color} />
                    <Button title={p.active ? (uses > 0 ? 'Pause' : 'Delete') : 'Resume'} size="sm" variant={p.active ? 'outline' : 'soft'} disabled={working} onPress={() => (p.active ? remove(p) : toggle(p))} />
                  </View>
                }
              />
            );
          })}
        </ListGroup>
      )}
    </Section>
  );
}

const v = StyleSheet.create({
  helper: { ...type.subhead, marginBottom: spacing.smd },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.smd },
  twoCol: { flexDirection: 'row', gap: spacing.smd },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd, marginBottom: spacing.smd },
  stepLabel: { ...type.label, flex: 1 },
  stepValue: { ...type.bodyStrong, minWidth: 72, textAlign: 'center' },
  promoRight: { alignItems: 'flex-end', gap: spacing.xs },
});
