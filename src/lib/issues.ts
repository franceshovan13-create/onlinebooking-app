import type { ImagePickerAsset } from 'expo-image-picker';
import { BIKE_BUCKET, dropBikePhoto, uploadPhoto } from './photos';
import { supabase } from './supabase';
import { t } from './i18n';
import type { BikeIssue, IssueCategory, IssueStatus, Motorcycle } from './types';

// Motorcycle issues (supabase/migrations/..._bike_issues.sql): concerns the
// rider reports from the Garage and findings the shop logs. Every write goes
// through the helpers below, so screens don't care whether the table exists:
// until the migration is applied, useAppData falls back to sample issues kept
// in memory on this device (demo mode), so the Garage still renders.

// Quick-select tags in the report sheet, each with a few common symptoms.
export const ISSUE_CATEGORIES: { key: IssueCategory; label: string; icon: string; examples: string[] }[] = [
  { key: 'engine', label: 'Engine / Noise', icon: 'cog-outline', examples: ['Hard to start in the morning', 'Engine knocking noise', 'Loses power when climbing'] },
  { key: 'brakes', label: 'Brakes', icon: 'disc-outline', examples: ['Squeaking front brake', 'Soft brake lever', 'Brakes feel weak'] },
  { key: 'tires', label: 'Tires', icon: 'ellipse-outline', examples: ['Tire keeps losing air', 'Worn tire tread', 'Wobbles at speed'] },
  { key: 'electrical', label: 'Electrical', icon: 'flash-outline', examples: ['Headlight flickering', 'Battery keeps dying', 'Horn not working'] },
  { key: 'fluids', label: 'Oil / Fluids', icon: 'water-outline', examples: ['Oil leak under the engine', 'Oil change overdue', 'Burning oil smell'] },
  { key: 'chain', label: 'Chain / Sprocket', icon: 'link-outline', examples: ['Chain is loose or noisy', 'Chain skips gears', 'Worn sprocket teeth'] },
  { key: 'other', label: 'Other', icon: 'help-circle-outline', examples: [] },
];
export const categoryOf = (key: IssueCategory) => ISSUE_CATEGORIES.find((c) => c.key === key) ?? ISSUE_CATEGORIES[ISSUE_CATEGORIES.length - 1];

export const isActiveIssue = (i: BikeIssue) => i.status !== 'resolved';
export const issuesOf = (issues: BikeIssue[], bikeId: string) => issues.filter((i) => i.motorcycle_id === bikeId);

// The booking notes for one or more issues (the notes field holds 300 characters).
export const NOTES_MAX = 300;
export function issueNotes(list: BikeIssue[]) {
  const line = (i: BikeIssue) => (i.details ? `${i.title}: ${i.details}` : i.title);
  const text = list.length === 1 ? line(list[0]) : `${t('Please check:')}\n${list.map((i) => `• ${line(i)}`).join('\n')}`;
  return text.length > NOTES_MAX ? `${text.slice(0, NOTES_MAX - 1)}…` : text;
}

// ---------------------------------------------------------------------------
// Demo mode (the bike_issues table is not in the database yet)
// ---------------------------------------------------------------------------
let demo = false;
const demoStore: BikeIssue[] = [];
const seeded = new Set<string>();

// PostgREST reports a table that isn't there as PGRST205 (Postgres: 42P01).
export const isMissingTable = (e: { code?: string } | null) => !!e && (e.code === 'PGRST205' || e.code === '42P01');

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const demoId = () => `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const LOCAL = 'local:';
export const isLocalPhoto = (path: string) => path.startsWith(LOCAL);
export const localPhotoUri = (path: string) => (isLocalPhoto(path) ? path.slice(LOCAL.length) : '');

function seed(bike: Motorcycle, first: boolean) {
  const row = (r: Partial<BikeIssue> & Pick<BikeIssue, 'title' | 'category' | 'source'>, ageDays: number): BikeIssue => ({
    id: demoId(),
    motorcycle_id: bike.id,
    details: '',
    status: 'open',
    photo_path: '',
    booking_id: null,
    reported_by: r.source === 'rider' ? bike.owner_id : null,
    created_at: daysAgo(ageDays),
    updated_at: daysAgo(ageDays),
    resolved_at: null,
    ...r,
  });
  const rows = [
    row({ source: 'rider', category: 'brakes', title: 'Squeaking front brake', details: 'Squeaks when braking at low speed, worse after rain.' }, 2),
    row({ source: 'shop', category: 'chain', title: 'Chain slack near the limit', details: 'Adjusted at the last checkup. Recommend replacing the chain and sprockets within 1,000 km.' }, 18),
  ];
  if (first) {
    rows.push(
      row({ source: 'rider', category: 'engine', title: 'Hard to start in the morning', details: 'Takes 3 to 4 tries on cold mornings, fine once warm.' }, 6),
      row({ source: 'shop', category: 'tires', title: 'Rear tire tread at 2 mm', details: 'Replace soon, before the rainy season.' }, 18),
      row({ source: 'rider', category: 'electrical', title: 'Headlight flickering', status: 'resolved', resolved_at: daysAgo(25) }, 40)
    );
  }
  return rows;
}

// Sample issues for the given motorcycles (each bike is seeded once per app run).
export function demoIssues(bikes: Motorcycle[]): BikeIssue[] {
  demo = true;
  bikes.forEach((b, i) => {
    if (seeded.has(b.id)) return;
    seeded.add(b.id);
    demoStore.push(...seed(b, i === 0));
  });
  const ids = new Set(bikes.map((b) => b.id));
  return demoStore.filter((i) => ids.has(i.motorcycle_id)).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
export const leaveDemo = () => {
  demo = false;
};

const demoUpdate = (id: string, changes: Partial<BikeIssue>) => {
  const i = demoStore.findIndex((x) => x.id === id);
  if (i >= 0) demoStore[i] = { ...demoStore[i], ...changes, updated_at: new Date().toISOString() };
};

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------
// A photo change waiting for Save: a newly picked photo, or the old one removed.
export type IssuePhotoDraft = { asset: ImagePickerAsset | null; removed: boolean };

type IssueInput = { category: IssueCategory; title: string; details: string };

// Uploads the picked photo into the signed-in user's own folder.
const uploadIssuePhoto = (userId: string, asset: ImagePickerAsset) => (demo ? Promise.resolve(LOCAL + asset.uri) : uploadPhoto(BIKE_BUCKET, userId, asset));
const dropIssuePhoto = (path: string) => (isLocalPhoto(path) ? Promise.resolve() : dropBikePhoto(path));

export async function createIssue(userId: string, bike: Motorcycle, input: IssueInput, photo: IssuePhotoDraft) {
  const photoPath = photo.asset ? await uploadIssuePhoto(userId, photo.asset) : '';
  if (demo) {
    const now = new Date().toISOString();
    demoStore.push({
      id: demoId(),
      motorcycle_id: bike.id,
      source: userId === bike.owner_id ? 'rider' : 'shop',
      ...input,
      status: 'open',
      photo_path: photoPath,
      booking_id: null,
      reported_by: userId,
      created_at: now,
      updated_at: now,
      resolved_at: null,
    });
    return;
  }
  const { error } = await supabase.from('bike_issues').insert({ motorcycle_id: bike.id, ...input, photo_path: photoPath });
  if (error) {
    await dropIssuePhoto(photoPath);
    throw new Error(error.message);
  }
}

export async function updateIssue(userId: string, issue: BikeIssue, input: IssueInput, photo: IssuePhotoDraft) {
  const oldPath = issue.photo_path;
  let photoPath = oldPath;
  if (photo.asset) photoPath = await uploadIssuePhoto(userId, photo.asset);
  else if (photo.removed) photoPath = '';
  const changes: Partial<BikeIssue> = { ...input, ...(photoPath !== oldPath ? { photo_path: photoPath } : {}) };

  if (demo) return demoUpdate(issue.id, changes);
  const { error } = await supabase.from('bike_issues').update(changes).eq('id', issue.id);
  if (error) {
    if (photoPath !== oldPath) await dropIssuePhoto(photoPath);
    throw new Error(error.message);
  }
  if (photoPath !== oldPath) await dropIssuePhoto(oldPath);
}

export async function setIssueStatus(issue: BikeIssue, status: Exclude<IssueStatus, 'scheduled'>) {
  if (demo) return demoUpdate(issue.id, { status, ...(status === 'open' ? { booking_id: null, resolved_at: null } : { resolved_at: new Date().toISOString() }) });
  const { error } = await supabase.from('bike_issues').update({ status }).eq('id', issue.id);
  if (error) throw new Error(error.message);
}

export async function deleteIssue(issue: BikeIssue) {
  if (demo) {
    const i = demoStore.findIndex((x) => x.id === issue.id);
    if (i >= 0) demoStore.splice(i, 1);
    return;
  }
  const { error, count } = await supabase.from('bike_issues').delete({ count: 'exact' }).eq('id', issue.id);
  if (error) throw new Error(error.message);
  if (!count) throw new Error(t('Only the person who logged this can remove it.'));
  await dropIssuePhoto(issue.photo_path);
}

// Links issues to a new booking (status Scheduled).
export async function scheduleIssues(issueIds: string[], bookingId: string) {
  if (issueIds.length === 0) return;
  if (demo) return issueIds.forEach((id) => demoUpdate(id, { status: 'scheduled', booking_id: bookingId, resolved_at: null }));
  const { error } = await supabase.from('bike_issues').update({ status: 'scheduled', booking_id: bookingId }).in('id', issueIds);
  if (error) throw new Error(error.message);
}

// Removes the photos of a motorcycle's issues before the motorcycle itself is
// deleted (the rows go with it; best effort).
export async function dropIssuePhotosOf(issues: BikeIssue[], userId: string) {
  const own = issues.filter((i) => i.photo_path && !isLocalPhoto(i.photo_path) && i.photo_path.startsWith(`${userId}/`));
  await Promise.all(own.map((i) => dropBikePhoto(i.photo_path)));
}
