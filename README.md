# todo-app

Todo lists, a calendar and SMART goals at https://todo.matteob.dev: an offline-capable PWA for desktop and phone,
showing Save the Date's dates alongside, with an MCP connector for Claude.

```bash
npm install
cp .dev.vars.example .dev.vars   # or write REGISTRATION_SECRET=... and STD_TOKEN=...
npm run dev                      # http://localhost:8787, sign up at /signup with the invite code
npm test
```

## Connections

The people button on the calendar asks another account, by email, to connect. Once they accept, each
sees the other's events (title, times and notes) on their own calendar, read-only and converted to their
timezone. To-dos, goals and Save the Date's dates are never shared, and Claude isn't given connections'
events. Either side can disconnect, which stops it both ways.

## Connect Claude

In claude.ai, add a custom connector with the URL `https://todo.matteob.dev/mcp`. Claude registers
itself, you log in and approve on the consent page, and it can then use the tools (`get_agenda`,
`create_event`, `update_item`, ...).

## Connect Save the Date

Save the Date's dates only show for accounts that opted in, and the connection is started there: open
its Todo app panel (the gear in the top bar), press Connect, approve on the consent page here, and you
are sent back. The same panel lists connected accounts and disconnects them.

See `CLAUDE.md` for the architecture, bindings, secrets and the sync model.
