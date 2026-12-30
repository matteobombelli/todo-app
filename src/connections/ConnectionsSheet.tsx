import { Ellipsis, Palette, UserMinus } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import type { ConnectBody, Connection, ConnectionPatch, ConnectionRef } from "../../shared/connections";
import { PALETTE_KEYS } from "../../shared/palette";
import { ApiError, type ApiInit } from "../api/client";
import { paletteVar } from "../components/ColorPicker";
import { useConfirm } from "../components/ConfirmDialog";
import { Switch } from "../components/Fields";
import { IconButton } from "../components/IconButton";
import { useMenu, type MenuEntry } from "../components/Menu";
import { Modal, useModal } from "../components/Modal";
import { useConnections } from "./ConnectionsProvider";

function Dot({ color }: { color: string }) {
  return <span className="dot" style={{ background: paletteVar(color) }} aria-hidden="true" />;
}

function Section({ title, people, row }: { title: string; people: Connection[]; row: (c: Connection) => ReactNode }) {
  if (!people.length) return null;
  return (
    <section aria-label={title}>
      <h3 className="group-label">{title}</h3>
      <div className="group">
        {people.map((c) => (
          <div key={c.user_id} className="group__row">
            {row(c)}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Asks people to connect, answers their requests, and chooses whose events the calendar shows. */
export function ConnectionsSheet({ onClose }: { onClose: () => void }) {
  const { connections, change, refresh } = useConnections();
  const [modal] = useModal(onClose);
  const [menu, showMenu] = useMenu();
  const [confirmDialog, confirm] = useConfirm();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const having = (status: Connection["status"]) => connections.filter((c) => c.status === status);

  async function run(path: string, init: ApiInit): Promise<boolean> {
    setError(null);
    setBusy(true);
    try {
      await change(path, init);
      return true;
    } catch (err) {
      if (!(err instanceof ApiError)) setError("Could not reach the server. Are you online?");
      else {
        // Only the email is typed in, so it's what failed validation (the errors with details).
        setError(err.details ? "Check the email address" : err.message);
        // The list here may be what was wrong: a request withdrawn meanwhile, say.
        void refresh();
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  const patch = (body: ConnectionPatch) => void run("/connections", { method: "PATCH", body });
  const accept = (c: Connection) => void run("/connections/accept", { body: { user_id: c.user_id } satisfies ConnectionRef });
  const remove = (c: Connection) => void run("/connections/remove", { body: { user_id: c.user_id } satisfies ConnectionRef });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (await run("/connections", { body: { email } satisfies ConnectBody })) setEmail("");
  }

  async function onRemove(c: Connection) {
    const message = `You and ${c.email} will no longer see each other's events. Connecting again takes a new request.`;
    if (await confirm("Remove connection?", message, "Remove")) remove(c);
  }

  const actions = (c: Connection): MenuEntry[] => [
    {
      label: "Colour",
      icon: Palette,
      submenu: PALETTE_KEYS.map((color) => ({
        label: color[0].toUpperCase() + color.slice(1),
        icon: <Dot color={color} />,
        onSelect: () => patch({ user_id: c.user_id, color }),
      })),
    },
    "separator",
    { label: "Remove Connection", icon: UserMinus, destructive: true, onSelect: () => void onRemove(c) },
  ];

  return (
    <Modal {...modal} title="Connections">
      <div className="form">
        <Section
          title="Requests"
          people={having("incoming")}
          row={(c) => (
            <>
              <span className="connection__email">{c.email}</span>
              <button type="button" className="button--plain connection__decline" disabled={busy} aria-label={`Decline ${c.email}`} onClick={() => remove(c)}>
                Decline
              </button>
              <button type="button" className="button--plain" disabled={busy} aria-label={`Accept ${c.email}`} onClick={() => accept(c)}>
                Accept
              </button>
            </>
          )}
        />
        <Section
          title="Connected"
          people={having("connected")}
          row={(c) => (
            <>
              <Dot color={c.color} />
              <span className="connection__email">{c.email}</span>
              <Switch checked={c.shown} label={`Show ${c.email}`} onChange={(shown) => patch({ user_id: c.user_id, shown })} />
              <IconButton icon={Ellipsis} label={`Actions for ${c.email}`} ariaHasPopup="menu" onClick={(e) => showMenu(e, actions(c))} />
            </>
          )}
        />
        <Section
          title="Waiting for an answer"
          people={having("outgoing")}
          row={(c) => (
            <>
              <span className="connection__email">{c.email}</span>
              <button type="button" className="button--plain" disabled={busy} aria-label={`Cancel request to ${c.email}`} onClick={() => remove(c)}>
                Cancel
              </button>
            </>
          )}
        />
        <form onSubmit={(e) => void onSubmit(e)}>
          <h3 className="group-label">Add a connection</h3>
          <div className="group">
            <input
              className="group__input"
              type="email"
              placeholder="Email address"
              aria-label="Email"
              autoComplete="off"
              autoCapitalize="none"
              enterKeyHint="send"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button type="submit" className="group__button" disabled={busy}>
              Send Request
            </button>
          </div>
          <span className="group-hint">
            Once a request is accepted, you both see each other's events, notes included, and can't change them. To-dos, goals and Save the
            Date dates aren't shared.
          </span>
        </form>
        {error && <p className="form__error" role="alert">{error}</p>}
      </div>
      {menu}
      {confirmDialog}
    </Modal>
  );
}
