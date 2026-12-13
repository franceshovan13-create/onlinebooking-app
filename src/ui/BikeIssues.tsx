import { useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirmAction } from '../lib/confirm';
import { labelFromKey, toDay } from '../lib/format';
import { t } from '../lib/i18n';
import {
  categoryOf,
  createIssue,
  deleteIssue,
  ISSUE_CATEGORIES,
  isActiveIssue,
  issuesOf,
  localPhotoUri,
  setIssueStatus,
  updateIssue,
  type IssuePhotoDraft,
} from '../lib/issues';
import { BIKE_BUCKET, pickPhoto, usePhotoUrls } from '../lib/photos';
import type { AppCtx, BikeIssue, Booking, IssueCategory, IssueStatus, Motorcycle } from '../lib/types';
import { Banner } from './Banner';
import { Button } from './Button';
import { Card } from './Card';
import { Chip } from './Chip';
import { riseIn } from './motion';
import { usePhotoSource } from './PhotoSource';
import { Section } from './Section';
import { Sheet } from './Sheet';
import { Badge } from './StatusBadge';
import { TextField } from './TextField';
import { colors, radius, spacing, type } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const NO_CHANGE: IssuePhotoDraft = { asset: null, removed: false };
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const dayOf = (iso: string) => labelFromKey(toDay(new Date(iso)).key);

// Needs attention (amber/rust), Scheduled (muted teal), Resolved (forest green).
const STATUS: Record<IssueStatus, { label: string; color: string }> = {
  open: { label: 'Needs attention', color: colors.warning },
  scheduled: { label: 'Scheduled', color: colors.teal },
  resolved: { label: 'Resolved', color: colors.successInk },
};
export function IssueStatusBadge({ status }: { status: IssueStatus }) {
  return <Badge label={t(STATUS[status].label)} color={STATUS[status].color} />;
}

// Who may change an issue's text and photo (the database enforces the same):
// the rider their own concerns, the shop its findings.
const canEditIssue = (issue: BikeIssue, ctx: AppCtx) =>
  issue.source === 'rider' ? issue.reported_by === ctx.profile.id || ctx.isStaff : ctx.isStaff || ctx.isMechanic;

// ---------------------------------------------------------------------------
// Photo thumbnail (stored, just picked, or demo) that opens full screen
// ---------------------------------------------------------------------------
function IssuePhoto({ path, localUri, size = 64, label }: { path?: string; localUri?: string; size?: number; label: string }) {
  const local = localUri || localPhotoUri(path ?? '');
  const urls = usePhotoUrls(path && !local ? [path] : [], BIKE_BUCKET);
  const uri = local || (path ? urls[path] : '');
  const [open, setOpen] = useState(false);
  if (!path && !localUri) return null;
  return (
    <>
      <Pressable
        onPress={() => uri && setOpen(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel={t('Photo of {issue}. Open photo', { issue: label })}
        style={({ pressed }) => [s.thumb, { width: size, height: size }, pressed && { opacity: 0.8 }]}
      >
        {!!uri && <Image source={local ? { uri } : { uri, cacheKey: path }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />}
      </Pressable>
      {open && (
        <Modal visible animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
          <SafeAreaView style={s.viewer}>
            <Pressable onPress={() => setOpen(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close photo')} style={s.viewerClose}>
              <Ionicons name="close" size={26} color={colors.onPrimary} />
            </Pressable>
            <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" accessibilityLabel={label} />
            <Text style={s.viewerCaption} numberOfLines={2}>
              {label}
            </Text>
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// One issue: category icon, title, date, details, badge, actions, photo
// ---------------------------------------------------------------------------
function IssueRow({
  issue,
  booking,
  ctx,
  busy,
  onBook,
  onStatus,
  onEdit,
}: {
  issue: BikeIssue;
  booking?: Booking;
  ctx: AppCtx;
  busy: boolean;
  onBook: () => void;
  onStatus: (status: 'open' | 'resolved') => void;
  onEdit: () => void;
}) {
  const cat = categoryOf(issue.category);
  const editable = canEditIssue(issue, ctx);
  return (
    <Animated.View entering={riseIn} style={s.row}>
      <View style={[s.catTile, issue.status === 'resolved' && s.catTileDone]}>
        <Ionicons name={cat.icon as IconName} size={18} color={issue.status === 'resolved' ? colors.hint : colors.accentInk} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={s.rowHead}>
          <View style={{ flex: 1 }}>
            <Text style={[s.rowTitle, issue.status === 'resolved' && s.rowTitleDone]}>{issue.title}</Text>
            <Text style={s.rowMeta}>
              {t(cat.label)} · {t('Logged {date}', { date: dayOf(issue.created_at) })}
            </Text>
          </View>
          <IssuePhoto path={issue.photo_path} label={issue.title} />
        </View>
        {!!issue.details && (
          <Text style={s.rowDetails} numberOfLines={4}>
            {issue.details}
          </Text>
        )}
        <View style={s.badgeRow}>
          <IssueStatusBadge status={issue.status} />
          {issue.status === 'scheduled' &&
            (booking ? (
              <Pressable onPress={() => ctx.go('track', { bookingId: booking.id })} hitSlop={6} accessibilityRole="link">
                <Text style={s.link}>{t('Booked for {date} · {ticket}', { date: labelFromKey(booking.service_date), ticket: booking.ticket })}</Text>
              </Pressable>
            ) : (
              <Text style={s.rowMeta}>{t('Booked for a service')}</Text>
            ))}
          {issue.status === 'resolved' && !!issue.resolved_at && <Text style={s.rowMeta}>{t('Resolved {date}', { date: dayOf(issue.resolved_at) })}</Text>}
        </View>
        <View style={s.actions}>
          {issue.status === 'open' && <Button title={t('Book service for this')} icon="calendar-outline" variant="soft" disabled={busy} onPress={onBook} />}
          {issue.status !== 'resolved' ? (
            <Button title={t('Mark resolved')} icon="checkmark" variant="outline" disabled={busy} onPress={() => onStatus('resolved')} />
          ) : (
            <Button title={t('Reopen')} icon="refresh" variant="outline" disabled={busy} onPress={() => onStatus('open')} />
          )}
          {editable && issue.status !== 'scheduled' && (
            <Button title={t('Edit')} icon="create-outline" variant="outline" disabled={busy} onPress={onEdit} accessibilityLabel={t('Edit {issue}', { issue: issue.title })} />
          )}
        </View>
      </View>
    </Animated.View>
  );
}

// A group card (Rider reported / Mechanic findings) with its own header.
function IssueGroup({ icon, title, hint, children }: { icon: IconName; title: string; hint: string; children: ReactNode }) {
  return (
    <Card style={{ marginBottom: spacing.md }}>
      <View style={s.groupHead}>
        <Ionicons name={icon} size={16} color={colors.accentInk} />
        <View style={{ flex: 1 }}>
          <Text style={s.groupTitle} accessibilityRole="header">
            {title}
          </Text>
          <Text style={s.groupHint}>{hint}</Text>
        </View>
      </View>
      {children}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Garage: "Current issues & notes" for one motorcycle
// ---------------------------------------------------------------------------
export function BikeIssues({ bike, ctx }: { bike: Motorcycle; ctx: AppCtx }) {
  const { bookings, say, sync, go, issuesDemo } = ctx;
  const [showResolved, setShowResolved] = useState(false);
  // undefined = closed, null = new issue, an issue = editing it
  const [sheetIssue, setSheetIssue] = useState<BikeIssue | null | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | null>(null);

  const all = issuesOf(ctx.issues, bike.id);
  const open = all.filter((i) => i.status === 'open');
  const scheduledCount = all.filter((i) => i.status === 'scheduled').length;
  const resolvedCount = all.length - open.length - scheduledCount;
  const shown = (list: BikeIssue[]) => (showResolved ? list : list.filter(isActiveIssue));
  const rider = shown(all.filter((i) => i.source === 'rider'));
  const shop = shown(all.filter((i) => i.source === 'shop'));
  // Notes the mechanic left on this motorcycle's finished jobs.
  const checkups = bookings
    .filter((b) => b.motorcycle_id === bike.id && b.status === 'Completed' && b.mechanic_notes.trim())
    .sort((a, b) => b.service_date.localeCompare(a.service_date))
    .slice(0, 3);
  const bookingOf = (i: BikeIssue) => (i.booking_id ? bookings.find((b) => b.id === i.booking_id) : undefined);

  const book = (list: BikeIssue[]) => go('book', { bookFor: { bikeId: bike.id, issueIds: list.map((i) => i.id) } });
  const changeStatus = async (issue: BikeIssue, status: 'open' | 'resolved') => {
    if (busyId) return;
    setBusyId(issue.id);
    try {
      await setIssueStatus(issue, status);
      say('ok', status === 'resolved' ? t('Marked as resolved.') : t('Issue reopened.'));
      await sync();
    } catch (e) {
      say('error', errorText(e));
    }
    setBusyId(null);
  };

  const row = (i: BikeIssue) => (
    <IssueRow
      key={i.id}
      issue={i}
      booking={bookingOf(i)}
      ctx={ctx}
      busy={busyId === i.id}
      onBook={() => book([i])}
      onStatus={(st) => changeStatus(i, st)}
      onEdit={() => setSheetIssue(i)}
    />
  );

  return (
    <Section title={t('Current issues & notes')}>
      {issuesDemo && (
        <Banner
          type="info"
          title={t('Sample issues')}
          text={t('Issue tracking is not set up on the server yet, so these are examples. Changes are kept on this device until the app restarts.')}
          style={{ marginBottom: spacing.smd }}
        />
      )}

      {/* Summary + book everything that needs attention */}
      <Card style={{ marginBottom: spacing.md }}>
        <View style={s.summary}>
          <View style={[s.summaryIcon, open.length === 0 && s.summaryIconOk]}>
            <Ionicons name={open.length ? 'alert-circle-outline' : 'checkmark-circle-outline'} size={22} color={open.length ? colors.warning : colors.successInk} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.summaryTitle}>
              {open.length === 0 ? t('Nothing needs attention') : open.length === 1 ? t('1 issue needs attention') : t('{n} issues need attention', { n: open.length })}
            </Text>
            <Text style={s.summaryText}>
              {scheduledCount > 0
                ? t('{n} scheduled for a service', { n: scheduledCount })
                : open.length
                  ? t('Book a service and we’ll send the details to the mechanic.')
                  : t('Report anything you notice so the mechanic knows what to check.')}
            </Text>
          </View>
        </View>
        {open.length > 0 && (
          <Button
            title={open.length === 1 ? t('Book service for this') : t('Book service for all {n}', { n: open.length })}
            icon="calendar-outline"
            size="md"
            block
            onPress={() => book(open)}
            style={{ marginTop: spacing.md }}
          />
        )}
      </Card>

      <IssueGroup icon="person-outline" title={t('Rider reported concerns')} hint={t('Symptoms you have noticed')}>
        {rider.length === 0 && <Text style={s.empty}>{t('Nothing reported. Notice a noise, a leak or a warning light? Report it here.')}</Text>}
        {rider.map(row)}
        <Button title={t('Report an issue')} icon="add" variant="outline" size="md" block onPress={() => setSheetIssue(null)} style={{ marginTop: spacing.smd }} />
      </IssueGroup>

      <IssueGroup icon="construct-outline" title={t('Mechanic findings')} hint={t('Notes and recommended repairs from C-19 Motor Shop')}>
        {shop.length === 0 && checkups.length === 0 && <Text style={s.empty}>{t('No findings yet. They appear here after a checkup at the shop.')}</Text>}
        {shop.map(row)}
        {checkups.map((b) => (
          <View key={b.id} style={s.row}>
            <View style={[s.catTile, s.catTileDone]}>
              <Ionicons name="document-text-outline" size={18} color={colors.sub} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>{t('Checkup note')}</Text>
              <Text style={s.rowMeta}>
                {labelFromKey(b.service_date)} · {b.ticket}
              </Text>
              <Text style={s.rowDetails}>{b.mechanic_notes}</Text>
            </View>
          </View>
        ))}
      </IssueGroup>

      {resolvedCount > 0 && (
        <Pressable onPress={() => setShowResolved((v) => !v)} style={s.toggle} accessibilityRole="button" hitSlop={6}>
          <Ionicons name={showResolved ? 'chevron-up' : 'chevron-down'} size={16} color={colors.accentInk} />
          <Text style={s.link}>{showResolved ? t('Hide resolved') : t('Show resolved ({n})', { n: resolvedCount })}</Text>
        </Pressable>
      )}

      {/* mounted only while open, so the form starts fresh each time */}
      {sheetIssue !== undefined && <IssueSheet bike={bike} issue={sheetIssue} ctx={ctx} onClose={() => setSheetIssue(undefined)} />}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Report / edit an issue (bottom sheet)
// ---------------------------------------------------------------------------
export function IssueSheet({ bike, issue, ctx, onClose }: { bike: Motorcycle; issue: BikeIssue | null; ctx: AppCtx; onClose: () => void }) {
  const { profile, say, sync } = ctx;
  const photoSource = usePhotoSource();
  const isShop = profile.id !== bike.owner_id;
  const [category, setCategory] = useState<IssueCategory | null>(issue?.category ?? null);
  const [title, setTitle] = useState(issue?.title ?? '');
  const [details, setDetails] = useState(issue?.details ?? '');
  const [photo, setPhoto] = useState<IssuePhotoDraft>(NO_CHANGE);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  const storedPath = photo.removed ? '' : (issue?.photo_path ?? '');
  const hasPhoto = !!photo.asset || !!storedPath;
  const examples = category ? categoryOf(category).examples : [];
  const canDelete = !!issue && (issue.reported_by === profile.id || ctx.isStaff);

  const choosePhoto = async () => {
    const choice = await photoSource.ask(t('Issue photo'), hasPhoto);
    if (!choice) return;
    if (choice === 'remove') return setPhoto({ asset: null, removed: true });
    try {
      const asset = await pickPhoto(choice);
      if (asset) setPhoto({ asset, removed: false });
    } catch (e) {
      setError(errorText(e));
    }
  };

  const save = async () => {
    if (working) return;
    const input = { category: category ?? 'other', title: title.trim(), details: details.trim() };
    if (input.title.length < 2) return setError(t('Describe the issue in a few words.'));
    setWorking(true);
    setError('');
    try {
      if (issue) await updateIssue(profile.id, issue, input, photo);
      else await createIssue(profile.id, bike, input, photo);
      await sync();
      say('ok', issue ? t('Issue updated.') : isShop ? t('Finding logged.') : t('Issue reported.'));
      onClose();
    } catch (e) {
      setError(errorText(e));
      setWorking(false);
    }
  };

  const remove = async () => {
    if (!issue || working) return;
    if (!(await confirmAction(t('Delete this issue?'), t('“{issue}” will be removed from {bike}.', { issue: issue.title, bike: bike.model }), t('Delete'), true))) return;
    setWorking(true);
    try {
      await deleteIssue(issue);
      await sync();
      say('ok', t('Issue deleted.'));
      onClose();
    } catch (e) {
      setError(errorText(e));
      setWorking(false);
    }
  };

  return (
    <Sheet visible title={issue ? t('Edit issue') : isShop ? t('Log a finding') : t('Report an issue')} onClose={onClose}>
      <Text style={s.sheetBike}>
        {bike.model} · {bike.plate}
      </Text>

      <Text style={s.fieldLabel}>{t('What kind of issue?')}</Text>
      <View style={s.chips}>
        {ISSUE_CATEGORIES.map((c) => (
          <Chip key={c.key} label={t(c.label)} selected={category === c.key} onPress={() => setCategory(category === c.key ? null : c.key)} />
        ))}
      </View>

      <TextField
        label={isShop ? t('Finding') : t('What’s wrong?')}
        placeholder={isShop ? t('e.g. Rear brake pads at 20%') : t('e.g. Squeaking front brake')}
        value={title}
        onChangeText={setTitle}
        maxLength={80}
      />
      {examples.length > 0 && !issue && (
        <View style={[s.chips, { marginTop: -spacing.xs }]}>
          {examples.map((ex) => (
            <Chip key={ex} label={t(ex)} selected={title === t(ex)} onPress={() => setTitle(t(ex))} />
          ))}
        </View>
      )}
      <TextField
        label={isShop ? t('Notes or recommended repair (optional)') : t('Details (optional)')}
        placeholder={isShop ? t('What you found and what you recommend') : t('When does it happen? Since when?')}
        value={details}
        onChangeText={setDetails}
        multiline
        maxLength={500}
        hint={`${details.length}/500`}
        inputStyle={{ minHeight: 96 }}
      />

      <View style={s.photoRow}>
        {hasPhoto ? (
          <IssuePhoto path={storedPath || undefined} localUri={photo.asset?.uri} size={72} label={title || t('Issue photo')} />
        ) : (
          <View style={[s.thumb, s.thumbEmpty, { width: 72, height: 72 }]}>
            <Ionicons name="camera-outline" size={24} color={colors.hint} />
          </View>
        )}
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text style={s.fieldLabel}>{t('Photo (optional)')}</Text>
          <Button title={hasPhoto ? t('Change photo') : t('Add photo')} icon={hasPhoto ? 'swap-horizontal-outline' : 'camera-outline'} variant="outline" disabled={working} onPress={choosePhoto} style={{ alignSelf: 'flex-start' }} />
        </View>
      </View>

      {!!error && <Banner type="error" text={error} style={{ marginBottom: spacing.smd }} />}
      <Button title={issue ? t('Save changes') : isShop ? t('Log finding') : t('Report issue')} icon="checkmark" size="md" block loading={working} onPress={save} />
      {canDelete && <Button title={t('Delete issue')} icon="trash-outline" variant="dangerOutline" size="md" block disabled={working} onPress={remove} style={{ marginTop: spacing.sm }} />}

      {photoSource.sheet}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Jobs board (staff / mechanic): the bike's open issues + log a finding
// ---------------------------------------------------------------------------
export function JobIssues({ booking, ctx }: { booking: Booking; ctx: AppCtx }) {
  const [logging, setLogging] = useState(false);
  const bike = booking.motorcycle_id ? ctx.bikes.find((b) => b.id === booking.motorcycle_id) : undefined;
  if (!booking.motorcycle_id) return null;
  const list = issuesOf(ctx.issues, booking.motorcycle_id).filter(isActiveIssue);
  return (
    <View>
      {list.length === 0 && <Text style={s.empty}>No open issues on this motorcycle.</Text>}
      {list.map((i) => (
        <View key={i.id} style={s.jobIssue}>
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle}>{i.title}</Text>
            <Text style={s.rowMeta}>
              {i.source === 'rider' ? 'Reported by the rider' : 'Shop finding'} · {categoryOf(i.category).label} · {dayOf(i.created_at)}
              {i.booking_id === booking.id ? ' · This job' : ''}
            </Text>
            {!!i.details && <Text style={s.rowDetails}>{i.details}</Text>}
          </View>
          <IssuePhoto path={i.photo_path} size={48} label={i.title} />
        </View>
      ))}
      {bike && <Button title="Log a finding" icon="add" variant="outline" onPress={() => setLogging(true)} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />}
      {logging && bike && <IssueSheet bike={bike} issue={null} ctx={ctx} onClose={() => setLogging(false)} />}
    </View>
  );
}

const s = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd },
  summaryIcon: { width: 44, height: 44, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: colors.warningLine, alignItems: 'center', justifyContent: 'center' },
  summaryIconOk: { backgroundColor: colors.successSoft, borderColor: colors.successLine },
  summaryTitle: type.headline,
  summaryText: { ...type.subhead, fontSize: 13, marginTop: 2 },
  groupHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginBottom: spacing.xs },
  groupTitle: { ...type.overline, color: colors.ink },
  groupHint: { ...type.caption, marginTop: 2 },
  empty: { ...type.subhead, paddingVertical: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.smd, paddingVertical: spacing.smd, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  catTile: { width: 36, height: 36, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentLine, alignItems: 'center', justifyContent: 'center' },
  catTileDone: { backgroundColor: colors.soft, borderColor: colors.line },
  rowTitle: type.bodyStrong,
  rowTitleDone: { color: colors.sub },
  rowMeta: { ...type.caption, marginTop: 2 },
  rowDetails: { ...type.subhead, marginTop: spacing.xs },
  badgeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.smd },
  link: { ...type.label, color: colors.accentInk },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'center', paddingVertical: spacing.sm },
  thumb: { borderRadius: radius.md, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.soft, borderWidth: 1, borderColor: colors.line },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed' },
  viewer: { flex: 1, backgroundColor: colors.dark },
  viewerClose: { alignSelf: 'flex-end', padding: spacing.md },
  viewerCaption: { ...type.subhead, color: colors.onPrimaryMuted, textAlign: 'center', padding: spacing.md },
  sheetBike: { ...type.subhead, marginTop: -spacing.sm, marginBottom: spacing.md },
  fieldLabel: { ...type.label, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  jobIssue: { flexDirection: 'row', gap: spacing.smd, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
