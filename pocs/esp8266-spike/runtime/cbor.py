from errors import CBORDecodeError
try:
    import ustruct as struct
except ImportError:
    import struct
_MAJOR_UINT = 0
_MAJOR_NEGINT = 1
_MAJOR_BYTES = 2
_MAJOR_TEXT = 3
_MAJOR_MAP = 5
_MAJOR_SIMPLE = 7
_SIMPLE_FALSE = 20
_SIMPLE_TRUE = 21
_SIMPLE_DOUBLE = 27

def _encode_head(major, length):
    """One CBOR "head": major type + length/value, using the shortest valid
    encoding for `length` (RFC 8949's own minimal-encoding rule -- this is
    what makes this encoder's output byte-identical in shape to cborg's
    canonical encoding, even though nothing here re-implements cborg)."""
    prefix = major << 5
    if length < 24:
        return bytes([prefix | length])
    if length < 256:
        return bytes([prefix | 24, length])
    if length < 65536:
        return bytes([prefix | 25]) + struct.pack('>H', length)
    if length < 4294967296:
        return bytes([prefix | 26]) + struct.pack('>I', length)
    return bytes([prefix | 27]) + struct.pack('>Q', length)

def _need(data, offset, n, what):
    if offset + n > len(data):
        raise CBORDecodeError('truncated CBOR while reading %s (need %d bytes at offset %d, have %d)' % (what, n, offset, len(data)))

def _decode_head(data, offset):
    """Returns (major, length_or_value, new_offset). Raises CBORDecodeError
    on truncation or an unsupported additional-info value (indefinite
    length, reserved values) -- never lets a bad head silently produce a
    wrong length."""
    _need(data, offset, 1, 'a CBOR head byte')
    first = data[offset]
    major = first >> 5
    info = first & 31
    offset += 1
    if major == _MAJOR_SIMPLE:
        if info == 24:
            _need(data, offset, 1, 'a 1-byte simple value')
            return (major, data[offset], offset + 1)
        if info >= 28:
            raise CBORDecodeError('unsupported CBOR additional-info value %d (indefinite-length/reserved items not supported)' % (info,))
        return (major, info, offset)
    if info < 24:
        return (major, info, offset)
    if info == 24:
        _need(data, offset, 1, 'a 1-byte length')
        return (major, data[offset], offset + 1)
    if info == 25:
        _need(data, offset, 2, 'a 2-byte length')
        n, = struct.unpack('>H', data[offset:offset + 2])
        return (major, n, offset + 2)
    if info == 26:
        _need(data, offset, 4, 'a 4-byte length')
        n, = struct.unpack('>I', data[offset:offset + 4])
        return (major, n, offset + 4)
    if info == 27:
        _need(data, offset, 8, 'an 8-byte length')
        n, = struct.unpack('>Q', data[offset:offset + 8])
        return (major, n, offset + 8)
    raise CBORDecodeError('unsupported CBOR additional-info value %d (indefinite-length/reserved items not supported)' % (info,))

def _decode_value(data, offset):
    major, length, offset = _decode_head(data, offset)
    if major == _MAJOR_UINT:
        return (length, offset)
    if major == _MAJOR_NEGINT:
        return (-1 - length, offset)
    if major == _MAJOR_BYTES:
        _need(data, offset, length, 'a byte string body')
        return (data[offset:offset + length], offset + length)
    if major == _MAJOR_TEXT:
        _need(data, offset, length, 'a text string body')
        raw = bytes(data[offset:offset + length])
        try:
            return (raw.decode('utf-8'), offset + length)
        except Exception as e:
            raise CBORDecodeError('invalid UTF-8 in CBOR text string: %r' % (e,))
    if major == _MAJOR_MAP:
        result = {}
        for _ in range(length):
            key, offset = _decode_value(data, offset)
            if not isinstance(key, str):
                raise CBORDecodeError('CBOR map key must be a text string, got %r' % (type(key),))
            val, offset = _decode_value(data, offset)
            result[key] = val
        return (result, offset)
    if major == _MAJOR_SIMPLE:
        if length == _SIMPLE_FALSE:
            return (False, offset)
        if length == _SIMPLE_TRUE:
            return (True, offset)
        if length == _SIMPLE_DOUBLE:
            _need(data, offset, 8, 'a double-precision float body')
            v, = struct.unpack('>d', data[offset:offset + 8])
            return (v, offset + 8)
        raise CBORDecodeError('unsupported CBOR simple/float value (major 7, additional info %d)' % (length,))
    raise CBORDecodeError('unsupported CBOR major type %d -- this protocol only uses maps, ints, strings, bytes, and bool/double' % (major,))

def decode(data):
    """Decode CBOR bytes to one Python value. Requires the buffer to be
    exactly one top-level value with no trailing bytes -- matches how
    codec.ts's decodeMessageBody uses cborg (whole message body, one CBOR
    value, no framing bytes mixed in). Raises CBORDecodeError, never lets
    a raw exception escape, on anything malformed."""
    if not isinstance(data, (bytes, bytearray, memoryview)):
        raise CBORDecodeError('cbor.decode expects bytes, got %r' % (type(data),))
    try:
        value, offset = _decode_value(data, 0)
    except CBORDecodeError:
        raise
    except Exception as e:
        raise CBORDecodeError('malformed CBOR: %r' % (e,))
    if offset != len(data):
        raise CBORDecodeError('trailing bytes after decoded CBOR value (%d unread of %d)' % (len(data) - offset, len(data)))
    return value
def encode(value, out=None):
    if out is None:
        out = bytearray()
    if isinstance(value, bool):
        out.append(0xf5 if value else 0xf4)
    elif isinstance(value, int):
        out.extend(_encode_head(_MAJOR_UINT, value) if value >= 0 else _encode_head(_MAJOR_NEGINT, -1 - value))
    elif isinstance(value, float):
        out.append(0xfb)
        out.extend(struct.pack(">d", value))
    elif isinstance(value, str):
        data = value.encode()
        out.extend(_encode_head(_MAJOR_TEXT, len(data)))
        out.extend(data)
    elif isinstance(value, (bytes, bytearray)):
        out.extend(_encode_head(_MAJOR_BYTES, len(value)))
        out.extend(value)
    elif isinstance(value, dict):
        n = 0
        for v in value.values():
            n += v is not None
        out.extend(_encode_head(_MAJOR_MAP, n))
        for k, v in value.items():
            if v is not None:
                encode(k, out)
                encode(v, out)
    else:
        raise TypeError("cbor.encode: unsupported value type %r" % (type(value),))
    return out
