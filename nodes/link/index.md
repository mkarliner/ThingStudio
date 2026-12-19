# Link

A link between ThingStudio boards: the shared secret every board on it signs its messages with, and how many
messages a minute each board may send. Every board on the link picks the same one. The [link in](https://docs.thingstudio.net/nodes/link-in/) and
[link out](https://docs.thingstudio.net/nodes/link-out/) nodes share it.

Each link node has a **link** field. Pick one, or add one with **+**, which asks for a **name** for the saved secret
(such as `home-sensors`) and the secret itself. On the other boards' flows, pick the same link from the dropdown.

## Settings

- **secret** — a saved link secret. Every board on the link must have the same one. It's kept with your saved
  credentials on this computer, never in the flow file. Flows you edit here all see it; on another computer, enter
  it once there.
- **at most messages a minute** — per board. A message over this is dropped and reported. 0 means no limit, though
  the band's airtime limit still applies. 10 by default.

What a board sends as is set on its [link out](https://docs.thingstudio.net/nodes/link-out/) node, not here.

Make the secret long and random, such as 30 random letters and digits. Anyone who records the radio traffic can try
guesses against it at their own pace, so a short or guessable secret can be found.

## Behavior

Messages are signed, not encrypted: anyone listening can read them, but only a board with the secret can send one
the others accept. Each board numbers its messages, and a receiver drops any that are older than the last it took,
so recorded messages can't be played back later. One gap: just after a receiver restarts, it can be fooled once
by a message replayed from the sender's current session.

On the amateur bands, encryption isn't allowed, which fits: links never encrypt.
