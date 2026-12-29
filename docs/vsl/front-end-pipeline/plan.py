# Per paragraph of docs/vsl/v1-front-end-script.md (sections 1-11): shots and on-screen headlines.
# P:name@start personalized example | A:clip@start academy lesson example | T:tour@start app screen
# C:name caption look | D:n design look | L:file@start landing video
P=lambda *a:list(a)
PLAN={
(1,0):(P('A:emma-clip@0','A:focus-loop-clip@0','A:faceless-clip@0','A:avatar-agency-suite-clip@0','T:templates@0','A:emma-cafe-motion@1'),['Write. Design. Caption. Resize.','Repeat.']),
(1,1):(P('D:9','D:13','A:gripmount-hook-clip@0','A:emma-clip@2'),['Could this be<br><em>anybody\'s</em> video?']),
(1,2):(P('A:agency-pitch-clip@0','A:batch-suite-clip@0','A:avatar-sponsor-clip@0','A:faceless-niche-intro@0'),['The same pitch<br><em>to everybody.</em>']),
(1,3):(P('A:emma-cafe-motion@0','A:coffee-motion@0','A:focus-loop-clip@2','A:living-room-staging-motion@0'),['Your competitor posts.<br><em>You don\'t.</em>']),
(1,4):(P('P:ringside-fitness@2','P:bloom-room-florist@2','P:apex-motors@2'),['Business in.<br><em>Finished video out.</em>']),
(1,5):(P('A:gripmount-ad2-problem-first@0','P:early-bird-coffee@2','P:brightsmile-dental@2','A:gripmount-ad3-pov@0','P:lagoon-kayak@2'),['It felt like it was<br><em>talking to you.</em>']),
(2,0):(P('T:lead-finder@20','T:find-my-brand@38','T:personalizer@46','P:morning-ritual-cafe@2','P:flour-and-hearth@3','P:lash-loft@2'),['Create &amp;<br><em>Personalize</em>','Find · Brand · Personalize<br><em>Caption · Send</em>']),
(2,1):(P('P:harbor-and-main@2','P:stillwater-yoga@2','P:keystone-realty@2'),['Start with a video<br><em>that already works.</em>']),
(2,2):(P('P:morning-ritual-cafe@0','P:morning-ritual-cafe@4','P:sharp-and-co-barbers@0'),['Same footage.<br><em>Different message.</em>']),
(2,3):(P('P:summit-air@2','P:gloss-and-glow@2'),['The button<br><em>is below.</em>']),
(3,0):(P('T:lead-finder@18','T:lead-finder@26','T:lead-finder@36','T:lead-finder@44'),['Who is it <em>for?</em>']),
(3,1):(P('T:lead-finder@77.5','P:berry-bliss@3','T:lead-finder@84'),['New · Contacted<br><em>Converted</em>']),
(3,2):(P('T:find-my-brand@18','T:find-my-brand@23','T:find-my-brand@54','T:find-my-brand@59'),['Logo. Colors. Images.<br><em>Brought back for you.</em>']),
(3,3):(P('P:early-bird-coffee@1','P:noir-atelier@2','P:ironside-moto@2'),['Show up with<br><em>their brand.</em>']),
(3,4):(P('P:berry-bliss@2','P:sharp-and-co-barbers@2','P:brightsmile-dental@2','P:ringside-fitness@2','P:greenroot-garden@2','P:keystone-realty@3','P:apex-motors@2'),['Restaurants. Salons. Dentists.','Gyms. Trades. Agents.','<em>You</em> set the price.']),
(3,5):(P('A:avatar-agency-suite-clip@0','P:flour-and-hearth@1','A:emma-cafe-motion@2','P:morning-ritual-cafe@2','P:clear-skin-clinic@2'),['"We make videos,<br>interested?"','"I made this <em>for you.</em>"']),
(3,6):(P('T:find-my-brand@38','T:find-my-brand@46','P:trailhead-outfitters@2'),['Works on<br><em>your own</em> business.']),
(4,0):(P('T:personalizer@46','T:personalizer@54','T:personalizer@60','P:maya-bridal-artistry@2'),['1 · Find your business','2 · Choose your video','3 · Personalize','4 · Preview and approve']),
(4,1):(P('T:personalizer@60','P:skyline-stays@2'),['Nothing goes out<br><em>unseen.</em>']),
(4,2):(P('P:9x16','T:personalizer@12','T:personalizer@18','P:wanderwell-travel@2','P:lumen-perfumery@2'),['Tall · Square · Wide','Fonts and <em>tone of voice</em>']),
(4,3):(P('P:thrilltrail-park@2','P:cliffside-estates@2','P:southpaw-boxing@2','P:easel-and-oak@2'),['One client becomes<br><em>a campaign.</em>']),
(4,4):(P('P:baseline-tennis@2','P:deepblue-whale-tours@2'),['"I made <em>you</em> a video."']),
(4,5):(P('T:lead-finder@40','T:find-my-brand@44','T:personalizer@46','T:personalizer@54','A:coffee-motion@0','P:morning-ritual-cafe@1','P:morning-ritual-cafe@3'),['Worked example:<br><em>a café nearby</em>','Find · Brand · Choose','Write their headline']),
(4,6):(P('T:personalizer@60','T:personalizer@12','P:morning-ritual-cafe@4'),['Preview. Fix.<br><em>Download.</em>']),
(4,7):(P('P:morning-ritual-cafe@2','P:flour-and-hearth@2','P:flour-and-hearth@5'),['Next week:<br><em>the bakery.</em>']),
(4,8):(P('P:flour-and-hearth@3','T:personalizer@54','A:emma-cafe-motion@1'),['Attach it. Post it.<br><em>Show it.</em>']),
(4,9):(P('P:flour-and-hearth@2','P:morning-ritual-cafe@2'),['The steps don\'t change.<br><em>Only the business.</em>']),
(5,0):(P('C:0','C:1','C:2','C:3','C:4','C:5'),['Sound off?<br><em>Caption it.</em>','<em>32</em> caption looks']),
(5,1):(P('C:6','C:7','C:8'),['Translate and<br><em>keep the timing.</em>']),
(5,2):(P('C:9','A:voice-studio-clip@0','A:dubbing-studio-clip@0'),['<em>Smart Speech</em>']),
(5,3):(P('C:10','C:11','C:12','P:pitchperfect-video@2','C:13'),['Your message survives<br><em>a muted phone.</em>']),
(6,0):(P('D:7','D:8','D:11','D:13','D:16','D:19','D:23'),['689 animated designs','159 full-screen scenes']),
(6,1):(P('D:26','D:39','T:templates@18','T:templates@30'),['Ready-made<br><em>templates.</em>']),
(6,2):(P('D:43','D:49','D:51','D:53','D:54','D:9'),['64 transitions','131 animated headlines','One clear<br><em>instruction.</em>']),
(7,0):(P('A:astronaut-clip@0','A:perfume-motion@0'),['Smart Video<br><em>Academy</em>']),
(7,1):(P('A:gripmount-hook-clip@0','A:astronaut-intro-clip@0','A:faceless-clip@1','A:coffee-motion@1','A:bedroom-staging-motion@0','A:headshot-transformation-motion@0','T:academy@20','A:linen-shirt-motion@0'),['Video ads','AI filmmaking','Faceless channels','Product photography','Real estate staging','Headshots']),
(7,2):(P('T:academy@32','T:academy@62','T:academy@73'),['<em>Learn · See · Create</em>']),
(7,3):(P('T:academy@20','A:gripmount-ad2-problem-first@0','A:gripmount-ad3-pov@0','T:academy@73'),['From "where do I start?"<br>to <em>a plan.</em>']),
(7,4):(P('T:academy@22','T:academy@34'),['Pick up where<br><em>you left off.</em>']),
(7,5):(P('A:storyboard-anim-clip@0','A:linen-shirt-motion@1'),['Webinars and<br><em>walkthroughs.</em>']),
(8,0):(P('T:library@12','T:library@30','T:library@55','T:library@78'),['Your <em>library</em>','Smart Vid<br><em>Downloader</em>']),
(8,1):(P('T:library@42','A:batch-suite-clip@0'),['A head start<br><em>on the next one.</em>']),
(9,0):(P('T:personalizer@54','T:lead-finder@36','T:find-my-brand@44','C:2','D:13','T:templates@18','T:library@30','T:academy@32'),['Personalizer','Lead Finder','Find My Brand','Captions · 32 styles','Smart Speech','Design library','Templates','SmartVidDownloader','Content library','Academy + webinars']),
(9,1):(P('A:focus-loop-clip@0','A:batch-suite-clip@0'),['What is an afternoon<br><em>worth to you?</em>']),
(9,2):(P('T:lead-finder@26','T:find-my-brand@23','T:personalizer@12','C:4','T:library@12'),['All side by side.']),
(9,3):(P('P:early-bird-coffee@3','P:apex-motors@2','P:bloom-room-florist@2'),['<em>$47</em><br>one time']),
(9,4):(P('P:morning-ritual-cafe@2','P:flour-and-hearth@3','P:lash-loft@3'),['Was it worth<br><em>$47?</em>']),
(9,5):(P('P:brightsmile-dental@2'),['Click the button<br><em>below.</em>']),
(10,0):(P('T:personalizer@54','T:personalizer@12'),['"I\'m not a<br>video editor."']),
(10,1):(P('P:early-bird-coffee@1','P:ringside-fitness@2','P:bloom-room-florist@3'),['"Will it look<br>like a template?"']),
(10,2):(P('A:avatar-agency-suite-clip@0','A:avatar-studio-clip@0','P:sharp-and-co-barbers@2','P:stillwater-yoga@2','A:emma-clip@1'),['"Who is this for?"']),
(10,3):(P('T:library@12','T:templates@0'),['"Do I have to buy<br>the upgrades?" <em>No.</em>']),
(10,4):(P('A:emma-cafe-motion@0'),['"I already own<br>SmartVideo AI."']),
(10,5):(P('P:pitchperfect-video@2','A:agency-pitch-clip@0','P:harbor-and-main@2'),['"Will it get me<br>clients?"']),
(11,0):(P('A:focus-loop-clip@0','D:9','A:faceless-clip@0'),['The old way?']),
(11,1):(P('P:ringside-fitness@2','P:brightsmile-dental@2','P:bloom-room-florist@2','P:apex-motors@2'),['Or send something<br><em>today.</em>']),
(11,2):(P('A:emma-cafe-motion@0','A:coffee-motion@0','P:early-bird-coffee@2','P:early-bird-coffee@4'),['Tomorrow morning.','<em>Their name</em><br>on the screen.']),
(11,3):(P('P:morning-ritual-cafe@2','P:morning-ritual-cafe@4'),['Create &amp; Personalize<br><em>$47 one time</em>','<em>Get it below</em>']),
}
TITLES={1:'The problem',2:'The new way',3:'Walk in with their video',4:'Make it theirs',5:'Sound off? No problem',6:'Make it look designed',7:'The Academy',8:'More in the box',9:'What you get',10:'Your questions',11:'Your move'}
# feature walls: after which section's narration they appear -> audit headings
WALLS={3:['Lead Finder','Find My Brand'],4:['Personalizer'],6:['Templates'],7:['Academy'],8:['Library','SmartVidDownloader']}

PLAN[(5,0)]=(P('C:0','P:maya-bridal-artistry@2','C:2','P:southpaw-boxing@2','C:4','A:gripmount-hook-clip@0'),PLAN[(5,0)][1])
PLAN[(5,1)]=(P('P:wanderwell-travel@2','C:7','P:lumi-lash-bar@2'),PLAN[(5,1)][1])
PLAN[(5,3)]=(P('P:pitchperfect-video@2','C:11','A:gripmount-ad2-problem-first@1','P:tabletry@2','C:13'),PLAN[(5,3)][1])
PLAN[(6,0)]=(P('D:7','P:brightpost-social@2','D:11','P:nightrun-garage@2','D:16','P:retouch-lab@2','D:23'),PLAN[(6,0)][1])
PLAN[(6,1)]=(P('D:26','T:templates@18','P:rouge-boutique@2','T:templates@30'),PLAN[(6,1)][1])
PLAN[(6,2)]=(P('P:castline-talent@2','D:49','A:perfume-motion@0','D:53','P:dashside-delivery@2','D:54'),PLAN[(6,2)][1])
PLAN[(9,0)]=(P('T:personalizer@54','T:lead-finder@36','T:find-my-brand@44','C:2','A:voice-studio-clip@0','D:13','T:templates@18','T:library@30','T:academy@32'),PLAN[(9,0)][1])
PLAN[(11,0)]=(P('A:faceless-clip@0','A:agency-pitch-clip@1','A:gripmount-ad2-problem-first@2','A:focus-loop-clip@0'),PLAN[(11,0)][1])

# muapi b-roll: M:id = owner's muapi video, I:id = owner's muapi image
def _m(k,*shots): PLAN[k]=(tuple(shots),PLAN[k][1])
_m((1,0),'M:39','M:38','M:24','M:25','M:22','M:33')
_m((1,1),'D:9','M:37','M:10','M:7','D:13')
_m((1,2),'M:30','M:27','M:9','M:6' if False else 'M:23','M:39')
_m((1,3),'M:23','M:26','M:32','M:40','I:98')
_m((1,4),'P:ringside-fitness@2','M:29','P:bloom-room-florist@2','M:36','P:apex-motors@2')
_m((1,5),'M:29','P:early-bird-coffee@2','M:138','M:34','M:12','P:lagoon-kayak@2')
_m((2,0),'T:lead-finder@20','I:98','T:find-my-brand@38','M:32','T:personalizer@46','P:morning-ritual-cafe@2','M:35','P:flour-and-hearth@3')
_m((3,0),'T:lead-finder@18','M:35','T:lead-finder@26','I:412','T:lead-finder@36','T:lead-finder@44')
_m((3,3),'P:early-bird-coffee@1','I:72','P:noir-atelier@2','I:86','P:ironside-moto@2','I:104')
_m((3,4),'M:36','I:251','M:32','P:sharp-and-co-barbers@2','M:35','M:26','I:98','P:ringside-fitness@2','M:40','I:412')
_m((3,5),'M:27','M:9','P:flour-and-hearth@1','M:19','P:morning-ritual-cafe@2','M:34')
_m((3,6),'T:find-my-brand@38','M:12','T:find-my-brand@46','I:98')
_m((4,2),'I:83','T:personalizer@12','I:113','T:personalizer@18','P:wanderwell-travel@2','I:106')
_m((4,3),'I:74','P:thrilltrail-park@2','I:79','P:southpaw-boxing@2','I:92','P:easel-and-oak@2')
_m((4,4),'M:19','P:baseline-tennis@2','M:17')
_m((4,5),'T:lead-finder@40','M:40','T:find-my-brand@44','M:29','T:personalizer@46','M:32','P:morning-ritual-cafe@1','T:personalizer@54','P:morning-ritual-cafe@3')
_m((4,8),'M:19','T:personalizer@54','M:34')
_m((4,9),'M:36','P:flour-and-hearth@2','M:26')
_m((5,2),'C:9','M:11','I:121','C:12')
_m((5,3),'M:34','C:11','M:29','P:tabletry@2','C:13','M:138')
_m((6,0),'D:7','I:86','D:11','M:53','D:16','I:254','D:23','I:255')
_m((6,1),'D:26','I:91','T:templates@18','M:62','T:templates@30','I:264')
_m((6,2),'M:18','D:49','M:20','D:53','M:65','I:84','D:54')
_m((7,0),'M:89','M:156')
_m((7,1),'A:gripmount-hook-clip@0','M:190','M:65','M:187','A:bedroom-staging-motion@0','I:82','T:academy@20','M:191')
_m((7,5),'M:190','I:257','M:60')
_m((8,1),'T:library@42','I:121','I:108','I:260')
_m((9,1),'M:23','M:7','M:10')
_m((10,0),'T:personalizer@54','M:26','T:personalizer@12')
_m((10,1),'P:early-bird-coffee@1','M:53','P:ringside-fitness@2','I:92')
_m((10,2),'I:71','M:32','I:82','M:35','I:251','M:36','I:114')
_m((10,4),'M:138','M:29')
_m((10,5),'M:19','M:34','P:harbor-and-main@2','M:40')
_m((11,0),'M:10','M:23','M:37','M:7')
_m((11,2),'M:40','M:29','P:early-bird-coffee@2','I:98')
