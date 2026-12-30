#!/system/bin/sh
# Temporary: two fingers moving apart in the middle of the screen, as raw touches (runs on the emulator).
D=$1; e() { sendevent $D $1 $2 $3; }
put() { e 3 47 0; e 3 57 11; e 3 53 $1; e 3 54 $2; e 3 58 1024; e 3 48 5; e 3 47 1; e 3 57 12; e 3 53 $3; e 3 54 $4; e 3 58 1024; e 3 48 5; [ -n "$5" ] && e 1 330 1; e 0 0 0; }
put 14500 15000 18300 17500 down
i=1; while [ $i -le 12 ]; do put $((14500 - i * 700)) $((15000 - i * 450)) $((18300 + i * 700)) $((17500 + i * 450)); i=$((i + 1)); done
e 3 47 0; e 3 57 4294967295; e 3 47 1; e 3 57 4294967295; e 1 330 0; e 0 0 0
