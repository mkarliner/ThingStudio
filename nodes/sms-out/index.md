# sms out

Sends each message's payload as a text.

## Properties

- **modem** — the modem. Required. See [Modem](https://docs.thingstudio.net/nodes/modem/).
- **to** — the number to text, with `+` and the country code, such as `+447700900123`. A message's `msg.to` is used
  instead, if it has one.
- **at most one text every (ms)** — default 60000, one a minute. Texts cost money: a message that arrives sooner is
  dropped and reported. 0 sends every one.

## Wiring

**Input** — `payload` is the text. Plain ASCII letters, digits and punctuation, up to 160 characters. Other characters,
such as `é` or emoji, aren't supported yet.

## Behavior

If the modem isn't on a network yet, the text waits up to a minute for it.

## Errors

These are reported as a `[NODE_ERROR]`, and the text isn't sent:

- No number: neither **to** nor `msg.to` is set.
- A text over 160 characters, or with characters the modem can't send.
- A text sooner than **at most one text every** allows.
- The modem not on a network after a minute, or refusing the text.

Deploy stops if no modem is picked, or **to** isn't a number with `+` and a country code.
