import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { confirmAction } from '../../lib/confirm';
import { DISCOUNT_KINDS, discountLabel, loyaltyProgress } from '../../lib/discount';
import { peso } from '../../lib/format';
import { receiptTotals } from '../../lib/receipt';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking, BookingItem, DiscountKind } from '../../lib/types';
import { Button, ButtonRow } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { TextField } from '../../ui/TextField';
import { colors, spacing, type } from '../../ui/theme';

// The discount on an open job. Staff give a senior citizen / PWD discount
// after checking the ID, add a promo code, or remove the discount. The
// database checks the code and sets the rate; the amount comes off when the
// job is completed. Mechanics only see it.
export function JobDiscount({ booking, items, ctx }: { booking: Booking; items: BookingItem[]; ctx: AppCtx }) {
  const { isStaff, say, sync, bookings, settings } = ctx;
  const [kind, setKind] = useState<Exclude<DiscountKind, '' | 'loyalty'> | null>(null);
  const [code, setCode] = useState('');
  const [working, setWorking] = useState(false);

  const totals = receiptTotals(booking, items);
  const loyalty = isStaff ? loyaltyProgress(booking.customer_id, bookings, settings) : null;

  const save = async (next: { discount_kind: DiscountKind; discount_code: string }) => {
    if (working) return;
    setWorking(true);
    const { error } = await supabase.from('bookings').update(next).eq('id', booking.id);
    setWorking(false);
    if (error) return say('error', error.message);
    setKind(null);
    setCode('');
    say('ok', next.discount_kind ? `Discount added to ${booking.ticket}.` : `Discount removed from ${booking.ticket}.`);
    await sync();
  };

  const apply = () => {
    if (!kind) return;
    const value = code.trim().toUpperCase();
    if (kind === 'promo' && value.length < 3) return say('error', 'Enter the promo code.');
    if (kind !== 'promo' && value.length < 4) return say('error', `Enter the ${kind === 'senior' ? 'senior citizen' : 'PWD'} ID number.`);
    save({ discount_kind: kind, discount_code: value });
  };

  const remove = async () => {
    const sure = await confirmAction('Remove the discount?', `${discountLabel(booking)} will no longer apply to ${booking.ticket}.`, 'Remove', true);
    if (sure) save({ discount_kind: '', discount_code: '' });
  };

  return (
    <View>
      {booking.discount_kind ? (
        <View style={s.current}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{discountLabel(booking)}</Text>
            <Text style={s.sub}>
              {totals.discount > 0 ? `About −${peso(totals.discount)} on the current bill` : 'Taken off when the job is completed'}
              {(booking.discount_kind === 'senior' || booking.discount_kind === 'pwd') && isStaff ? ` · ID ${booking.discount_code}` : ''}
            </Text>
          </View>
          {isStaff && <Button title="Remove" size="sm" variant="dangerOutline" disabled={working} onPress={remove} />}
        </View>
      ) : (
        <Text style={s.sub}>
          No discount.
          {loyalty?.nextIsReward ? ` This is the customer’s loyalty visit: ${loyalty.percent}% off is applied automatically on completion.` : ''}
        </Text>
      )}

      {isStaff && !booking.discount_kind && (
        <View style={s.form}>
          <View style={s.chips}>
            {DISCOUNT_KINDS.map((k) => (
              <Chip
                key={k.key}
                label={k.key === 'promo' ? k.label : `${k.label} ${settings.senior_pwd_percent}%`}
                selected={kind === k.key}
                onPress={() => {
                  setKind(kind === k.key ? null : k.key);
                  setCode('');
                }}
              />
            ))}
          </View>
          {kind && (
            <>
              <TextField
                placeholder={kind === 'promo' ? 'Promo code' : 'ID number (check the card)'}
                accessibilityLabel={kind === 'promo' ? 'Promo code' : 'ID number'}
                value={code}
                onChangeText={(v) => setCode(kind === 'promo' ? v.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20) : v.slice(0, 40))}
                autoCapitalize="characters"
                autoCorrect={false}
              />
              <ButtonRow style={{ marginTop: 0 }}>
                <Button title="Apply discount" icon="pricetag-outline" loading={working} onPress={apply} />
                <Button title="Cancel" variant="soft" disabled={working} onPress={() => setKind(null)} />
              </ButtonRow>
              {kind !== 'promo' && <Text style={s.sub}>One discount per job. It replaces the loyalty reward for this visit.</Text>}
            </>
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  current: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd },
  label: { ...type.label, color: colors.accentInk },
  sub: { ...type.caption, marginTop: 2 },
  form: { gap: spacing.smd, marginTop: spacing.smd },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
