
class Pin:
    IN=0;OUT=1;PULL_UP=2;IRQ_RISING=1;IRQ_FALLING=2;OPEN_DRAIN=3
    def __init__(s,*a,**k): s.v=0
    def value(s,*a):
        if a: s.v=a[0]
        return s.v
    def init(s,*a,**k): pass
    def irq(s,*a,**k): pass
class I2C:
    def __init__(s,*a,**k): pass
    def scan(s): return [0x76]
def unique_id(): return b"abcd"
def reset_cause(): return 0

def reset():
    raise SystemExit
