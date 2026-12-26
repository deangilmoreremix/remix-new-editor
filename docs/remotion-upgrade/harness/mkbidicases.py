"""Writes bidiprobe-cases.json: strings where an unpaired mirrored character (or a pair) sits next to weak types (digits, separators, currency) in left-to-right and right-to-left paragraphs."""
import json, os
cases = [
 'Step 1) بدء العمل', 'Item 2) خدمات التدفئة', 'ab 12) cd', 'خدمة 1) abc', 'abc ) خدمة', 'خدمة ( abc', 'abc ( خدمة', 'خدمة ) abc', 'abc 1 ( خدمة', 'خدمة ١) abc', '١) خدمات', '1) خدمات', 'خدمات 1)', 'خدمات 1) abc', 'abc 1) خدمات',
 'שירות 1) abc', 'abc 1) שירות', 'a1) ב', 'ב1) a', 'ב 1 ) a', 'a 1 ) ב', 'ב ( 1', 'ב ) 1', 'a ) 1 ב', 'a ( 1 ב',
 'ب ( 12', 'ب 12 ) ب', 'ب 12 ( a', 'a 12 ( ب', 'a 12 ) ب', '$12) خدمات', 'خدمات $12 (a', 'خدمات +1) a', 'خدمات 1,2) a', 'a 1,2) ب', 'a 1-2) ب',
 'abc ) ب', 'abc ( ب', 'ب ( abc', 'ب ) abc', 'ب ) ب', 'ب ( ب', 'ب > a', 'a > ب', 'ب < a', 'a < ب', 'ب « a', 'a » ب', 'ب » a', 'a « ب',
 'ب ( a ) ب', 'ب [ a ] ب', '1) ب', '(1 ب', 'ب 1)', 'ب (1', ')ب', '(ب', 'ب)', 'ب(', ')a', '(a', 'a)', 'a(',
 'ب ) ( ب', 'a ) ( b', 'ب ] [ a', 'a ] [ ب',
 'ب a ) c', 'ب a ( c', 'ب aa 1 ) ب', 'ب 1 a ) ب', 'ب 1 a ( b',
 'ب ، ) a', 'a , ) ب', 'ب , ( a', 'a . ( ب', 'ب : ( a', 'ب ! ) a', 'a ! ( ب', 'ب - ) a', 'a - ( ب',
 '>ب', '<ب', 'ب>', 'ب<', 'a>ب', 'ب<a',
 'A(12) ب', 'ب A(12)', 'ب A (12) ب', 'ب 12 (A) ب', 'ب (12) A', 'ب (A12) ب', 'ב (12) ב', 'abc (12) ب',
 'ب 5) ب', 'ب ) 5 ب', 'a 5) 6 ب', 'ب 5 ( 6 a',
]
out = [{'text': t} for t in cases]
for t in ['Step 1) بدء', 'ab 12) cd', 'abc ) x', 'x 1 ( y']:
    out.append({'text': t, 'rtl': True})
json.dump(out, open(os.path.join(os.path.dirname(__file__), 'bidiprobe-cases.json'), 'w'), ensure_ascii=False, indent=0)
print(len(out))
