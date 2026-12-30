"""Build the Persian directory from the public Podcast Index SQLite dump. Python 3.10+."""
import argparse, collections, html, json, re, sqlite3
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl

ROOT = Path(__file__).resolve().parent.parent
LANG = "lower(trim(language)) like 'fa%' or lower(trim(language)) in ('per','persian','farsi','prs','dari','pe','ir','فارسی')"
TITLES = {744021:'رادیو راه',5595:'چنل‌بی',11284:'بی‌پلاس',499419:'رخ',2149261:'جافکری',508550:'رادیونیست',398849:'راوی',754155:'رادیو مرز',594996:'رادیو دیو',439125:'راوکست',152922:'طبقه ۱۶',743673:'رواق',1154499:'پرچم سفید',6414522:'فوتبال لب',3460969:'مورخ',5781733:'اکوتوپیا',3550530:'کارگاه',3479396:'جنایت واقعی',254848:'ساعت صفر',4829642:'نوار زرد',7032998:'رادیو فیکشن',707084:'فوربو',477077:'آی‌قصه',1996078:'سینماگپ',177749:'دایجست',7011001:'سکه',70957:'بینوشاکست',705673:'شیر یا خط',578325:'خورشت تکنولوژی',506709:'آلبوم',2479701:'خوانش‌های گنجور',1148400:'داستان شب',3670571:'ماه‌کست',5561224:'اسکرید',7040967:'ژرفا',3329655:'فوتبال‌تراپی',7109236:'تکل',6782353:'استرینگ‌کست',3374116:'رادیو دور دنیا',3406384:'کتاب جیبی',7022869:'کشور شاهنامه',411350:'پرسه',3506757:'زنگ تاریخ',6905430:'هاچین واچین',1164839:'راوی گنبد کبود',656116:'سینماسلف',5305662:'آذرخش مکری',4467768:'دغدغه ایران',1382149:'لوموس',1521029:'استارتاپ ۳۶۰',7090293:'زبان زیر ذره‌بین'}
GENRES = {'arts':'arts','education':'learn','health':'mind','science':'science','business':'biz','society':'society','religion':'belief','news':'news','fiction':'stories','music':'music','history':'history','technology':'tech','kids':'kids','comedy':'fun','leisure':'leisure','tv':'film','sports':'sport','true crime':'crime','government':'news','games':'leisure'}
def classify(t,main,other):
    for pattern, slug in [('جنای[تی]|جنایی|قتل|نوار زرد|true crime','crime'),('فوتبال|basketball','sport'),('تاریخ|شاهنامه|مورخ','history'),('سینما|فیلم|سریال','film'),('تکنولوژی|برنامه نویسی','tech'),('قصه کودک|کودکان','kids'),('آموزش زبان|یادگیری زبان','language'),('روانشناسی|روان‌شناسی|مدیتیشن|روان‌درمانی','mind'),('سفرنامه|گردشگری|مهاجرت','travel'),('کتاب|ادبیات|شعر|bookcast','books'),('داستان شب|قصه|افسانه','stories')]:
        if re.search(pattern,t.lower()):return slug
    for sub,g in [('places','travel'),('books','books'),('language','language'),('travel','travel')]:
        if sub in other:return g
    return GENRES.get(main,'other')
def clean(s,limit):
    s=html.unescape(str(s or ''))
    s=re.sub(r'<[^>]*>|[\u200e\u200f\u202a-\u202e\u2066-\u2069]|\S+@\S+|https?://\S+', ' ', s)
    return ' '.join(s.split()).strip(' \u200c')[:limit]
def https(raw):
    try:
        u=urlsplit(raw.strip())
        if u.scheme not in ('https','http') or not u.hostname or u.username or u.password or u.port not in (None,80,443):return ''
        if not re.fullmatch(r'[a-z0-9.-]+[.][a-z]{2,}',u.hostname) or any(re.search(r'key|password|token|signatur|secret|email|auth',k,re.I) for k,_ in parse_qsl(u.query)) or len(raw)>480:return ''
        return urlunsplit(('https',u.hostname,u.path,u.query,''))
    except ValueError:return ''
def build(path):
    db=sqlite3.connect(path.resolve().as_uri()+'?mode=ro&immutable=1',uri=True)
    db.row_factory=sqlite3.Row
    table='feeds' if db.execute("SELECT 1 FROM sqlite_master WHERE name='feeds'").fetchone() else 'podcasts'
    rows=db.execute(f"SELECT * FROM {table} WHERE {LANG}").fetchall()
    def num(n):return int(n) if str(n).isdigit() else 0
    def rank(x):return (x['id'] in TITLES,x['lastHttpStatus']==200,num(x['popularityScore']),num(x['itunesId'])>0,num(x['episodeCount']),-x['id'])
    seen=set(); shows=[]
    for r in sorted(rows,key=rank,reverse=True):
        i=r['id']; n=num(r['episodeCount']); feed=https(r['url']); title=clean(r['title'],115)
        if r['dead'] or num(r['duplicateOf']) or not feed or not title or not n or r['lastHttpStatus'] in (404,410):continue
        if re.search(r'دانلود (آهنگ|مداحی|موزیک|ترانه|ریمیکس)|دانلود رایگان فیلم',title):continue
        author=clean(r['itunesAuthor'],65)
        aid=num(r['itunesId'])
        keys={'u'+feed.rstrip('/').lower()}
        if aid:keys.add('i'+str(aid))
        if author and len(title)>2:keys.add('a'+(title+'|'+author).casefold().replace(' ','').replace('‌',''))
        if keys & seen:continue
        seen.update(keys)
        g=classify(title,r['category1'],[r['category2'],r['category3']])
        for slug,ids in {'books':[11284,2479701,411350], 'mind':[744021,2149261,5305662,743673], 'biz':[152922,5781733,7011001,3550530], 'stories':[5595,398849,1148400], 'tech':[578325,1521029,705673],'science':[177749,1025550,6782353], 'travel':[3374116,594996],'film':[1185150]}.items():
            if i in ids:g=slug
        shows.append([i,TITLES.get(i,title),author,g,n,num(r['newestItemPubdate']),https(r['imageUrl']),feed,aid,int(r['explicit']==1)])
    return shows
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('database',type=Path);args=p.parse_args()
    shows=build(args.database)
    if len(shows)<1000: raise ValueError("Unexpectedly small directory")
    out=ROOT/'data/catalog.json';out.parent.mkdir(exist_ok=True)
    out.write_text('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in shows)+'\n]\n',encoding='utf8')
    print(len(shows),collections.Counter(r[3] for r in shows))
    print('unavailable picks',set(TITLES)-set(r[0] for r in shows))
