import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CLOSED_STATUSES } from '../../lib/constants';
import { fmtDateTime } from '../../lib/format';
import { t } from '../../lib/i18n';
import { supabase } from '../../lib/supabase';
import type { AppCtx, Booking, Message } from '../../lib/types';
import { Banner } from '../../ui/Banner';
import { EmptyState } from '../../ui/EmptyState';
import { IconButton } from '../../ui/IconButton';
import { colors, isDark, radius, spacing, statusBarStyle, type } from '../../ui/theme';

const MAX_LENGTH = 1000;
const CLOSED_AFTER_DAYS = 30; // matches prepare_message() in the database

// The conversation on one booking between the customer, the front desk and
// the assigned mechanic. Full-page; new messages arrive live.
export function MessageThread({ booking, ctx, onClose }: { booking: Booking; ctx: AppCtx; onClose: () => void }) {
  const { profile, isStaff, isMechanic, people } = ctx;
  const isWorker = isStaff || isMechanic;
  const [messages, setMessages] = useState<Message[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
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
    load();
    const channel = supabase
      .channel(`messages-${bookingId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'booking_messages', filter: `booking_id=eq.${bookingId}` }, load)
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [bookingId]);

  // Customers see the shop as one sender; staff and mechanics see who wrote.
  const senderName = (m: Message) => {
    if (!m.sender_id) return t('Deleted account');
    if (m.sender_id === booking.customer_id) return booking.profiles?.full_name || t('Customer');
    if (!isWorker) return t('C-19 Motor Shop');
    const person = people.find((p) => p.id === m.sender_id);
    if (person) return `${person.full_name} · ${person.role === 'staff' ? t('Front desk') : t('Mechanic')}`;
    if (m.sender_id === booking.assigned_mechanic_id && booking.mechanic) return `${booking.mechanic.full_name} · ${t('Mechanic')}`;
    return t('Front desk');
  };

  const [openedAt] = useState(() => Date.now());
  const closed = CLOSED_STATUSES.includes(booking.status) && openedAt - new Date(booking.updated_at).getTime() > CLOSED_AFTER_DAYS * 86400000;

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    const { data, error: e } = await supabase.from('booking_messages').insert({ booking_id: booking.id, body }).select().single();
    setSending(false);
    if (e) return setError(e.message);
    setDraft('');
    // Shown right away; the live update would also bring it in.
    setMessages((prev) => (prev.some((m) => m.id === (data as Message).id) ? prev : [...prev, data as Message]));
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
              const prev = messages[i - 1];
              const showName = !mine && (!prev || prev.sender_id !== m.sender_id);
              return (
                <View key={m.id} style={[s.row, mine ? s.rowMine : s.rowTheirs]}>
                  {showName && <Text style={s.name}>{senderName(m)}</Text>}
                  <View style={[s.bubble, mine ? s.bubbleMine : s.bubbleTheirs]}>
                    <Text style={[s.body, mine && s.bodyMine]}>{m.body}</Text>
                  </View>
                  <Text style={s.time}>{fmtDateTime(m.created_at)}</Text>
                </View>
              );
            })}
          </ScrollView>

          {!!error && <Banner type="error" text={error} style={s.error} />}

          {closed ? (
            <Text style={s.closed}>{t('This conversation is closed. Book again or visit the shop.')}</Text>
          ) : (
            <View style={s.composer}>
              <TextInput
                keyboardAppearance={isDark ? 'dark' : 'light'}
                value={draft}
                onChangeText={setDraft}
                placeholder={t('Write a message')}
                placeholderTextColor={colors.hint}
                accessibilityLabel={t('Message')}
                multiline
                maxLength={MAX_LENGTH}
                style={s.input}
              />
              <IconButton icon="send" tone="primary" size={44} iconSize={18} disabled={!draft.trim() || sending} onPress={send} accessibilityLabel={t('Send')} />
            </View>
          )}
        </KeyboardAvoidingView>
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
  row: { maxWidth: '82%' },
  rowMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  rowTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  name: { ...type.caption, color: colors.sub, fontWeight: '600', marginBottom: 2, marginLeft: spacing.xs },
  bubble: { paddingHorizontal: spacing.smd, paddingVertical: spacing.sm, borderRadius: radius.lg, borderCurve: 'continuous' },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: radius.sm },
  bubbleTheirs: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderBottomLeftRadius: radius.sm },
  body: type.body,
  bodyMine: { color: colors.onPrimary },
  time: { ...type.caption, fontSize: 11, marginTop: 2, marginHorizontal: spacing.xs },
  error: { marginHorizontal: spacing.mdl, marginBottom: spacing.sm },
  closed: { ...type.subhead, textAlign: 'center', padding: spacing.md },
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
});
