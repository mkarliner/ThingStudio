# mqtt publish

Publishes each message's payload to an MQTT topic.

## Properties

- **topic** — the topic to publish to. Blank publishes to each message's `topic`, so several sources can share one
  node: give each source its own **topic** (see [Nodes](https://docs.thingstudio.net/nodes/#topic-on-source-nodes)). Set here, it is used for
  every message and a message's `topic` is ignored.
- **retain** — ask the broker to keep the message and give it to later subscribers. Default off.
- **QoS** — `0` or `1`. Default 0. QoS 2 isn't supported.
- **MQTT Broker** — the flow's MQTT broker, shared by every MQTT node in the flow: change it on one and it changes on
  all (see [Editor in depth](https://docs.thingstudio.net/working-in-the-editor/#config-nodes)). Required.
- **WiFi** — the flow's WiFi network, shared by every WiFi node in the flow. **unmanaged** isn't accepted in a flow with
  MQTT nodes, because they manage the connection themselves.

## Wiring

**Input** — any message. `payload` is the message sent, and `topic` is where, when the node's own topic is blank: bytes as they are, a string as UTF-8, and anything else
converted to text first. `None` sends the text `None`.

This node has no output.

## Behavior

Nodes on the same broker share one connection. The node connects when the first message reaches it, so its status dot
stays blank until then (see [node status](https://docs.thingstudio.net/working-in-the-editor/#node-status)). It shows this node's own view of
the connection, even when an [mqtt subscribe](https://docs.thingstudio.net/nodes/mqtt-subscribe/) node shares the broker.

## Errors

- **The board can't reach the broker.** The dot turns red and the console shows `mqtt connect to HOST:PORT failed after
  3 attempts`, with the reason for each attempt. See
  [MQTT broker unreachable](https://docs.thingstudio.net/debugging/#mqtt-broker-unreachable).
- **The publish fails.** The console shows `mqtt publish to HOST:PORT failed`, with the system's error.
- **No topic.** The node's topic is blank and so is the message's. The dot turns red with `no topic: set one on this
  node or in msg.topic`, and nothing is sent.

These stop the compile: no MQTT broker or no WiFi network in the flow, a QoS other than 0 or 1, an
unmanaged WiFi network.
