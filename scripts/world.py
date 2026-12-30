"""Build international selections from Podcast Index and Apple chart IDs. No media requests."""
import argparse
import collections
import functools
import heapq
import json
import re
import sqlite3
from pathlib import Path
from urllib.parse import urlsplit

import pycountry
from catalog import ROOT, classify, clean, https

# Some feeds still use historical codes and regional spellings.
ALIASES = {'iw':'he','in':'id','jp':'ja','cz':'cs','cn':'zh','br-pt':'pt','kr':'ko',
           'ua':'uk','gr':'el','vn':'vi','tl':'fil','nb':'no','prs':'fa','ir':'fa',
           'persian':'fa','farsi':'fa','english':'en','español':'es','français':'fr',
           'zh-yue':'yue','kmr':'ku','ckb':'ckb'}
@functools.lru_cache(None)
def language(tag):
    tag = (tag or '').strip().lower().replace('_', '-')
    code = ALIASES.get(tag,tag.split('-')[0])
    code = ALIASES.get(code,code)
    if code in ('aa','ab','ch','za','av','hz','ie','ing','int','io','na','os','und','mul','zxx','mis','fa','per','fas','pe'): return ''
    if not re.fullmatch('[a-z]{2,3}',code): return ''
    item = pycountry.languages.get(**{'alpha_'+str(len(code)):code})
    if not item and len(code)==3: item=pycountry.languages.get(bibliographic=code)
    if not item or getattr(item,'type','L') not in ('L','C','A'):return ''
    return getattr(item,'alpha_2',code)

def num(s):
    return int(s) if isinstance(s,int) or str(s).isdigit() else 0

# Correct mistyped ISO tags on a small number of supplementary feeds.
CORRECTIONS={2481616:'en',225988:'en',407748:'en',594431:'en',6622196:'es',29753:'bn',735754:'sl',170580:'sv',6267899:'ht',4465915:'ht',7014265:'ru',4624495:'thl'}
def build(database,chartfile):
    charts=json.loads(chartfile.read_text())
    appearances=collections.defaultdict(dict)
    for country,top in charts['markets'].items():
        for rank,apple in enumerate(top,1):
            if apple: appearances[int(apple)][country]=rank
    db=sqlite3.connect(database.resolve().as_uri()+'?mode=ro&immutable=1',uri=True)
    db.row_factory=sqlite3.Row
    table='feeds' if db.execute("select 1 from sqlite_master where name='feeds'").fetchone() else 'podcasts'
    charted=[]
    extra=collections.defaultdict(list)
    # Cap supplementary picks per language. Preserve every matched chart entry.
    cols='id,title,itunesAuthor,language,episodeCount,newestItemPubdate,imageUrl,url,itunesId,explicit,category1,category2,category3,popularityScore'
    rows=db.execute(f"""select {cols} from {table} where dead=0 and lastHttpStatus=200 and
        language<>'' and episodeCount>=4 and coalesce(cast(duplicateOf as integer),0)=0""")
    for r in rows:
        lang='en' if r['id']==980672 else language(r['language'])
        if not lang: continue
        aid=num(r['itunesId'])
        markets=appearances.get(aid)
        if markets:
            score=sum(1/(rank+5) for rank in markets.values())
            charted.append((score,r['id'],lang,r))
            continue
        n=num(r['episodeCount'])
        ts=num(r['newestItemPubdate'])
        if n<10 or not r['imageUrl'] or not r['title'] or ts>charts['asOf']+86400:continue
        if not aid and num(r['popularityScore'])<5:continue
        key=(int(ts>charts['asOf']-180*86400),int(bool(aid)),num(r['popularityScore']),min(500,n),ts)
        heap=extra[lang]
        item=(key,r['id'],lang,r)
        if len(heap)<24:heapq.heappush(heap,item)
        elif key>heap[0][0]:heapq.heapreplace(heap,item)
    persian=json.loads((ROOT/'data/catalog.json').read_text())
    ids={s[0] for s in persian}
    apples={s[8] for s in persian if s[8]}
    feeds={s[7].lower().rstrip('/') for s in persian}
    names={(s[1].casefold(),s[2].casefold()) for s in persian}
    counts=collections.Counter()
    picks=[]
    def select(entry):
        _,i,lang,r=entry
        aid=num(r['itunesId'])
        if i in ids or (aid and aid in apples): return
        title=clean(r['title'],115)
        author=clean(r['itunesAuthor'],65)
        feed=https(r['url'])
        name=(title.casefold(),author.casefold())
        if not title or not feed or name in names or feed.lower().rstrip('/') in feeds:return
        if re.search('(?:private|premium|subscriber)[.-]',urlsplit(feed).hostname):return
        if re.search(r'(?:@|%40|[?&](?:sig|bearer|jwt|pass|user|code)=)',feed,re.I):return
        genre=classify(title,r['category1'],[r['category2'],r['category3']])
        if r['category1']=='music': genre='music'
        ranks=appearances.get(aid,{})
        if not ranks and (counts[lang]>=16 or genre=='music'):return
        row=[i,title,author,genre,num(r['episodeCount']),num(r['newestItemPubdate']),https(r['imageUrl']),feed,aid,int(num(r['explicit'])==1),CORRECTIONS.get(i,lang),ranks]
        picks.append(row)
        counts[row[10]]+=1
        ids.add(i)
        if aid:apples.add(aid)
        feeds.add(feed.lower().rstrip('/'))
        names.add(name)
    for e in sorted(charted,reverse=True):select(e)
    for lang in sorted(extra):
        for e in sorted(extra[lang],reverse=True):select(e)
    if len(picks)<1000: raise RuntimeError('Unexpectedly few chart matches')
    print(len(picks),'shows',len(counts),'tags',sum(bool(r[11]) for r in picks),'chart matches',len(set(k for r in picks for k in r[11])),'markets')
    print(counts.most_common(35))
    print('languages',','.join(sorted(counts)))
    dest=ROOT/'data/world.json'
    dest.write_text('[\n'+',\n'.join(json.dumps(row,ensure_ascii=False,separators=(',',':')) for row in picks)+'\n]\n',encoding='utf8')

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('database',type=Path)
    ap.add_argument('charts',type=Path)
    opts=ap.parse_args()
    build(opts.database,opts.charts)
