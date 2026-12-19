# Link

A link between ThingStudio boards: the shared secret every board on it signs its messages with, this board's name
on it, and how many messages a minute it may send. The [link in](link-in.md) and [link out](link-out.md) nodes
share it.

Each link node has a **link** field. Pick one, or add one with **+**.

## Settings

- **this board's name** — how the other boards see this one, in `msg.from`. Up to 16 characters, no spaces. Each
  board on a link needs its own.
- **secret** — a saved link secret. Pick one, or make one with **+**. Every board on the link must have the same
  secret. It's kept with your saved credentials, never in the flow file.
- **at most messages a minute** — a message over this is dropped and reported. 0 means no limit, though the band's
  airtime limit still applies. 10 by default.

Make the secret long and random, such as 30 random letters and digits. Anyone who records the radio traffic can try
guesses against it at their own pace, so a short or guessable secret can be found.

## Behavior

Messages are signed, not encrypted: anyone listening can read them, but only a board with the secret can send one
the others accept. Each board numbers its messages, and a receiver drops any that are older than the last it took,
so recorded messages can't be played back later. One gap: just after a receiver restarts, it can be fooled once
by a message replayed from the sender's current session.

On the amateur bands, encryption isn't allowed, which fits: links never encrypt.
