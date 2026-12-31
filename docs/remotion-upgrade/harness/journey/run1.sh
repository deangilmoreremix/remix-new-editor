#!/bin/bash
# run1.sh <aspect> <layer> <dragto|-> <tag>
cd "$(dirname "$0")"; E=../../evidence/stage2; A=$1; L=$2; D=$3; T=$4
[ "$D" = "-" ] && unset DRAGTO || export DRAGTO=$D
rm -rf $E/$T; BASE=http://127.0.0.1:5182 CHROMIUM_PATH=/opt/pw-browsers/chromium ASPECT=$A LAYER=$L timeout 900 node hl61-aspects.mjs ${CASE:-tidy} $E/$T > $E/$T.log 2>&1
S="Zeta one now, Zeta two today, Zeta three here, Zeta four tonight and Zeta five for a long, long line of words that wraps onto several lines"
W="Fast, friendly repairs Call us today Book this week"; [ $L = cta ] && W="$S"; [ $L = tagline ] && W="${S//Zeta/Omega}"
python3 ink-vs-step4.py $E/$T $W > $E/$T.ink.txt 2>&1
echo done $T >> $E/runs.txt
