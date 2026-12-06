import { fmtDateTime } from '../lib/format';
import type { Notice } from '../lib/types';
import { EmptyState } from './EmptyState';
import { ListGroup, ListRow } from './List';
import { Sheet } from './Sheet';

type Props = {
  visible: boolean;
  onClose: () => void;
  notices: Notice[];
  freshIds: string[]; // unread when the panel was opened; shown with a tint
};

// Notification list that opens from the bell. Unread and read rows use the
// same ListRow, so icons and text line up; unread rows only add a tint.
export function NotificationsPanel({ visible, onClose, notices, freshIds }: Props) {
  return (
    <Sheet visible={visible} title="Notifications" onClose={onClose}>
      {notices.length === 0 ? (
        <EmptyState icon="notifications-outline" title="You're all caught up" text="Booking updates will show up here." />
      ) : (
        <ListGroup>
          {notices.map((n) => (
            <ListRow
              key={n.id}
              icon={freshIds.includes(n.id) ? 'notifications' : 'notifications-outline'}
              title={n.subject}
              meta={fmtDateTime(n.created_at)}
              highlight={freshIds.includes(n.id)}
            />
          ))}
        </ListGroup>
      )}
    </Sheet>
  );
}
