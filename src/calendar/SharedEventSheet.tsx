import { paletteVar } from "../components/ColorPicker";
import { Modal, useModal } from "../components/Modal";
import { formatWhen } from "../format";
import type { PeerEvent } from "./data";

/** A connection's event, to read only. */
export function SharedEventSheet({ event, onClose }: { event: PeerEvent; onClose: () => void }) {
  const [modal] = useModal(onClose);
  return (
    <Modal {...modal} title={event.title}>
      <dl className="details">
        <dt>When</dt>
        <dd>{formatWhen(event)}</dd>
        <dt>Calendar</dt>
        <dd className="details__owner">
          <span className="dot" style={{ background: paletteVar(event.owner.color) }} aria-hidden="true" />
          {event.owner.email}
        </dd>
        {event.notes && (
          <>
            <dt>Notes</dt>
            <dd className="details__notes">{event.notes}</dd>
          </>
        )}
      </dl>
    </Modal>
  );
}
