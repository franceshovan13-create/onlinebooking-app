import { fmtDateTime } from '../lib/format';
import type { Notice } from '../lib/types';
import { EmptyState } from './EmptyState';
import { ListGroup, ListRow } from './List';
import { Sheet } from './Sheet';
import { t } from '../lib/i18n';

type Props = {
  visible: boolean;
  onClose: () => void;
  notices: Notice[];
  freshIds: string[]; // unread when the panel was opened; shown with a tint
  canOpen: (n: Notice) => boolean; // whether the notice's booking can be shown
  onOpen: (n: Notice) => void; // shows the booking the notice is about
};

// Notification list that opens from the bell. Unread and read rows use the
// same ListRow, so icons and text line up; unread rows only add a tint.
// Tapping a notice about a booking opens that booking.
export function NotificationsPanel({ visible, onClose, notices, freshIds, canOpen, onOpen }: Props) {
  return (
    <Sheet visible={visible} title={t('Notifications')} onClose={onClose}>
      {notices.length === 0 ? (
        <EmptyState icon="notifications-outline" title={t('You\'re all caught up')} text={t('Booking updates will show up here.')} />
      ) : (
        <ListGroup>
          {notices.map((n) => (
            <ListRow
              key={n.id}
              icon={freshIds.includes(n.id) ? 'notifications' : 'notifications-outline'}
              title={n.subject}
              meta={fmtDateTime(n.created_at)}
              highlight={freshIds.includes(n.id)}
              onPress={canOpen(n) ? () => onOpen(n) : undefined}
            />
          ))}
        </ListGroup>
      )}
    </Sheet>
  );
}
