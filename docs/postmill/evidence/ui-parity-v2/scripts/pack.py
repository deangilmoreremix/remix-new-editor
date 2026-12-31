import json,os,sys,gzip,shutil
import numpy as np
from PIL import Image
R='/tmp/claude-0/s/590833020237/scratchpad/v2parity/out/'
E='/home/user/remix-new-editor/docs/postmill/evidence/ui-parity-v2/'
C=json.load(open(R+'ui2/final-classified.json'))
byk={r['key']:r for r in C}
def wp(im,path,q=68,maxh=3000):
    if im.height>maxh: im=im.crop((0,0,im.width,maxh))
    im.save(path,'WEBP',quality=q,method=6)
def overlay(key,tag):
    a=Image.open(R+'ui2/upstream/png/'+key+'.png').convert('RGB'); b=Image.open(R+'ui2/patched/png/'+key+'.png').convert('RGB')
    w,h=min(a.width,b.width),min(a.height,b.height)
    A=np.asarray(a)[:h,:w].astype(int);B=np.asarray(b)[:h,:w].astype(int)
    m=np.abs(A-B).max(axis=2)>12
    d=(np.asarray(b)[:h,:w]*0.35).astype(np.uint8); d[m]=[255,0,0]
    ims=[Image.fromarray(np.asarray(a)[:h,:w]),Image.fromarray(np.asarray(b)[:h,:w]),Image.fromarray(d)]
    W=sum(i.width for i in ims)+8; im=Image.new('RGB',(W,h),'white'); x=0
    for i in ims: im.paste(i,(x,0)); x+=i.width+4
    maxw=2400
    if im.width>maxw: im=im.resize((maxw,int(im.height*maxw/im.width)))
    wp(im,E+'diff-overlays/'+tag+'.webp',q=60,maxh=2400)
OV=[('i-composer-typed__desktop__dark','U3-composer-repeat-wrap-1440'),('i-composer-repeat-menu__desktop__dark','U3-composer-repeat-menu-1440'),
('i-cal-share-with-client__desktop__dark','U2-share-with-client-modal'),('r-share-calendar-parity-calendar-token__desktop__dark','D-calendar-share-public-page-0010'),
('r-agents__desktop__dark','U1-agents-thread-list-missing'),('i-add-channel__desktop__dark','D-add-channel-bluesky-only'),
('r-posts__desktop__dark','D-posts-calendar-week'),('i-cal-open-post__mobile__dark','D-post-detail-mobile-planned-pill'),
('r-dashboard__mobile__dark','D-dashboard-mobile-height-69px'),('r-settings__mobile__dark','D-settings-mobile-wrap'),
('i-designer-bulk-create__desktop__dark','D-bulk-create-output'),('i-bulk-import-posts__desktop__dark','D-bulk-import-posts'),
('r-settings-channels__desktop__dark','D-settings-channels-bluesky-only'),('i-user-security-sessions__desktop__dark','D-user-security-sessions'),
('r-analytics__desktop__dark','D-analytics-x-channel-hidden'),('r-auth-verify-email-parity-code__desktop__dark','D-verify-email'),
('i-composer-schedule-menu__desktop__dark','D-composer-schedule-menu'),('i-cal-pause-all__desktop__dark','D-pause-all-dialog'),('r-settings-autopost__mobile__dark','D-autopost-mobile')]
for k,t in OV:
    try: overlay(k,t)
    except Exception as e: print('ov fail',k,e)
# curated screenshots: pairs for key states
CUR=['r-dashboard','r-posts','r-agents','r-analytics','r-campaigns','r-files','r-brands','r-replies','r-settings','r-settings-channels','r-settings-developers','r-media','r-media-designer','r-billing','r-setup','r-auth','r-auth-login','r-auth-verify-email-parity-code','r-share-calendar-parity-calendar-token','r-share-campaign-parity-token','r-share-design-parity-share-token','r-user-me','i-cal-week','i-cal-month','i-cal-day','i-cal-list','i-cal-tour','i-cal-open-post','i-cal-filter-panel','i-cal-timezone','i-cal-pause-all','i-cal-share-with-client','i-composer','i-composer-typed','i-composer-repeat-menu','i-composer-schedule-menu','i-composer-hashtags','i-composer-text-style','i-composer-best-time','i-composer-ai-menu','i-bulk-import-posts','i-new-campaign','i-add-channel','i-add-channel-click-bluesky','i-create-new-menu','i-account-menu','i-notifications','i-agent-chat','i-agent-thread','i-settings-index','i-team-invite','i-developers-create-key','i-user-security-sessions','i-user-notification-prefs','i-analytics-channels','i-campaign-detail-tabs','i-inbox-needs-reply','i-files-list-view','i-files-open-item','i-designer-canvas','i-designer-bulk-create','i-designer-bulk-create-csv','i-brand-studio','i-billing-top']
n=0
for base in CUR:
    for vp in ('desktop','mobile'):
        for mode in ('dark','light'):
            key=f'{base}__{vp}__{mode}'
            if key not in byk or byk[key]['class']=='NOT_RENDERED': continue
            if mode=='light' and vp=='mobile': continue
            for t in ('upstream','patched'):
                f=R+f'ui2/{t}/png/{key}.png'
                if os.path.exists(f):
                    im=Image.open(f).convert('RGB')
                    if vp=='desktop' and im.width>1440: im=im.resize((1440,int(im.height*1440/im.width)))
                    wp(im,E+f'screenshots/{key}__{t}.webp',q=62,maxh=1800 if vp=='mobile' else 1400); n+=1
print('curated files',n)
