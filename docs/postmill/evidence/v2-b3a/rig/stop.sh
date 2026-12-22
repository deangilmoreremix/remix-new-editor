#!/bin/bash
# stops only the rig processes (by their rig ports); never touches anything else
for port in 6600 6601 6602 6603 6610 6690; do
  for pid in $(ss -ltnp 2>/dev/null | grep ":$port " | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u); do kill $pid 2>/dev/null; done
done
sleep 1
for port in 6600 6601 6602 6603 6610 6690; do
  for pid in $(ss -ltnp 2>/dev/null | grep ":$port " | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u); do kill -9 $pid 2>/dev/null; done
done
true
