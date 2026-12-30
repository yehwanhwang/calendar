# 에뮬레이터에서 앱을 실제로 돌려 본다(임시 검사)
import json, os, re, subprocess, sys, time, uuid, datetime, urllib.request, traceback
PKG='com.vizney.calendar'; ACT=PKG+'/.MainActivity'; API='http://localhost:8787/api'
OUT='shots'; os.makedirs(OUT,exist_ok=True); LOG=open(OUT+'/result.txt','w'); n=0
def say(*a):
    print(*a,flush=True); print(*a,file=LOG,flush=True)
def sh(*a,t=60):
    r=subprocess.run(['adb','shell',*a],capture_output=True,text=True,timeout=t); return r.stdout+r.stderr
def ok(name,c,extra=''): say(('PASS ' if c else 'FAIL ')+name,extra if not c else '')
def shot(name):
    global n; n+=1
    b=subprocess.run(['adb','exec-out','screencap','-p'],capture_output=True).stdout
    open(f'{OUT}/{n:02d}-{name}.png','wb').write(b)
def api(fn,p=None,token=None):
    r=urllib.request.Request(API,data=json.dumps({'fn':fn,'p':p or {},'token':token}).encode(),headers={'Content-Type':'text/plain'})
    d=json.load(urllib.request.urlopen(r))
    if not d['ok']: raise Exception(fn+' '+d['error'])
    return d['data']
def dump():
    for _ in range(4):
        sh('uiautomator','dump','/sdcard/u.xml'); x=sh('cat','/sdcard/u.xml')
        if '<hierarchy' in x: break
        time.sleep(1)
    out=[]
    for m in re.finditer(r'<node [^>]*>',x):
        g=lambda k:(re.search(rf' {k}="([^"]*)"',m[0]) or [0,''])[1]
        b=list(map(int,re.findall(r'\d+',g('bounds'))))
        if len(b)==4: out.append((g('text'),g('content-desc'),b))
    return out
def texts(): return ' | '.join(t or d for t,d,_ in dump() if t or d)
def find(s,exact=False,last=False):
    hit=[b for t,d,b in dump() if ((s in (t,d)) if exact else (s in t or s in d))]
    return (hit[-1] if last else hit[0]) if hit else None
def wait(s,sec=15,exact=False):
    e=time.time()+sec
    while time.time()<e:
        b=find(s,exact)
        if b: return b
        time.sleep(.7)
def tap(s,sec=10,exact=False,last=False):
    b=wait(s,sec,exact)
    if last: b=find(s,exact,True)
    if not b: ok('누를 것: '+s,False,texts()[:600]); return False
    sh('input','tap',str((b[0]+b[2])//2),str((b[1]+b[3])//2)); time.sleep(1.2); return True
def scroll(): sh('input','swipe','500','1500','500','700','300'); time.sleep(.8)
def open_(url): sh(f"am start -n {ACT} --es url '{url}'"); time.sleep(2)
def back(): sh('input','keyevent','4'); time.sleep(1.2)
def typ(s): sh('input','text',s); time.sleep(.8)
def launch(): sh('monkey','-p',PKG,'-c','android.intent.category.LAUNCHER','1'); time.sleep(3)
def crash():
    l=subprocess.run(['adb','logcat','-d','-b','crash'],capture_output=True,text=True).stdout
    return l if PKG in l else ''
def step(f):
    try: f()
    except Exception: say('FAIL '+f.__name__,traceback.format_exc()[-900:])
    c=crash()
    if c: say('CRASH in '+f.__name__+'\n'+c[-5000:]); subprocess.run(['adb','logcat','-b','crash','-c'])

today=(datetime.datetime.utcnow()+datetime.timedelta(hours=9)).date(); day=lambda k:str(today+datetime.timedelta(days=k))
subprocess.run(['adb','root']); time.sleep(3); subprocess.run(['adb','wait-for-device'])
sh('setprop','persist.sys.timezone','Asia/Seoul'); sh('settings','put','system','accelerometer_rotation','0')
for k in ['window_animation_scale','transition_animation_scale','animator_duration_scale']: sh('settings','put','global',k,'0')
print(subprocess.run(['adb','install','-r',sys.argv[1]],capture_output=True,text=True))
sh('pm','grant',PKG,'android.permission.POST_NOTIFICATIONS')

def first():
    launch(); ok('처음 화면',bool(wait('카카오',20)),texts()[:300]); shot('first')
    tap('카카오'); time.sleep(6); shot('kakao')
    c=crash(); ok('카카오 로그인 창에서 꺼지지 않음',not c,c[-1500:])
step(first)
sh('am','force-stop',PKG)
s=api('loginKakaoToken',{'accessToken':'at-u1'}); T=s['token']; U=s['user']
api('createCouple',{'name':'지우'},T)
ex=lambda: api('exportData',{},T)
evs=lambda: {e['title']:e for e in (ex().get('events') or ex().get('data',{}).get('events'))}
cat=[c for c in (ex().get('categories') or ex()['data']['categories']) if not c.get('todo') and c.get('kind')!='todo'][0]['id']
def ev(title,d,**k):
    e=dict(id=str(uuid.uuid4()),title=title,categoryId=cat,startDate=d,endDate=d,startTime=None,endTime=None,repeat='none',repeatDays=[],lunarMonth=None,lunarDay=None,lunarLeap=False,isAnniversary=False,memo='',checklist=[]); e.update(k)
    api('saveEvent',{'event':e,'base':None},T); return e
weekly=ev('Yoga',str(today),startTime='19:00',endTime='20:00',repeat='weekly',repeatDays=[(today.weekday()+1)%7],place='Seoul Forest')
ev('Trip',day(1),endDate=day(3),memo='memo',checklist=[{'id':str(uuid.uuid4()),'text':'charger','done':False}])
sess=json.dumps({'token':T,'userId':U['id'],'name':'지우'},ensure_ascii=False).replace('"','&quot;')
open('couple.xml','w').write(f"<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n<string name=\"session\">{sess}</string>\n</map>\n")
subprocess.run(['adb','push','couple.xml','/data/local/tmp/couple.xml'])
uid=re.search(r'\d+',sh('stat','-c','%u',f'/data/data/{PKG}'))[0]
sh(f'mkdir -p /data/data/{PKG}/shared_prefs && cp /data/local/tmp/couple.xml /data/data/{PKG}/shared_prefs/couple.xml && chown -R {uid}:{uid} /data/data/{PKG}/shared_prefs && restorecon -R /data/data/{PKG}')

def home():
    launch(); ok('달력이 열림',bool(wait('월',20)),texts()[:300]); time.sleep(3); shot('calendar')
step(home)
def keep():
    open_('./#/new?d='+day(2)); wait('제목'); tap('제목'); typ('Meeting'); shot('editor')
    sh('cmd','window','user-rotation','lock','1'); time.sleep(3); say('회전: '+sh('dumpsys','window','displays').split('cur=')[1][:12]); shot('editor-land')
    ok('눕혀도 쓰던 글이 남음',bool(find('Meeting')),texts()[:300])
    sh('cmd','window','user-rotation','lock','0'); time.sleep(2)
    sh('cmd','uimode','night','yes'); time.sleep(2.5); ok('다크로 바뀌어도 남음',bool(find('Meeting')),texts()[:300]); shot('editor-dark')
    sh('cmd','uimode','night','no'); time.sleep(2)
    sh('input','keyevent','3'); time.sleep(2); p0=sh('pidof',PKG).strip(); sh('am','kill',PKG); time.sleep(1.5); p1=sh('pidof',PKG).strip()
    ok('앱이 내려감',bool(p0) and not p1,f'{p0} {p1}')
    launch(); time.sleep(2); ok('폰이 앱을 내려도 쓰던 글이 돌아옴',bool(wait('Meeting',15)),texts()[:400]); shot('editor-restored')
step(keep)
def guard():
    back()
    if not find('버리기'): back()
    ok('나갈 때 묻기',bool(find('버리기')),texts()[:300]); shot('leave'); tap('계속 쓰기')
    ok('계속 쓰면 그대로',bool(find('Meeting')),texts()[:300])
step(guard)
def fields():
    for _ in range(3):
        if find('미리 알림'): break
        scroll()
    tap('미리 알림'); shot('remind-choice'); tap('하루 전')
    tap('매주'); time.sleep(.5); shot('repeat'); tap('격주'); shot('editor-fields')
    tap('저장',exact=True); time.sleep(3); e=evs().get('Meeting'); ok('저장됨',bool(e),str(list(evs())))
    if e: ok('미리 알림·격주 값',e.get('remind')==1440 and e.get('repeatEvery')==2,json.dumps(e,ensure_ascii=False)[:600])
    shot('after-save')
def repeat():
    open_(f"./#/event/{weekly['id']}?d={day(7)}"); ok('일정 방',bool(wait('Yoga')),texts()[:300]); time.sleep(1); shot('room')
    tap('편집'); time.sleep(1); shot('edit-scope'); tap('이 날만'); time.sleep(1.5); shot('edit-one'); say('편집 화면: '+texts()[:300]); back()
    if find('버리기'): tap('버리기')
    if not find('Yoga'): open_(f"./#/event/{weekly['id']}?d={day(7)}")
    tap('삭제'); shot('delete-scope'); tap('이 날만'); time.sleep(10); say('지운 뒤: '+texts()[:200]); shot('deleted-one')
    e=evs().get('Yoga'); ok('이 날만 빠짐',bool(e) and e.get('skipDates')==[day(7)],str(e)[:400])
def offline():
    back(); tap('버리기'); open_('./#/'); urllib.request.urlopen('http://localhost:8787/__down?on=1').read()
    open_('./#/new?d='+day(4)); wait('제목'); tap('제목'); typ('Offline'); 
    if not find('저장',True): back()
    tap('저장',exact=True); shot('offline-a'); time.sleep(2); shot('offline-b'); time.sleep(3); shot('offline'); say('끊긴 채: '+texts()[:300])
    sh('input','keyevent','3'); time.sleep(1); sh('am','force-stop',PKG); time.sleep(1)
    urllib.request.urlopen('http://localhost:8787/__down?on=0').read(); ok('아직 서버에 없음','Offline' not in evs())
    launch(); time.sleep(8); ok('연결되면 이어서 보냄','Offline' in evs(),str(list(evs()))); shot('online')
step(offline)
def tabs():
    for u,name,w in [('./#/diary','diary','일기'),('./#/memo','memo','메모'),('./#/activity','talk','대화'),('./#/anniversary','anniversary',''),('./#/day?d='+day(1),'day','Trip'),('./#/late','late','지난 할 일'),('./#/todo','todo','할 일')]:
        open_(u); time.sleep(1.5); shot(name); ok('화면 '+name,not w or bool(wait(w)),texts()[:300])
    back(); back(); open_('./#/')
    tap('검색'); typ('seoul'); time.sleep(1.5); shot('search'); ok('장소로 찾기',bool(find('Yoga')),texts()[:300]); back(); back()
    open_('./#/memo'); tap('설정'); time.sleep(1.5); shot('settings'); say('설정: '+texts()[:900]); scroll(); scroll(); shot('settings2'); say('설정 아래: '+texts()[:900])
def invite():
    b=api('loginKakaoToken',{'accessToken':'at-u2'})['token']; c=api('createCouple',{'name':'하늘'},b)['couple']; code=c.get('inviteCode') or c.get('code')
    sh(f"am start -a android.intent.action.VIEW -d 'https://calendar.vizney.com/invite/?invite={code}' {PKG}"); time.sleep(3); shot('invite'); say('초대: '+texts()[:500])
    ok('초대 링크가 앱에서 열림',bool(find('가져')),texts()[:300])
def widget():
    # 위젯 클래스가 살아 있는지(홈 화면에 놓는 것은 여기서 못 한다)
    say(sh('dumpsys','appwidget')[:200]); ok('위젯 둘 등록',sh('dumpsys','appwidget').count(PKG+'/')>=2)
say('--- 앱 오류 기록'); say('\n'.join(l for l in subprocess.run(['adb','logcat','-d','*:E'],capture_output=True,text=True).stdout.split('\n') if 'vizney' in l or 'AndroidRuntime' in l)[-3000:])
