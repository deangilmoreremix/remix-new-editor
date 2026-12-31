import re
# reuse the downsell section renderer
src=open('/home/user/remix-new-editor/docs/vsl/downsell-pipeline/build.py').read()
exec(src.split('D={')[0]+'CSS='+src.split('\nCSS=')[1].split('for key in (sys.argv')[0])
d_={'clips':['M:40','M:24','M:38','M:9','M:30','M:25','I:98','M:19','M:35','M:11','M:12','M:36','M:22','M:10','M:23','M:27','M:34','M:26','M:39','M:29','M:32','M:37','I:104','M:138']}
md=open(R+'/docs/vsl/b1-bundle-webinar-script.md').read()
S_={}
for b in re.split(r'\n## ',md)[1:]:
    h=b.split('\n')[0]; S_[re.sub(r'^\d+\. ','',h)]=paras(b)
S_['Alternative ending for /monthly/']=[p for p in S_['Alternative ending for /monthly/'] if not p.startswith('Replaces the offer')]
li=lambda items,top=200,step=120,size=70:''.join(big(t,top+i*step,size) for i,t in enumerate(items))
pill_=pill
note=lambda items:'<div class="file" style="top:260px;font-size:60px">'+'<br>'.join(items)+'</div>'
price=li(['Create &amp; Personalize &nbsp;$47','Create &amp; Publish &nbsp;$77','Marketing &amp; Clients &nbsp;$197','AI Agent Studio &nbsp;$97','Editing &amp; Viral &nbsp;$127'],150,105,62)+big('= <em>$545</em>',700,130)
total=big('<s>$545</s>',170,150)+big('<em>$397</em>',360,330)+big('one time &middot; save $148',760,90)
def Q(p): return [pill(re.match(r'"[^"]*"',p)[0])]
NEW={
 'hook':('Hook: "write down one business"',[[note(['Business: ______________'])],[note(['Business: <em>your pick</em>','&#10003; a video with their name','&#10003; a page','&#10003; a follow-up'])]],1.1,True),
 'agenda':('Welcome and agenda',[[big('Recorded <em>training</em>')],[li(['1 &nbsp;Find &amp; personalize','2 &nbsp;Create','3 &nbsp;Reach &amp; sell','4 &nbsp;AI agents','5 &nbsp;Edit &amp; post'])],[big('Price, extras,<br><em>plain answers</em>')],[big('No promises.<br><em>Less making.</em>')]],1.08,True),
 'one':('One business, all five parts',[[note(['&#10003; Find them','&#10003; Make the video theirs','&#10003; Send it by name'])],[note(['&#10003; Follow up','&#10003; A short film','&#10003; Caption and schedule'])],[big('Start with<br><em>the video.</em>')]],1.08,True),
 'offer':('The offer',[[big('What it <em>costs</em>')],[price],[total],[big('Standard allowances',260,110)+big('No reseller or<br>white-label rights',480,100)],[big('Buy the part<br><em>you need.</em>')]],1.08,True),
 'qa':('Questions',None,1.08,False),
 'close':('Close',[[big('The name you<br><em>wrote down.</em>')],[big('Make them<br><em>something.</em>')],[big('Complete bundle',120,100)+total.replace('top:170px','top:260px').replace('top:360px','top:420px').replace('top:760px','top:800px'),big('Get it <em>below</em>',300,180)+'<div class="big" style="top:760px;font-size:40px">$397 one time &middot; Results vary and are not guaranteed</div>']],1.08,True),
 'monthly':('Alternative ending for /monthly/',[[big('<em>$49.97</em>',240,300)+big('a month &middot; four upgrades',640,90),big('Separately: $74.88 a month',450,90)],[big('Ends if you cancel',260,110)+big('Upgrades only',480,100),big('Get it <em>below</em>',300,180)+'<div class="big" style="top:760px;font-size:40px">Results vary and are not guaranteed</div>']],1.08,True),
}
PARTS=['Make it theirs','What they ask for next','Get it seen, and get paid','The AI agents','Finish it and ship it']
TITLE=['Part one: make it theirs','Part two: what they ask for next','Part three: get it seen, and get paid','Part four: the AI agents','Part five: finish it and ship it']
for i,(t,label) in enumerate(zip(TITLE,PARTS),1):
    NEW[f'p{i}']=(t,[[big(f'<em>Part {i}</em>',300,110)+big(label,480,110)]],1.08,True)
c=0
for name,(head,overs,speed,dim) in NEW.items():
    pp=S_[head]
    if name=='qa': overs=[Q(p) for p in pp]
    assert len(pp)==len(overs),(name,len(pp),len(overs))
    c+=section('b1',name,pp,overs,speed,dim,c)
