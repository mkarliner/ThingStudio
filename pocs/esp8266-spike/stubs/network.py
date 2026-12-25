
STA_IF=0;AP_IF=1
STAT_IDLE=0;STAT_CONNECTING=1;STAT_GOT_IP=5;STAT_WRONG_PASSWORD=2;STAT_NO_AP_FOUND=3;STAT_CONNECT_FAIL=4
class WLAN:
    def __init__(s,i): pass
    def active(s,*a): return True
    def isconnected(s): return False
    def connect(s,*a): pass
    def disconnect(s): pass
    def status(s,*a): return 1
    def ifconfig(s): return ("0.0.0.0",)*4
    def config(s,*a,**k): return 0
def hostname(*a): return "x"
