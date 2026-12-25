import sys
import deps_frozen
LIB_DIR = "/lib"
class DepError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message
def ensure_on_path(): pass
def inventory():
    t = deps_frozen.LIBS
    return {t[i]: t[i + 1] for i in range(0, len(t), 2)}
def put_chunk(name, *a):
    raise DepError("Unsupported", "%s isn't in this board's firmware image, and this board can't install libraries" % (name,))
def commit(name, *a): put_chunk(name)
def discard(files): pass
def missing(required):
    t = deps_frozen.LIBS
    out = []
    for name in sorted(required):
        for i in range(0, len(t), 2):
            if t[i] == name:
                if t[i + 1] != required[name]: out.append("%s in the firmware image is a different version" % (name,))
                break
        else: out.append("%s isn't in this board's firmware image" % (name,))
    return out
def forget_modules():
    t = deps_frozen.LIBS
    for i in range(0, len(t), 2):
        if t[i] in sys.modules: del sys.modules[t[i]]
def remove_unused(required): return []
