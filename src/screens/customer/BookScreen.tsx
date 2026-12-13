import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated from 'react-native-reanimated';
import { ALL_SLOTS, CLOSED_WEEKDAYS, MAX_ADVANCE_DAYS, MAX_SERVICES } from '../../lib/constants';
import { confirmAction } from '../../lib/confirm';
import { labelFromKey, peso } from '../../lib/format';
import { t } from '../../lib/i18n';
import { closedDays, dayKeyFromToday, fullDays, slotLabel } from '../../lib/schedule';
import { supabase } from '../../lib/supabase';
import { discountOn, loyaltyProgress, termsText } from '../../lib/discount';
import { issueNotes, NOTES_MAX, scheduleIssues } from '../../lib/issues';
import type { AppCtx, PromoTerms, Service } from '../../lib/types';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { CalendarPicker } from '../../ui/CalendarPicker';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { IconButton } from '../../ui/IconButton';
import { InfoRow } from '../../ui/List';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { TextField } from '../../ui/TextField';
import { TimeSlotGrid } from '../../ui/TimeSlotGrid';
import { PressableScale, stepBack, stepForward } from '../../ui/motion';
import { colors, motion, radius, spacing, type } from '../../ui/theme';

// Edit the wording of each step here ({max} and {days} are filled in; translations in i18n.fil.ts).
const STEPS: { key: string; title: string; text: string; note?: string }[] = [
  { key: 'bike', title: 'Choose your motorcycle', text: 'Which motorcycle is coming in for service?' },
  { key: 'service', title: 'Choose services', text: 'Pick one or more (up to {max}). Prices are estimates until the job is done.' },
  { key: 'date', title: 'Pick a date', text: 'You can book up to {days} days ahead.' },
  { key: 'time', title: 'Pick a time', text: 'Choose a drop-off window or an exact time. Full times can be tapped to join the waitlist.', note: 'Includes a 30-minute traffic grace window.' },
  { key: 'notes', title: 'Anything we should know?', text: 'Describe the problem or leave a note for the mechanic. Optional.' },
  { key: 'review', title: 'Review and confirm', text: 'Check everything before you book.' },
];
const LAST = STEPS.length - 1;

// A tappable option card with a radio circle (or a checkbox when `multi`) on the right.
function Option({ selected, onPress, multi, children }: { selected: boolean; onPress: () => void; multi?: boolean; children: ReactNode }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: selected }}
      style={({ pressed }) => [w.option, selected && w.optionOn, pressed && !selected && { backgroundColor: colors.pressed }]}
    >
      <View style={{ flex: 1 }}>{children}</View>
      {multi ? (
        <View style={[w.check, selected && w.checkOn]}>{selected && <Ionicons name="checkmark" size={14} color={colors.onPrimary} />}</View>
      ) : (
        <View style={[w.radio, selected && w.radioOn]}>{selected && <View style={w.radioDot} />}</View>
      )}
    </PressableScale>
  );
}

// The Garage issues this booking is for, with a link to book without them.
function LinkedIssues({ count, titles, onUnlink }: { count: number; titles?: string[]; onUnlink: () => void }) {
  return (
    <View style={w.linked}>
      <Ionicons name="construct-outline" size={18} color={colors.accentInk} />
      <View style={{ flex: 1 }}>
        <Text style={w.linkedTitle}>{count === 1 ? t('Booking for 1 reported issue') : t('Booking for {n} reported issues', { n: count })}</Text>
        <Text style={w.linkedText} numberOfLines={3}>
          {titles?.length ? titles.join(' · ') : t('Your issue details are already in the notes below. Add anything else the mechanic should know.')}
        </Text>
      </View>
      <Pressable onPress={onUnlink} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Book without linking the issues')}>
        <Text style={w.linkedRemove}>{t('Unlink')}</Text>
      </Pressable>
    </View>
  );
}

// Customer: Book a repair. One step at a time with a progress bar on top.
export function BookScreen({ ctx }: { ctx: AppCtx }) {
  const { bikes, services, takenSlots, closures, waitlist, bookServiceId, bookFor, issues, bookings, settings, profile, say, sync, go } = ctx;

  // From the Garage: the motorcycle comes preselected and its open issues fill the notes.
  const forBike = bookFor && bikes.some((b) => b.id === bookFor.bikeId) ? bookFor.bikeId : null;
  const [linked, setLinked] = useState(() => issues.filter((i) => forBike && bookFor?.issueIds.includes(i.id) && i.motorcycle_id === forBike && i.status === 'open'));

  // earliest = tomorrow, latest = MAX_ADVANCE_DAYS from today
  const minKey = dayKeyFromToday(1);
  const maxKey = dayKeyFromToday(MAX_ADVANCE_DAYS);

  const [pickedBike, setSelBike] = useState<string | null>(forBike);
  // The service picked from Home's quick book starts selected.
  const [selServices, setSelServices] = useState<Service[]>(() => services.filter((s) => s.id === bookServiceId && s.active));
  const [selDate, setSelDate] = useState<string | null>(null);
  const [selTime, setSelTime] = useState<string | null>(null);
  const [notes, setNotes] = useState(() => (linked.length ? issueNotes(linked) : ''));
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState<PromoTerms | null>(null);
  const [promoError, setPromoError] = useState('');
  const [checkingPromo, setCheckingPromo] = useState(false);
  const [working, setWorking] = useState(false);
  const [step, setStep] = useState(forBike ? 1 : 0); // the motorcycle is already chosen
  // which way the last step change went: content drifts in from the right going forward, from the left going back
  const [dir, setDir] = useState<0 | 1 | -1>(0);
  const scrollRef = useRef<ScrollViewInstance>(null);

  // the only motorcycle is selected automatically
  const selBike = pickedBike ?? (bikes.length === 1 ? bikes[0].id : null);
  // Issues only stay linked while their motorcycle is the one being booked.
  const linkedIssues = linked.filter((i) => i.motorcycle_id === selBike);
  const unlink = () => setLinked([]);

  const goTo = (i: number) => {
    setDir(i > step ? 1 : -1);
    setStep(i);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const bookableServices = services.filter((s) => s.active);
  const selectedBike = bikes.find((b) => b.id === selBike);
  const total = selServices.reduce((sum, s) => sum + Number(s.price), 0);
  const promoOff = promo ? discountOn({ discount_kind: 'promo', discount_percent: promo.percent_off ?? 0, discount_amount: promo.amount_off ?? 0 }, total) : 0;
  const loyalty = loyaltyProgress(profile.id, bookings, settings);

  const applyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    if (!code || checkingPromo) return;
    setCheckingPromo(true);
    setPromoError('');
    const { data, error } = await supabase.rpc('check_promo', { p_code: code });
    setCheckingPromo(false);
    if (error) return setPromoError(error.message);
    const terms = data as PromoTerms;
    setPromo({ ...terms, percent_off: terms.percent_off === null ? null : Number(terms.percent_off), amount_off: terms.amount_off === null ? null : Number(terms.amount_off) });
    setPromoInput('');
  };
  const isPicked = (s: Service) => selServices.some((x) => x.id === s.id);
  const toggleService = (s: Service) =>
    setSelServices((prev) => (prev.some((x) => x.id === s.id) ? prev.filter((x) => x.id !== s.id) : prev.length >= MAX_SERVICES ? prev : [...prev, s]));
  const formReady = !!(selBike && selServices.length > 0 && selDate && selTime);
  const canNext = [!!selBike, selServices.length > 0, !!selDate, !!selTime, true, formReady][step];

  const isSlotTaken = (time: string) => takenSlots.some((s) => s.service_date === selDate && s.time_slot === time);
  const isWaiting = (time: string) => waitlist.some((w) => w.service_date === selDate && w.time_slot === time);

  // A full slot: offer to join (or leave) its waitlist.
  const toggleWaitlist = async (time: string) => {
    if (!selDate || working) return;
    const when = `${labelFromKey(selDate)}, ${slotLabel(time)}`;
    const entry = waitlist.find((w) => w.service_date === selDate && w.time_slot === time);
    if (entry) {
      if (!(await confirmAction(t('Leave the waitlist?'), t('You will no longer be told when {when} opens up.', { when }), t('Leave waitlist')))) return;
      setWorking(true);
      const { error } = await supabase.from('slot_waitlist').delete().eq('id', entry.id);
      setWorking(false);
      if (error) return say('error', error.message);
      say('ok', t('Removed from the waitlist.'));
    } else {
      if (!(await confirmAction(t('This time is full'), t('Join the waitlist for {when}? We’ll notify you if a spot opens up. First to book gets it.', { when }), t('Join waitlist')))) return;
      setWorking(true);
      const { error } = await supabase.from('slot_waitlist').insert({ service_date: selDate, time_slot: time });
      setWorking(false);
      if (error) return say('error', error.code === '23505' ? t('You are already on the waitlist for this time.') : error.message);
      say('ok', t('You’re on the waitlist. We’ll notify you if {when} opens up.', { when }));
    }
    await sync();
  };

  const fullKeys = fullDays(takenSlots);
  const closedKeys = closedDays(closures);
  const freeCount = selDate ? ALL_SLOTS.filter((t) => !isSlotTaken(t)).length : 0;

  const confirmBooking = async () => {
    if (working || !selBike || selServices.length === 0 || !selDate || !selTime) return;
    setWorking(true);
    const { data: created, error } = await supabase.from('bookings').insert({
      motorcycle_id: selBike,
      service_id: selServices[0].id, // the database fills names and prices from the services list
      services: selServices.map((s) => ({ id: s.id })),
      service_date: selDate,
      time_slot: selTime,
      notes: notes.trim(),
      discount_code: promo?.code ?? '',
    }).select('id').single();
    setWorking(false);

    if (error && /promo code/i.test(error.message)) {
      // The code stopped working since it was checked (used up, expired).
      setPromo(null);
      setPromoError(error.message);
      return;
    }
    if (error) {
      say('error', error.code === '23505' ? t('Sorry, that time was just taken. Please choose another, or tap it to join the waitlist.') : error.message);
      setSelTime(null);
      goTo(3);
      await sync();
      return;
    }
    // The Garage issues this booking is for are now Scheduled.
    let issueError = '';
    if (created && linkedIssues.length) {
      try {
        await scheduleIssues(linkedIssues.map((i) => i.id), created.id);
      } catch (e) {
        issueError = e instanceof Error ? e.message : String(e);
      }
    }
    await sync();
    go('track');
    if (issueError) say('error', t('Booking confirmed, but the issues could not be marked as scheduled: {error}', { error: issueError }));
    else say('ok', linkedIssues.length ? t('Booking confirmed. The issues are now marked as scheduled.') : t('Booking confirmed.'));
  };

  const onNext = () => {
    if (!canNext) return;
    if (step === LAST) confirmBooking();
    else goTo(step + 1);
  };

  if (bikes.length === 0) {
    return (
      <View style={w.page}>
        <ScreenHeader title={t('Book a repair')} subtitle={t('You need to register a motorcycle first.')} />
        <EmptyState icon="bicycle-outline" title={t('No motorcycle yet')} text={t('Add your motorcycle, then come back to book.')} actionLabel={t('Add motorcycle')} onAction={() => go('garage')} />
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
              <Text style={w.link}>{t('Add another motorcycle')}</Text>
            </Pressable>
          </View>
        );

      case 'service':
        return (
          <View>
            {linkedIssues.length > 0 && <LinkedIssues count={linkedIssues.length} titles={linkedIssues.map((i) => i.title)} onUnlink={unlink} />}
            {bookableServices.length === 0 && <Text style={w.helper}>{t('No services are available right now. Please check back soon.')}</Text>}
            {bookableServices.map((item) => (
              <Option key={item.id} multi selected={isPicked(item)} onPress={() => toggleService(item)}>
                <View style={w.optRow}>
                  <Text style={[w.optTitle, { flex: 1 }]}>{item.title}</Text>
                  <Text style={w.price}>{peso(item.price)}</Text>
                </View>
              </Option>
            ))}
            {selServices.length > 0 && (
              <Text style={w.helper}>
                {t('{n} selected · estimated {total}', { n: selServices.length, total: peso(total) })}
                {selServices.length >= MAX_SERVICES ? ` · ${t("that's the most for one booking")}` : ''}
              </Text>
            )}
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
            closedKeys={closedKeys}
            fullSelectable
          />
        );

      case 'time':
        if (!selDate) return <Text style={w.helper}>{t('Go back and pick a date first.')}</Text>;
        return (
          <View>
            <View style={w.availRow}>
              <Text style={[w.helper, { flex: 1 }]}>{labelFromKey(selDate)}</Text>
              <View style={[w.availPill, freeCount === 0 && w.availPillNone]}>
                <Text style={[w.availText, freeCount === 0 && w.availTextNone]}>
                  {freeCount === 0 ? t('Fully booked') : t('{free} of {all} open', { free: freeCount, all: ALL_SLOTS.length })}
                </Text>
              </View>
            </View>
            <TimeSlotGrid value={selTime} onChange={setSelTime} isTaken={isSlotTaken} onTakenPress={toggleWaitlist} isWaiting={isWaiting} />
          </View>
        );

      case 'notes':
        return (
          <View>
            {linkedIssues.length > 0 && <LinkedIssues count={linkedIssues.length} onUnlink={unlink} />}
            <TextField
              placeholder={t('e.g. Strange noise when braking')}
              accessibilityLabel={t('Notes for the mechanic')}
              value={notes}
              onChangeText={setNotes}
              multiline
              maxLength={NOTES_MAX}
              hint={`${notes.length}/${NOTES_MAX}`}
              inputStyle={{ minHeight: 140 }}
            />
          </View>
        );

      case 'review':
        return (
          <Card>
            <InfoRow label={t('Motorcycle')} value={selectedBike ? `${selectedBike.model} (${selectedBike.plate})` : '-'} />
            {selServices.map((s) => (
              <InfoRow key={s.id} label={s.title} value={peso(s.price)} />
            ))}
            <InfoRow label={t('Date')} value={selDate ? labelFromKey(selDate) : '-'} />
            <InfoRow label={t('Time')} value={selTime ? slotLabel(selTime) : '-'} />
            {!!notes.trim() && <InfoRow label={t('Notes')} value={notes.trim()} />}
            {linkedIssues.length > 0 && <InfoRow label={t('Garage issues')} value={t('{n} will be marked as scheduled', { n: linkedIssues.length })} />}
            {promo && <InfoRow label={t('Promo {code} ({rate})', { code: promo.code, rate: termsText(promo) })} value={`−${peso(promoOff)}`} />}
            <View style={w.totalRow}>
              <Text style={w.totalLabel}>{t('Estimated total')}</Text>
              <Text style={w.total}>{selServices.length ? peso(total - promoOff) : '-'}</Text>
            </View>

            <View style={w.promo}>
              {promo ? (
                <View style={w.promoApplied}>
                  <Ionicons name="pricetag" size={16} color={colors.accentInk} />
                  <Text style={w.promoText}>
                    {promo.code} · {termsText(promo)}
                    {promo.description ? ` · ${promo.description}` : ''}
                  </Text>
                  <Pressable onPress={() => setPromo(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Remove promo code')}>
                    <Text style={w.promoRemove}>{t('Remove')}</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={w.promoRow}>
                  <TextField
                    placeholder={t('Promo code')}
                    accessibilityLabel={t('Promo code')}
                    value={promoInput}
                    onChangeText={(v) => setPromoInput(v.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20))}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    icon="pricetag-outline"
                    style={{ flex: 1, marginBottom: 0 }}
                    onSubmitEditing={applyPromo}
                  />
                  <Button title={t('Apply')} variant="outline" size="md" loading={checkingPromo} disabled={!promoInput.trim()} onPress={applyPromo} />
                </View>
              )}
              {!!promoError && <Banner type="error" text={promoError} style={{ marginTop: spacing.sm }} />}
            </View>
            {loyalty?.nextIsReward && !promo && (
              <Banner type="ok" title={t('Loyalty reward')} text={t('This visit gets {n}% off as a thank-you for coming back.', { n: loyalty.percent })} style={{ marginTop: spacing.smd }} />
            )}
            <Text style={w.discountNote}>{t('Senior citizen or PWD? Show your ID at the shop for {n}% off. One discount per job.', { n: settings.senior_pwd_percent })}</Text>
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
          {/* Reanimated CSS transition: the fill glides to each step's width */}
          <Animated.View
            style={[
              w.progressFill,
              { width: `${((step + 1) / STEPS.length) * 100}%`, transitionProperty: 'width', transitionDuration: motion.slow, transitionTimingFunction: 'ease-out' },
            ]}
          />
        </View>
        <Text style={w.stepCount}>
          {t('Step {n} of {total}', { n: step + 1, total: STEPS.length })}
        </Text>
      </View>

      <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={w.page} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* keyed by step, so each step mounts fresh and drifts in (no animation on first open) */}
        <Animated.View key={step} entering={dir === 0 ? undefined : dir > 0 ? stepForward : stepBack}>
          <Text style={w.title} accessibilityRole="header">
            {t(current.title)}
          </Text>
          <Text style={w.text}>{t(current.text, { max: MAX_SERVICES, days: MAX_ADVANCE_DAYS })}</Text>
          {!!current.note && (
            <View style={w.noteRow}>
              <Ionicons name="time-outline" size={14} color={colors.accentInk} />
              <Text style={w.note}>{t(current.note)}</Text>
            </View>
          )}
          <View style={{ marginTop: spacing.mdl }}>{renderStep(current.key)}</View>
        </Animated.View>
      </ScrollView>

      <View style={w.bottom}>
        {step > 0 && <IconButton icon="arrow-back" tone="outline" size={52} onPress={() => goTo(step - 1)} accessibilityLabel={t('Previous step')} />}
        <Button
          title={step === LAST ? t('Confirm booking') : t('Continue')}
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
  check: { width: 20, height: 20, borderRadius: radius.sm, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.smd },
  checkOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.sm, alignSelf: 'flex-start' },
  link: { ...type.label, color: colors.accentInk },
  helper: type.subhead,
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm },
  note: { ...type.caption, color: colors.sub },
  availRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  availPill: { paddingHorizontal: spacing.smd, paddingVertical: spacing.xs, borderRadius: radius.full, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine },
  availPillNone: { backgroundColor: colors.soft, borderColor: colors.line },
  availText: { ...type.caption, fontWeight: '600', color: colors.accentInk },
  availTextNone: { color: colors.sub },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm, paddingTop: spacing.smd, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  totalLabel: type.bodyStrong,
  promo: { marginTop: spacing.md },
  promoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  promoApplied: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.smd, borderRadius: radius.md, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine },
  promoText: { ...type.label, flex: 1 },
  promoRemove: { ...type.label, color: colors.dangerInk },
  linked: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.smd, padding: spacing.smd, marginBottom: spacing.md, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine },
  linkedTitle: type.label,
  linkedText: { ...type.caption, color: colors.sub, marginTop: 2 },
  linkedRemove: { ...type.label, color: colors.accentInk },
  discountNote: { ...type.caption, marginTop: spacing.smd },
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
