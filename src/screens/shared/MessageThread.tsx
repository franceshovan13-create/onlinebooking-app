import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ImagePickerAsset } from 'expo-image-picker';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CLOSED_STATUSES } from '../../lib/constants';
import { fmtDateTime } from '../../lib/format';
import { t } from '../../lib/i18n';
import { CHAT_BUCKET, pickPhoto, sendChatPhoto, usePhotoUrls } from '../../lib/photos';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking, Message, Role } from '../../lib/types';
import { Avatar } from '../../ui/Avatar';
import { Banner } from '../../ui/Banner';
import { EmptyState } from '../../ui/EmptyState';
import { IconButton } from '../../ui/IconButton';
import { riseIn } from '../../ui/motion';
import { colors, isDark, radius, spacing, statusBarStyle, type } from '../../ui/theme';

const MAX_LENGTH = 1000;
const CLOSED_AFTER_DAYS = 30; // matches prepare_message() in the database
const PHOTO_W = 220;
const PHOTO_H = 165;
const AVATAR = 32;

// Someone in the conversation, from message_people() in the database.
type Person = {
  id: string;
  full_name: string;
  avatar_path: string | null;
  role: Role;
};

// The conversation on one booking between the customer, the front desk and
// the assigned mechanic. Full-page; new messages and read receipts arrive live.
//
// The conversation has two sides, the customer and the shop (as customers see
// it). Receipts follow that: a message is Delivered once the other side's app
// has fetched it (useAppData) and Seen once someone on the other side opens
// this screen. Mirrors message_is_for() in the database.
export function MessageThread({ booking, ctx, onClose }: { booking: Booking; ctx: AppCtx; onClose: () => void }) {
  const { profile, isStaff, isMechanic, people, notices } = ctx;
  const isWorker = isStaff || isMechanic;
  const [messages, setMessages] = useState<Message[]>([]);
  const [senders, setSenders] = useState<Record<string, Person>>({});
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [photo, setPhoto] = useState<ImagePickerAsset | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState<Message | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const scrollRef = useRef<ScrollViewInstance>(null);

  const bookingId = booking.id;
  useEffect(() => {
    let active = true;
    const load = () =>
      supabase
        .from('booking_messages')
        .select('*')
        .eq('booking_id', bookingId)
        .order('created_at')
        .then(({ data, error: e }) => {
          if (!active) return;
          if (e) setError(e.message);
          else setMessages((data as Message[]) ?? []);
          setLoaded(true);
        });
    // Names and photos of everyone on the booking (customers cannot read staff
    // profiles otherwise). Refreshed with the messages, since a new sender may join.
    const loadPeople = () =>
      supabase.rpc('message_people', { target: bookingId }).then(({ data }) => {
        if (active && data) setSenders(Object.fromEntries((data as Person[]).map((p) => [p.id, p])));
      });
    const loadAll = () => {
      load();
      loadPeople();
    };
    loadAll();
    // New messages, and receipts (delivered/read) on the ones already shown.
    const channel = supabase
      .channel(`messages-${bookingId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'booking_messages',
          filter: `booking_id=eq.${bookingId}`,
        },
        loadAll,
      )
      .subscribe();
    const appState = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => {
      active = false;
      supabase.removeChannel(channel);
      appState.remove();
    };
  }, [bookingId]);

  // Is this message addressed to my side of the conversation?
  const forMe = (m: Message) => {
    if (m.sender_id === profile.id) return false;
    if (profile.id === booking.customer_id) return m.sender_id !== booking.customer_id;
    if (!booking.customer_id) return true;
    return m.sender_id === booking.customer_id;
  };

  // While the screen is open (and the app in front), everything for me is read:
  // the sender sees "Seen" and this booking's message notices clear.
  const needsRead = messages.some((m) => !m.read_at && forMe(m)) || notices.some((n) => !n.read_at && n.kind === 'message' && n.booking_id === bookingId);
  useEffect(() => {
    if (!appActive || !needsRead) return;
    supabase.rpc('mark_messages_read', { target: bookingId }).then(({ error: e }) => {
      if (e) console.warn('mark_messages_read', e.message);
    });
  }, [appActive, needsRead, bookingId]);

  const urls = usePhotoUrls(
    messages.flatMap((m) => (m.image_path ? [m.image_path] : [])),
    CHAT_BUCKET,
  );

  // Who wrote a message, from the best source this user has.
  const personOf = (id: string | null): { name: string; photo: string; role: Role | null } => {
    if (!id) return { name: '', photo: '', role: null };
    const known = senders[id] ?? people.find((p) => p.id === id);
    if (known)
      return {
        name: known.full_name,
        photo: known.avatar_path ?? '',
        role: known.role,
      };
    if (id === booking.customer_id)
      return {
        name: booking.profiles?.full_name ?? '',
        photo: booking.profiles?.avatar_path ?? '',
        role: 'customer',
      };
    if (id === booking.assigned_mechanic_id)
      return {
        name: booking.mechanic?.full_name ?? '',
        photo: booking.mechanic?.avatar_path ?? '',
        role: 'mechanic',
      };
    return { name: '', photo: '', role: null };
  };

  // Whose initials show when the sender has no photo (as on the Profile
  // screen): their name, or the shop's when this user can't tell which staff member wrote.
  const initialName = (m: Message) => {
    if (!m.sender_id) return t('Deleted account');
    return personOf(m.sender_id).name || (m.sender_id === booking.customer_id ? t('Customer') : t('C-19 Motor Shop'));
  };

  // Read out by screen readers with the photo (no name is shown). Customers
  // hear the shop as one sender (with the writer's first name when known);
  // staff and mechanics hear who wrote and their role.
  const senderName = (m: Message) => {
    if (!m.sender_id) return t('Deleted account');
    if (m.sender_id === booking.customer_id) return booking.profiles?.full_name || t('Customer');
    const { name, role } = personOf(m.sender_id);
    if (!isWorker) return name ? `${name.split(' ')[0]} · ${t('C-19 Motor Shop')}` : t('C-19 Motor Shop');
    if (name) return `${name} · ${role === 'staff' ? t('Front desk') : t('Mechanic')}`;
    return t('Front desk');
  };


  const [openedAt] = useState(() => Date.now());
  const closed = CLOSED_STATUSES.includes(booking.status) && openedAt - new Date(booking.updated_at).getTime() > CLOSED_AFTER_DAYS * 86400000;

  const choose = async (source: 'camera' | 'library') => {
    setError('');
    try {
      const asset = await pickPhoto(source);
      if (asset) setPhoto(asset);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // Web (incl. Safari) opens the file chooser straight from the tap; phones
  // offer the camera too.
  const attach = () => {
    if (Platform.OS === 'web') return choose('library');
    Alert.alert(t('Add a photo'), undefined, [
      { text: t('Take photo'), onPress: () => choose('camera') },
      { text: t('Choose from library'), onPress: () => choose('library') },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };

  const send = async () => {
    const body = draft.trim();
    if ((!body && !photo) || sending) return;
    setSending(true);
    setError('');
    try {
      let sent: Message;
      if (photo) {
        sent = await sendChatPhoto(bookingId, photo, body);
      } else {
        const { data, error: e } = await supabase.from('booking_messages').insert({ booking_id: bookingId, body }).select().single();
        if (e) throw new Error(e.message);
        sent = data as Message;
      }
      setDraft('');
      setPhoto(null);
      // Shown right away; the live update would also bring it in.
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setSending(false);
  };

  const who = isWorker ? booking.profiles?.full_name || t('Customer') : t('C-19 Motor Shop');

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.safe}>
        <StatusBar barStyle={statusBarStyle} />
        <KeyboardAvoidingView style={s.frame} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.topBar}>
            <IconButton icon="arrow-back" onPress={onClose} accessibilityLabel={t('Back')} />
            <View style={s.topText}>
              <Text style={s.topTitle} accessibilityRole="header" numberOfLines={1}>
                {who}
              </Text>
              <Text style={s.topSub} numberOfLines={1}>
                {booking.ticket} · {booking.service_title}
              </Text>
            </View>
            <View style={{ width: 40 }} />
          </View>

          <ScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={s.list}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          >
            {loaded && messages.length === 0 && (
              <EmptyState
                icon="chatbubbles-outline"
                title={t('No messages yet')}
                text={isWorker ? t('Send the customer a question or an update about this job.') : t('Ask the shop anything about this repair, e.g. “Can you also check my brakes?”')}
              />
            )}
            {messages.map((m, i) => {
              const mine = m.sender_id === profile.id;
              const next = messages[i + 1];
              // Only the other people's photos show (not your own), at the bottom of
              // the last message in a run from the same person.
              const lastOfRun = !next || next.sender_id !== m.sender_id;
              const photo = lastOfRun ? (
                <View accessible accessibilityLabel={senderName(m)}>
                  <Avatar name={initialName(m)} path={personOf(m.sender_id).photo} size={AVATAR} />
                </View>
              ) : (
                <View style={s.avatarGap} />
              );
              const url = m.image_path ? urls[m.image_path] : '';
              return (
                <View key={m.id} style={[s.line, mine ? s.lineMine : s.lineTheirs]}>
                  <View style={s.bubbleRow}>
                    {!mine && photo}
                    <View style={[s.bubble, mine ? s.bubbleMine : s.bubbleTheirs, !!m.image_path && s.bubblePhoto]}>
                      {!!m.image_path && (
                        <Pressable
                          onPress={() => url && setViewing(m)}
                          accessibilityRole="imagebutton"
                          accessibilityLabel={t('Open photo')}
                          style={({ pressed }) => [s.photo, pressed && { opacity: 0.85 }]}
                        >
                          {url ? (
                            <Image
                              source={{
                                uri: url,
                                cacheKey: `chat:${m.image_path}`,
                              }}
                              style={StyleSheet.absoluteFill}
                              contentFit="cover"
                              transition={150}
                            />
                          ) : (
                            <View style={[StyleSheet.absoluteFill, s.photoLoading]} />
                          )}
                        </Pressable>
                      )}
                      {!!m.body && <Text style={[s.body, mine && s.bodyMine, !!m.image_path && s.photoCaption]}>{m.body}</Text>}
                    </View>
                  </View>
                  <View style={[s.meta, !mine && s.metaTheirs]}>
                    <Text style={s.time}>{fmtDateTime(m.created_at)}</Text>
                    {mine && <Receipt m={m} />}
                  </View>
                </View>
              );
            })}
          </ScrollView>

          {!!error && <Banner type="error" text={error} style={s.error} />}

          {closed ? (
            <Text style={s.closed}>{t('This conversation is closed. Book again or visit the shop.')}</Text>
          ) : (
            <>
              {photo && (
                <Animated.View entering={riseIn} style={s.preview}>
                  <Image source={{ uri: photo.uri }} style={s.previewThumb} contentFit="cover" accessibilityLabel={t('Photo to send')} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.previewTitle}>{t('Photo ready to send')}</Text>
                    <Text style={s.previewSub}>{t('Add a message if you like, then tap send.')}</Text>
                  </View>
                  <IconButton icon="close" size={32} iconSize={16} disabled={sending} onPress={() => setPhoto(null)} accessibilityLabel={t('Remove photo')} />
                </Animated.View>
              )}
              <View style={s.composer}>
                <IconButton icon="image-outline" size={44} iconSize={20} disabled={sending} onPress={attach} accessibilityLabel={t('Add a photo')} />
                <TextInput
                  keyboardAppearance={isDark ? 'dark' : 'light'}
                  value={draft}
                  onChangeText={setDraft}
                  placeholder={photo ? t('Add a message (optional)') : t('Write a message')}
                  placeholderTextColor={colors.hint}
                  accessibilityLabel={t('Message')}
                  multiline
                  maxLength={MAX_LENGTH}
                  style={s.input}
                />
                <IconButton icon="send" tone="primary" size={44} iconSize={18} disabled={(!draft.trim() && !photo) || sending} onPress={send} accessibilityLabel={t('Send')} />
              </View>
            </>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>

      {viewing?.image_path && (
        <PhotoViewer url={urls[viewing.image_path] ?? ''} cacheKey={`chat:${viewing.image_path}`} caption={viewing.body} date={viewing.created_at} onClose={() => setViewing(null)} />
      )}
    </Modal>
  );
}

// Sent (✓), Delivered (✓✓) or Seen (green ✓✓) under my own messages.
function Receipt({ m }: { m: Message }) {
  const state = m.read_at ? 'seen' : m.delivered_at ? 'delivered' : 'sent';
  const label = state === 'seen' ? t('Seen') : state === 'delivered' ? t('Delivered') : t('Sent');
  const color = state === 'seen' ? colors.accentInk : colors.sub;
  return (
    <View style={s.receipt} accessibilityLabel={label}>
      <Ionicons name={state === 'sent' ? 'checkmark' : 'checkmark-done'} size={14} color={color} />
      <Text style={[s.receiptText, { color }, state === 'seen' && s.receiptSeen]}>{label}</Text>
    </View>
  );
}

function PhotoViewer({ url, cacheKey, caption, date, onClose }: { url: string; cacheKey: string; caption: string; date: string; onClose: () => void }) {
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <SafeAreaView style={s.viewer}>
        <View style={s.viewerBar}>
          <IconButton icon="close" tone="soft" onPress={onClose} accessibilityLabel={t('Close')} />
        </View>
        <View style={{ flex: 1 }}>{!!url && <Image source={{ uri: url, cacheKey }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={caption || t('Photo')} />}</View>
        <View style={s.viewerFoot}>
          {!!caption && <Text style={s.viewerCaption}>{caption}</Text>}
          <Text style={s.viewerDate}>{fmtDateTime(date)}</Text>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  frame: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.mdl, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  topText: { flex: 1, alignItems: 'center' },
  topTitle: type.headline,
  topSub: { ...type.caption, marginTop: 2 },
  list: { flexGrow: 1, paddingHorizontal: spacing.mdl, paddingVertical: spacing.md, gap: spacing.sm },
  line: { maxWidth: '88%' },
  lineMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  lineTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  avatarGap: { width: AVATAR },
  bubble: { flexShrink: 1, paddingHorizontal: spacing.smd, paddingVertical: spacing.sm, borderRadius: radius.lg, borderCurve: 'continuous' },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: radius.sm },
  bubbleTheirs: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderBottomLeftRadius: radius.sm },
  bubblePhoto: { padding: spacing.xs, overflow: 'hidden' },
  photo: { width: PHOTO_W, maxWidth: '100%', height: PHOTO_H, borderRadius: radius.md, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.soft },
  photoLoading: { backgroundColor: colors.soft },
  photoCaption: { width: PHOTO_W, maxWidth: '100%', paddingHorizontal: spacing.sm, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  body: type.body,
  bodyMine: { color: colors.onPrimary },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2, marginHorizontal: spacing.xs },
  metaTheirs: { marginLeft: AVATAR + spacing.sm + spacing.xs }, // under the bubble's left edge, past the photo
  time: { ...type.caption, fontSize: 11 },
  receipt: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  receiptText: { ...type.caption, fontSize: 11 },
  receiptSeen: { fontWeight: '600' },
  error: { marginHorizontal: spacing.mdl, marginBottom: spacing.sm },
  closed: { ...type.subhead, textAlign: 'center', padding: spacing.md },
  preview: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd, marginHorizontal: spacing.mdl, marginBottom: spacing.sm, padding: spacing.sm, borderRadius: radius.md, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  previewThumb: { width: 52, height: 52, borderRadius: radius.sm, backgroundColor: colors.soft },
  previewTitle: { ...type.subhead, color: colors.ink, fontWeight: '600' },
  previewSub: type.caption,
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingHorizontal: spacing.mdl, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, backgroundColor: colors.bg },
  input: {
    flex: 1,
    ...type.body,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: spacing.smd,
    paddingTop: 11,
    paddingBottom: 11,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  viewer: { flex: 1, backgroundColor: colors.hero },
  viewerBar: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  viewerFoot: { padding: spacing.mdl, gap: spacing.xs },
  viewerCaption: { ...type.body, color: colors.onPrimary },
  viewerDate: { ...type.caption, color: colors.onPrimaryMuted },
});
