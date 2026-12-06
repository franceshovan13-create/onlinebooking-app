import { fmtDateTime } from '../lib/format';
import type { Notice } from '../lib/types';
import { EmptyState } from './EmptyState';
import { ListGroup, ListRow } from './List';
import { Sheet } from './Sheet';

// Notification list that opens from the bell.
export function NotificationsPanel({ visible, onClose, notices }: { visible: boolean; onClose: () => void; notices: Notice[] }) {
  return (
    <Sheet visible={visible} title="Notifications" onClose={onClose}>
      {notices.length === 0 ? (
        <EmptyState icon="notifications-outline" title="You're all caught up" text="Updates about your repairs will show up here." />
      ) : (
        <ListGroup>
          {notices.map((n) => (
            <ListRow key={n.id} icon="notifications-outline" title={n.subject} meta={fmtDateTime(n.created_at)} />
          ))}
        </ListGroup>
      )}
    </Sheet>
  );
}
