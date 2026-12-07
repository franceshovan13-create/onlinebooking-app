import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { peso } from '../../lib/format';
import { extrasTotal, itemLabel, lineTotal } from '../../lib/receipt';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking, BookingItem } from '../../lib/types';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { IconButton } from '../../ui/IconButton';
import { TextField } from '../../ui/TextField';
import { colors, spacing, type } from '../../ui/theme';

// Parts and labour on an open job (staff and the assigned mechanic). The
// customer sees the list on their status page and on the receipt.
export function JobItems({ booking, items, ctx }: { booking: Booking; items: BookingItem[]; ctx: AppCtx }) {
  const { say, sync } = ctx;
  const [kind, setKind] = useState<BookingItem['kind']>('part');
  const [description, setDescription] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [working, setWorking] = useState(false);

  const extras = extrasTotal(items);

  const add = async () => {
    if (working) return;
    const name = description.trim();
    const count = parseInt(qty, 10);
    const each = Number(price);
    if (name.length < 2) return say('error', 'Enter what the part or labour is.');
    if (!Number.isInteger(count) || count < 1 || count > 99) return say('error', 'Quantity must be 1 to 99.');
    if (price.trim() === '' || !Number.isFinite(each) || each < 0) return say('error', 'Enter the price for one item.');
    setWorking(true);
    const { error } = await supabase.from('booking_items').insert({ booking_id: booking.id, kind, description: name, qty: count, unit_price: each });
    setWorking(false);
    if (error) return say('error', error.message);
    setDescription('');
    setQty('1');
    setPrice('');
    await sync();
  };

  const remove = async (item: BookingItem) => {
    if (working) return;
    setWorking(true);
    const { error } = await supabase.from('booking_items').delete().eq('id', item.id);
    setWorking(false);
    if (error) return say('error', error.message);
    await sync();
  };

  return (
    <View>
      {items.length === 0 && <Text style={s.empty}>No extra parts or labour yet.</Text>}
      {items.map((item) => (
        <View key={item.id} style={s.item}>
          <View style={{ flex: 1 }}>
            <Text style={s.itemTitle}>{itemLabel(item)}</Text>
            <Text style={s.itemSub}>
              {item.kind === 'part' ? 'Part' : 'Labour'}
              {item.qty > 1 ? ` · ${peso(item.unit_price)} each` : ''}
            </Text>
          </View>
          <Text style={s.itemPrice}>{peso(lineTotal(item))}</Text>
          <IconButton icon="close" size={32} iconSize={16} tone="outline" disabled={working} onPress={() => remove(item)} accessibilityLabel={`Remove ${item.description}`} />
        </View>
      ))}

      <View style={s.totals}>
        <Text style={s.totalText}>
          {booking.services.length > 1 ? `${booking.services.length} services` : 'Service'} {peso(booking.price)} + extras {peso(extras)}
        </Text>
        <Text style={s.total}>{peso(Number(booking.price) + extras)}</Text>
      </View>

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
        <Button title="Add to job" variant="outline" icon="add" disabled={working} onPress={add} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  empty: { ...type.subhead, marginBottom: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  itemTitle: type.label,
  itemSub: { ...type.caption, marginTop: 1 },
  itemPrice: type.label,
  totals: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.sm },
  totalText: { ...type.caption, color: colors.sub, flex: 1 },
  total: type.bodyStrong,
  form: { gap: spacing.smd, marginTop: spacing.sm },
  chips: { flexDirection: 'row', gap: spacing.sm },
  twoCol: { flexDirection: 'row', gap: spacing.smd },
});
