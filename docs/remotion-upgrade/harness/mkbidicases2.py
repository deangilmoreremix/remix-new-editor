"""Writes bidiprobe-cases2.json (final18): explicit embeddings / overrides / isolates, LRM / RLM, and mirrored math symbols, in left-to-right and right-to-left paragraphs."""
import json, os
LRE, RLE, PDF, LRO, RLO, LRI, RLI, FSI, PDI, LRM, RLM, ALM = '\u202A', '\u202B', '\u202C', '\u202D', '\u202E', '\u2066', '\u2067', '\u2068', '\u2069', '\u200E', '\u200F', '\u061C'
A = 'خدمة'
cases = [
 # embeddings
 f'a {RLE}(b){PDF} c', f'{A} {LRE}(abc){PDF} {A}', f'{A} {RLE}(x){PDF} {A}', f'a {RLE}{A} (b) c{PDF} d', f'{LRE}a (b){PDF}', f'{RLE}a (b){PDF}',
 f'{A} {LRE}{A} (b) [c]{PDF}', f'a {LRE}b {RLE}(c){PDF} d{PDF} e', f'{RLE}{LRE}(a){PDF}{PDF} {A}', f'a {RLE}<b>{PDF} c',
 # overrides
 f'a {RLO}(bc){PDF} d', f'a {RLO}b (c) d{PDF} e', f'{A} {LRO}({A}){PDF} {A}', f'{LRO}({A}) [x]{PDF}', f'{RLO}abc (1) 23{PDF}',
 f'a {RLO}[b]{PDF} {RLO}(c){PDF}', f'{A} {RLO}«a»{PDF}', f'a {LRO}{A} (b){PDF} c', f'{RLO}(a){LRO}(b){PDF}(c){PDF}', f'{RLO}x > y{PDF} z',
 # unterminated and stray
 f'a {RLO}(b) c', f'a {RLE}(b) c', f'{PDF}(a){PDF}', f'{A} {PDF}) a', f'a {RLO}{PDF}(b)',
 # isolates
 f'a {RLI}(b){PDI} c', f'{A} {LRI}(c){PDI} {A}', f'a {FSI}({A}){PDI} b', f'{A} {FSI}(abc){PDI} {A}', f'a {RLI}{LRI}(b){PDI}{PDI} c', f'{A} (b {RLI}c){PDI} d', f'a {LRI}{PDI}(b)', f'{RLI}(a) {A}{PDI}',
 # marks
 f'a {RLM}(b){RLM} c', f'{A} {LRM}(c){LRM} {A}', f'{A} (b){LRM} a', f'a {RLM}) b', f'a (b{RLM}) c', f'{A}{ALM}(1) a', f'{LRM}(a){RLM}', f'a {RLM}[b] {LRM}[c]',
 # math symbols
 f'{A} x ≤ y', f'a ≤ b {A}', f'{A} ∈ A {A}', f'{A} 1 ≥ 0', f'x ≥ y {A}', f'{A} (∑) a', f'{A} ∋ b', f'a ∠ b {A}', f'{A} a ⊂ b ⊃ c', f'{A} ≪ x ≫',
 f'{A} 5 < 6 > 3', f'{A} a ≠ b', f'{A} ±1 ≤ x', f'{RLO}a ≤ b{PDF} c', f'{LRO}{A} ≤ {A}{PDF}', f'{A} {RLE}x ∈ A{PDF}', f'∫ f ≈ {A}', f'{A} √x ≥ 0', f'⌈a⌉ {A}', f'{A} ⌊x⌋ ≤ y',
]
out = [{'text': t} for t in cases] + [{'text': t, 'rtl': True} for t in (f'a {RLE}(b){PDF} c', f'x ≤ y', f'a {LRO}(b){PDF}', f'{RLO}(a) [b]{PDF} c', 'a ≥ b', f'{LRI}(a){PDI} b')]
json.dump(out, open(os.path.join(os.path.dirname(__file__), 'bidiprobe-cases2.json'), 'w'), ensure_ascii=False, indent=0)
print(len(out))
