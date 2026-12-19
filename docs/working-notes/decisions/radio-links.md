# Radio links and networks

Status: decision, started 2026-12-19. The plan is `radio-links-roadmap-briefing.md`; background in
`radio-links-and-networks-scoping.md`. Decisions 2-7 of the briefing are still to confirm.

## Entries

- **2026-12-19, transport model (decision 1, reworded).** One datagram transport interface with declared
  properties (MTU, address kind, sending budget, encryption allowed, latency class); transports that implement it
  get `link out`/`link in` and the shared layers. Session stays the flow's IP network, with no new abstraction.
  Store-and-forward is properties of a datagram transport, not a service. Transports whose peers aren't
  ThingStudio boards (SMS to phones, APRS) keep their own nodes and share only budget and status. The spec becomes
  `interfaces/link-transport/`. Mike: we keep this until it stops working; the general rule is in `AGENTS.md`,
  "Architecture is discovered as much as designed".
