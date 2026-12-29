# Turns on "localhost" in a fresh network namespace, so several emulators can run at the same time
import fcntl,socket,struct
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
fcntl.ioctl(s,0x8914,struct.pack('16sh14x',b'lo',0x1|0x40))
