import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CLOSED_WEEKDAYS, MAX_ADVANCE_DAYS, TIME_SLOTS } from '../../lib/constants';
import { labelFromKey, peso, toDay } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Service } from '../../lib/types';
import { Button } from '../../ui/Button';
import { CalendarPicker } from '../../ui/CalendarPicker';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { IconButton } from '../../ui/IconButton';
import { InfoRow } from '../../ui/List';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { TextField } from '../../ui/TextField';
import { colors, radius, spacing, type } from '../../ui/theme';

// Edit the wording of each step here.
const STEPS = [
  { key: 'bike', title: 'Choose your motorcycle', text: 'Which motorcycle is coming in for service?' },
  { key: 'service', title: 'Choose a service', text: 'Prices are estimates until the job is done.' },
  { key: 'date', title: 'Pick a date', text: `You can book up to ${MAX_ADVANCE_DAYS} days ahead.` },
  { key: 'time', title: 'Pick a time', text: 'Greyed-out times are already booked.' },
  { key: 'notes', title: 'Anything we should know?', text: 'Describe the problem or leave a note for the mechanic. Optional.' },
  { key: 'review', title: 'Review and confirm', text: 'Check everything before you book.' },
];
const LAST = STEPS.length - 1;

// A tappable option card with a radio circle on the right.
function Option({ selected, onPress, children }: { selected: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      style={({ pressed }) => [w.option, selected && w.optionOn, pressed && !selected && { backgroundColor: colors.soft }]}
    >
      <View style={{ flex: 1 }}>{children}</View>
      <View style={[w.radio, selected && w.radioOn]}>{selected && <View style={w.radioDot} />}</View>
    </Pressable>
  );
}

// Customer: Book a repair. One step at a time with a progress bar on top.
export function BookScreen({ ctx }: { ctx: AppCtx }) {
  const { bikes, services, takenSlots, bookServiceId, say, sync, go } = ctx;

  // earliest = tomorrow, latest = MAX_ADVANCE_DAYS from today
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const latest = new Date();
  latest.setDate(latest.getDate() + MAX_ADVANCE_DAYS);
  const minKey = toDay(tomorrow).key;
  const maxKey = toDay(latest).key;

  const [pickedBike, setSelBike] = useState<string | null>(null);
  const [selService, setSelService] = useState<Service | null>(() => services.find((s) => s.id === bookServiceId && s.active) ?? null);
  const [selDate, setSelDate] = useState<string | null>(null);
  const [selTime, setSelTime] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [working, setWorking] = useState(false);
  const [step, setStep] = useState(0);
  const scrollRef = useRef<ScrollView>(null);

  // the only motorcycle is selected automatically
  const selBike = pickedBike ?? (bikes.length === 1 ? bikes[0].id : null);

  const goTo = (i: number) => {
    setStep(i);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const bookableServices = services.filter((s) => s.active);
  const selectedBike = bikes.find((b) => b.id === selBike);
  const formReady = !!(selBike && selService && selDate && selTime);
  const canNext = [!!selBike, !!selService, !!selDate, !!selTime, true, formReady][step];

  const isSlotTaken = (time: string) => takenSlots.some((s) => s.service_date === selDate && s.time_slot === time);

  // days where every time slot is already taken
  const fullKeys = new Set<string>();
  const perDay: Record<string, number> = {};
  takenSlots.forEach((t) => {
    perDay[t.service_date] = (perDay[t.service_date] ?? 0) + 1;
    if (perDay[t.service_date] >= TIME_SLOTS.length) fullKeys.add(t.service_date);
  });
  const freeCount = selDate ? TIME_SLOTS.filter((t) => !isSlotTaken(t)).length : 0;

  const confirmBooking = async () => {
    if (working || !selBike || !selService || !selDate || !selTime) return;
    setWorking(true);
    const { error } = await supabase.from('bookings').insert({
      motorcycle_id: selBike,
      service_id: selService.id,
      service_date: selDate,
      time_slot: selTime,
      notes: notes.trim(),
    });
    setWorking(false);

    if (error) {
      say('error', error.code === '23505' ? 'Sorry, that time was just taken. Please choose another.' : error.message);
      setSelTime(null);
      goTo(3);
      await sync();
      return;
    }
    await sync();
    go('track');
    say('ok', 'Booking confirmed.');
  };

  const onNext = () => {
    if (!canNext) return;
    if (step === LAST) confirmBooking();
    else goTo(step + 1);
  };

  if (bikes.length === 0) {
    return (
      <View style={w.page}>
        <ScreenHeader title="Book a repair" subtitle="You need to register a motorcycle first." />
        <EmptyState icon="bicycle-outline" title="No motorcycle yet" text="Add your motorcycle, then come back to book." actionLabel="Add motorcycle" onAction={() => go('garage')} />
      </View>
    );
  }

  const renderStep = (key: string) => {
    switch (key) {
      case 'bike':
        return (
          <View>
            {bikes.map((bike) => (
              <Option key={bike.id} selected={selBike === bike.id} onPress={() => setSelBike(bike.id)}>
                <Text style={w.optTitle}>{bike.model}</Text>
                <Text style={w.optSub}>
                  {bike.plate} · {bike.odometer.toLocaleString()} km
                </Text>
              </Option>
            ))}
            <Pressable onPress={() => go('garage')} style={w.linkBtn} accessibilityRole="link" hitSlop={4}>
              <Ionicons name="add" size={16} color={colors.accentInk} />
              <Text style={w.link}>Add another motorcycle</Text>
            </Pressable>
          </View>
        );

      case 'service':
        return (
          <View>
            {bookableServices.length === 0 && <Text style={w.helper}>No services are available right now. Please check back soon.</Text>}
            {bookableServices.map((item) => (
              <Option key={item.id} selected={selService?.id === item.id} onPress={() => setSelService(item)}>
                <View style={w.optRow}>
                  <Text style={[w.optTitle, { flex: 1 }]}>{item.title}</Text>
                  <Text style={w.price}>{peso(item.price)}</Text>
                </View>
              </Option>
            ))}
          </View>
        );

      case 'date':
        return (
          <CalendarPicker
            value={selDate}
            onChange={(key) => {
              if (key !== selDate) setSelTime(null);
              setSelDate(key);
            }}
            minKey={minKey}
            maxKey={maxKey}
            closedWeekdays={CLOSED_WEEKDAYS}
            fullKeys={fullKeys}
          />
        );

      case 'time': {
        if (!selDate) return <Text style={w.helper}>Go back and pick a date first.</Text>;
        const groups = [
          { title: 'Morning', list: TIME_SLOTS.filter((t) => t.endsWith('AM')) },
          { title: 'Afternoon', list: TIME_SLOTS.filter((t) => t.endsWith('PM')) },
        ];
        return (
          <View>
            <Text style={w.helper}>
              {labelFromKey(selDate)} · {freeCount} of {TIME_SLOTS.length} times available
            </Text>
            {groups.map((g) => (
              <View key={g.title} style={{ marginTop: spacing.md }}>
                <Text style={w.groupTitle}>{g.title}</Text>
                <View style={w.timeGrid}>
                  {g.list.map((t) => {
                    const taken = isSlotTaken(t);
                    const selected = selTime === t;
                    return (
                      <Pressable
                        key={t}
                        disabled={taken}
                        style={({ pressed }) => [w.slot, selected && w.slotOn, taken && w.slotTaken, pressed && !selected && { backgroundColor: colors.soft }]}
                        onPress={() => setSelTime(t)}
                        accessibilityRole="radio"
                        accessibilityLabel={taken ? `${t}, booked` : t}
                        accessibilityState={{ checked: selected, disabled: taken }}
                      >
                        <Text style={[w.slotText, selected && { color: colors.onPrimary }, taken && w.slotTextTaken]}>{t}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        );
      }

      case 'notes':
        return (
          <TextField
            placeholder="e.g. Strange noise when braking"
            accessibilityLabel="Notes for the mechanic"
            value={notes}
            onChangeText={setNotes}
            multiline
            maxLength={300}
            hint={`${notes.length}/300`}
            inputStyle={{ minHeight: 140 }}
          />
        );

      case 'review':
        return (
          <Card>
            <InfoRow label="Motorcycle" value={selectedBike ? `${selectedBike.model} (${selectedBike.plate})` : '-'} />
            <InfoRow label="Service" value={selService?.title ?? '-'} />
            <InfoRow label="Date" value={selDate ? labelFromKey(selDate) : '-'} />
            <InfoRow label="Time" value={selTime ?? '-'} />
            {!!notes.trim() && <InfoRow label="Notes" value={notes.trim()} />}
            <View style={w.totalRow}>
              <Text style={w.totalLabel}>Estimated total</Text>
              <Text style={w.total}>{selService ? peso(selService.price) : '-'}</Text>
            </View>
          </Card>
        );
      default:
        return null;
    }
  };

  const current = STEPS[step];

  return (
    <View style={{ flex: 1 }}>
      <View style={w.progressWrap}>
        <View style={w.progressTrack}>
          <View style={[w.progressFill, { width: `${((step + 1) / STEPS.length) * 100}%` }]} />
        </View>
        <Text style={w.stepCount}>
          Step {step + 1} of {STEPS.length}
        </Text>
      </View>

      <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={w.page} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={w.title} accessibilityRole="header">
          {current.title}
        </Text>
        <Text style={w.text}>{current.text}</Text>
        <View style={{ marginTop: spacing.mdl }}>{renderStep(current.key)}</View>
      </ScrollView>

      <View style={w.bottom}>
        {step > 0 && <IconButton icon="arrow-back" tone="outline" size={52} onPress={() => goTo(step - 1)} accessibilityLabel="Previous step" />}
        <Button
          title={step === LAST ? 'Confirm booking' : 'Continue'}
          icon={step === LAST ? 'checkmark' : 'arrow-forward'}
          iconRight
          variant={step === LAST ? 'accent' : 'primary'}
          size="lg"
          disabled={!canNext}
          loading={working}
          onPress={onNext}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

const w = StyleSheet.create({
  page: { paddingHorizontal: spacing.mdl, paddingTop: spacing.md, paddingBottom: spacing.lg, width: '100%', maxWidth: 640, alignSelf: 'center' },
  progressWrap: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd, paddingHorizontal: spacing.mdl, paddingTop: spacing.xs, width: '100%', maxWidth: 640, alignSelf: 'center' },
  progressTrack: { flex: 1, height: 4, borderRadius: radius.full, backgroundColor: colors.line, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.accent },
  stepCount: { ...type.caption, fontWeight: '600', color: colors.sub },
  title: type.display,
  text: { ...type.subhead, marginTop: spacing.xs },
  option: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.md, marginBottom: spacing.sm + 2 },
  optionOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  optTitle: type.bodyStrong,
  optSub: { ...type.subhead, fontSize: 13, marginTop: 2 },
  price: { ...type.bodyStrong, marginRight: spacing.smd },
  radio: { width: 20, height: 20, borderRadius: radius.full, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.smd },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: radius.full, backgroundColor: colors.primary },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.sm, alignSelf: 'flex-start' },
  link: { ...type.label, color: colors.accentInk },
  helper: type.subhead,
  groupTitle: { ...type.overline, marginBottom: spacing.sm },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  slot: { minWidth: 100, height: 44, paddingHorizontal: spacing.smd, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  slotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  slotTaken: { backgroundColor: colors.soft, borderColor: colors.soft },
  slotText: { ...type.label, fontWeight: '500' },
  slotTextTaken: { color: colors.hint, textDecorationLine: 'line-through' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm, paddingTop: spacing.smd, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  totalLabel: type.bodyStrong,
  total: type.title,
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.smd,
    paddingHorizontal: spacing.mdl,
    paddingVertical: spacing.smd,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
});
