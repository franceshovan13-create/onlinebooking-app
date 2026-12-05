import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CLOSED_WEEKDAYS, MAX_ADVANCE_DAYS, TIME_SLOTS } from '../../lib/constants';
import { labelFromKey, peso, toDay } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Service } from '../../lib/types';
import { Button } from '../../ui/Button';
import { CalendarPicker } from '../../ui/CalendarPicker';
import { EmptyState } from '../../ui/EmptyState';
import { IconButton } from '../../ui/IconButton';
import { styles } from '../../ui/styles';
import { TextField } from '../../ui/TextField';
import { colors, radius, spacing, type } from '../../ui/theme';


// Edit the wording of each step here.
const STEPS = [
  { key: 'bike', title: 'Choose your motorcycle', text: 'Which motorcycle is coming in for service?' },
  { key: 'service', title: 'Choose a service', text: 'Pick the service you need. Prices are estimates until the job is done.' },
  { key: 'date', title: 'Pick a date', text: `Pick any available day on the calendar. You can book up to ${MAX_ADVANCE_DAYS} days ahead.` },
  { key: 'time', title: 'Pick a time', text: 'Choose a time that works for you. Greyed-out times are already booked.' },
  { key: 'notes', title: 'Anything we should know?', text: 'Describe the problem or leave a note for the mechanic. This step is optional.' },
  { key: 'review', title: 'Review and confirm', text: 'Check everything before you book.' },
];
const LAST = STEPS.length - 1;

// Customer: Book a repair. One step per page, moving downward.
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
  const [pageH, setPageH] = useState(0);
  const pagerRef = useRef<ScrollView>(null);

  // the only motorcycle is selected automatically
  const selBike = pickedBike ?? (bikes.length === 1 ? bikes[0].id : null);

  // keep the current page aligned if the screen is resized
  useEffect(() => {
    if (pageH > 0) pagerRef.current?.scrollTo({ y: step * pageH, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageH]);

  const goTo = (i: number) => {
    setStep(i);
    pagerRef.current?.scrollTo({ y: i * pageH, animated: true });
  };

  const bookableServices = services.filter((s) => s.active);
  const selectedBike = bikes.find((b) => b.id === selBike);
  const formReady = !!(selBike && selService && selDate && selTime);
  const canNext = [!!selBike, !!selService, !!selDate, !!selTime, true, formReady][step];

  const isSlotTaken = (time: string) =>
    takenSlots.some((s) => s.service_date === selDate && s.time_slot === time);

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
      <View style={{ padding: spacing.mdl }}>
        <Text style={styles.screenHeadingTitle}>Book a repair</Text>
        <Text style={styles.screenSubDescription}>You need to register a motorcycle first.</Text>
        <EmptyState title="No motorcycle yet" text="Add your motorcycle, then come back to book." actionLabel="Add motorcycle" onAction={() => go('garage')} />
      </View>
    );
  }

  const check = <Ionicons name="checkmark-circle" size={24} color={colors.accentInk} />;

  const renderStep = (key: string) => {
    switch (key) {
      case 'bike':
        return (
          <View>
            {bikes.map((bike) => {
              const selected = selBike === bike.id;
              return (
                <TouchableOpacity
                  key={bike.id}
                  style={[styles.serviceItemCard, selected && styles.selectedCard]}
                  onPress={() => setSelBike(bike.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.serviceItemTitle}>{bike.model}</Text>
                    <Text style={styles.serviceItemSub}>{bike.plate} · {bike.odometer.toLocaleString()} km</Text>
                  </View>
                  {selected && check}
                </TouchableOpacity>
              );
            })}
            <Pressable onPress={() => go('garage')} style={{ paddingVertical: spacing.sm, alignSelf: 'flex-start' }} accessibilityRole="link" hitSlop={4}>
              <Text style={w.link}>+ Add another motorcycle</Text>
            </Pressable>
          </View>
        );

      case 'service':
        return (
          <View>
            {bookableServices.length === 0 && <Text style={styles.helperText}>No services are available right now. Please check back soon.</Text>}
            {bookableServices.map((item) => {
              const selected = selService?.id === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.serviceItemCard, selected && styles.selectedCard]}
                  onPress={() => setSelService(item)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.serviceItemTitle}>{item.title}</Text>
                  </View>
                  <Text style={styles.serviceItemPrice}>{peso(item.price)}</Text>
                  {selected && <View style={{ marginLeft: spacing.smd - 2 }}>{check}</View>}
                </TouchableOpacity>
              );
            })}
          </View>
        );

      case 'date':
        return (
          <View>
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
            <Text style={w.picked}>
              {selDate ? `Selected: ${labelFromKey(selDate)}` : `You can book up to ${MAX_ADVANCE_DAYS} days ahead.`}
            </Text>
          </View>
        );

      case 'time': {
        const groups = [
          { title: 'Morning', icon: 'sunny-outline' as const, list: TIME_SLOTS.filter((t) => t.endsWith('AM')) },
          { title: 'Afternoon', icon: 'partly-sunny-outline' as const, list: TIME_SLOTS.filter((t) => t.endsWith('PM')) },
        ];
        return (
          <View>
            {!selDate ? (
              <Text style={styles.helperText}>Go back and pick a date first.</Text>
            ) : (
              <>
                <Text style={[w.picked, { marginTop: 0 }]}>
                  {labelFromKey(selDate)} · {freeCount} of {TIME_SLOTS.length} times available
                </Text>
                {groups.map((g) => (
                  <View key={g.title} style={{ marginTop: spacing.md + 2 }}>
                    <View style={w.groupHead}>
                      <Ionicons name={g.icon} size={16} color={colors.sub} />
                      <Text style={w.groupTitle}>{g.title}</Text>
                    </View>
                    <View style={styles.timeGrid}>
                      {g.list.map((t) => {
                        const taken = isSlotTaken(t);
                        const selected = selTime === t;
                        return (
                          <TouchableOpacity
                            key={t}
                            disabled={taken}
                            style={[styles.timeSlot, { borderRadius: radius.full, minWidth: 104 }, selected && styles.timeSlotActive, taken && styles.timeSlotTaken]}
                            onPress={() => setSelTime(t)}
                            accessibilityRole="button"
                            accessibilityLabel={taken ? `${t}, booked` : t}
                            accessibilityState={{ selected, disabled: taken }}
                          >
                            <Text style={[styles.timeSlotText, selected && { color: colors.onPrimary }, taken && { color: colors.hint }]}>{t}</Text>
                            {taken && <Text style={styles.timeSlotTakenText}>Booked</Text>}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </>
            )}
          </View>
        );
      }

      case 'notes':
        return (
          <View>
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
          </View>
        );

      case 'review':
        return (
          <View style={styles.card}>
            <Row label="Motorcycle" value={selectedBike ? `${selectedBike.model} (${selectedBike.plate})` : '-'} />
            <Row label="Service" value={selService?.title ?? '-'} />
            <Row label="Date" value={selDate ? labelFromKey(selDate) : '-'} />
            <Row label="Time" value={selTime ?? '-'} />
            <Row label="Estimated total" value={selService ? peso(selService.price) : '-'} strong />
            {!!notes.trim() && <Row label="Notes" value={notes.trim()} />}
          </View>
        );
      default:
        return null;
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {/* the pages: each step is one page, moving up/down */}
      <View style={{ flex: 1 }} onLayout={(e) => setPageH(e.nativeEvent.layout.height)}>
        {pageH > 0 && (
          <ScrollView ref={pagerRef} pagingEnabled scrollEnabled={false} showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
            {STEPS.map((st, i) => (
              <View key={st.key} style={{ height: pageH }}>
                <ScrollView style={{ flex: 1 }} contentContainerStyle={w.pageContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                  <View style={w.tag}>
                    <Text style={w.tagText}>Step {i + 1} of {STEPS.length}</Text>
                  </View>
                  <Text style={w.title}>{st.title}</Text>
                  <Text style={w.text}>{st.text}</Text>
                  <View style={{ marginTop: spacing.mdl + 2 }}>{renderStep(st.key)}</View>
                </ScrollView>
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      {/* bottom bar: back / dots / next */}
      <View style={w.bottom}>
        <View style={w.left}>
          {step > 0 && (
            <IconButton icon="arrow-up" onPress={() => goTo(step - 1)} accessibilityLabel="Previous step" style={{ marginRight: spacing.smd }} />
          )}
          <View style={w.dots}>
            {STEPS.map((st, i) => (
              <View key={st.key} style={[w.dot, i === step && w.dotActive]} />
            ))}
          </View>
        </View>
        <Button
          title={step === LAST ? 'Confirm' : 'Next'}
          icon={step === LAST ? 'checkmark' : 'arrow-down'}
          iconRight
          variant={step === LAST ? 'accent' : 'primary'}
          size="lg"
          disabled={!canNext}
          loading={working}
          onPress={onNext}
          accessibilityLabel={step === LAST ? 'Confirm booking' : 'Next step'}
        />
      </View>
    </View>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={w.row}>
      <Text style={w.rowLabel}>{label}</Text>
      <Text style={[w.rowValue, strong && type.headline, strong && { fontWeight: '900' }]}>{value}</Text>
    </View>
  );
}

const w = StyleSheet.create({
  pageContent: { paddingHorizontal: spacing.mdl, paddingTop: spacing.mdl, paddingBottom: spacing.lg },
  tag: { alignSelf: 'flex-start', backgroundColor: colors.card, borderRadius: radius.full, paddingHorizontal: spacing.md - 2, paddingVertical: spacing.sm, marginBottom: spacing.md - 2, borderWidth: 1, borderColor: colors.line },
  tagText: { ...type.caption, fontWeight: '800', color: colors.ink },
  title: { ...type.display, lineHeight: 34 },
  text: { ...type.body, fontWeight: '400', color: colors.sub, marginTop: spacing.sm, lineHeight: 21 },
  link: { ...type.label, fontWeight: '800' },
  picked: { ...type.label, color: colors.sub, marginTop: spacing.smd },
  groupHead: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.smd - 2 },
  groupTitle: { ...type.caption, fontWeight: '800', color: colors.sub, marginLeft: spacing.xs + 2, letterSpacing: 1, textTransform: 'uppercase' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.smd - 2, borderBottomWidth: 1, borderBottomColor: colors.line },
  rowLabel: { ...type.subhead, fontWeight: '600', marginRight: spacing.md },
  rowValue: { ...type.bodyStrong, flex: 1, textAlign: 'right' },
  bottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.mdl, paddingTop: spacing.smd - 2, paddingBottom: spacing.md - 2, backgroundColor: colors.bg },
  left: { flexDirection: 'row', alignItems: 'center' },
  dots: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 7, height: 7, borderRadius: radius.full, backgroundColor: colors.muted, marginRight: 5 },
  dotActive: { width: 22, backgroundColor: colors.accent },
});
