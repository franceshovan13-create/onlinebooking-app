import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { isWalkIn, peso } from '../../lib/format';
import { extrasTotal, itemLabel, lineTotal, pendingTotal } from '../../lib/receipt';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Approval, Booking, BookingItem } from '../../lib/types';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { IconButton } from '../../ui/IconButton';
import { ApprovalBadge } from '../../ui/StatusBadge';
import { TextField } from '../../ui/TextField';
import { colors, spacing, type } from '../../ui/theme';

// Parts and labour on an open job (staff and the assigned mechanic). On a
// registered customer's job each new item waits for the customer to approve
// it on their status page; staff can record an answer given in person or by
// phone. Guest walk-ins agree at the counter, so their items count at once.
export function JobItems({ booking, items, ctx }: { booking: Booking; items: BookingItem[]; ctx: AppCtx }) {
  const { isStaff, say, sync } = ctx;
  const needsApproval = !isWalkIn(booking);
  const [kind, setKind] = useState<BookingItem['kind']>('part');
  const [description, setDescription] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [agreed, setAgreed] = useState(false); // staff: the customer already said yes
  const [working, setWorking] = useState(false);

  const extras = extrasTotal(items);
  const waiting = pendingTotal(items);

  const run = async (op: PromiseLike<{ error: { message: string } | null }>) => {
    if (working) return false;
    setWorking(true);
    const { error } = await op;
    setWorking(false);
    if (error) {
      say('error', error.message);
      return false;
    }
    await sync();
    return true;
  };

  const add = async () => {
    const name = description.trim();
    const count = parseInt(qty, 10);
    const each = Number(price);
    if (name.length < 2) return say('error', 'Enter what the part or labour is.');
    if (!Number.isInteger(count) || count < 1 || count > 99) return say('error', 'Quantity must be 1 to 99.');
    if (price.trim() === '' || !Number.isFinite(each) || each < 0) return say('error', 'Enter the price for one item.');
    const row = { booking_id: booking.id, kind, description: name, qty: count, unit_price: each, ...(isStaff && agreed ? { approval: 'approved' as const } : {}) };
    const ok = await run(supabase.from('booking_items').insert(row));
    if (!ok) return;
    setDescription('');
    setQty('1');
    setPrice('');
    setAgreed(false);
    if (needsApproval && !(isStaff && agreed)) say('ok', `${name} added. The customer has been asked to approve it.`);
  };

  const remove = (item: BookingItem) => run(supabase.from('booking_items').delete().eq('id', item.id));
  const answer = (item: BookingItem, approval: Approval) => run(supabase.from('booking_items').update({ approval }).eq('id', item.id));

  return (
    <View>
      {items.length === 0 && <Text style={s.empty}>No extra parts or labour yet.</Text>}
      {items.map((item) => {
        const declined = item.approval === 'declined';
        return (
          <View key={item.id} style={s.item}>
            <View style={s.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={[s.itemTitle, declined && s.struck]}>{itemLabel(item)}</Text>
                <Text style={s.itemSub}>
                  {item.kind === 'part' ? 'Part' : 'Labour'}
                  {item.qty > 1 ? ` · ${peso(item.unit_price)} each` : ''}
                </Text>
              </View>
              <Text style={[s.itemPrice, declined && s.struck]}>{peso(lineTotal(item))}</Text>
              <IconButton icon="close" size={32} iconSize={16} tone="outline" disabled={working} onPress={() => remove(item)} accessibilityLabel={`Remove ${item.description}`} />
            </View>
            {needsApproval && (
              <View style={s.approvalRow}>
                <ApprovalBadge approval={item.approval} />
                {isStaff && item.approval === 'pending' && (
                  <View style={s.answerLinks}>
                    <Pressable onPress={() => answer(item, 'approved')} disabled={working} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Customer approved ${item.description}`}>
                      <Text style={s.link}>Customer approved</Text>
                    </Pressable>
                    <Pressable onPress={() => answer(item, 'declined')} disabled={working} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Customer declined ${item.description}`}>
                      <Text style={[s.link, { color: colors.dangerInk }]}>Declined</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )}
          </View>
        );
      })}

      <View style={s.totals}>
        <Text style={s.totalText}>
          {booking.services.length > 1 ? `${booking.services.length} services` : 'Service'} {peso(booking.price)} + {needsApproval ? 'approved ' : ''}extras {peso(extras)}
        </Text>
        <Text style={s.total}>{peso(Number(booking.price) + extras)}</Text>
      </View>
      {waiting > 0 && <Text style={s.waiting}>{peso(waiting)} waiting for the customer’s approval (not in the total)</Text>}

      <View style={s.form}>
        <View style={s.chips}>
          <Chip label="Part" selected={kind === 'part'} onPress={() => setKind('part')} />
          <Chip label="Labour" selected={kind === 'labour'} onPress={() => setKind('labour')} />
        </View>
        <TextField
          placeholder={kind === 'part' ? 'e.g. Oil filter' : 'e.g. Carburetor tuning'}
          accessibilityLabel="Part or labour description"
          value={description}
          onChangeText={setDescription}
          maxLength={80}
        />
        <View style={s.twoCol}>
          <TextField label="Qty" value={qty} onChangeText={(t) => setQty(t.replace(/[^0-9]/g, '').slice(0, 2))} keyboardType="numeric" style={{ width: 80 }} />
          <TextField label="Price each (₱)" placeholder="0" value={price} onChangeText={(t) => setPrice(t.replace(/[^0-9.]/g, ''))} keyboardType="numeric" style={{ flex: 1 }} />
        </View>
        {needsApproval && isStaff && (
          <View style={s.chips}>
            <Chip label="Customer already agreed" selected={agreed} onPress={() => setAgreed((v) => !v)} />
          </View>
        )}
        {needsApproval && !(isStaff && agreed) && <Text style={s.hint}>The customer is asked to approve this before it is added to the bill.</Text>}
        <Button title="Add to job" variant="outline" icon="add" disabled={working} onPress={add} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  empty: { ...type.subhead, marginBottom: spacing.sm },
  item: { paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, gap: spacing.xs + 2 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd },
  itemTitle: type.label,
  itemSub: { ...type.caption, marginTop: 1 },
  itemPrice: type.label,
  struck: { color: colors.hint, textDecorationLine: 'line-through' },
  approvalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap' },
  answerLinks: { flexDirection: 'row', gap: spacing.md },
  link: { ...type.caption, fontWeight: '600', color: colors.accentInk },
  totals: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.sm },
  totalText: { ...type.caption, color: colors.sub, flex: 1 },
  total: type.bodyStrong,
  waiting: { ...type.caption, color: colors.warning },
  hint: type.caption,
  form: { gap: spacing.smd, marginTop: spacing.sm },
  chips: { flexDirection: 'row', gap: spacing.sm },
  twoCol: { flexDirection: 'row', gap: spacing.smd },
});
