from errors import MessageDecodeError, UnknownMessageType
import cbor
MessageType = {'HELLO': 1, 'DEPLOY': 2, 'DEPLOY_ACK': 3, 'DEPLOY_ERROR': 4, 'VALUE_STREAM': 5, 'NODE_ERROR': 6, 'STATE_READ': 7, 'STATE_WRITE': 8, 'TRIGGER': 9, 'HELLO_REQUEST': 10, 'NODE_STATUS': 11, 'EXEC': 12, 'STOP_TO_PROMPT': 13, 'SET_BOARD_SETTINGS': 14, 'BOARD_SETTINGS_RESULT': 15, 'DEP_PUT': 16, 'DEP_RESULT': 17, 'DEP_COMMIT': 18, 'RESTART': 19, 'DEP_ACK': 20, 'FLOW_PUT': 21, 'FLOW_COMMIT': 22, 'FLOW_ACK': 23}
MESSAGE_NAME_BY_TYPE = {v: k for k, v in MessageType.items()}
NODE_STATUS_STATES = ('connected', 'disconnected', 'connecting', 'error')

def message_type_id(message):
    return MessageType[message['type']]

def encode_message_body(message):
    """Encode a message dict (must have a "type" key naming one of
    MessageType) to its CBOR body only -- no frame header, see
    framing.encode_frame.

    Any key whose value is None is dropped before encoding -- not just
    "type". This is the write-side half of _expect_optional_string's own
    "a missing key or an explicit None both mean 'not provided'" contract
    (this file, and codec.ts's expectOptionalString on the editor side):
    an optional field a caller doesn't have a value for (e.g. HELLO's
    runtimeBuild on a board with no _runtime_build.txt marker) should
    round-trip as "field absent," the same as an older sender that never
    knew the field existed at all. Required, not just tidy: cbor.py has no
    null/undefined support at all (its own header note -- "this
    protocol's optional fields are omitted from the map entirely, never
    encoded as CBOR null/undefined"), so passing an explicit None straight
    through to cbor.encode() would raise TypeError instead of encoding
    anything -- confirmed the hard way (2026-09-05): this file's own
    SAMPLE_MESSAGES round-trip fixture for HELLO's "board doesn't know its
    build" case used exactly this shape and failed exactly this way before
    this filter existed."""
    body = {k: v for k, v in message.items() if k != 'type' and v is not None}
    return cbor.encode(body)

def decode_message_body(type_id, body):
    """Decode a CBOR body into a typed message dict, given the frame's
    1-byte message type. Raises MessageDecodeError -- never anything else --
    for: an unknown type byte, CBOR that fails to parse, or CBOR that
    parses fine but doesn't have the shape its declared type requires."""
    name = MESSAGE_NAME_BY_TYPE.get(type_id)
    if name is None:
        raise UnknownMessageType('unknown message type byte: %r' % (type_id,))
    try:
        raw = cbor.decode(body)
    except Exception as e:
        raise MessageDecodeError('malformed CBOR body for %s: %r' % (name, e))
    if not isinstance(raw, dict):
        raise MessageDecodeError('%s body must be a CBOR map, got %r' % (name, type(raw)))
    validator = _VALIDATORS.get(name)
    if validator is None:
        raise MessageDecodeError('no validator registered for message type %s' % (name,))
    fields = validator(raw, name)
    fields['type'] = name
    return fields

def _fail(name, detail):
    raise MessageDecodeError('%s: %s' % (name, detail))

def _expect_string(obj, key, name):
    v = obj.get(key)
    if not isinstance(v, str):
        _fail(name, 'field "%s" must be a string, got %r' % (key, type(v)))
    return v

def _expect_optional_string(obj, key, name):
    """Same as _expect_string, but a missing key or an explicit None both
    mean "not provided" -- used for fields a board running an older
    runtime/listener simply never sends (runtimeBuild, HELLO)."""
    v = obj.get(key)
    if v is None:
        return None
    if not isinstance(v, str):
        _fail(name, 'field "%s" must be a string or absent/None, got %r' % (key, type(v)))
    return v

def _expect_finite_number(obj, key, name):
    v = obj.get(key)
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        _fail(name, 'field "%s" must be a finite number, got %r' % (key, type(v)))
    return v

def _expect_non_negative_int(obj, key, name):
    v = _expect_finite_number(obj, key, name)
    if not isinstance(v, int) or v < 0:
        _fail(name, 'field "%s" must be a non-negative integer, got %r' % (key, v))
    return v

def _expect_bytes(obj, key, name):
    v = obj.get(key)
    if not isinstance(v, (bytes, bytearray, memoryview)):
        _fail(name, 'field "%s" must be a byte string, got %r' % (key, type(v)))
    return v

def _require_present(obj, key, name):
    if key not in obj:
        _fail(name, 'missing required field "%s"' % (key,))
    return obj[key]

def _expect_optional_bool(obj, key, name):
    """Same "missing/None both mean not provided" convention as _expect_optional_string -- used for
    wifiProvision's own two fields below, and for wifiProvision itself being absent (an editor
    predating this feature never sends it, same additive-field convention every DEPLOY field since
    flowName/deployId already follows)."""
    v = obj.get(key)
    if v is None:
        return None
    if not isinstance(v, bool):
        _fail(name, 'field "%s" must be a bool or absent/None, got %r' % (key, type(v)))
    return v

def _expect_optional_wifi_provision(obj, key, name):
    """DEPLOY's own optional `wifiProvision` field (added 2026-09-14, wifi-provisioning-captive-
    portal.md) -- {selfProvision, allowReprovision} or None/absent. Computed editor-side by
    wifi-status.ts's computeWifiProvisionMarker() from the flow's own wifi_status node config, not
    authored directly -- an old editor that predates this feature simply never sends the key, which
    must degrade to "this feature is not in play for this flow," not a MessageDecodeError, same
    additive-field convention flowName/deployId already established here."""
    v = obj.get(key)
    if v is None:
        return None
    if not isinstance(v, dict):
        _fail(name, 'field "%s" must be a map or absent/None, got %r' % (key, type(v)))
    return {'selfProvision': _expect_optional_bool(v, 'selfProvision', name) or False, 'allowReprovision': _expect_optional_bool(v, 'allowReprovision', name) or False}

def _expect_optional_map(obj, key, name):
    """Any map, or absent/None -- FLOW_COMMIT's wifiProvision, whose own shape DEPLOY's validator decides."""
    v = obj.get(key)
    if v is None:
        return None
    if not isinstance(v, dict):
        _fail(name, 'field "%s" must be a map or absent/None, got %r' % (key, type(v)))
    return v

def _expect_optional_bytes(obj, key, name):
    """bytes, or absent/None -- FLOW_COMMIT's staticData (empty today)."""
    v = obj.get(key)
    if v is None:
        return None
    if not isinstance(v, (bytes, bytearray, memoryview)):
        _fail(name, 'field "%s" must be bytes or absent/None, got %r' % (key, type(v)))
    return v

def _expect_optional_string_map(obj, key, name):
    """{str: str} or absent/None (absent means {}) -- the dependency inventory (HELLO) and the
    dependencies a flow needs (DEPLOY). A sender predating flow dependencies never sends either."""
    v = obj.get(key)
    if v is None:
        return None
    if not isinstance(v, dict):
        _fail(name, 'field "%s" must be a map or absent/None, got %r' % (key, type(v)))
    out = {}
    for k, val in v.items():
        if not isinstance(k, str) or not isinstance(val, str):
            _fail(name, 'field "%s" must map strings to strings' % (key,))
        out[k] = val
    return out

def _validate_dep_put(obj, name):
    return {'name': _expect_string(obj, 'name', name), 'file': _expect_string(obj, 'file', name), 'offset': _expect_non_negative_int(obj, 'offset', name), 'total': _expect_non_negative_int(obj, 'total', name), 'data': _expect_bytes(obj, 'data', name)}

def _validate_dep_commit(obj, name):
    files = obj.get('files')
    if not isinstance(files, dict) or not files:
        _fail(name, 'field "files" must be a non-empty map of file name to size')
    out = {}
    for fname, size in files.items():
        if not isinstance(fname, str) or isinstance(size, bool) or (not isinstance(size, int)) or (size < 0):
            _fail(name, 'field "files" must map file names to sizes (non-negative integers)')
        out[fname] = size
    return {'name': _expect_string(obj, 'name', name), 'hash': _expect_string(obj, 'hash', name), 'files': out}

def _validate_flow_put(obj, name):
    return {'offset': _expect_non_negative_int(obj, 'offset', name), 'total': _expect_non_negative_int(obj, 'total', name), 'data': _expect_bytes(obj, 'data', name)}

def _validate_flow_commit(obj, name):
    fields = {'total': _expect_non_negative_int(obj, 'total', name), 'flowName': _expect_optional_string(obj, 'flowName', name), 'deployId': _expect_optional_string(obj, 'deployId', name), 'wifiProvision': _expect_optional_map(obj, 'wifiProvision', name), 'dependencies': _expect_optional_string_map(obj, 'dependencies', name), 'staticData': _expect_optional_bytes(obj, 'staticData', name)}
    return fields

def _validate_restart(obj, name):
    return {'hard': _expect_optional_bool(obj, 'hard', name) or False}

def _validate_set_board_settings(obj, name):
    return {'hostname': _expect_optional_string(obj, 'hostname', name), 'password': _expect_optional_string(obj, 'password', name), 'clearPassword': _expect_optional_bool(obj, 'clearPassword', name) or False}

def _validate_exec(obj, name):
    return {'code': _expect_string(obj, 'code', name)}

def _validate_stop_to_prompt(obj, name):
    return {}

def _validate_deploy(obj, name):
    return {'bytecode': _expect_bytes(obj, 'bytecode', name), 'staticData': _expect_bytes(obj, 'staticData', name), 'flowName': _expect_optional_string(obj, 'flowName', name), 'deployId': _expect_optional_string(obj, 'deployId', name), 'wifiProvision': _expect_optional_wifi_provision(obj, 'wifiProvision', name), 'dependencies': _expect_optional_string_map(obj, 'dependencies', name)}

def _validate_trigger(obj, name):
    return {'nodeId': _expect_string(obj, 'nodeId', name)}

def _validate_hello_request(obj, name):
    return {}
_VALIDATORS = {'DEPLOY': _validate_deploy, 'TRIGGER': _validate_trigger, 'HELLO_REQUEST': _validate_hello_request, 'EXEC': _validate_exec, 'STOP_TO_PROMPT': _validate_stop_to_prompt, 'SET_BOARD_SETTINGS': _validate_set_board_settings, 'DEP_PUT': _validate_dep_put, 'DEP_COMMIT': _validate_dep_commit, 'RESTART': _validate_restart, 'FLOW_PUT': _validate_flow_put, 'FLOW_COMMIT': _validate_flow_commit}