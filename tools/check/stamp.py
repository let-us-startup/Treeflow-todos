# Writes each element's line number into index.html (data-src-line), for the inspector: python3 tools/check/stamp.py public/index.html
import re,sys
f=sys.argv[1]; L=open(f).read().split('\n')
in_body=False; in_script=False
tag=re.compile(r'<([a-zA-Z][\w-]*)(?=[\s>/])([^>]*)>')
for i,line in enumerate(L):
    n=i+1
    if re.search(r'<(style|script)\b',line):
        L[i]=re.sub(r'data-src-line="\d+"',f'data-src-line="{n}"',line)
        if '<script' in line and '</script>' not in line: in_script=True
        continue
    if in_script:
        if '</script>' in line: in_script=False
        continue
    if '<body' in line: in_body=True; continue
    if not in_body: continue
    def rep(m):
        name,attrs=m.group(1),m.group(2)
        if 'data-src-line=' in attrs:
            return f'<{name}'+re.sub(r'data-src-line="\d+"',f'data-src-line="{n}"',attrs)+'>'
        return f'<{name} data-src-line="{n}"{attrs}>'
    L[i]=tag.sub(rep,line)
open(f,'w').write('\n'.join(L))
