import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { labelFromKey, peso } from '../../lib/format';
import { bookingsCsv, csvName, monthLabel, reportHtml, salesCsv, salesReport, shiftMonth, thisMonth } from '../../lib/report';
import type { MonthKey } from '../../lib/report';
import { shareHtml, shareTextFile } from '../../lib/receipt';
import type { AppCtx } from '../../lib/types';
import { Banner } from '../../ui/Banner';
import { Button, ButtonRow } from '../../ui/Button';
import { Card, Divider } from '../../ui/Card';
import { IconButton } from '../../ui/IconButton';
import { InfoRow, ListGroup, ListRow } from '../../ui/List';
import { Section } from '../../ui/Section';
import { Sheet } from '../../ui/Sheet';
import { colors, radius, spacing, type } from '../../ui/theme';

// Staff: monthly sales report (completed jobs by completion date), with a
// printable PDF version. Mounted only while open.
export function SalesReportSheet({ ctx, onClose }: { ctx: AppCtx; onClose: () => void }) {
  const [month, setMonth] = useState<MonthKey>(thisMonth);
  const [exporting, setExporting] = useState<'' | 'pdf' | 'sales' | 'bookings'>('');
  const [error, setError] = useState('');

  const r = salesReport(ctx.bookings, ctx.items, month);
  const current = thisMonth();
  const atCurrent = month.year === current.year && month.month === current.month;
  const best = r.byDay.reduce<(typeof r.byDay)[number] | null>((top, d) => (!top || d.amount > top.amount ? d : top), null);

  const bookingRows = bookingsCsv(ctx.bookings, month);

  const run = async (kind: 'pdf' | 'sales' | 'bookings', make: () => Promise<void>) => {
    if (exporting) return;
    setExporting(kind);
    setError('');
    try {
      await make();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the file.');
    }
    setExporting('');
  };
  const exportPdf = () => run('pdf', () => shareHtml(reportHtml(r, ctx.items, ctx.profile.full_name || ctx.profile.email), `Sales report ${monthLabel(month)}`));
  const exportSales = () => run('sales', () => shareTextFile(salesCsv(r, ctx.items), csvName('sales', month), 'text/csv'));
  const exportBookings = () => run('bookings', () => shareTextFile(bookingRows.csv, csvName('bookings', month), 'text/csv'));

  return (
    <Sheet visible title="Sales report" onClose={onClose}>
      <View style={s.monthBar}>
        <IconButton icon="chevron-back" accessibilityLabel="Previous month" onPress={() => setMonth((m) => shiftMonth(m, -1))} />
        <Text style={s.month} accessibilityRole="header">
          {monthLabel(month)}
        </Text>
        <IconButton icon="chevron-forward" accessibilityLabel="Next month" disabled={atCurrent} onPress={() => setMonth((m) => shiftMonth(m, 1))} />
      </View>

      <View style={s.hero}>
        <Text style={s.heroLabel}>Total sales</Text>
        <Text style={s.heroValue}>{peso(r.total)}</Text>
        <View style={s.heroRow}>
          <Figure label="Jobs" value={String(r.jobs)} />
          <Figure label="Collected" value={peso(r.collected)} />
          <Figure label="Average" value={r.jobs ? peso(Math.round(r.average)) : '-'} />
        </View>
      </View>

      {r.jobs === 0 ? (
        <Card>
          <Text style={s.note}>No completed jobs in {monthLabel(month)}.</Text>
        </Card>
      ) : (
        <>
          <Section title="Breakdown">
            <Card>
              <InfoRow label="Booked services" value={peso(r.services)} />
              <InfoRow label="Parts and labour" value={peso(r.extras)} />
              {r.discounts > 0 && <InfoRow label={`Discounts (${r.discountJobs} job${r.discountJobs === 1 ? '' : 's'})`} value={`−${peso(r.discounts)}`} />}
              {Math.abs(r.adjustments) >= 0.005 && (
                <InfoRow label={r.adjustments < 0 ? 'Other discounts' : 'Adjustments'} value={`${r.adjustments < 0 ? '−' : '+'}${peso(Math.abs(r.adjustments))}`} />
              )}
              <Divider />
              <InfoRow label="Total sales" value={peso(r.total)} strong />
              {r.outstandingJobs > 0 && (
                <Text style={[s.note, { color: colors.warning }]}>
                  {peso(r.outstanding)} from {r.outstandingJobs} job{r.outstandingJobs === 1 ? '' : 's'} not paid yet.
                </Text>
              )}
            </Card>
          </Section>

          <Section title="Payment methods">
            <ListGroup>
              {r.byMethod.map((m) => (
                <ListRow key={m.label} title={m.label} subtitle={`${m.count} job${m.count === 1 ? '' : 's'}`} value={peso(m.amount)} valueStrong />
              ))}
            </ListGroup>
          </Section>

          <Section title="Services">
            <ListGroup>
              {r.byService.slice(0, 8).map((m) => (
                <ListRow key={m.label} title={m.label} subtitle={`Booked ${m.count}×`} value={peso(m.amount)} />
              ))}
            </ListGroup>
            {r.byService.length > 8 && <Text style={s.note}>The PDF lists all {r.byService.length} services.</Text>}
          </Section>

          <Section title="By day">
            <Card>
              {r.byDay.map((d) => (
                <InfoRow key={d.label} label={`${labelFromKey(d.label)} · ${d.count} job${d.count === 1 ? '' : 's'}`} value={peso(d.amount)} />
              ))}
              {best && r.byDay.length > 1 && <Text style={s.note}>Best day: {labelFromKey(best.label)}, {peso(best.amount)}.</Text>}
            </Card>
          </Section>
        </>
      )}

      {!!error && <Banner type="error" text={error} style={{ marginBottom: spacing.smd }} />}
      <Button title="Save or share as PDF" icon="document-text-outline" size="md" block loading={exporting === 'pdf'} disabled={!!exporting && exporting !== 'pdf'} onPress={exportPdf} />
      <ButtonRow style={{ marginTop: spacing.sm }}>
        <Button title="Sales CSV" icon="grid-outline" variant="outline" loading={exporting === 'sales'} disabled={r.jobs === 0 || (!!exporting && exporting !== 'sales')} onPress={exportSales} />
        <Button title={`Bookings CSV (${bookingRows.count})`} icon="grid-outline" variant="outline" loading={exporting === 'bookings'} disabled={bookingRows.count === 0 || (!!exporting && exporting !== 'bookings')} onPress={exportBookings} />
      </ButtonRow>
      <Text style={[s.note, { textAlign: 'center', marginTop: spacing.sm }]}>
        Sales: completed jobs, counted on the day they were completed. Bookings: every appointment in {monthLabel(month)}, any status. CSV files open in Excel or Google Sheets.
      </Text>
    </Sheet>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={s.figure}>{value}</Text>
      <Text style={s.figureLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  month: type.headline,
  hero: { backgroundColor: colors.dark, borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.mdl, marginBottom: spacing.lg },
  heroLabel: { ...type.caption, color: colors.onPrimaryMuted },
  heroValue: { ...type.hero, color: colors.onPrimary, marginTop: spacing.xs },
  heroRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.onPrimaryLine },
  figure: { ...type.headline, color: colors.onPrimary },
  figureLabel: { ...type.caption, color: colors.onPrimaryMuted, marginTop: 2 },
  note: { ...type.caption, marginTop: spacing.xs },
});
